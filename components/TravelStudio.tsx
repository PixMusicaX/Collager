"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AUTO_STRUCTURE } from "@/lib/director";
import { readPhotoMeta } from "@/lib/exif";
import { exportReel, type ExportResult } from "@/lib/export";
import { loadPlaces, nearestPlace, onMapChange, type LatLng } from "@/lib/geo";
import { disposeMedia, importFile, isAppleMobile, isImage, isVideo } from "@/lib/media";
import { DEFAULT_NEST } from "@/lib/nest";
import { DEFAULT_TRAVEL, travelDuration, travelLoader, travelSlideTime, travelSpanKm } from "@/lib/travel";
import { MAX_ITEMS, frameSize, type MediaItem, type Project, type Timeline, type TravelPhoto, type TravelSettings } from "@/lib/types";
import { AppNav } from "./AppNav";
import { LogoMark, Wordmark } from "./Brand";
import { FpsToggle } from "./FpsToggle";
import { Library } from "./Library";
import { Preview, type PreviewHandle } from "./Preview";
import { ProjectButtons } from "./ProjectButtons";
import { useCanvasFonts } from "./Studio";
import { TravelInspector } from "./TravelInspector";
import "./travel.css";

const initial: Project = {
  mode: "travel",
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

/** Names a spot after the nearest town; empty when there isn't one close by. */
async function nameOf(at: LatLng) {
  try { await loadPlaces(); } catch { return ""; }
  return nearestPlace(at)?.name ?? "";
}

/** The Travel page: a slideshow over a faded map that follows the route from place to place. */
export function TravelStudio() {
  const [project, setProject] = useState<Project>(initial);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [exporting, setExporting] = useState<{ progress: number; abort: AbortController } | null>(null);
  const [result, setResult] = useState<(ExportResult & { url: string; file: File; canShare: boolean }) | null>(null);
  const preview = useRef<PreviewHandle>(null);
  const fonts = useCanvasFonts();

  // The map's data and tiles arrive late: a re-render makes the preview redraw.
  const [, redraw] = useState(0);
  useEffect(() => onMapChange(() => redraw((n) => n + 1)), []);

  const timeline = useMemo<Timeline>(() => ({ items: [], total: travelDuration(project), capped: false }), [project]);
  const items = project.order.map((id) => project.media[id]).filter(Boolean);
  const placed = items.filter((m) => project.travel.photos[m.id]?.loc);
  const missing = items.length - placed.length;
  const selected = selectedId ? project.media[selectedId] ?? null : null;
  const size = frameSize(project);
  const ready = placed.length > 0;

  const onTravel = useCallback((patch: Partial<TravelSettings>) => {
    setProject((p) => ({ ...p, travel: { ...p.travel, ...patch } }));
  }, []);
  const onPhoto = useCallback((id: string, patch: Partial<TravelPhoto>) => {
    setProject((p) => ({
      ...p,
      travel: { ...p.travel, photos: { ...p.travel.photos, [id]: { ...p.travel.photos[id], ...patch } } },
    }));
  }, []);

  const onPlace = useCallback(async (id: string, loc: LatLng, name?: string) => {
    onPhoto(id, { loc, source: "manual", ...(name ? { place: name } : {}) });
    if (name) return;
    const place = await nameOf(loc);
    // Skip if it moved again, or was removed, while the list loaded.
    setProject((p) => (p.media[id] && p.travel.photos[id]?.loc === loc
      ? { ...p, travel: { ...p.travel, photos: { ...p.travel.photos, [id]: { ...p.travel.photos[id], place } } } }
      : p));
  }, [onPhoto]);

  const onPlaceRest = useCallback((id: string) => {
    setProject((p) => {
      const from = p.travel.photos[id];
      if (!from?.loc) return p;
      const photos = { ...p.travel.photos };
      for (const x of p.order) if (!photos[x]?.loc) photos[x] = { ...photos[x], loc: from.loc, place: from.place, source: "manual" };
      return { ...p, travel: { ...p.travel, photos } };
    });
  }, []);

  const onSort = useCallback(() => {
    setProject((p) => {
      const at = (id: string) => p.travel.photos[id]?.takenAt ?? Infinity;
      // Undated photos keep their order, at the end.
      return { ...p, order: [...p.order].sort((a, b) => (at(a) === at(b) ? 0 : at(a) - at(b))) };
    });
  }, []);

  const onFiles = useCallback(async (files: File[]) => {
    setBusy({ done: 0, total: files.length });
    const usable = files.filter((f) => isImage(f) || isVideo(f));
    const errs = files.filter((f) => !usable.includes(f)).map((f) => `${f.name}: not a photo or video`);
    const room = MAX_ITEMS - project.order.length;
    if (usable.length > room) errs.push(`Only ${MAX_ITEMS} items fit — skipped ${usable.length - room}.`);
    const batch = usable.slice(0, Math.max(0, room));
    setErrors(errs);
    if (!batch.length) { setBusy(null); return; }
    const added: { media: MediaItem; photo: TravelPhoto }[] = [];
    let next = 0, done = 0;
    const worker = async () => {
      while (next < batch.length) {
        const i = next++;
        try {
          const meta = await readPhotoMeta(batch[i], isVideo(batch[i]));
          const media = await importFile(batch[i]);
          const photo: TravelPhoto = { takenAt: meta.takenAt };
          if (meta.loc) Object.assign(photo, { loc: meta.loc, source: "photo", place: await nameOf(meta.loc) });
          added[i] = { media, photo };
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
      const media = { ...p.media }, photos = { ...p.travel.photos };
      for (const a of ok) { media[a.media.id] = a.media; photos[a.media.id] = a.photo; }
      return { ...p, media, order: [...p.order, ...ok.map((a) => a.media.id)], travel: { ...p.travel, photos } };
    });
  }, [project.order.length]);

  const onRemove = useCallback((id: string) => {
    setProject((p) => {
      const m = p.media[id];
      if (m) disposeMedia(m);
      const media = { ...p.media }, photos = { ...p.travel.photos };
      delete media[id];
      delete photos[id];
      return { ...p, media, order: p.order.filter((x) => x !== id), travel: { ...p.travel, photos } };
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

  // Picking or editing a photo shows its slide.
  const slideAt = selectedId ? travelSlideTime(project, selectedId) : null;
  useEffect(() => {
    if (slideAt === null) return;
    preview.current?.pause();
    preview.current?.seek(slideAt);
  }, [selectedId, slideAt]);

  const startExport = async () => {
    if (!fonts || !ready) return;
    preview.current?.pause();
    const abort = new AbortController();
    setExporting({ progress: 0, abort });
    setErrors([]);
    try {
      let gaps = 0;
      const prepare = travelLoader(project, (n) => { gaps += n; });
      await prepare(0);
      if (abort.signal.aborted) return;
      const r = await exportReel(project, timeline, fonts, (progress) => setExporting((e) => (e ? { ...e, progress } : e)), abort.signal, prepare);
      const name = `collager26-travel-${project.travel.aspect}-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}.${r.ext}`;
      const file = new File([r.blob], name, { type: r.blob.type });
      const canShare = typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [file] });
      setResult((old) => { if (old) URL.revokeObjectURL(old.url); return { ...r, url: URL.createObjectURL(r.blob), file, canShare }; });
      if (gaps) setErrors([`${gaps} street map tile(s) didn't load, so those areas show the plain map. Check your connection and export again.`]);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setErrors([`Export failed: ${(e as Error).message}`]);
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="studio travel-theme">
      <header className="topbar">
        <div className="brand">
          <LogoMark />
          <div>
            <h1><Wordmark /></h1>
            <p>travel · a slideshow along your route</p>
          </div>
          <ProjectButtons
            kind="travel"
            project={project}
            disabled={!!exporting || !!busy}
            onOpen={(state, media) => {
              Object.values(project.media).forEach(disposeMedia);
              setSelectedId(null);
              setProject({ ...initial, ...state, travel: { ...DEFAULT_TRAVEL, ...state.travel }, media });
            }}
            onBusy={setBusy}
            onErrors={setErrors}
          />
        </div>
        <AppNav current="travel" />
        <div className="top-actions">
          <span className="spec">{size.w} × {size.h} · silent</span>
          <FpsToggle value={project.fps} onChange={(fps) => setProject((p) => ({ ...p, fps }))} />
          <button className="primary" onClick={() => startExport()} disabled={!ready || !fonts || !!exporting}>Export video</button>
        </div>
      </header>

      <main className="workspace nest-page">
        <Library
          items={items} busy={busy} errors={errors} selectedId={selectedId}
          onFiles={onFiles} onRemove={onRemove} onReorder={onReorder} onPick={setSelectedId}
          tagOf={(m) => (project.travel.photos[m.id]?.loc ? null : "No place")}
          orderHint="they play in this order"
        />
        <section className="stage">
          <Preview
            ref={preview}
            project={project}
            timeline={timeline}
            fonts={fonts}
            empty={!items.length}
            canPlay={ready}
            draggableSceneId={null}
            onMoveText={() => {}}
            onTime={() => {}}
            emptyTitle="Your trip appears here"
            stillNote="Set a place for a photo to start the slideshow"
          />
        </section>
        <TravelInspector
          project={project}
          duration={timeline.total}
          spanKm={travelSpanKm(project)}
          selected={selected}
          near={placed.length ? project.travel.photos[placed[placed.length - 1].id].loc : undefined}
          missing={missing}
          onTravel={onTravel}
          onPhoto={onPhoto}
          onPlace={onPlace}
          onPlaceRest={onPlaceRest}
          onSort={onSort}
          onProject={(patch) => setProject((p) => ({ ...p, ...patch }))}
          onDeselect={() => setSelectedId(null)}
        />
      </main>

      {(exporting || result) && (
        <div className="modal" role="dialog" aria-modal>
          <div className="sheet">
            {exporting ? (
              <>
                <h3>Rendering your trip</h3>
                <div className="bar big"><i style={{ width: `${exporting.progress * 100}%` }} /></div>
                <p className="hint">
                  {Math.round(exporting.progress * 100)}% · rendering frame by frame at {size.w}×{size.h}, {project.fps}fps
                </p>
                <button className="ghost" onClick={() => exporting.abort.abort()}>Cancel</button>
              </>
            ) : result ? (
              <>
                <h3>Your trip is ready</h3>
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
