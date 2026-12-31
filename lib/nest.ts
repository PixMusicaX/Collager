import { VIBES, drawFinish } from "./render";
import type { FontSet } from "./text";
import type { MediaItem, NestAspect, NestSettings, Project } from "./types";

/*
 * Nest: a recursive zoom-out. Photo i fills the frame and holds the whole
 * previous frame (which holds the one before, and so on) as a window.
 *
 * Motion measured frame by frame from the reference edit: at the cut the
 * previous frame shows at 80%; then, every 1/6 s, it snaps to 0.8x its size
 * and one step closer to its spot. It never settles: it keeps shrinking until
 * the next cut. The photo behind it does not move.
 */

export const NEST_SIZES: Record<NestAspect, { w: number; h: number; label: string }> = {
  portrait: { w: 1080, h: 1920, label: "Portrait 9:16" },
  square: { w: 1080, h: 1080, label: "Square 1:1" },
  landscape: { w: 1920, h: 1080, label: "Landscape 16:9" },
};

export const DEFAULT_NEST: NestSettings = {
  aspect: "portrait",
  perPhoto: 1.4,
  stepRate: 6,
  insetStart: 0.8,
  shrink: 0.8,
  motion: "stepped",
  seed: 2026,
  shadow: false,
  textOn: true,
  left: "my story",
  right: "in pictures",
  headlineColor: "#f4b51f",
  photos: {},
};

export const nestItems = (project: Project) => project.order.map((id) => project.media[id]).filter(Boolean);

export function nestDuration(project: Project) {
  return nestItems(project).length * project.nest.perPhoto;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

function rand(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Where photo i's window ends up (its center, as a fraction of the frame):
 * the spot you placed, or a seeded one. The reference drifts about a fifth of
 * the frame from the middle, in a different direction each time.
 */
export function nestTarget(s: NestSettings, id: string, i: number) {
  const placed = s.photos[id]?.target;
  if (placed) return placed;
  const r = rand(s.seed * 7919 + i * 104729);
  const ang = r() * Math.PI * 2, dist = 0.12 + r() * 0.12;
  return { x: clamp01(0.5 + Math.cos(ang) * dist), y: clamp01(0.5 + Math.sin(ang) * dist * 1.2) };
}

/** Steps in one photo's turn, and the last one shown before the next cut. */
function steps(s: NestSettings) {
  const n = Math.max(1, s.perPhoto * s.stepRate);
  return { n, last: Math.max(0, Math.ceil(n - 1e-6) - 1) };
}

/** The window's step at progress u (0..1) through the photo's turn; fractional when smooth. */
function stepAt(s: NestSettings, u: number) {
  const { n, last } = steps(s);
  if (u >= 1) return s.motion === "smooth" ? n : last;
  const k = u * n;
  // The epsilon keeps a step that lands exactly on a frame from slipping a frame late.
  return s.motion === "smooth" ? k : Math.min(last, Math.floor(k + 1e-6));
}

function insetRect(s: NestSettings, id: string, i: number, k: number, W: number, H: number) {
  const scale = s.insetStart * Math.pow(s.shrink, k);
  const a = nestTarget(s, id, i);
  // The center walks a straight line from the middle to the spot, reaching it at the last step.
  const f = clamp01(k / Math.max(1, steps(s).last));
  const cx = 0.5 + (a.x - 0.5) * f, cy = 0.5 + (a.y - 0.5) * f;
  const w = W * scale, h = H * scale;
  return { x: W * cx - w / 2, y: H * cy - h / 2, w, h, scale };
}

/** The clip time a video shows once it's nested: where its turn as lead ended. */
function heldTime(project: Project, m: MediaItem) {
  const end = Math.max(0, (m.duration ?? 0) - 0.05);
  return Math.max(0, Math.min(end, (m.trimStart ?? 0) + project.nest.perPhoto));
}

/*
 * A nested clip keeps the frame it ended on (it must not jump back to its
 * poster frame). The window right behind the lead reads it from the paused
 * video; deeper windows use a saved copy, since the element has moved on.
 */
const heldFrames = new Map<string, { key: string; canvas: HTMLCanvasElement }>();
const HELD_EDGE = 720;

function nestedSource(project: Project, m: MediaItem): CanvasImageSource {
  const v = m.video;
  if (m.kind !== "video" || !v) return m.bitmap;
  const at = heldTime(project, m);
  const key = `${at.toFixed(3)}`;
  const saved = heldFrames.get(m.id);
  if (v.readyState >= 2 && Math.abs(v.currentTime - at) < 0.04) {
    let c = saved?.canvas;
    if (!c) {
      c = document.createElement("canvas");
      const k = Math.min(1, HELD_EDGE / Math.max(m.width, m.height));
      c.width = Math.max(1, Math.round(m.width * k));
      c.height = Math.max(1, Math.round(m.height * k));
    }
    c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
    heldFrames.set(m.id, { key, canvas: c });
    return v;
  }
  if (saved && saved.key === key) return saved.canvas;
  // Still seeking: better the frame it's on than the poster.
  return v.readyState >= 2 ? v : m.bitmap;
}

/** How much of the photo hangs outside the frame, as a fraction of the frame, each way. */
export function nestOverflow(project: Project, m: MediaItem, W: number, H: number) {
  const z = Math.max(1, project.nest.photos[m.id]?.zoom ?? 1);
  const sc = Math.max(W / m.width, H / m.height) * z;
  return { x: (m.width * sc) / W - 1, y: (m.height * sc) / H - 1, sc };
}

function drawCover(ctx: CanvasRenderingContext2D, project: Project, m: MediaItem, live: boolean, W: number, H: number) {
  const src: CanvasImageSource = live ? (m.video && m.video.readyState >= 2 ? m.video : m.bitmap) : nestedSource(project, m);
  const { sc } = nestOverflow(project, m, W, H);
  const f = project.nest.photos[m.id]?.focus;
  const w = m.width * sc, h = m.height * sc;
  ctx.drawImage(src, (W - w) * (f?.x ?? 0.5), (H - h) * (f?.y ?? 0.5), w, h);
}

let headlineFont: string | null = null;
function headlineFamily(fonts: FontSet) {
  if (headlineFont === null && typeof document !== "undefined") {
    headlineFont = getComputedStyle(document.documentElement).getPropertyValue("--p5-archivo").trim();
  }
  return headlineFont || fonts.display;
}

function drawHeadline(ctx: CanvasRenderingContext2D, text: string, color: string, fonts: FontSet, W: number, H: number, pos?: { x: number; y: number }) {
  const t = text.trim().toUpperCase();
  if (!t) return;
  ctx.save();
  const family = headlineFamily(fonts);
  let size = 0.21 * Math.min(W, H);
  ctx.font = `${size}px ${family}`;
  const w = ctx.measureText(t).width;
  if (w > W * 0.86) size *= (W * 0.86) / w;
  ctx.font = `${size}px ${family}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = size * 0.08;
  ctx.shadowOffsetY = size * 0.035;
  ctx.fillStyle = color;
  ctx.fillText(t, W * (pos?.x ?? 0.5), H * (pos?.y ?? 0.07));
  ctx.restore();
}

/**
 * One level of the nest: photo i full-frame (its last step when nested),
 * with the previous level inside its window. `px` is this level's on-screen
 * width, so tiny levels stop recursing.
 */
function drawLevel(
  ctx: CanvasRenderingContext2D, project: Project, items: MediaItem[], i: number, u: number,
  px: number, live: boolean, fonts: FontSet, W: number, H: number,
) {
  const s = project.nest;
  const m = items[i];
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  drawCover(ctx, project, m, live, W, H);
  drawHeadline(ctx, s.photos[m.id]?.headline ?? "", s.headlineColor, fonts, W, H, s.photos[m.id]?.headlinePos);
  if (i === 0) return;
  const r = insetRect(s, m.id, i, stepAt(s, u), W, H);
  const childPx = px * r.scale;
  if (childPx < 4) return;
  ctx.save();
  if (s.shadow) {
    const k = px / W;
    ctx.shadowColor = "rgba(0,0,0,0.38)";
    ctx.shadowBlur = Math.max(2, 0.037 * Math.min(W, H) * k);
    ctx.shadowOffsetY = Math.max(1, 0.009 * Math.min(W, H) * k);
    ctx.fillStyle = "#000";
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.shadowColor = "transparent";
  }
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();
  ctx.translate(r.x, r.y);
  ctx.scale(r.scale, r.scale);
  drawLevel(ctx, project, items, i - 1, 1, childPx, false, fonts, W, H);
  ctx.restore();
}

/** Where the overlay text sits while photo `id` leads: its own spot, else the video's. */
export function nestTextPos(s: NestSettings, id?: string) {
  return (id && s.photos[id]?.textPos) || s.textPos || { x: 0.5, y: 0.5 };
}

function drawOverlayText(ctx: CanvasRenderingContext2D, s: NestSettings, fonts: FontSet, W: number, H: number, id?: string) {
  if (!s.textOn || (!s.left.trim() && !s.right.trim())) return;
  ctx.save();
  ctx.font = `300 ${Math.round(0.061 * Math.min(W, H))}px ${fonts.sans}`;
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255,255,255,0.94)";
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 14;
  // The two halves keep their spread and move together.
  const p = nestTextPos(s, id);
  const y = H * p.y, dx = W * (p.x - 0.5);
  ctx.textAlign = "left";
  ctx.fillText(s.left, W * 0.07 + dx, y);
  ctx.textAlign = "right";
  ctx.fillText(s.right, W * 0.93 + dx, y);
  ctx.restore();
}

function placeholder(ctx: CanvasRenderingContext2D, project: Project, fonts: FontSet, W: number, H: number) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#0c2a2b");
  g.addColorStop(1, "#0f1d33");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Nested frames hint at the effect.
  ctx.strokeStyle = "rgba(120,255,230,0.22)";
  ctx.lineWidth = 4;
  let w = W * 0.7, h = H * 0.7, cx = W / 2, cy = H / 2;
  for (let k = 0; k < 5; k++) {
    ctx.strokeRect(cx - w / 2, cy - h / 2, w, h);
    cx += w * 0.12;
    cy += h * 0.14;
    w *= 0.6;
    h *= 0.6;
  }
  drawOverlayText(ctx, project.nest, fonts, W, H);
}

export function renderNest(ctx: CanvasRenderingContext2D, project: Project, t: number, fonts: FontSet) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const items = nestItems(project);
  if (!items.length) return placeholder(ctx, project, fonts, W, H);
  const d = project.nest.perPhoto;
  const i = Math.max(0, Math.min(items.length - 1, Math.floor(t / d)));
  const u = clamp01((t - i * d) / d);
  ctx.save();
  const filter = VIBES[project.vibe].filter;
  if (filter !== "none" && "filter" in ctx) ctx.filter = filter;
  drawLevel(ctx, project, items, i, u, W, true, fonts, W, H);
  ctx.restore();
  drawOverlayText(ctx, project.nest, fonts, W, H, items[i].id);
  drawFinish(ctx, project, Math.floor(t * 30), t);
}

/** Time to show a photo's window at its final spot (its last step). */
export function nestSettledTime(project: Project, id: string) {
  const i = project.order.indexOf(id);
  const s = project.nest;
  return Math.max(0, (i + 1) * s.perPhoto - Math.min(0.05, s.perPhoto * 0.05));
}

/**
 * The lead clip plays; the clip it just took over from is held, paused, on
 * the frame it ended on, so the window doesn't jump back to its start.
 */
export function nestVideos(project: Project, t: number) {
  const items = nestItems(project);
  const d = project.nest.perPhoto;
  const i = Math.max(0, Math.min(items.length - 1, Math.floor(t / d)));
  const out: { media: MediaItem; time: number; hold?: boolean }[] = [];
  const m = items[i];
  if (m?.kind === "video" && m.video) {
    const end = (m.duration ?? 0) - 0.05;
    out.push({ media: m, time: Math.max(0, Math.min(end, (m.trimStart ?? 0) + (t - i * d))) });
  }
  const prev = items[i - 1];
  if (prev?.kind === "video" && prev.video) out.push({ media: prev, time: heldTime(project, prev), hold: true });
  return out;
}
