import { sceneAt } from "./director";
import { renderStill, stillVideos } from "./still";
import { nestVideos, renderNest } from "./nest";
import { renderTravel, travelVideos } from "./travel";
import { computeLayout, type LayoutResult, type Tile } from "./layouts";
import { accentize, clamp01, drawText, easeBack, easeOut, mix, rgba, roundRect, type FontSet } from "./text";
import {
  REEL_H,
  REEL_W,
  type CollageScene,
  type MediaItem,
  type Project,
  type RGB,
  type TextScene,
  type Timeline,
  type TimedScene,
  type VibeId,
} from "./types";

type Blend = [GlobalCompositeOperation, string];

export const VIBES: Record<VibeId, { label: string; filter: string; fallback: Blend[]; grain: number; vignette: number; leak?: boolean; glow?: boolean }> = {
  natural: { label: "Natural", filter: "none", fallback: [], grain: 0.05, vignette: 0.18 },
  film: {
    label: "Film", filter: "contrast(1.06) saturate(0.86) sepia(0.16)",
    fallback: [["saturation", "rgba(128,128,128,0.16)"], ["soft-light", "rgba(255,170,90,0.32)"]],
    grain: 0.12, vignette: 0.45, leak: true,
  },
  dream: {
    label: "Dream", filter: "brightness(1.05) saturate(1.16) contrast(0.95)",
    fallback: [["saturation", "rgba(255,0,0,0.12)"], ["screen", "rgba(255,228,240,0.10)"]],
    grain: 0.05, vignette: 0.2, glow: true,
  },
  mono: {
    label: "Mono", filter: "grayscale(1) contrast(1.14)",
    fallback: [["saturation", "rgb(128,128,128)"], ["soft-light", "rgba(0,0,0,0.12)"]],
    grain: 0.11, vignette: 0.42,
  },
  velvet: {
    label: "Velvet", filter: "saturate(1.3) contrast(1.08)",
    fallback: [["saturation", "rgba(255,0,0,0.22)"], ["soft-light", "rgba(60,10,40,0.18)"]],
    grain: 0.06, vignette: 0.32,
  },
};

/** Safari has no CanvasRenderingContext2D.filter; detect it once. */
let filterSupport: boolean | null = null;
function canvasFilters(ctx: CanvasRenderingContext2D) {
  if (filterSupport === null) {
    const prev = ctx.filter;
    try {
      ctx.filter = "blur(1px)";
      filterSupport = ctx.filter === "blur(1px)";
    } catch {
      filterSupport = false;
    }
    if (filterSupport) ctx.filter = prev ?? "none";
  }
  return filterSupport;
}

const INTRO = 0.6;
const OUTRO = 0.35;

// ---------- shared offscreen helpers ----------
let grainCanvas: HTMLCanvasElement | null = null;
function grain() {
  if (grainCanvas) return grainCanvas;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const img = g.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return (grainCanvas = c);
}

let bloomCanvas: HTMLCanvasElement | null = null;
function bloom() {
  if (!bloomCanvas) {
    bloomCanvas = document.createElement("canvas");
    bloomCanvas.width = 54;
    bloomCanvas.height = 96;
  }
  return bloomCanvas;
}

const layoutCache = new Map<string, LayoutResult>();
function layoutFor(scene: CollageScene, media: Record<string, MediaItem>) {
  const aspects = scene.mediaIds.map((id) => (media[id] ? media[id].width / media[id].height : 1));
  const key = `${scene.id}|${scene.layout}|${scene.seed}|${aspects.map((a) => a.toFixed(2)).join(",")}`;
  let l = layoutCache.get(key);
  if (!l) {
    l = computeLayout(scene.layout, aspects, scene.seed);
    if (layoutCache.size > 400) layoutCache.clear();
    layoutCache.set(key, l);
  }
  return l;
}

// ---------- palettes ----------
function scenePalette(scene: TimedScene["scene"] | undefined, project: Project): RGB[] | null {
  if (!scene || scene.kind !== "collage") return null;
  const cols: RGB[] = [];
  for (const id of scene.mediaIds) {
    const p = project.media[id]?.palette;
    if (p) cols.push(p[0], p[1] ?? p[0]);
  }
  return cols.length ? cols.slice(0, 4) : null;
}

function paletteAround(tl: Timeline, index: number, project: Project): RGB[] {
  const own = scenePalette(tl.items[index]?.scene, project);
  if (own) return own;
  // Text cards borrow color from their neighbors.
  for (let d = 1; d < tl.items.length; d++) {
    const prev = scenePalette(tl.items[index - d]?.scene, project);
    const next = scenePalette(tl.items[index + d]?.scene, project);
    if (prev || next) return [...(prev ?? []).slice(0, 2), ...(next ?? []).slice(0, 2)];
  }
  return [[120, 90, 200], [255, 120, 140], [40, 30, 80]];
}

function blendPalettes(a: RGB[], b: RGB[], k: number): RGB[] {
  const n = Math.max(a.length, b.length, 3);
  return Array.from({ length: n }, (_, i) => mix(a[i % a.length], b[i % b.length], k));
}

// ---------- drawing ----------
export function drawBackdrop(ctx: CanvasRenderingContext2D, cols: RGB[], time: number) {
  const base = mix(cols[cols.length - 1], [6, 6, 10], 0.84);
  ctx.fillStyle = rgba(base);
  ctx.fillRect(0, 0, REEL_W, REEL_H);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  cols.slice(0, 3).forEach((c, i) => {
    const x = REEL_W * (0.5 + 0.42 * Math.sin(time * 0.23 + i * 2.1));
    const y = REEL_H * (0.5 + 0.38 * Math.cos(time * 0.19 + i * 1.7));
    const r = REEL_H * (0.55 + 0.08 * Math.sin(time * 0.31 + i));
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const cc = mix(c, [0, 0, 0], 0.12);
    g.addColorStop(0, rgba(cc, 0.62));
    g.addColorStop(1, rgba(cc, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, REEL_W, REEL_H);
  });
  ctx.restore();
}

function sourceOf(m: MediaItem): { src: CanvasImageSource; w: number; h: number } {
  if (m.video && m.video.readyState >= 2 && m.video.videoWidth) {
    return { src: m.video, w: m.video.videoWidth, h: m.video.videoHeight };
  }
  // Videos keep native size; their poster is smaller, so use the bitmap's own size then.
  const b = m.bitmap as HTMLImageElement | HTMLCanvasElement;
  const w = b instanceof HTMLImageElement ? b.naturalWidth : b.width;
  const h = b instanceof HTMLImageElement ? b.naturalHeight : b.height;
  return { src: b, w: w || m.width, h: h || m.height };
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  src: CanvasImageSource, sw: number, sh: number,
  x: number, y: number, w: number, h: number,
  zoom: number, pan: [number, number],
) {
  const s = Math.max(w / sw, h / sh) * zoom;
  const dw = sw * s, dh = sh * s;
  const ex = (dw - w) / 2, ey = (dh - h) / 2;
  ctx.drawImage(src, x - ex + pan[0] * ex, y - ey + pan[1] * ey, dw, dh);
}

export function drawTile(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  m: MediaItem,
  lt: number,
  dur: number,
  filter: string,
  driftY: number,
) {
  const a = clamp01((lt - tile.delay) / INTRO);
  if (a <= 0) return;
  const e = easeOut(a);
  const o = easeOut(clamp01((dur - lt) / OUTRO));
  let alpha = o, dx = 0, dy = driftY, scale = 1 + (1 - o) * 0.05, rot = tile.rot, reveal = 1;
  switch (tile.entrance) {
    case "fade": alpha *= e; scale *= 1 + (1 - e) * 0.06; break;
    case "rise": alpha *= e; dy += (1 - e) * 140; break;
    case "pop": alpha *= Math.min(1, a * 2.5); scale *= 0.82 + 0.18 * easeBack(a); break;
    case "drop": {
      const b = easeBack(a);
      alpha *= Math.min(1, a * 3);
      dy -= (1 - b) * 300;
      rot += (1 - e) * 0.3 * (tile.rot >= 0 ? 1 : -1);
      scale *= 1 + (1 - e) * 0.2;
      break;
    }
    case "slide-l": alpha *= e; dx -= (1 - e) * REEL_W * 0.55; break;
    case "slide-r": alpha *= e; dx += (1 - e) * REEL_W * 0.55; break;
    case "wipe": reveal = easeOut(a * 1.1); alpha *= Math.min(1, a * 4); break;
  }
  if (alpha <= 0.001) return;

  const { src, w: sw, h: sh } = sourceOf(m);
  const zoom = tile.zoomFrom + (tile.zoomTo - tile.zoomFrom) * clamp01(lt / dur);
  const cx = tile.x + tile.w / 2 + dx, cy = tile.y + tile.h / 2 + dy;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  const x = -tile.w / 2, y = -tile.h / 2, w = tile.w, h = tile.h;

  if (tile.frame !== "none" && tile.frame !== "film") {
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.42)";
    ctx.shadowBlur = Math.min(50, w * 0.09);
    ctx.shadowOffsetY = Math.min(22, w * 0.04);
    ctx.fillStyle = tile.frame === "polaroid" ? "#f5f1ea" : tile.frame === "card" || tile.frame === "taped" ? "#fbfaf7" : "rgba(0,0,0,0.6)";
    roundRect(ctx, x, y, w, h * reveal, tile.radius);
    ctx.fill();
    ctx.restore();
  }

  let ix = x, iy = y, iw = w, ih = h, ir = tile.radius;
  if (tile.frame === "card" || tile.frame === "taped") {
    const b = Math.max(6, Math.min(16, w * 0.03));
    ix += b; iy += b; iw -= 2 * b; ih -= 2 * b; ir = Math.max(3, tile.radius - 10);
  }
  if (tile.frame === "polaroid") {
    const pad = w * 0.052, bottom = w * 0.25;
    ix += pad; iy += pad; iw -= 2 * pad; ih -= pad + bottom; ir = 2;
  }

  ctx.save();
  roundRect(ctx, ix, iy, iw, ih * reveal, ir);
  ctx.clip();
  if (canvasFilters(ctx)) {
    ctx.filter = filter;
    drawCover(ctx, src, sw, sh, ix, iy, iw, ih, zoom, tile.pan);
    ctx.filter = "none";
  } else {
    drawCover(ctx, src, sw, sh, ix, iy, iw, ih, zoom, tile.pan);
    // Approximate the grade with blend modes, inside the tile's clip.
    const vibe = Object.values(VIBES).find((v) => v.filter === filter);
    for (const [op, color] of vibe?.fallback ?? []) {
      ctx.globalCompositeOperation = op;
      ctx.fillStyle = color;
      ctx.fillRect(ix, iy, iw, ih);
    }
    ctx.globalCompositeOperation = "source-over";
  }
  ctx.restore();

  if (tile.frame === "taped") {
    // A strip of washi tape across the top edge.
    const tw = Math.max(60, w * 0.36), th = Math.max(22, w * 0.085);
    ctx.save();
    ctx.translate(0, y + th * 0.15);
    ctx.rotate(tile.pan[0] * 0.12);
    ctx.fillStyle = tile.pan[1] > 0 ? "rgba(246,226,190,0.82)" : "rgba(214,232,226,0.8)";
    ctx.fillRect(-tw / 2, -th / 2, tw, th);
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.fillRect(-tw / 2, -th / 2, tw, th * 0.3);
    ctx.restore();
  }
  if (tile.frame === "film") {
    ctx.strokeStyle = "rgba(0,0,0,0.6)";
    ctx.lineWidth = 3;
    roundRect(ctx, ix, iy, iw, ih * reveal, ir);
    ctx.stroke();
  }
  ctx.restore();
}

function drawFilmDecor(ctx: CanvasRenderingContext2D, d: NonNullable<LayoutResult["decor"]>, lt: number, driftY: number) {
  const a = easeOut(lt / 0.5);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(0, driftY);
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 60;
  ctx.fillStyle = "#121014";
  ctx.fillRect(d.x, d.y, d.w, d.h);
  ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(255,248,235,0.85)";
  for (let y = d.y + 20; y < d.y + d.h; y += 64) {
    roundRect(ctx, d.x + 18, y, 30, 40, 6); ctx.fill();
    roundRect(ctx, d.x + d.w - 48, y, 30, 40, 6); ctx.fill();
  }
  ctx.restore();
}

function drawCollage(ctx: CanvasRenderingContext2D, it: TimedScene, lt: number, project: Project, filter: string, fonts: FontSet, accent: RGB) {
  const scene = it.scene as CollageScene;
  const L = layoutFor(scene, project.media);
  const driftY = L.drift * (clamp01(lt / it.duration) - 0.5) * 2;
  if (L.decor) drawFilmDecor(ctx, L.decor, lt, driftY);
  scene.mediaIds.forEach((id, i) => {
    const m = project.media[id];
    const tile = L.tiles[i];
    if (m && tile) drawTile(ctx, tile, m, lt, it.duration, filter, driftY);
  });
  if (scene.caption?.text.trim()) {
    const delay = 0.35;
    drawText(ctx, scene.caption, { t: lt - delay, dur: it.duration - delay, fonts, accent, seed: scene.seed });
  }
}

function previousMedia(tl: Timeline, index: number, project: Project): MediaItem | null {
  for (let i = index - 1; i >= 0; i--) {
    const s = tl.items[i].scene;
    if (s.kind === "collage") return project.media[s.mediaIds[0]] ?? null;
  }
  for (let i = index + 1; i < tl.items.length; i++) {
    const s = tl.items[i].scene;
    if (s.kind === "collage") return project.media[s.mediaIds[0]] ?? null;
  }
  return null;
}

function drawTextCard(ctx: CanvasRenderingContext2D, it: TimedScene, lt: number, tl: Timeline, project: Project, fonts: FontSet, accent: RGB, time: number) {
  const scene = it.scene as TextScene;
  const fadeIn = easeOut(lt / 0.3);
  const fadeOut = easeOut(clamp01((it.duration - lt) / OUTRO));
  ctx.save();
  ctx.globalAlpha = fadeIn * fadeOut;
  if (scene.background === "solid") {
    ctx.fillStyle = scene.solid;
    ctx.fillRect(0, 0, REEL_W, REEL_H);
  } else if (scene.background === "blur") {
    const m = previousMedia(tl, it.index, project);
    if (m) {
      ctx.imageSmoothingQuality = "high";
      drawCover(ctx, m.tiny, m.tiny.width, m.tiny.height, -40, -40, REEL_W + 80, REEL_H + 80, 1.1 + 0.08 * clamp01(lt / it.duration), [0, 0]);
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.fillRect(0, 0, REEL_W, REEL_H);
    }
  } else {
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.fillRect(0, 0, REEL_W, REEL_H);
  }
  ctx.restore();
  drawText(ctx, scene.text, { t: lt - 0.15, dur: it.duration - 0.15, fonts, accent, seed: scene.seed });
}

export function drawFinish(ctx: CanvasRenderingContext2D, project: Project, frameNo: number, time: number) {
  // Sized from the canvas: Nest frames can be square or landscape.
  const FW = ctx.canvas.width, FH = ctx.canvas.height;
  const v = VIBES[project.vibe];
  if (v.glow) {
    const b = bloom();
    const bc = b.getContext("2d")!;
    bc.drawImage(ctx.canvas, 0, 0, b.width, b.height);
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = 0.28;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(b, 0, 0, FW, FH);
    ctx.restore();
  }
  if (v.leak) {
    const x = FW * (0.9 + 0.15 * Math.sin(time * 0.6));
    const y = FH * (0.12 + 0.1 * Math.cos(time * 0.45));
    const g = ctx.createRadialGradient(x, y, 0, x, y, FH * 0.6);
    g.addColorStop(0, "rgba(255,140,60,0.34)");
    g.addColorStop(0.5, "rgba(255,70,90,0.10)");
    g.addColorStop(1, "rgba(255,70,90,0)");
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, FW, FH);
    ctx.restore();
  }
  if (v.vignette > 0) {
    const g = ctx.createRadialGradient(FW / 2, FH / 2, FH * 0.32, FW / 2, FH / 2, FH * 0.75);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, `rgba(0,0,0,${v.vignette})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, FW, FH);
  }
  if (project.grain && v.grain > 0) {
    const gc = grain();
    const pat = ctx.createPattern(gc, "repeat")!;
    const ox = (frameNo * 97) % 256, oy = (frameNo * 61) % 256;
    ctx.save();
    ctx.globalCompositeOperation = "overlay";
    ctx.globalAlpha = v.grain;
    ctx.translate(-ox, -oy);
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, FW + 256, FH + 256);
    ctx.restore();
  }
}

/**
 * Renders the reel at time `t` (seconds). Pure apart from video elements,
 * which the caller positions beforehand (see syncVideos).
 */
export function renderFrame(ctx: CanvasRenderingContext2D, project: Project, tl: Timeline, t: number, fonts: FontSet) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  if (project.mode === "still") {
    renderStill(ctx, project, t, fonts);
    return null;
  }
  if (project.mode === "nest") {
    renderNest(ctx, project, t, fonts);
    return null;
  }
  if (project.mode === "travel") {
    // No running time means a still: the finished map.
    renderTravel(ctx, project, t, fonts);
    return null;
  }
  const it = sceneAt(tl, t);
  if (!it) {
    drawBackdrop(ctx, [[110, 80, 200], [255, 110, 150], [30, 20, 60]], t);
    return null;
  }
  const lt = t - it.start;
  let cols = paletteAround(tl, it.index, project);
  // Morph the backdrop toward the next scene's colors as this one ends.
  const toNext = clamp01((lt - (it.duration - 0.6)) / 0.6);
  if (toNext > 0 && it.index + 1 < tl.items.length) {
    cols = blendPalettes(cols, paletteAround(tl, it.index + 1, project), easeOut(toNext) * 0.5);
  }
  drawBackdrop(ctx, cols, t);
  const accent = accentize(cols[0]);
  const filter = VIBES[project.vibe].filter;
  if (it.scene.kind === "collage") drawCollage(ctx, it, lt, project, filter, fonts, accent);
  else drawTextCard(ctx, it, lt, tl, project, fonts, accent, t);
  drawFinish(ctx, project, Math.floor(t * 30), t);
  return it;
}

/** Videos that should be visible at time t, with the clip time to show. */
export function activeVideos(project: Project, tl: Timeline, t: number): { media: MediaItem; time: number; hold?: boolean }[] {
  if (project.mode === "still") return stillVideos(project, t);
  if (project.mode === "nest") return nestVideos(project, t);
  if (project.mode === "travel") return travelVideos(project, t);
  const it = sceneAt(tl, t);
  const out: { media: MediaItem; time: number }[] = [];
  if (!it || it.scene.kind !== "collage") return out;
  const lt = Math.max(0, t - it.start);
  for (const id of it.scene.mediaIds) {
    const m = project.media[id];
    if (m?.kind === "video" && m.video) {
      const end = (m.duration ?? 0) - 0.05;
      out.push({ media: m, time: Math.max(0, Math.min(end, (m.trimStart ?? 0) + lt)) });
    }
  }
  return out;
}
