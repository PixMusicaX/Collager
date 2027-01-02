"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AUTO_STRUCTURE, buildTimeline, directScenes, newTextScene, orderOf, reflow, remix, validLayout } from "@/lib/director";
import { uid } from "@/lib/media";
import { exportReel, type ExportResult } from "@/lib/export";
import { disposeMedia, importFile, isAppleMobile, isImage, isVideo } from "@/lib/media";
import type { FontSet } from "@/lib/text";
import { MAX_ITEMS, MAX_PER_SCENE, type CollageScene, type ReelStructure, type MediaItem, type ModeId, type Project, type Scene, type StillSettings, type TextScene, type Timeline } from "@/lib/types";
import { LogoMark, Wordmark } from "./Brand";
import { Inspector, StillInspector } from "./Inspector";
import { stillDuration } from "@/lib/still";
import { Library } from "./Library";
import { Preview, type PreviewHandle } from "./Preview";
import { TimelineStrip } from "./TimelineStrip";
import { AppNav } from "./AppNav";
import { ProjectButtons } from "./ProjectButtons";
import { FpsToggle } from "./FpsToggle";
import { DEFAULT_NEST } from "@/lib/nest";
import { DEFAULT_TRAVEL } from "@/lib/travel";

const initial: Project = {
  mode: "reel",
  still: { style: "pile", seed: 1337, backdrop: "palette", solid: "#111114" },
  nest: DEFAULT_NEST,
  travel: DEFAULT_TRAVEL,
  fps: 30,
  structure: AUTO_STRUCTURE,
  media: {},
  order: [],
  scenes: [],
  vibe: "natural",
  pace: "groove",
  grain: true,
};

export function useCanvasFonts() {
  const [fonts, setFonts] = useState<FontSet | null>(null);
  useEffect(() => {
    const css = getComputedStyle(document.documentElement);
    const get = (v: string, fb: string) => css.getPropertyValue(v).trim() || fb;
    const set: FontSet = {
      sans: get("--font-sans", "system-ui, sans-serif"),
      serif: get("--font-serif", "Georgia, serif"),
      mono: get("--font-mono", "monospace"),
      display: get("--font-display", "Impact, sans-serif"),
      script: get("--font-script", "cursive"),
    };
    const loads = [
      `800 80px ${set.sans}`, `700 80px ${set.sans}`, `300 80px ${set.sans}`, `80px ${get("--p5-archivo", "Impact")}`, `italic 500 80px ${set.serif}`,
      `400 80px ${set.mono}`, `400 80px ${set.display}`, `400 80px ${set.script}`,
    ].map((f) => document.fonts.load(f).catch(() => []));
    Promise.all(loads).finally(() => setFonts(set));
  }, []);
  return fonts;
}

export function Studio() {
  const [project, setProject] = useState<Project>(initial);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [time, setTime] = useState(0);
  const [exporting, setExporting] = useState<{ progress: number; abort: AbortController } | null>(null);
  const [result, setResult] = useState<(ExportResult & { url: string; file: File; canShare: boolean }) | null>(null);
  const preview = useRef<PreviewHandle>(null);
  const fonts = useCanvasFonts();
  const seedRef = useRef(Math.floor(Math.random() * 1e9));

  const isStill = project.mode === "still";
  const timeline = useMemo<Timeline>(
    () =>
      project.mode === "still" ? { items: [], total: stillDuration(project), capped: false }
      : buildTimeline(project),
    [project],
  );
  const empty = isStill ? !project.order.length : !timeline.items.length;
  const setMode = (mode: ModeId) => {
    preview.current?.pause();
    preview.current?.seek(0);
    setSelectedId(null);
    setProject((p) => ({ ...p, mode }));
  };
  const onStill = useCallback((patch: Partial<StillSettings>) => {
    setProject((p) => ({ ...p, still: { ...p.still, ...patch } }));
  }, []);
  const selected = project.scenes.find((s) => s.id === selectedId) ?? null;
  const items = project.order.map((id) => project.media[id]).filter(Boolean);

  // ---------- media ----------
  // If the tab died mid-import last time (iOS does that when memory runs out), say so.
  useEffect(() => {
    try {
      const n = sessionStorage.getItem("collager26-importing");
      if (n) {
        sessionStorage.removeItem("collager26-importing");
        setErrors([`The last import of ${n} file(s) was interrupted, probably by the browser running out of memory. Try adding fewer at a time.`]);
      }
    } catch { /* private mode */ }
  }, []);

  const onFiles = useCallback(async (files: File[]) => {
    // Immediate feedback: on iOS the picker can take a moment to hand files over.
    setBusy({ done: 0, total: files.length });
    const usable = files.filter((f) => isImage(f) || isVideo(f));
    const errs: string[] = files.filter((f) => !usable.includes(f)).map((f) => `${f.name}: not a photo or video`);
    const room = MAX_ITEMS - project.order.length;
    if (usable.length > room) errs.push(`Only ${MAX_ITEMS} items fit in one project — skipped ${usable.length - room}.`);
    const batch = usable.slice(0, Math.max(0, room));
    setErrors(errs);
    if (!batch.length) { setBusy(null); return; }
    setBusy({ done: 0, total: batch.length });
    try { sessionStorage.setItem("collager26-importing", String(batch.length)); } catch { /* ignore */ }
    const added: MediaItem[] = [];
    // Decode a few at a time: HEIC conversion is heavy.
    let next = 0, done = 0;
    const worker = async () => {
      while (next < batch.length) {
        const i = next++;
        try {
          added[i] = await importFile(batch[i]);
        } catch (e) {
          setErrors((prev) => [...prev, `${batch[i].name}: ${(e as Error).message}`]);
        }
        setBusy({ done: ++done, total: batch.length });
      }
    };
    // Phones decode one at a time: a few 48 MP photos at once can exceed iOS memory.
    await Promise.all(isAppleMobile() ? [worker()] : [worker(), worker(), worker()]);
    const ok = added.filter(Boolean);
    try { sessionStorage.removeItem("collager26-importing"); } catch { /* ignore */ }
    setBusy(null);
    if (!ok.length) return;
    setProject((p) => {
      const media = { ...p.media };
      ok.forEach((m) => (media[m.id] = m));
      const ids = ok.map((m) => m.id);
      seedRef.current += 7;
      const scenes = [...p.scenes, ...directScenes(ids, media, seedRef.current, p.structure)];
      return { ...p, media, order: [...p.order, ...ids], scenes };
    });
  }, [project.order.length]);

  const onRemove = useCallback((id: string) => {
    setProject((p) => {
      const m = p.media[id];
      if (m) disposeMedia(m);
      const media = { ...p.media };
      delete media[id];
      const scenes: Scene[] = [];
      for (const s of p.scenes) {
        if (s.kind === "collage" && s.mediaIds.includes(id)) {
          const mediaIds = s.mediaIds.filter((x) => x !== id);
          if (!mediaIds.length) continue;
          const ns: CollageScene = { ...s, mediaIds };
          ns.layout = validLayout(ns);
          scenes.push(ns);
        } else scenes.push(s);
      }
      return { ...p, media, order: p.order.filter((x) => x !== id), scenes };
    });
  }, []);

  const onReorder = useCallback((from: number, to: number) => {
    setProject((p) => {
      const order = [...p.order];
      const [x] = order.splice(from, 1);
      order.splice(to, 0, x);
      // Scenes keep their sizes, layouts and captions; the photos flow through them.
      return { ...p, order, scenes: reflow(p.scenes, order) };
    });
  }, []);

  const onPickMedia = useCallback((id: string) => {
    const it = timeline.items.find((i) => i.scene.kind === "collage" && i.scene.mediaIds.includes(id));
    if (it) { setSelectedId(it.scene.id); preview.current?.seek(it.start + 0.8); }
  }, [timeline]);

  // ---------- scenes ----------
  const onScene = useCallback((id: string, patch: Partial<CollageScene> | Partial<TextScene>) => {
    setProject((p) => ({ ...p, scenes: p.scenes.map((s) => (s.id === id ? ({ ...s, ...patch } as Scene) : s)) }));
  }, []);

  const onMedia = useCallback((id: string, patch: Partial<MediaItem>) => {
    setProject((p) => ({ ...p, media: { ...p.media, [id]: { ...p.media[id], ...patch } } }));
  }, []);

  const onMove = useCallback((id: string, dir: -1 | 1) => {
    setProject((p) => {
      const i = p.scenes.findIndex((s) => s.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= p.scenes.length) return p;
      const scenes = [...p.scenes];
      [scenes[i], scenes[j]] = [scenes[j], scenes[i]];
      return { ...p, scenes, order: orderOf(scenes) };
    });
  }, []);

  // ---------- photos within scenes ----------
  const fixLayout = (s: CollageScene): CollageScene => ({ ...s, layout: validLayout(s) });

  const onSceneMedia = useCallback((sceneId: string, mediaId: string, action: "earlier" | "later" | "prev-scene" | "next-scene") => {
    setProject((p) => {
      const scenes = [...p.scenes];
      const si = scenes.findIndex((s) => s.id === sceneId);
      const scene = scenes[si];
      if (!scene || scene.kind !== "collage") return p;
      const ids = [...scene.mediaIds];
      const mi = ids.indexOf(mediaId);
      if (mi < 0) return p;

      if (action === "earlier" || action === "later") {
        const mj = mi + (action === "earlier" ? -1 : 1);
        if (mj < 0 || mj >= ids.length) return p;
        [ids[mi], ids[mj]] = [ids[mj], ids[mi]];
        scenes[si] = { ...scene, mediaIds: ids };
      } else {
        const dir = action === "prev-scene" ? -1 : 1;
        ids.splice(mi, 1);
        // Nearest collage scene that way with room; otherwise a new scene right beside this one.
        let ni = si + dir;
        while (ni >= 0 && ni < scenes.length && scenes[ni].kind !== "collage") ni += dir;
        const neighbor = scenes[ni];
        if (neighbor?.kind === "collage" && neighbor.mediaIds.length < MAX_PER_SCENE) {
          const nIds = dir < 0 ? [...neighbor.mediaIds, mediaId] : [mediaId, ...neighbor.mediaIds];
          scenes[ni] = fixLayout({ ...neighbor, mediaIds: nIds });
        } else {
          const fresh: CollageScene = { id: uid("s"), kind: "collage", mediaIds: [mediaId], layout: "framed", seed: Math.floor(Math.random() * 1e9) };
          scenes.splice(dir < 0 ? si : si + 1, 0, fresh);
        }
        const at = scenes.indexOf(scene);
        if (ids.length) scenes[at] = fixLayout({ ...scene, mediaIds: ids });
        else scenes.splice(at, 1);
      }
      return { ...p, scenes, order: orderOf(scenes) };
    });
  }, []);

  const onSplit = useCallback((sceneId: string) => {
    setProject((p) => {
      const si = p.scenes.findIndex((s) => s.id === sceneId);
      const s = p.scenes[si];
      if (!s || s.kind !== "collage" || s.mediaIds.length < 2) return p;
      const cut = Math.ceil(s.mediaIds.length / 2);
      const a = fixLayout({ ...s, mediaIds: s.mediaIds.slice(0, cut) });
      const b = fixLayout({ id: uid("s"), kind: "collage", mediaIds: s.mediaIds.slice(cut), layout: s.layout, seed: Math.floor(Math.random() * 1e9) });
      const scenes = [...p.scenes];
      scenes.splice(si, 1, a, b);
      return { ...p, scenes };
    });
  }, []);

  const onMerge = useCallback((sceneId: string) => {
    setProject((p) => {
      const si = p.scenes.findIndex((s) => s.id === sceneId);
      const s = p.scenes[si];
      if (!s || s.kind !== "collage") return p;
      let ni = si + 1;
      while (ni < p.scenes.length && p.scenes[ni].kind !== "collage") ni++;
      const next = p.scenes[ni];
      if (!next || next.kind !== "collage" || s.mediaIds.length + next.mediaIds.length > MAX_PER_SCENE) return p;
      const scenes = p.scenes.filter((_, i) => i !== ni);
      scenes[si] = fixLayout({ ...s, mediaIds: [...s.mediaIds, ...next.mediaIds], caption: s.caption ?? next.caption });
      return { ...p, scenes, order: orderOf(scenes) };
    });
  }, []);

  /**
   * Sets how many photos a scene holds. Photos keep their order: extra ones
   * come from the scenes after it, surplus ones flow on into the next scene.
   */
  const onSceneCount = useCallback((sceneId: string, count: number) => {
    setProject((p) => {
      const scenes = [...p.scenes];
      const si = scenes.findIndex((s) => s.id === sceneId);
      const scene = scenes[si];
      const n = Math.max(1, Math.min(MAX_PER_SCENE, count));
      if (!scene || scene.kind !== "collage" || n === scene.mediaIds.length) return p;
      const ids = [...scene.mediaIds];

      if (n > ids.length) {
        // Pull from following collage scenes, front first; drop any that empty out.
        for (let j = si + 1; j < scenes.length && ids.length < n; j++) {
          const s = scenes[j];
          if (s.kind !== "collage") continue;
          const take = s.mediaIds.slice(0, n - ids.length);
          ids.push(...take);
          const rest = s.mediaIds.slice(take.length);
          scenes[j] = rest.length ? fixLayout({ ...s, mediaIds: rest }) : ({ ...s, mediaIds: [] } as CollageScene);
        }
      } else {
        // Push the surplus forward: into the next collage scene if it has room, else a new scene right after.
        const surplus = ids.splice(n);
        let j = si + 1;
        while (j < scenes.length && scenes[j].kind !== "collage") j++;
        const next = scenes[j];
        if (next?.kind === "collage" && next.mediaIds.length + surplus.length <= MAX_PER_SCENE) {
          scenes[j] = fixLayout({ ...next, mediaIds: [...surplus, ...next.mediaIds] });
        } else {
          scenes.splice(si + 1, 0, fixLayout({
            id: uid("s"), kind: "collage", mediaIds: surplus, layout: scene.layout, seed: Math.floor(Math.random() * 1e9),
          }));
        }
      }
      scenes[si] = fixLayout({ ...scene, mediaIds: ids });
      const cleaned = scenes.filter((s) => s.kind !== "collage" || s.mediaIds.length > 0);
      return { ...p, scenes: cleaned, order: orderOf(cleaned) };
    });
  }, []);

  const onStructure = useCallback((patch: Partial<ReelStructure>) => {
    seedRef.current = Math.floor(Math.random() * 1e9);
    setProject((p) => {
      const next = { ...p, structure: { ...p.structure, ...patch } };
      return { ...next, scenes: remix(next, seedRef.current) };
    });
    setSelectedId(null);
  }, []);

  const onDelete = useCallback((id: string) => {
    setProject((p) => {
      const s = p.scenes.find((x) => x.id === id);
      if (!s) return p;
      const media = { ...p.media };
      let order = p.order;
      if (s.kind === "collage") {
        s.mediaIds.forEach((mid) => { if (media[mid]) disposeMedia(media[mid]); delete media[mid]; });
        order = order.filter((x) => !s.mediaIds.includes(x));
      }
      return { ...p, media, order, scenes: p.scenes.filter((x) => x.id !== id) };
    });
    setSelectedId(null);
  }, []);

  const onInsertText = useCallback((index: number) => {
    const card = newTextScene();
    setProject((p) => {
      const scenes = [...p.scenes];
      scenes.splice(index, 0, card);
      return { ...p, scenes };
    });
    setSelectedId(card.id);
  }, []);

  // Seek to a freshly selected/inserted scene once the timeline knows about it.
  const pendingSeek = useRef<string | null>(null);
  useEffect(() => { pendingSeek.current = selectedId; }, [selectedId]);
  useEffect(() => {
    if (!pendingSeek.current) return;
    const it = timeline.items.find((i) => i.scene.id === pendingSeek.current);
    if (it) {
      preview.current?.pause();
      preview.current?.seek(it.start + it.duration * 0.7);
    }
    pendingSeek.current = null;
  }, [timeline, selectedId]);

  const onMoveText = useCallback((sceneId: string, x: number, y: number) => {
    if (sceneId === "still") {
      setProject((p) => (p.still.caption ? { ...p, still: { ...p.still, caption: { ...p.still.caption, x, y } } } : p));
      return;
    }
    setProject((p) => ({
      ...p,
      scenes: p.scenes.map((s) => {
        if (s.id !== sceneId) return s;
        if (s.kind === "text") return { ...s, text: { ...s.text, x, y } };
        return s.caption ? { ...s, caption: { ...s.caption, x, y } } : s;
      }),
    }));
  }, []);

  const draggableSceneId = isStill
    ? project.still.caption ? "still" : null
    : selected && (selected.kind === "text" || (selected.kind === "collage" && selected.caption)) ? selected.id : null;

  // ---------- export ----------
  const startExport = async () => {
    if (!fonts || empty) return;
    preview.current?.pause();
    const abort = new AbortController();
    setExporting({ progress: 0, abort });
    try {
      const r = await exportReel(project, timeline, fonts, (progress) => setExporting((e) => (e ? { ...e, progress } : e)), abort.signal);
      const name = `collager26-${project.mode}-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}.${r.ext}`;
      // Built up front so the share sheet opens straight from the tap (iOS requires that).
      const file = new File([r.blob], name, { type: r.blob.type });
      const canShare = typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [file] });
      setResult((old) => { if (old) URL.revokeObjectURL(old.url); return { ...r, url: URL.createObjectURL(r.blob), file, canShare }; });
    } catch (e) {
      if ((e as Error).name !== "AbortError") setErrors([`Export failed: ${(e as Error).message}`]);
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="studio">
      <header className="topbar">
        <div className="brand">
          <LogoMark />
          <div>
            <h1><Wordmark /></h1>
            <p>100 frames · one story</p>
          </div>
          <ProjectButtons
            kind="default"
            project={project}
            disabled={!!exporting || !!busy}
            onOpen={(state, media) => {
              Object.values(project.media).forEach(disposeMedia);
              setSelectedId(null);
              setProject({ ...initial, ...state, still: { ...initial.still, ...state.still }, nest: { ...DEFAULT_NEST, ...state.nest }, media });
            }}
            onBusy={setBusy}
            onErrors={setErrors}
          />
        </div>
        <AppNav current="default" />
        <div className="top-actions">
          <div className="seg mode-toggle" role="tablist" aria-label="Mode">
            {(["reel", "still"] as ModeId[]).map((m) => (
              <button key={m} role="tab" aria-selected={project.mode === m} className={project.mode === m ? "on" : ""} onClick={() => setMode(m)}>
                {m === "reel" ? "Reel" : "Still"}
              </button>
            ))}
          </div>
          {isStill && timeline.total <= 0 ? (
            <span className="spec">1080 × 1920 · PNG</span>
          ) : (
            <>
              <span className="spec">1080 × 1920 · silent</span>
              <FpsToggle value={project.fps} onChange={(fps) => setProject((p) => ({ ...p, fps }))} />
            </>
          )}
          <button className="primary" onClick={startExport} disabled={empty || !fonts || !!exporting}>
            {isStill ? (timeline.total > 0 ? "Export video" : "Export image") : "Export reel"}
          </button>
        </div>
      </header>

      <main className={`workspace ${isStill ? "still-mode" : ""}`}>
        <Library items={items} busy={busy} errors={errors} onFiles={onFiles} onRemove={onRemove} onReorder={onReorder} onPick={onPickMedia} />
        <section className="stage">
          <Preview
            ref={preview}
            project={project}
            timeline={timeline}
            fonts={fonts}
            empty={empty}
            canPlay={!isStill || timeline.total > 0}
            draggableSceneId={draggableSceneId}
            onMoveText={onMoveText}
            onTime={setTime}
          />
        </section>
        {isStill ? (
          <StillInspector project={project} duration={timeline.total} onStill={onStill} onMedia={onMedia} onProject={(patch) => setProject((p) => ({ ...p, ...patch }))} />
        ) : (
        <Inspector
          project={project}
          timeline={timeline}
          scene={selected}
          onScene={onScene}
          onMedia={onMedia}
          onMove={onMove}
          onDelete={onDelete}
          onSceneMedia={onSceneMedia}
          onSplit={onSplit}
          onMerge={onMerge}
          onSceneCount={onSceneCount}
          onStructure={onStructure}
          onDeselect={() => setSelectedId(null)}
          onProject={(patch) => setProject((p) => ({ ...p, ...patch }))}
          onRemix={() => {
            seedRef.current = Math.floor(Math.random() * 1e9);
            setProject((p) => ({ ...p, scenes: remix(p, seedRef.current) }));
            setSelectedId(null);
          }}
        />
        )}
      </main>

      {!isStill && <TimelineStrip
        timeline={timeline}
        media={project.media}
        selectedId={selectedId}
        time={time}
        onSelect={(id, start) => { setSelectedId(id); preview.current?.pause(); const it = timeline.items.find((i) => i.scene.id === id); preview.current?.seek(start + (it ? it.duration * 0.7 : 0.9)); }}
        onInsertText={onInsertText}
      />}

      {(exporting || result) && (
        <div className="modal" role="dialog" aria-modal>
          <div className="sheet">
            {exporting ? (
              <>
                <h3>{isStill ? "Developing your still" : "Developing your reel"}</h3>
                <div className="bar big"><i style={{ width: `${exporting.progress * 100}%` }} /></div>
                <p className="hint">{Math.round(exporting.progress * 100)}% · rendering frame by frame at 1080×1920, {project.fps}fps</p>
                <button className="ghost" onClick={() => exporting.abort.abort()}>Cancel</button>
              </>
            ) : result ? (
              <>
                <h3>{result.ext === "png" ? "Your still is ready" : isStill ? "Your living still is ready" : "Your reel is ready"}</h3>
                {result.ext === "png" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={result.url} alt="Exported still" className="result-video" />
                ) : (
                  <video src={result.url} autoPlay loop muted playsInline className="result-video" />
                )}
                <p className="hint">
                  {(result.blob.size / 1e6).toFixed(1)} MB · {result.ext.toUpperCase()}
                  {result.ext === "webm" && " — this browser can't encode MP4; Chrome/Edge/Safari give MP4."}
                </p>
                <div className="sheet-actions">
                  <button className="ghost" onClick={() => setResult(null)}>Keep editing</button>
                  {result.canShare ? (
                    <button
                      className="primary"
                      onClick={() => navigator.share({ files: [result.file] }).catch((e) => {
                        if ((e as Error).name !== "AbortError") setErrors([`Sharing failed: ${(e as Error).message}`]);
                      })}
                    >
                      Save / Share
                    </button>
                  ) : (
                    <a className="primary" href={result.url} download={result.file.name}>Download</a>
                  )}
                </div>
                {result.canShare && (
                  <a className="link" href={result.url} download={result.file.name}>or download the file</a>
                )}
                {result.canShare && (
                  <p className="hint">On iPhone, choose <b>Save Video</b> or <b>Save Image</b> to put it in Photos, or pick Instagram directly.</p>
                )}
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
