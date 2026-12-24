import { uid } from "./media";
import {
  VIDEO_REEL_CAP,
  type CollageScene,
  type LayoutId,
  type MediaItem,
  type PaceId,
  type Project,
  type Scene,
  type TextScene,
  type TextSpec,
  type Timeline,
} from "./types";

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export const LAYOUTS_BY_COUNT: Record<number, LayoutId[]> = {
  1: ["hero", "framed"],
  2: ["stack", "tilt-pair"],
  3: ["trio", "filmstrip", "scatter"],
  4: ["grid", "scatter"],
  5: ["mosaic", "scatter"],
};

export const LAYOUT_LABELS: Record<LayoutId, string> = {
  hero: "Full bleed",
  framed: "Framed",
  stack: "Stack",
  "tilt-pair": "Tilt pair",
  trio: "Trio",
  filmstrip: "Film strip",
  grid: "Grid",
  scatter: "Polaroid pile",
  mosaic: "Mosaic",
};

export const PACES: Record<PaceId, { label: string; base: number; perExtra: number; card: number }> = {
  chill: { label: "Chill", base: 3.2, perExtra: 0.45, card: 2.8 },
  groove: { label: "Groove", base: 2.3, perExtra: 0.35, card: 2.2 },
  snap: { label: "Snap", base: 1.5, perExtra: 0.2, card: 1.7 },
};

function pickLayout(count: number, r: () => number, avoid?: LayoutId): LayoutId {
  const opts = LAYOUTS_BY_COUNT[count];
  const pool = opts.length > 1 && avoid ? opts.filter((o) => o !== avoid) : opts;
  return pool[Math.floor(r() * pool.length)];
}

export function validLayout(scene: CollageScene, r = Math.random): LayoutId {
  const opts = LAYOUTS_BY_COUNT[Math.min(5, scene.mediaIds.length)] ?? ["hero"];
  return opts.includes(scene.layout) ? scene.layout : opts[Math.floor(r() * opts.length)];
}

/**
 * The "director": groups media into collage scenes with a rhythm that feels
 * edited — a strong single-image opener, then varying group sizes so the
 * reel never settles into a repetitive grid. Videos always get their own stage.
 */
export function directScenes(ids: string[], media: Record<string, MediaItem>, seed: number): CollageScene[] {
  const r = rng(seed);
  const scenes: CollageScene[] = [];
  const weights: [number, number][] = [[1, 2], [2, 3], [3, 3], [4, 2], [5, 1.2]];
  let buf: string[] = [];
  let lastSize = 0;
  let lastLayout: LayoutId | undefined;

  const flushPhotos = () => {
    while (buf.length) {
      let size: number;
      if (scenes.length === 0) size = 1;
      else {
        const pool = weights.filter(([s]) => s <= buf.length && s !== lastSize);
        const fallback = pool.length ? pool : [[Math.min(buf.length, 5), 1] as [number, number]];
        const total = fallback.reduce((a, [, w]) => a + w, 0);
        let x = r() * total;
        size = fallback[0][0];
        for (const [s, w] of fallback) { if ((x -= w) <= 0) { size = s; break; } }
      }
      // Avoid leaving a lonely single photo at the very end of a run.
      if (buf.length - size === 1 && size < 5 && size > 1) size += 1;
      const group = buf.splice(0, size);
      const layout = pickLayout(group.length, r, lastLayout);
      scenes.push({ id: uid("s"), kind: "collage", mediaIds: group, layout, seed: Math.floor(r() * 1e9) });
      lastSize = group.length;
      lastLayout = layout;
    }
  };

  for (const id of ids) {
    const m = media[id];
    if (!m) continue;
    if (m.kind === "video") {
      flushPhotos();
      const layout = pickLayout(1, r, lastLayout);
      scenes.push({ id: uid("s"), kind: "collage", mediaIds: [id], layout, seed: Math.floor(r() * 1e9) });
      lastSize = 1;
      lastLayout = layout;
    } else buf.push(id);
  }
  flushPhotos();
  return scenes;
}

/** Rebuilds collage scenes while keeping text cards at roughly the same place. */
export function remix(project: Project, seed: number): Scene[] {
  const fresh: Scene[] = directScenes(project.order, project.media, seed);
  const oldCollages = project.scenes.filter((s) => s.kind === "collage") as CollageScene[];
  // Carry captions over by position.
  fresh.forEach((s, i) => {
    const old = oldCollages[i];
    if (old?.caption && s.kind === "collage") s.caption = old.caption;
  });
  project.scenes.forEach((s, i) => {
    if (s.kind === "text") fresh.splice(Math.min(i, fresh.length), 0, s);
  });
  return fresh;
}

export function defaultText(partial: Partial<TextSpec> = {}): TextSpec {
  return { text: "", style: "editorial", color: null, x: 0.5, y: 0.5, size: 1, align: "center", ...partial };
}

export const TEXT_PLACEHOLDER = "Tap to write something";

export function newTextScene(text = TEXT_PLACEHOLDER): TextScene {
  return {
    id: uid("t"),
    kind: "text",
    text: defaultText({ text, style: "editorial" }),
    background: "palette",
    solid: "#111114",
    seed: Math.floor(Math.random() * 1e9),
  };
}

export function sceneHasVideo(scene: Scene, media: Record<string, MediaItem>) {
  return scene.kind === "collage" && scene.mediaIds.some((id) => media[id]?.kind === "video");
}

export function naturalDuration(scene: Scene, project: Project) {
  const pace = PACES[project.pace];
  if (scene.duration) return scene.duration;
  if (scene.kind === "text") {
    const chars = scene.text.text.length;
    return pace.card + Math.min(1.6, chars * 0.025);
  }
  const n = scene.mediaIds.length;
  let d = pace.base + pace.perExtra * (n - 1);
  if (n === 1) {
    const m = project.media[scene.mediaIds[0]];
    if (m?.kind === "video" && m.duration) {
      d = Math.max(d, Math.min(8, m.duration - (m.trimStart ?? 0)));
    }
  }
  return d;
}

export function buildTimeline(project: Project): Timeline {
  const raw = project.scenes.map((s) => naturalDuration(s, project));
  const sum = raw.reduce((a, b) => a + b, 0);
  const hasVideo = project.scenes.some((s) => sceneHasVideo(s, project.media));
  const capped = hasVideo && sum > VIDEO_REEL_CAP;
  const k = capped ? VIDEO_REEL_CAP / sum : 1;
  let t = 0;
  const items = project.scenes.map((scene, index) => {
    const duration = raw[index] * k;
    const item = { scene, start: t, duration, index };
    t += duration;
    return item;
  });
  return { items, total: t, capped };
}

export function sceneAt(tl: Timeline, t: number) {
  if (!tl.items.length) return null;
  for (const it of tl.items) if (t < it.start + it.duration) return it;
  return tl.items[tl.items.length - 1];
}
