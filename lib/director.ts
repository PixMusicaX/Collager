import { uid } from "./media";
import {
  MAX_PER_SCENE,
  VIDEO_REEL_CAP,
  type ReelStructure,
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
  2: ["stack", "tilt-pair", "filmstrip", "scatter"],
  3: ["trio", "filmstrip", "scatter"],
  4: ["grid", "filmstrip", "scatter"],
  5: ["mosaic", "grid", "scatter"],
  // Bigger scenes: only Grid and Polaroid pile scale this far.
  6: ["grid", "scatter"],
  7: ["grid", "scatter"],
  8: ["grid", "scatter"],
  9: ["grid", "scatter"],
};

/** Photo counts each layout can show. */
export const LAYOUT_COUNTS = Object.entries(LAYOUTS_BY_COUNT).reduce(
  (acc, [n, layouts]) => {
    for (const l of layouts) (acc[l] ??= []).push(Number(n));
    return acc;
  },
  {} as Record<LayoutId, number[]>,
);

export const ALL_LAYOUTS: LayoutId[] = ["hero", "framed", "stack", "tilt-pair", "trio", "filmstrip", "grid", "scatter", "mosaic"];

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

function pickLayout(count: number, r: () => number, avoid?: LayoutId, prefer?: LayoutId | "auto"): LayoutId {
  const opts = LAYOUTS_BY_COUNT[Math.min(MAX_PER_SCENE, Math.max(1, count))];
  if (prefer && prefer !== "auto" && opts.includes(prefer)) return prefer;
  const pool = opts.length > 1 && avoid ? opts.filter((o) => o !== avoid) : opts;
  return pool[Math.floor(r() * pool.length)];
}

export function validLayout(scene: CollageScene, r = Math.random): LayoutId {
  const opts = LAYOUTS_BY_COUNT[Math.min(MAX_PER_SCENE, Math.max(1, scene.mediaIds.length))] ?? ["hero"];
  return opts.includes(scene.layout) ? scene.layout : opts[Math.floor(r() * opts.length)];
}

export const AUTO_STRUCTURE: ReelStructure = { perScene: 0, layout: "auto" };

/**
 * The "director": groups media into collage scenes. Left on Auto it edits with
 * rhythm (single-photo opener, varied group sizes, no repeated layout twice in
 * a row, videos on their own). A fixed photo count and/or layout preset
 * overrides that; a fixed count also lets clips share a scene.
 */
export function directScenes(
  ids: string[],
  media: Record<string, MediaItem>,
  seed: number,
  structure: ReelStructure = AUTO_STRUCTURE,
): CollageScene[] {
  const r = rng(seed);
  const scenes: CollageScene[] = [];
  const { perScene, layout: preset } = structure;
  const presetCounts = preset !== "auto" ? LAYOUT_COUNTS[preset] : null;
  const fullAuto = !perScene && !presetCounts;
  // Full Auto stays at 1–5 for rhythm; 6–9 only come in when a preset allows them.
  const weights: [number, number][] = [[1, 2], [2, 3], [3, 3], [4, 2], [5, 1.2], [6, 1], [7, 0.7], [8, 0.7], [9, 1]].filter(
    ([n]) => (fullAuto ? n <= 5 : true) && (!presetCounts || presetCounts.includes(n)),
  ) as [number, number][];
  let buf: string[] = [];
  let lastSize = 0;
  let lastLayout: LayoutId | undefined;

  const push = (group: string[]) => {
    const layout = pickLayout(group.length, r, lastLayout, preset);
    scenes.push({ id: uid("s"), kind: "collage", mediaIds: group, layout, seed: Math.floor(r() * 1e9) });
    lastSize = group.length;
    lastLayout = layout;
  };

  const nextSize = (left: number) => {
    if (perScene) return Math.min(perScene, left);
    if (fullAuto && scenes.length === 0) return 1;
    const pool = weights.filter(([s]) => s <= left && (s !== lastSize || weights.length === 1));
    if (!pool.length) return Math.min(left, MAX_PER_SCENE);
    const total = pool.reduce((a, [, w]) => a + w, 0);
    let x = r() * total;
    for (const [s, w] of pool) if ((x -= w) <= 0) return s;
    return pool[0][0];
  };

  const flush = () => {
    while (buf.length) {
      let size = nextSize(buf.length);
      // On Auto, avoid stranding one lonely photo at the end of a run.
      if (!perScene && buf.length - size === 1 && size > 1 && size < MAX_PER_SCENE) {
        if (!presetCounts || presetCounts.includes(size + 1)) size += 1;
      }
      push(buf.splice(0, size));
    }
  };

  for (const id of ids) {
    const m = media[id];
    if (!m) continue;
    if (m.kind === "video" && !perScene) {
      flush();
      push([id]);
    } else buf.push(id);
  }
  flush();
  return scenes;
}

/** Puts collage media back into one flat order (what the library shows). */
export function orderOf(scenes: Scene[]) {
  return scenes.flatMap((s) => (s.kind === "collage" ? s.mediaIds : []));
}

/**
 * Pours a new media order through the existing scenes, keeping every scene's
 * size, layout and caption: reordering the library never undoes your edits.
 */
export function reflow(scenes: Scene[], order: string[]): Scene[] {
  let k = 0;
  return scenes.map((s) => (s.kind === "collage" ? { ...s, mediaIds: s.mediaIds.map(() => order[k++]) } : s));
}

/** Rebuilds collage scenes while keeping text cards at roughly the same place. */
export function remix(project: Project, seed: number): Scene[] {
  const fresh: Scene[] = directScenes(project.order, project.media, seed, project.structure);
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
