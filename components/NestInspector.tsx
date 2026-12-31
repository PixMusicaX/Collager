"use client";

import { NEST_SIZES, nestTarget, nestTextPos } from "@/lib/nest";
import { VIBES } from "@/lib/render";
import type { MediaItem, NestAspect, NestPhoto, NestSettings, Project, VibeId } from "@/lib/types";

/** What a drag on the preview moves while a photo is selected. */
export type NestDragMode = "photo" | "window" | "text" | "headline";

/** Drag id for the overlay text when no photo is selected (whole-video spot). */
export const NEST_TEXT_ID = "__nest_text";

interface Props {
  project: Project;
  duration: number;
  selected: MediaItem | null;
  onNest: (patch: Partial<NestSettings>) => void;
  onPhoto: (id: string, patch: Partial<NestPhoto>) => void;
  onProject: (patch: Partial<Pick<Project, "vibe" | "grain">>) => void;
  onDeselect: () => void;
  dragMode: NestDragMode;
  onDragMode: (m: NestDragMode) => void;
}

function Slider({ label, value, min, max, step, fmt, onChange }: {
  label: string; value: number; min: number; max: number; step: number; fmt: (v: number) => string; onChange: (v: number) => void;
}) {
  return (
    <div className="top-gap">
      <label className="row-label">{label} <span>{fmt(value)}</span></label>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(parseFloat(e.target.value))} />
    </div>
  );
}

export function NestInspector({ project, duration, selected, onNest, onPhoto, onProject, onDeselect, dragMode, onDragMode }: Props) {
  const s = project.nest;
  const n = project.order.length;
  const steps = Math.max(1, Math.ceil(s.perPhoto * s.stepRate - 1e-6));
  const smallest = s.insetStart * Math.pow(s.shrink, steps - 1);
  const placed = selected ? s.photos[selected.id]?.target : undefined;
  const spot = selected ? nestTarget(s, selected.id, project.order.indexOf(selected.id)) : null;

  return (
    <aside className="panel inspector">
      <div className="panel-head"><h2>Nest</h2></div>

      <section>
        <label className="row-label">Size <span>{NEST_SIZES[s.aspect].w} × {NEST_SIZES[s.aspect].h}</span></label>
        <div className="seg wide">
          {(Object.keys(NEST_SIZES) as NestAspect[]).map((a) => (
            <button key={a} className={s.aspect === a ? "on" : ""} onClick={() => onNest({ aspect: a })}>
              <span className={`aspect-ico aspect-${a}`} />
              {NEST_SIZES[a].label.split(" ")[0]}
            </button>
          ))}
        </div>
      </section>

      <section>
        <label className="row-label">
          {selected ? "This photo" : "Photos"}
          {selected && <button className="link" onClick={onDeselect}>done</button>}
        </label>
        {selected && spot ? (
          <div className="nest-text">
            <p className="hint nest-sel">#{project.order.indexOf(selected.id) + 1} · {selected.name}</p>
            <label className="row-label">Dragging the preview moves</label>
            <div className="seg wide">
              {([["photo", "Photo"], ["window", "Window"], ["text", "Text"], ["headline", "Headline"]] as [NestDragMode, string][]).map(([m, label]) => (
                <button key={m} className={dragMode === m ? "on" : ""} onClick={() => onDragMode(m)}>{label}</button>
              ))}
            </div>
            {dragMode === "text" ? (
              <>
                <p className="note">
                  {s.textOn
                    ? <><b>Drag on the preview</b> to move the overlay text just while this photo leads. Other photos keep the video&apos;s spot.</>
                    : <>Overlay text is off. Turn it on under <b>Overlay text</b> to place it.</>}
                  {s.textOn && <>{" "}{s.photos[selected.id]?.textPos ? "Own spot" : "Video's spot"} · {Math.round(nestTextPos(s, selected.id).x * 100)}%, {Math.round(nestTextPos(s, selected.id).y * 100)}%</>}
                </p>
                {s.photos[selected.id]?.textPos && (
                  <button className="link" onClick={() => onPhoto(selected.id, { textPos: undefined })}>↺ Use the video&apos;s text spot</button>
                )}
              </>
            ) : dragMode === "headline" ? (
              <>
                <p className="note">
                  {s.photos[selected.id]?.headline?.trim()
                    ? <><b>Drag on the preview</b> to move this photo&apos;s headline. It shrinks away with the photo from there.</>
                    : <>Type a headline below, then drag on the preview to move it.</>}
                </p>
                {s.photos[selected.id]?.headlinePos && (
                  <button className="link" onClick={() => onPhoto(selected.id, { headlinePos: undefined })}>↺ Back to the top</button>
                )}
              </>
            ) : dragMode === "photo" ? (
              <>
                <p className="note"><b>Drag on the preview</b> to move the photo around inside the frame. Zoom in to have more room to move it.</p>
                <Slider
                  label="Zoom" value={s.photos[selected.id]?.zoom ?? 1} min={1} max={3} step={0.01}
                  fmt={(v) => `${Math.round(v * 100)}%`} onChange={(zoom) => onPhoto(selected.id, { zoom })}
                />
                {(s.photos[selected.id]?.focus || (s.photos[selected.id]?.zoom ?? 1) !== 1) && (
                  <button className="link" onClick={() => onPhoto(selected.id, { focus: undefined, zoom: undefined })}>↺ Reset framing</button>
                )}
              </>
            ) : (
              <>
                <p className="note">
                  <b>Drag on the preview</b> to place where the previous frame ends up inside this photo.
                  {" "}{placed ? "Placed" : "Automatic"} · {Math.round(spot.x * 100)}%, {Math.round(spot.y * 100)}%
                </p>
                {placed && <button className="link" onClick={() => onPhoto(selected.id, { target: undefined })}>↺ Back to automatic</button>}
              </>
            )}
            <label className="row-label top-gap">Headline on this photo</label>
            <input
              type="text" maxLength={18} placeholder="e.g. SUMMER"
              value={s.photos[selected.id]?.headline ?? ""}
              onChange={(e) => onPhoto(selected.id, { headline: e.target.value })}
            />
            <div className="swatches">
              {["#f4b51f", "#ffffff", "#ff4f8b", "#3ad1ff", "#111114"].map((c) => (
                <button key={c} className={`swatch ${s.headlineColor === c ? "on" : ""}`} style={{ background: c }} onClick={() => onNest({ headlineColor: c })} aria-label={c} />
              ))}
              <label className="swatch custom"><input type="color" value={s.headlineColor} onChange={(e) => onNest({ headlineColor: e.target.value })} />+</label>
            </div>
          </div>
        ) : (
          <>
            <p className="note">
              Tap a photo in the library to move or zoom it inside the frame, place where its window lands, or give it a big headline.
              {n > 0 && <> <b>{n}</b> photos · <b>{duration.toFixed(1)}s</b></>}
            </p>
            <button className="link" onClick={() => onNest({ seed: Math.floor(Math.random() * 1e9) })}>↻ Reshuffle the automatic spots</button>
          </>
        )}
      </section>

      <section>
        <label className="row-label">Motion</label>
        <div className="seg wide">
          <button className={s.motion === "stepped" ? "on" : ""} onClick={() => onNest({ motion: "stepped" })}>Stepped</button>
          <button className={s.motion === "smooth" ? "on" : ""} onClick={() => onNest({ motion: "smooth" })}>Smooth</button>
        </div>
        <p className="hint">Stepped snaps the window smaller in beats, like the reference edit. Smooth glides.</p>
        <Slider label="Seconds per photo" value={s.perPhoto} min={0.6} max={4} step={0.1} fmt={(v) => `${v.toFixed(1)}s`} onChange={(perPhoto) => onNest({ perPhoto })} />
        {s.motion === "stepped" && (
          <Slider label="Steps per second" value={s.stepRate} min={2} max={15} step={1} fmt={(v) => `${v}`} onChange={(stepRate) => onNest({ stepRate })} />
        )}
        <Slider label="Window at the cut" value={s.insetStart} min={0.4} max={1} step={0.01} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(insetStart) => onNest({ insetStart })} />
        <Slider
          label={s.motion === "stepped" ? "Shrink per step" : "Shrink speed"} value={s.shrink} min={0.6} max={0.95} step={0.01}
          fmt={(v) => `×${v.toFixed(2)} → ${Math.round(smallest * 100)}%`} onChange={(shrink) => onNest({ shrink })}
        />
        <label className="toggle top-gap">
          <input type="checkbox" checked={s.shadow} onChange={(e) => onNest({ shadow: e.target.checked })} />
          <span />
          Window shadow
        </label>
      </section>

      <section>
        <label className="row-label">Overlay text</label>
        <label className="toggle">
          <input type="checkbox" checked={s.textOn} onChange={(e) => onNest({ textOn: e.target.checked })} />
          <span />
          Show across the whole video
        </label>
        {s.textOn && (
          <div className="two-col top-gap nest-text">
            <input type="text" maxLength={24} value={s.left} placeholder="e.g. my story" onChange={(e) => onNest({ left: e.target.value })} />
            <input type="text" maxLength={24} value={s.right} placeholder="e.g. in pictures" onChange={(e) => onNest({ right: e.target.value })} />
          </div>
        )}
        {s.textOn && (
          <p className="note top-gap">
            {selected
              ? <>To move it for this photo only, pick <b>Text</b> above. Tap <b>done</b> to move it for the whole video.</>
              : <><b>Drag the text on the preview</b> to move it for the whole video. Pick a photo to give it its own spot.</>}
            {s.textPos && !selected && <>{" "}<button className="link" onClick={() => onNest({ textPos: undefined })}>↺ Back to the middle</button></>}
          </p>
        )}
      </section>

      <section>
        <label className="row-label">Vibe</label>
        <div className="vibes">
          {(Object.keys(VIBES) as VibeId[]).map((v) => (
            <button key={v} className={`vibe vibe-${v} ${project.vibe === v ? "on" : ""}`} onClick={() => onProject({ vibe: v })}>
              <i />
              {VIBES[v].label}
            </button>
          ))}
        </div>
        <label className="toggle top-gap">
          <input type="checkbox" checked={project.grain} onChange={(e) => onProject({ grain: e.target.checked })} />
          <span />
          Film grain
        </label>
      </section>
    </aside>
  );
}
