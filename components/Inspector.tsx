"use client";

import { useState } from "react";

import { ALL_LAYOUTS, LAYOUT_COUNTS, LAYOUT_LABELS, LAYOUTS_BY_COUNT, PACES, TEXT_PLACEHOLDER, defaultText } from "@/lib/director";
import { VIBES } from "@/lib/render";
import { STILL_STYLES, stillItems, stillPalette } from "@/lib/still";
import { TEXT_STYLES, hex } from "@/lib/text";
import {
  VIDEO_REEL_CAP,
  type CardBackground,
  type CollageScene,
  type MediaItem,
  type PaceId,
  type Project,
  type RGB,
  type Scene,
  type StillBackdrop,
  type StillSettings,
  STILL_VIDEO_CAP,
  MAX_PER_SCENE,
  type LayoutId,
  type ReelStructure,
  type TextScene,
  type TextSpec,
  type Timeline,
  type VibeId,
} from "@/lib/types";

interface Props {
  project: Project;
  timeline: Timeline;
  scene: Scene | null;
  onScene: (id: string, patch: Partial<CollageScene> | Partial<TextScene>) => void;
  onMedia: (id: string, patch: Partial<MediaItem>) => void;
  onMove: (id: string, dir: -1 | 1) => void;
  onDelete: (id: string) => void;
  onDeselect: () => void;
  onProject: (patch: Partial<Pick<Project, "vibe" | "pace" | "grain">>) => void;
  onRemix: () => void;
  onSceneMedia: (sceneId: string, mediaId: string, action: "earlier" | "later" | "prev-scene" | "next-scene") => void;
  onSplit: (sceneId: string) => void;
  onMerge: (sceneId: string) => void;
  onSceneCount: (sceneId: string, count: number) => void;
  onStructure: (patch: Partial<ReelStructure>) => void;
}

const countRange = (l: LayoutId) => {
  const c = LAYOUT_COUNTS[l];
  return c.length === 1 ? `${c[0]}` : `${c[0]}–${c[c.length - 1]}`;
};

/** Pick a photo in the scene, then reorder it or send it to a neighbouring scene. */
function ScenePhotos({ scene, project, canMerge, available, onSceneMedia, onSplit, onMerge, onSceneCount }: {
  scene: CollageScene;
  project: Project;
  canMerge: boolean;
  /** Photos in the scenes after this one, which a bigger count can pull in. */
  available: number;
  onSceneMedia: Props["onSceneMedia"];
  onSplit: Props["onSplit"];
  onMerge: Props["onMerge"];
  onSceneCount: Props["onSceneCount"];
}) {
  const [picked, setPicked] = useState<string | null>(scene.mediaIds[0] ?? null);
  const active = picked && scene.mediaIds.includes(picked) ? picked : scene.mediaIds[0];
  const idx = scene.mediaIds.indexOf(active);
  const act = (a: Parameters<Props["onSceneMedia"]>[2]) => onSceneMedia(scene.id, active, a);
  return (
    <section>
      <label className="row-label">Photos in this scene <span>{scene.mediaIds.length} of max {MAX_PER_SCENE}</span></label>
      <div className="seg wide many count-picker" role="radiogroup" aria-label="Number of photos in this scene">
        {Array.from({ length: MAX_PER_SCENE }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            role="radio"
            aria-checked={scene.mediaIds.length === n}
            className={scene.mediaIds.length === n ? "on" : ""}
            disabled={n > scene.mediaIds.length + available}
            title={n > scene.mediaIds.length ? `Pull ${n - scene.mediaIds.length} from the next scenes` : n < scene.mediaIds.length ? `Pass ${scene.mediaIds.length - n} on to the next scene` : undefined}
            onClick={() => onSceneCount(scene.id, n)}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="scene-photos">
        {scene.mediaIds.map((id, i) => {
          const m = project.media[id];
          if (!m) return null;
          return (
            <button key={id} className={`sp-thumb ${id === active ? "on" : ""}`} onClick={() => setPicked(id)} aria-label={`Select photo ${i + 1}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={m.thumbUrl} alt="" />
              <span>{i + 1}</span>
              {m.kind === "video" && <em>▶</em>}
            </button>
          );
        })}
      </div>
      <div className="sp-actions">
        <button onClick={() => act("earlier")} disabled={idx <= 0}>‹ Earlier</button>
        <button onClick={() => act("later")} disabled={idx < 0 || idx >= scene.mediaIds.length - 1}>Later ›</button>
        <button onClick={() => act("prev-scene")}>⇤ Previous scene</button>
        <button onClick={() => act("next-scene")}>Next scene ⇥</button>
      </div>
      <div className="sp-actions two">
        <button onClick={() => onSplit(scene.id)} disabled={scene.mediaIds.length < 2}>Split in two</button>
        <button onClick={() => onMerge(scene.id)} disabled={!canMerge}>Merge with next</button>
      </div>
      <p className="hint">Order here is the order photos land in the layout. Moving one out creates a new scene if the next one is full.</p>
    </section>
  );
}

function nearbyColors(project: Project, timeline: Timeline, scene: Scene): RGB[] {
  const idx = timeline.items.findIndex((i) => i.scene.id === scene.id);
  const out: RGB[] = [];
  for (const d of [0, -1, 1, -2, 2]) {
    const s = timeline.items[idx + d]?.scene;
    if (s?.kind === "collage") for (const id of s.mediaIds) out.push(...(project.media[id]?.palette.slice(0, 2) ?? []));
  }
  return out.slice(0, 6);
}

function TextEditor({ spec, onChange, colors, placeholder }: { spec: TextSpec; onChange: (t: TextSpec) => void; colors: RGB[]; placeholder: string }) {
  const set = (p: Partial<TextSpec>) => onChange({ ...spec, ...p });
  const swatches = [...new Set([...colors.map(hex), "#ffffff", "#111114", "#ffd23f", "#ff5c8a", "#7cf2c9"])].slice(0, 10);
  return (
    <div className="text-editor">
      <textarea
        value={spec.text}
        placeholder={placeholder}
        rows={3}
        maxLength={160}
        autoFocus={spec.text === TEXT_PLACEHOLDER || spec.text === ""}
        onFocus={(e) => spec.text === TEXT_PLACEHOLDER && e.target.select()}
        onChange={(e) => set({ text: e.target.value })}
      />
      <div className="styles">
        {TEXT_STYLES.map((s) => (
          <button key={s.id} className={`style-chip style-${s.id} ${spec.style === s.id ? "on" : ""}`} title={s.hint} onClick={() => set({ style: s.id })}>
            {s.label}
          </button>
        ))}
      </div>
      <label className="row-label">Color</label>
      <div className="swatches">
        <button className={`swatch auto ${spec.color === null ? "on" : ""}`} onClick={() => set({ color: null })} title="Auto — matched to your photos">
          Auto
        </button>
        {swatches.map((c) => (
          <button key={c} className={`swatch ${spec.color === c ? "on" : ""}`} style={{ background: c }} onClick={() => set({ color: c })} aria-label={c} />
        ))}
        <label className="swatch custom" title="Pick any color">
          <input type="color" value={spec.color ?? "#ffffff"} onChange={(e) => set({ color: e.target.value })} />+
        </label>
      </div>
      <div className="two-col">
        <div>
          <label className="row-label">Size</label>
          <input type="range" min={0.6} max={1.6} step={0.05} value={spec.size} onChange={(e) => set({ size: parseFloat(e.target.value) })} />
        </div>
        <div>
          <label className="row-label">Align</label>
          <div className="seg">
            {(["left", "center", "right"] as const).map((a) => (
              <button key={a} className={spec.align === a ? "on" : ""} onClick={() => set({ align: a })} aria-label={`Align ${a}`}>
                <svg viewBox="0 0 20 20" width="14" height="14" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <line x1="3" y1="5" x2="17" y2="5" />
                  <line x1={a === "right" ? 7 : a === "center" ? 5 : 3} y1="10" x2={a === "left" ? 13 : a === "center" ? 15 : 17} y2="10" />
                  <line x1="3" y1="15" x2="17" y2="15" />
                </svg>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function DurationControl({ value, natural, onChange }: { value?: number; natural: number; onChange: (v?: number) => void }) {
  return (
    <div className="duration">
      <label className="row-label">
        Duration <span>{value ? `${value.toFixed(1)}s` : `Auto · ${natural.toFixed(1)}s`}</span>
      </label>
      <div className="dur-row">
        <input type="range" min={0.8} max={8} step={0.1} value={value ?? natural} onChange={(e) => onChange(parseFloat(e.target.value))} />
        {value !== undefined && <button className="link" onClick={() => onChange(undefined)}>Auto</button>}
      </div>
    </div>
  );
}

export function Inspector(props: Props) {
  const { project, timeline, scene, onScene, onMedia, onMove, onDelete, onDeselect, onProject, onRemix, onSceneMedia, onSplit, onMerge, onStructure } = props;

  if (!scene) {
    const hasVideo = Object.values(project.media).some((m) => m.kind === "video");
    return (
      <aside className="panel inspector">
        <div className="panel-head"><h2>Reel</h2></div>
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
        </section>
        <section>
          <label className="row-label">Pace</label>
          <div className="seg wide">
            {(Object.keys(PACES) as PaceId[]).map((p) => (
              <button key={p} className={project.pace === p ? "on" : ""} onClick={() => onProject({ pace: p })}>{PACES[p].label}</button>
            ))}
          </div>
        </section>
        <section>
          <label className="row-label">Photos per scene</label>
          <div className="seg wide many">
            {Array.from({ length: MAX_PER_SCENE + 1 }, (_, n) => n).map((n) => {
              const preset = project.structure.layout;
              const ok = n === 0 || preset === "auto" || LAYOUT_COUNTS[preset].includes(n);
              return (
                <button key={n} className={project.structure.perScene === n ? "on" : ""} disabled={!ok || !project.order.length} onClick={() => onStructure({ perScene: n })}>
                  {n === 0 ? "Auto" : n}
                </button>
              );
            })}
          </div>
          <label className="row-label top-gap">Layout preset <span>{project.structure.layout === "auto" ? "mixed" : LAYOUT_LABELS[project.structure.layout]}</span></label>
          <div className="layouts presets">
            <button className={`layout-chip ${project.structure.layout === "auto" ? "on" : ""}`} disabled={!project.order.length} onClick={() => onStructure({ layout: "auto" })}>
              <span className="lyt lyt-auto"><i /><i /><i /><i /><i /></span>
              Auto mix
            </button>
            {ALL_LAYOUTS.map((l) => {
              const n = project.structure.perScene;
              const ok = !n || LAYOUT_COUNTS[l].includes(n);
              return (
                <button key={l} className={`layout-chip ${project.structure.layout === l ? "on" : ""}`} disabled={!ok || !project.order.length} onClick={() => onStructure({ layout: l })}>
                  <span className={`lyt lyt-${l}`}><i /><i /><i /><i /><i /></span>
                  {LAYOUT_LABELS[l]}
                  <small>{countRange(l)} photos</small>
                </button>
              );
            })}
          </div>
          <p className="hint">Changing these re-groups the reel (text cards stay put). Tap any scene in the timeline to fine-tune its photos.</p>
        </section>
        <section>
          <label className="toggle">
            <input type="checkbox" checked={project.grain} onChange={(e) => onProject({ grain: e.target.checked })} />
            <span />
            Film grain
          </label>
        </section>
        <section>
          <button className="remix" onClick={onRemix} disabled={!project.order.length}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 3h5v5" /><path d="M4 20L21 3" /><path d="M21 16v5h-5" /><path d="M15 15l6 6" /><path d="M4 4l5 5" /></svg>
            Remix the edit
          </button>
          <p className="hint">Re-groups your photos into fresh collages and rhythms. Text cards stay put.</p>
        </section>
        <section className="facts">
          <div><b>{timeline.total.toFixed(1)}s</b><span>length</span></div>
          <div><b>{timeline.items.length}</b><span>scenes</span></div>
          <div><b>1080×1920</b><span>silent MP4</span></div>
        </section>
        {hasVideo && (
          <p className={`note ${timeline.capped ? "warn" : ""}`}>
            Reels with video are capped at {VIDEO_REEL_CAP}s{timeline.capped ? " — scenes were tightened to fit." : "."}
          </p>
        )}
        <p className="hint">Tip: click a scene in the timeline to edit its layout or add a caption. The <b>Aa</b> buttons drop text cards between scenes.</p>
      </aside>
    );
  }

  const it = timeline.items.find((i) => i.scene.id === scene.id);
  const natural = it ? it.duration : 2;
  const colors = nearbyColors(project, timeline, scene);
  const header = (
    <div className="panel-head">
      <button className="back" onClick={onDeselect} aria-label="Back to reel settings">‹</button>
      <h2>{scene.kind === "collage" ? `Scene ${(it?.index ?? 0) + 1}` : "Text card"}</h2>
      <div className="head-actions">
        <button onClick={() => onMove(scene.id, -1)} aria-label="Move earlier">←</button>
        <button onClick={() => onMove(scene.id, 1)} aria-label="Move later">→</button>
        <button className="danger" onClick={() => onDelete(scene.id)} aria-label="Delete scene">Delete</button>
      </div>
    </div>
  );

  if (scene.kind === "text") {
    return (
      <aside className="panel inspector">
        {header}
        <section>
          <TextEditor spec={scene.text} colors={colors} placeholder="Say something…" onChange={(text) => onScene(scene.id, { text })} />
        </section>
        <section>
          <label className="row-label">Background</label>
          <div className="seg wide">
            {(["palette", "blur", "solid"] as CardBackground[]).map((b) => (
              <button key={b} className={scene.background === b ? "on" : ""} onClick={() => onScene(scene.id, { background: b })}>
                {b === "palette" ? "Photo colors" : b === "blur" ? "Dreamy blur" : "Solid"}
              </button>
            ))}
          </div>
          {scene.background === "solid" && (
            <div className="swatches top-gap">
              {[...colors.map(hex), "#111114", "#f4efe6", "#1d2b53", "#7a1f3d"].slice(0, 8).map((c) => (
                <button key={c} className={`swatch ${scene.solid === c ? "on" : ""}`} style={{ background: c }} onClick={() => onScene(scene.id, { solid: c })} aria-label={c} />
              ))}
              <label className="swatch custom"><input type="color" value={scene.solid} onChange={(e) => onScene(scene.id, { solid: e.target.value })} />+</label>
            </div>
          )}
        </section>
        <section>
          <DurationControl value={scene.duration} natural={natural} onChange={(duration) => onScene(scene.id, { duration })} />
        </section>
      </aside>
    );
  }

  const options = LAYOUTS_BY_COUNT[Math.min(MAX_PER_SCENE, scene.mediaIds.length)] ?? ["hero"];
  const videos = scene.mediaIds.map((id) => project.media[id]).filter((m) => m?.kind === "video");
  const nextCollage = timeline.items.slice((it?.index ?? 0) + 1).find((i) => i.scene.kind === "collage")?.scene as CollageScene | undefined;
  const canMerge = !!nextCollage && nextCollage.mediaIds.length + scene.mediaIds.length <= MAX_PER_SCENE;
  return (
    <aside className="panel inspector">
      {header}
      <ScenePhotos
        key={scene.id}
        scene={scene}
        project={project}
        canMerge={canMerge}
        available={timeline.items.slice((it?.index ?? 0) + 1).reduce((a, i) => a + (i.scene.kind === "collage" ? i.scene.mediaIds.length : 0), 0)}
        onSceneMedia={onSceneMedia}
        onSplit={onSplit}
        onMerge={onMerge}
        onSceneCount={props.onSceneCount}
      />
      <section>
        <label className="row-label">Layout <span>for {scene.mediaIds.length} photo{scene.mediaIds.length > 1 ? "s" : ""}</span></label>
        <div className="layouts">
          {options.map((l) => (
            <button key={l} className={`layout-chip ${scene.layout === l ? "on" : ""}`} onClick={() => onScene(scene.id, { layout: l })}>
              <span className={`lyt lyt-${l}`}><i /><i /><i /><i /><i /></span>
              {LAYOUT_LABELS[l]}
            </button>
          ))}
        </div>
        <button className="link" onClick={() => onScene(scene.id, { seed: Math.floor(Math.random() * 1e9) })}>↻ Reshuffle angles & motion</button>
      </section>
      {videos.map((m) => (
        <section key={m.id}>
          <label className="row-label">
            Clip starts at <span>{(m.trimStart ?? 0).toFixed(1)}s of {m.duration?.toFixed(1)}s</span>
          </label>
          <input
            type="range"
            min={0}
            max={Math.max(0, (m.duration ?? 0) - 0.5)}
            step={0.1}
            value={m.trimStart ?? 0}
            onChange={(e) => onMedia(m.id, { trimStart: parseFloat(e.target.value) })}
          />
        </section>
      ))}
      <section>
        <label className="row-label">Caption</label>
        {scene.caption ? (
          <>
            <TextEditor spec={scene.caption} colors={colors} placeholder="Write on this scene…" onChange={(caption) => onScene(scene.id, { caption })} />
            <button className="link danger" onClick={() => onScene(scene.id, { caption: undefined })}>Remove caption</button>
          </>
        ) : (
          <button className="ghost" onClick={() => onScene(scene.id, { caption: defaultText({ text: "", style: "classic", y: 0.78 }) })}>+ Add text on this scene</button>
        )}
      </section>
      <section>
        <DurationControl value={scene.duration} natural={natural} onChange={(duration) => onScene(scene.id, { duration })} />
      </section>
    </aside>
  );
}

interface StillProps {
  project: Project;
  duration: number;
  onStill: (patch: Partial<StillSettings>) => void;
  onMedia: (id: string, patch: Partial<MediaItem>) => void;
  onProject: (patch: Partial<Pick<Project, "vibe" | "grain">>) => void;
}

export function StillInspector({ project, duration, onStill, onMedia, onProject }: StillProps) {
  const s = project.still;
  const items = stillItems(project);
  const videos = items.filter((m) => m.kind === "video");
  const colors = items.length ? stillPalette(items) : [];
  return (
    <aside className="panel inspector">
      <div className="panel-head"><h2>Still</h2></div>
      <section>
        <label className="row-label">Style <span>{items.length} in one frame</span></label>
        <div className="layouts">
          {STILL_STYLES.map((st) => (
            <button key={st.id} title={st.hint} className={`layout-chip ${s.style === st.id ? "on" : ""}`} onClick={() => onStill({ style: st.id })}>
              <span className={`sico sico-${st.id}`}>{Array.from({ length: 6 }, (_, i) => <i key={i} />)}</span>
              {st.label}
            </button>
          ))}
        </div>
        <button className="link" onClick={() => onStill({ seed: Math.floor(Math.random() * 1e9) })}>↻ Reshuffle the arrangement</button>
      </section>
      <section>
        <label className="row-label">Backdrop</label>
        <div className="seg wide">
          {(["palette", "paper", "solid"] as StillBackdrop[]).map((b) => (
            <button key={b} className={s.backdrop === b ? "on" : ""} onClick={() => onStill({ backdrop: b })}>
              {b === "palette" ? "Photo colors" : b === "paper" ? "Paper" : "Solid"}
            </button>
          ))}
        </div>
        {s.backdrop === "solid" && (
          <div className="swatches top-gap">
            {[...colors.map(hex), "#111114", "#f4efe6", "#1d2b53", "#7a1f3d"].slice(0, 8).map((c) => (
              <button key={c} className={`swatch ${s.solid === c ? "on" : ""}`} style={{ background: c }} onClick={() => onStill({ solid: c })} aria-label={c} />
            ))}
            <label className="swatch custom"><input type="color" value={s.solid} onChange={(e) => onStill({ solid: e.target.value })} />+</label>
          </div>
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
      <section>
        <label className="row-label">Title</label>
        {s.caption ? (
          <>
            <TextEditor spec={s.caption} colors={colors} placeholder="Name this moment…" onChange={(caption) => onStill({ caption })} />
            <button className="link danger" onClick={() => onStill({ caption: undefined })}>Remove title</button>
          </>
        ) : (
          <button className="ghost" onClick={() => onStill({ caption: defaultText({ text: "", style: "strong", y: 0.08, size: 0.75 }) })}>+ Add a title</button>
        )}
      </section>
      {videos.length > 0 ? (
        <section>
          <p className="note">
            {videos.length === 1 ? "Your clip plays" : `Your ${videos.length} clips play`} right in {videos.length === 1 ? "its" : "their"} spot,
            so this exports as a {duration.toFixed(1)}s silent MP4 (max {STILL_VIDEO_CAP}s). Shorter clips loop.
          </p>
          {videos.map((m) => (
            <div key={m.id} className="top-gap">
              <label className="row-label">{m.name} starts at <span>{(m.trimStart ?? 0).toFixed(1)}s</span></label>
              <input type="range" min={0} max={Math.max(0, (m.duration ?? 0) - 0.5)} step={0.1} value={m.trimStart ?? 0} onChange={(e) => onMedia(m.id, { trimStart: parseFloat(e.target.value) })} />
            </div>
          ))}
        </section>
      ) : (
        <p className="hint">All photos land in one 1080×1920 image. Add a clip and it plays inside the collage. Drag in the library to change the order.</p>
      )}
    </aside>
  );
}
