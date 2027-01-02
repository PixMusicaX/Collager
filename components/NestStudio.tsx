"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { exportReel, type ExportResult } from "@/lib/export";
import { disposeMedia, importFile, isAppleMobile, isImage, isVideo } from "@/lib/media";
import { DEFAULT_NEST, NEST_SIZES, nestDuration, nestOverflow, nestSettledTime } from "@/lib/nest";
import { DEFAULT_TRAVEL } from "@/lib/travel";
import { AUTO_STRUCTURE } from "@/lib/director";
import { MAX_ITEMS, frameSize, type MediaItem, type NestPhoto, type NestSettings, type Project, type Timeline } from "@/lib/types";
import { AppNav } from "./AppNav";
import { ProjectButtons } from "./ProjectButtons";
import { FpsToggle } from "./FpsToggle";
import { LogoMark, Wordmark } from "./Brand";
import { Library } from "./Library";
import { NEST_TEXT_ID, NestInspector, type NestDragMode } from "./NestInspector";
import { Preview, type PreviewHandle } from "./Preview";
import { useCanvasFonts } from "./Studio";

const initial: Project = {
  mode: "nest",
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
  grain: false,
};

/** The Nest page: photos zooming out through each other, in portrait, square or landscape. */
export function NestStudio() {
  const [project, setProject] = useState<Project>(initial);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** What a drag on the preview does: move the selected photo inside the frame, or place its window. */
  const [dragMode, setDragMode] = useState<NestDragMode>("photo");
  const dragStart = useRef<{ x: number; y: number; fx: number; fy: number } | null>(null);
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [exporting, setExporting] = useState<{ progress: number; abort: AbortController } | null>(null);
  const [result, setResult] = useState<(ExportResult & { url: string; file: File; canShare: boolean }) | null>(null);
  const preview = useRef<PreviewHandle>(null);
  const fonts = useCanvasFonts();

  const timeline = useMemo<Timeline>(() => ({ items: [], total: nestDuration(project), capped: false }), [project]);
  const items = project.order.map((id) => project.media[id]).filter(Boolean);
  const empty = !items.length;
  const selected = selectedId ? project.media[selectedId] ?? null : null;
  const size = NEST_SIZES[project.nest.aspect];

  const onNest = useCallback((patch: Partial<NestSettings>) => {
    setProject((p) => ({ ...p, nest: { ...p.nest, ...patch } }));
  }, []);
  const onPhoto = useCallback((id: string, patch: Partial<NestPhoto>) => {
    setProject((p) => ({
      ...p,
      nest: { ...p.nest, photos: { ...p.nest.photos, [id]: { ...(p.nest.photos[id] ?? { headline: "" }), ...patch } } },
    }));
  }, []);

  const onFiles = useCallback(async (files: File[]) => {
    setBusy({ done: 0, total: files.length });
    const usable = files.filter((f) => isImage(f) || isVideo(f));
    const errs: string[] = files.filter((f) => !usable.includes(f)).map((f) => `${f.name}: not a photo or video`);
    const room = MAX_ITEMS - project.order.length;
    if (usable.length > room) errs.push(`Only ${MAX_ITEMS} items fit — skipped ${usable.length - room}.`);
    const batch = usable.slice(0, Math.max(0, room));
    setErrors(errs);
    if (!batch.length) { setBusy(null); return; }
    const added: MediaItem[] = [];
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
    await Promise.all(isAppleMobile() ? [worker()] : [worker(), worker(), worker()]);
    setBusy(null);
    const ok = added.filter(Boolean);
    if (!ok.length) return;
    setProject((p) => {
      const media = { ...p.media };
      ok.forEach((m) => (media[m.id] = m));
      return { ...p, media, order: [...p.order, ...ok.map((m) => m.id)] };
    });
  }, [project.order.length]);

  const onRemove = useCallback((id: string) => {
    setProject((p) => {
      const m = p.media[id];
      if (m) disposeMedia(m);
      const media = { ...p.media };
      delete media[id];
      return { ...p, media, order: p.order.filter((x) => x !== id) };
    });
    setSelectedId((s) => (s === id ? null : s));
  }, []);

  const onReorder = useCallback((from: number, to: number) => {
    setProject((p) => {
      const order = [...p.order];
      const [x] = order.splice(from, 1);
      order.splice(to, 0, x);
      return { ...p, order };
    });
  }, []);

  /** Text drags: the whole video's spot, a photo's own text spot, or its headline. True when handled. */
  const placeText = (id: string, x: number, y: number) => {
    if (id === NEST_TEXT_ID) { onNest({ textPos: { x, y } }); return true; }
    if (dragMode === "text") { if (project.nest.textOn) onPhoto(id, { textPos: { x, y } }); return true; }
    if (dragMode === "headline") { onPhoto(id, { headlinePos: { x, y: Math.max(0.02, y - 0.04) } }); return true; }
    return false;
  };

  // Picking a photo parks the preview on its last step, where its window lands.
  useEffect(() => {
    if (!selectedId) return;
    preview.current?.pause();
    preview.current?.seek(nestSettledTime(project, selectedId));
  }, [selectedId, project]);

  const startExport = async () => {
    if (!fonts || empty) return;
    preview.current?.pause();
    const abort = new AbortController();
    setExporting({ progress: 0, abort });
    try {
      const r = await exportReel(project, timeline, fonts, (progress) => setExporting((e) => (e ? { ...e, progress } : e)), abort.signal);
      const name = `collager26-nest-${project.nest.aspect}-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}.${r.ext}`;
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
    <div className="studio nest-theme">
      <header className="topbar">
        <div className="brand">
          <LogoMark />
          <div>
            <h1><Wordmark /></h1>
            <p>nest · zoom out through your story</p>
          </div>
          <ProjectButtons
            kind="nest"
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
        <AppNav current="nest" />
        <div className="top-actions">
          <span className="spec">{size.w} × {size.h} · silent</span>
          <FpsToggle value={project.fps} onChange={(fps) => setProject((p) => ({ ...p, fps }))} />
          <button className="primary" onClick={startExport} disabled={empty || !fonts || !!exporting}>Export nest</button>
        </div>
      </header>

      <main className="workspace nest-page">
        <Library items={items} busy={busy} errors={errors} onFiles={onFiles} onRemove={onRemove} onReorder={onReorder} onPick={setSelectedId} />
        <section className="stage">
          <Preview
            ref={preview}
            project={project}
            timeline={timeline}
            fonts={fonts}
            empty={empty}
            canPlay
            draggableSceneId={selectedId ?? (project.nest.textOn ? NEST_TEXT_ID : null)}
            rawDrag={!!selectedId && dragMode === "photo"}
            onDragStart={(id, x, y) => {
              if (placeText(id, x, y)) return;
              if (dragMode === "window") return onPhoto(id, { target: { x: Math.min(0.95, Math.max(0.05, x)), y: Math.min(0.95, Math.max(0.05, y)) } });
              const f = project.nest.photos[id]?.focus;
              dragStart.current = { x, y, fx: f?.x ?? 0.5, fy: f?.y ?? 0.5 };
            }}
            onMoveText={(id, x, y) => {
              if (placeText(id, x, y)) return;
              if (dragMode === "window") return onPhoto(id, { target: { x: Math.min(0.95, Math.max(0.05, x)), y: Math.min(0.95, Math.max(0.05, y)) } });
              const d = dragStart.current, m = project.media[id];
              if (!d || !m) return;
              // The photo follows the pointer: dragging right shows more of its left side.
              const { w, h } = frameSize(project);
              const o = nestOverflow(project, m, w, h);
              const clamp = (v: number) => Math.min(1, Math.max(0, v));
              onPhoto(id, { focus: {
                x: o.x > 0.001 ? clamp(d.fx - (x - d.x) / o.x) : 0.5,
                y: o.y > 0.001 ? clamp(d.fy - (y - d.y) / o.y) : 0.5,
              } });
            }}
            onTime={() => {}}
            dragHint={
              !selectedId ? "Drag to move the text for the whole video"
                : dragMode === "photo" ? "Drag to move the photo inside the frame"
                : dragMode === "window" ? "Drag to place where this photo's window lands"
                : dragMode === "text" ? "Drag to move the text while this photo leads"
                : "Drag to move this photo's headline"
            }
            emptyTitle="Your nest appears here"
          />
        </section>
        <NestInspector
          project={project}
          duration={timeline.total}
          selected={selected}
          onNest={onNest}
          onPhoto={onPhoto}
          onProject={(patch) => setProject((p) => ({ ...p, ...patch }))}
          onDeselect={() => setSelectedId(null)}
          dragMode={dragMode}
          onDragMode={setDragMode}
        />
      </main>

      {(exporting || result) && (
        <div className="modal" role="dialog" aria-modal>
          <div className="sheet">
            {exporting ? (
              <>
                <h3>Developing your nest</h3>
                <div className="bar big"><i style={{ width: `${exporting.progress * 100}%` }} /></div>
                <p className="hint">{Math.round(exporting.progress * 100)}% · rendering frame by frame at {size.w}×{size.h}, {project.fps}fps</p>
                <button className="ghost" onClick={() => exporting.abort.abort()}>Cancel</button>
              </>
            ) : result ? (
              <>
                <h3>Your nest is ready</h3>
                <video src={result.url} autoPlay loop muted playsInline className="result-video" />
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
                {result.canShare && <a className="link" href={result.url} download={result.file.name}>or download the file</a>}
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
