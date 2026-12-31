import { rng } from "./director";
import type { Tile } from "./layouts";
import { drawBackdrop, drawFinish, drawTile, VIBES } from "./render";
import { accentize, drawText, parseHex, roundRect, type FontSet } from "./text";
import {
  REEL_H,
  REEL_W,
  STILL_VIDEO_CAP,
  type MediaItem,
  type Project,
  type RGB,
  type StillStyleId,
} from "./types";

export const STILL_STYLES: { id: StillStyleId; label: string; hint: string }[] = [
  { id: "pile", label: "Polaroid pile", hint: "Every shot as a polaroid, tossed in a loose pile" },
  { id: "scrapbook", label: "Scrapbook", hint: "Taped prints on paper, gently askew" },
  { id: "masonry", label: "Masonry", hint: "Edge-to-edge columns, every photo uncropped-feeling" },
  { id: "contact", label: "Contact sheet", hint: "A developed roll with frame numbers" },
  { id: "spotlight", label: "Spotlight", hint: "One hero (your video, if any) above a tidy grid" },
];

interface Area { x: number; y: number; w: number; h: number }
interface Cell { cx: number; cy: number; cw: number; ch: number }

const deg = (d: number) => (d * Math.PI) / 180;

const still = (t: Pick<Tile, "x" | "y" | "w" | "h"> & Partial<Tile>): Tile => ({
  rot: 0, frame: "round", radius: 18, delay: 0, entrance: "fade", pan: [0, 0], zoomFrom: 1, zoomTo: 1, ...t,
});

/** Spreads n cells over an area, centring an incomplete last row. */
function cells(n: number, a: Area, colsOverride?: number): Cell[] {
  let cols = colsOverride ?? Math.max(1, Math.round(Math.sqrt((n * a.w) / a.h)));
  cols = Math.min(cols, n);
  const rows = Math.ceil(n / cols);
  const cw = a.w / cols, ch = a.h / rows;
  return Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / cols), col = i % cols;
    const inRow = row === rows - 1 ? n - row * cols : cols;
    const offset = ((cols - inRow) * cw) / 2;
    return { cx: a.x + offset + (col + 0.5) * cw, cy: a.y + (row + 0.5) * ch, cw, ch };
  });
}

const aspectOf = (m?: MediaItem) => (m ? Math.max(0.6, Math.min(1.7, m.width / m.height)) : 1);

export interface StillLayout {
  tiles: Tile[];
  /** Draw order (indices into tiles/mediaIds). */
  order: number[];
}

export function computeStill(style: StillStyleId, items: MediaItem[], seed: number): StillLayout {
  const r = rng(seed);
  const n = items.length;
  const seq = items.map((_, i) => i);

  switch (style) {
    case "pile": {
      const cs = cells(n, { x: 80, y: 200, w: REEL_W - 160, h: REEL_H - 400 });
      const pw = Math.min(600, cs[0].cw * (n > 1 ? 1.38 : 1.0), cs[0].ch * 1.2);
      const tiles = cs.map((c) =>
        still({
          x: c.cx - pw / 2 + (r() - 0.5) * c.cw * 0.4,
          y: c.cy - (pw * 1.2) / 2 + (r() - 0.5) * c.ch * 0.4,
          w: pw, h: pw * 1.2,
          rot: deg((r() - 0.5) * 26), frame: "polaroid", radius: 4,
        }),
      );
      // Shuffle stacking so the pile looks tossed, not dealt.
      const order = [...seq].sort(() => r() - 0.5);
      return { tiles, order };
    }
    case "scrapbook": {
      const cs = cells(n, { x: 70, y: 170, w: REEL_W - 140, h: REEL_H - 340 });
      const tiles = cs.map((c, i) => {
        const a = aspectOf(items[i]);
        let w = Math.min(640, c.cw * 1.02);
        let h = w / a;
        if (h > c.ch * 1.05) { h = c.ch * 1.05; w = h * a; }
        return still({
          x: c.cx - w / 2 + (r() - 0.5) * c.cw * 0.14,
          y: c.cy - h / 2 + (r() - 0.5) * c.ch * 0.14,
          w, h, rot: deg((r() - 0.5) * 12), frame: "taped", radius: 6,
          pan: [r() * 2 - 1, r() * 2 - 1],
        });
      });
      return { tiles, order: seq };
    }
    case "masonry": {
      const m = 34, g = 14;
      const cols = n <= 1 ? 1 : n <= 4 ? 2 : n <= 10 ? 3 : n <= 30 ? 4 : n <= 56 ? 5 : n <= 80 ? 6 : 7;
      const colW = (REEL_W - 2 * m - g * (cols - 1)) / cols;
      const colItems: number[][] = Array.from({ length: cols }, () => []);
      const heights = new Array(cols).fill(0);
      items.forEach((it, i) => {
        const c = heights.indexOf(Math.min(...heights));
        colItems[c].push(i);
        heights[c] += colW / aspectOf(it);
      });
      const tiles: Tile[] = new Array(n);
      const avail = REEL_H - 2 * m;
      colItems.forEach((list, c) => {
        if (!list.length) return;
        const k = (avail - g * (list.length - 1)) / heights[c];
        let y = m;
        list.forEach((i) => {
          const h = (colW / aspectOf(items[i])) * k;
          tiles[i] = still({ x: m + c * (colW + g), y, w: colW, h, radius: 16 });
          y += h + g;
        });
      });
      return { tiles, order: seq };
    }
    case "contact": {
      const cols = n <= 4 ? 2 : n <= 9 ? 3 : n <= 16 ? 4 : n <= 25 ? 5 : n <= 42 ? 6 : n <= 63 ? 7 : n <= 80 ? 8 : 9;
      const sheet: Area = { x: 120, y: 240, w: REEL_W - 240, h: REEL_H - 420 };
      const cs = cells(n, sheet, cols);
      const tiles = cs.map((c) => {
        // Gutters and the frame-number strip shrink with the cells on big sheets.
        const pad = Math.min(22, c.cw * 0.12), label = Math.min(52, c.ch * 0.3);
        let w = c.cw - pad;
        let h = Math.min(w * 1.3, c.ch - label);
        if (h < w * 0.6) { h = c.ch - label; w = Math.min(w, h / 0.75); }
        return still({ x: c.cx - w / 2, y: c.cy - h / 2 - 12, w, h, frame: "film", radius: 3 });
      });
      return { tiles, order: seq };
    }
    case "spotlight": {
      const hero = Math.max(0, items.findIndex((m) => m.kind === "video"));
      const rest = seq.filter((i) => i !== hero);
      const m = 50, top = 150;
      const heroH = n === 1 ? REEL_H - 2 * top : n <= 5 ? 1040 : n <= 13 ? 900 : 780;
      const tiles: Tile[] = new Array(n);
      tiles[hero] = still({ x: m, y: top, w: REEL_W - 2 * m, h: heroH, radius: 28 });
      if (rest.length) {
        const g = 14;
        const area: Area = { x: m - g / 2, y: top + heroH + 18, w: REEL_W - 2 * m + g, h: REEL_H - top - heroH - 18 - 120 };
        cells(rest.length, area, rest.length <= 4 ? rest.length : undefined).forEach((c, j) => {
          tiles[rest[j]] = still({ x: c.cx - c.cw / 2 + g / 2, y: c.cy - c.ch / 2 + g / 2, w: c.cw - g, h: c.ch - g, radius: 14 });
        });
      }
      return { tiles, order: seq };
    }
  }
}

// ---------- rendering ----------
const layoutCache = new Map<string, StillLayout>();

export function stillItems(project: Project) {
  return project.order.map((id) => project.media[id]).filter(Boolean);
}

function stillLayout(project: Project, items: MediaItem[]) {
  const key = `${project.still.style}|${project.still.seed}|${items.map((m) => m.id).join(",")}`;
  let l = layoutCache.get(key);
  if (!l) {
    l = computeStill(project.still.style, items, project.still.seed);
    if (layoutCache.size > 50) layoutCache.clear();
    layoutCache.set(key, l);
  }
  return l;
}

export function stillPalette(items: MediaItem[]): RGB[] {
  const cols: RGB[] = [];
  for (const m of items.slice(0, 6)) cols.push(m.palette[0]);
  return cols.length ? cols : [[110, 80, 200], [255, 110, 150], [30, 20, 60]];
}

function drawPaper(ctx: CanvasRenderingContext2D, seed: number) {
  ctx.fillStyle = "#efe7da";
  ctx.fillRect(0, 0, REEL_W, REEL_H);
  const r = rng(seed + 11);
  ctx.save();
  // Soft fibres and blotches for a tactile paper feel.
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = `rgba(120,90,60,${0.015 + r() * 0.03})`;
    ctx.beginPath();
    ctx.ellipse(r() * REEL_W, r() * REEL_H, 2 + r() * 40, 1 + r() * 3, r() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawContactSheet(ctx: CanvasRenderingContext2D, tiles: Tile[], fonts: FontSet) {
  const x = 70, y = 150, w = REEL_W - 140, h = REEL_H - 260;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 60;
  ctx.fillStyle = "#17130f";
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(255,248,235,0.8)";
  for (let yy = y + 26; yy < y + h - 40; yy += 58) {
    roundRect(ctx, x + 14, yy, 22, 32, 5); ctx.fill();
    roundRect(ctx, x + w - 36, yy, 22, 32, 5); ctx.fill();
  }
  ctx.fillStyle = "#ff9a3c";
  ctx.font = `700 26px ${fonts.mono}`;
  ctx.textBaseline = "middle";
  ctx.fillText(`◂ COLLAGER26 · 400 · ${tiles.length} EXP`, x + 56, y + 46);
  const fs = Math.max(10, Math.min(22, tiles[0] ? tiles[0].w * 0.16 : 22));
  ctx.font = `700 ${fs}px ${fonts.mono}`;
  tiles.forEach((t, i) => ctx.fillText(`${i + 1}${i % 2 ? "A" : ""} ▸`, t.x + 2, t.y + t.h + fs * 1.1));
  ctx.restore();
}

/** Renders the still composition. Only video tiles change with `t`. */
export function renderStill(ctx: CanvasRenderingContext2D, project: Project, t: number, fonts: FontSet) {
  const items = stillItems(project);
  const s = project.still;
  const cols = stillPalette(items);
  if (s.backdrop === "paper") drawPaper(ctx, s.seed);
  else if (s.backdrop === "solid") { ctx.fillStyle = s.solid; ctx.fillRect(0, 0, REEL_W, REEL_H); }
  else drawBackdrop(ctx, cols, 4 + s.seed % 10);
  if (!items.length) return;

  const L = stillLayout(project, items);
  if (s.style === "contact") drawContactSheet(ctx, L.tiles, fonts);
  const filter = VIBES[project.vibe].filter;
  for (const i of L.order) {
    const tile = L.tiles[i];
    if (tile) drawTile(ctx, tile, items[i], 10, 1e6, filter, 0);
  }
  if (s.caption?.text.trim()) {
    const accent = s.caption.color ? parseHex(s.caption.color) : accentize(cols[0]);
    drawText(ctx, s.caption, { t: 10, dur: 1e6, fonts, accent, seed: s.seed });
  }
  const hasVideo = items.some((m) => m.kind === "video");
  drawFinish(ctx, project, hasVideo ? Math.floor(t * 30) : 0, 0);
}

/** Length of the still's video export: the longest clip, capped. 0 = pure image. */
export function stillDuration(project: Project) {
  let d = 0;
  for (const m of stillItems(project)) {
    if (m.kind === "video" && m.duration) d = Math.max(d, m.duration - (m.trimStart ?? 0));
  }
  return Math.min(STILL_VIDEO_CAP, d);
}

/** In a still, every clip plays at once in its own spot; shorter clips loop. */
export function stillVideos(project: Project, t: number) {
  return stillItems(project)
    .filter((m) => m.kind === "video" && m.video)
    .map((m) => {
      const start = m.trimStart ?? 0;
      const len = Math.max(0.1, (m.duration ?? 0) - start - 0.05);
      return { media: m, time: start + (t % len) };
    });
}
