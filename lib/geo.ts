/*
 * The Travel map: projection, the offline world (coastlines, borders, places)
 * and the optional street tiles. Everything bundled is served by this app;
 * only street detail, which is opt-in, talks to another server.
 */

import type { TravelMapStyle } from "./types";

export interface LatLng { lat: number; lng: number }

/** Web Mercator, the world as 0..1 each way (y grows south). */
export const mercator = ({ lat, lng }: LatLng) => {
  const s = Math.sin((Math.max(-85.05, Math.min(85.05, lat)) * Math.PI) / 180);
  return { x: lng / 360 + 0.5, y: 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI) };
};
export const unproject = (x: number, y: number): LatLng => ({
  lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI,
  lng: ((((x % 1) + 1) % 1) - 0.5) * 360,
});

/** What part of the world shows: the centre (world units) and how many px the whole world spans. */
export interface MapView { cx: number; cy: number; scale: number }

export const toScreen = (v: MapView, p: { x: number; y: number }, W: number, H: number) => ({
  x: (p.x - v.cx) * v.scale + W / 2,
  y: (p.y - v.cy) * v.scale + H / 2,
});

/* ---------- change notifications ---------- */

// Data and tiles arrive later than the first draw; pages redraw when told.
const listeners = new Set<() => void>();
let version = 0;
export const mapVersion = () => version;
export function onMapChange(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
let notifying = false;
function changed() {
  version++;
  if (notifying) return;
  notifying = true;
  requestAnimationFrame(() => { notifying = false; listeners.forEach((f) => f()); });
}

/* ---------- world outlines ---------- */

interface Line { pts: Float32Array | Float64Array; x0: number; y0: number; x1: number; y1: number }
interface World { land: Line[][]; borders: Line[] }
type Detail = "50m" | "10m";

interface Topology {
  transform: { scale: [number, number]; translate: [number, number] };
  arcs: [number, number][][];
  objects: Record<"land" | "countries", { geometries: { type: string; arcs: number[][] | number[][][] }[] }>;
}

const withBox = (pts: Float64Array): Line => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < pts.length; i += 2) {
    x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]);
    y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]);
  }
  return { pts, x0, y0, x1, y1 };
};

/** Outlines that cross the 180° meridian jump to the other edge; this keeps them in one piece. Returns whole turns made. */
function unwrap(pts: number[] | Float64Array) {
  let off = 0;
  for (let i = 2; i < pts.length; i += 2) {
    const d = pts[i] + off - pts[i - 2];
    if (d > 0.5) off--;
    else if (d < -0.5) off++;
    pts[i] += off;
  }
  return off;
}

function decode(t: Topology): World {
  const [sx, sy] = t.transform.scale, [tx, ty] = t.transform.translate;
  const arcs = t.arcs.map((a) => {
    const out = new Float64Array(a.length * 2);
    let x = 0, y = 0;
    a.forEach(([dx, dy], i) => {
      x += dx; y += dy;
      const p = mercator({ lng: x * sx + tx, lat: y * sy + ty });
      out[i * 2] = p.x; out[i * 2 + 1] = p.y;
    });
    return out;
  });
  const ring = (ids: number[]) => {
    const pts: number[] = [];
    for (const id of ids) {
      const a = arcs[id < 0 ? ~id : id], n = a.length / 2;
      for (let k = pts.length ? 1 : 0; k < n; k++) {
        const j = id < 0 ? n - 1 - k : k;
        pts.push(a[j * 2], a[j * 2 + 1]);
      }
    }
    const turns = unwrap(pts);
    // Antarctica goes all the way round: close it along the bottom of the map.
    if (turns) pts.push(pts[pts.length - 2], 1, pts[0], 1);
    return withBox(Float64Array.from(pts));
  };
  const polygons = (key: "land" | "countries") =>
    t.objects[key].geometries.flatMap((g) =>
      g.type === "Polygon" ? [g.arcs as number[][]] : g.type === "MultiPolygon" ? (g.arcs as number[][][]) : []);
  // A border is an arc two countries share.
  const uses = new Uint8Array(arcs.length);
  for (const poly of polygons("countries")) for (const r of poly) for (const id of r) uses[id < 0 ? ~id : id]++;
  return {
    land: polygons("land").map((p) => p.map(ring)),
    borders: arcs.filter((_, i) => uses[i] > 1).map((a) => { unwrap(a); return withBox(a); }),
  };
}

const worlds: Partial<Record<Detail, World>> = {};
const loading = new Map<string, Promise<void>>();

function once(key: string, run: () => Promise<void>) {
  let p = loading.get(key);
  if (!p) {
    p = run().then(changed, (e) => { loading.delete(key); throw e; });
    loading.set(key, p);
  }
  return p;
}
async function get(path: string) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`Couldn't load the map (${r.status})`);
  return r;
}
const loadWorld = (d: Detail) => once(d, async () => { worlds[d] = decode(await (await get(`/travel/world-${d}.json`)).json()); });

/** Fine coastlines only matter once the view is closer than a continent. */
const detailFor = (v: MapView, W: number): Detail => (v.scale / W > 9 ? "10m" : "50m");

/* ---------- places ---------- */

export interface Place extends LatLng { name: string; country: string; pop: number; key: string; x: number; y: number }

let places: Place[] = [];
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export const loadPlaces = () => once("places", async () => {
  const text = await (await get("/travel/places.tsv")).text();
  places = text.split("\n").map((l) => {
    const [name, country, pop, la, ln] = l.split("\t");
    const at = { lat: +la / 1000, lng: +ln / 1000 };
    return { name, country, pop: +pop * 100, key: fold(name), ...at, ...mercator(at) };
  });
});

let regions: Intl.DisplayNames | null = null;
export function countryName(code: string) {
  try {
    regions ??= new Intl.DisplayNames(["en"], { type: "region" });
    return regions.of(code) ?? code;
  } catch {
    return code;
  }
}

/** Reads typed or pasted coordinates, including the ones inside a Google Maps link. */
export function parseCoords(q: string): LatLng | null {
  const m = q.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) ?? q.trim().match(/^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = +m[1], lng = +m[2];
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

/** Places whose name starts with (then contains) the query; "paris, us" narrows by country. Largest first. */
export function searchPlaces(q: string, limit = 7): Place[] {
  const [name, country = ""] = q.split(",").map((s) => fold(s.trim()));
  if (name.length < 2) return [];
  const inCountry = (p: Place) => !country || fold(p.country) === country || fold(countryName(p.country)).startsWith(country);
  const exact: Place[] = [], starts: Place[] = [], has: Place[] = [];
  for (const p of places) {
    if (!p.key.includes(name) || !inCountry(p)) continue;
    const list = p.key === name ? exact : p.key.startsWith(name) ? starts : has;
    if (list.length < limit) list.push(p);
  }
  return [...exact, ...starts, ...has].slice(0, limit);
}

export function distanceKm(a: LatLng, b: LatLng) {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2
    + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The name to give a spot: a place close by, favouring a real city over the hamlet next to it. */
export function nearestPlace(at: LatLng): Place | null {
  let best: Place | null = null, score = Infinity;
  for (const p of places) {
    if (Math.abs(p.lat - at.lat) > 0.6) continue;
    const d = distanceKm(at, p);
    if (d > 60) continue;
    const s = (d + 1.5) / Math.pow(Math.max(1000, p.pop), 0.3);
    if (s < score) { score = s; best = p; }
  }
  return best;
}

/* ---------- street tiles (OpenStreetMap, opt-in) ---------- */

type Tile = HTMLImageElement | "loading" | "failed";
const tiles = new Map<string, Tile>();
const MAX_TILES = 240;
/** One per canvas size, so the preview and the place picker don't cancel each other. */
const tileTimers = new Map<string, ReturnType<typeof setTimeout>>();
export const OSM_CREDIT = "© OpenStreetMap contributors";

function tilesIn(v: MapView, W: number, H: number) {
  const z = Math.max(1, Math.min(18, Math.round(Math.log2(v.scale / 256) - 0.4)));
  const n = 2 ** z, size = v.scale / n;
  const left = v.cx * v.scale - W / 2, top = v.cy * v.scale - H / 2;
  const out: { key: string; url: string; x: number; y: number; size: number }[] = [];
  for (let ty = Math.max(0, Math.floor(top / size)); ty <= Math.min(n - 1, Math.floor((top + H) / size)); ty++) {
    for (let tx = Math.floor(left / size); tx <= Math.floor((left + W) / size); tx++) {
      const key = `${z}/${((tx % n) + n) % n}/${ty}`;
      out.push({ key, url: `https://tile.openstreetmap.org/${key}.png`, x: tx * size - left, y: ty * size - top, size });
    }
  }
  return out;
}

function loadTile(t: { key: string; url: string }) {
  if (tiles.has(t.key) && tiles.get(t.key) !== "failed") return Promise.resolve();
  tiles.set(t.key, "loading");
  return new Promise<void>((res) => {
    const img = new Image();
    img.crossOrigin = "anonymous"; // Keeps the canvas exportable.
    img.onload = () => {
      tiles.set(t.key, img);
      for (const k of tiles.keys()) { if (tiles.size <= MAX_TILES) break; if (k !== t.key) tiles.delete(k); }
      changed();
      res();
    };
    img.onerror = () => { tiles.set(t.key, "failed"); changed(); res(); };
    img.src = t.url;
  });
}

/** Loads everything a view needs, so an export never catches the map half drawn. */
export async function mapReady(v: MapView, W: number, H: number, streets: boolean) {
  await Promise.all([loadPlaces(), loadWorld("50m"), loadWorld(detailFor(v, W))]);
  if (!streets) return { missing: 0 };
  const need = tilesIn(v, W, H);
  await Promise.all(need.map(loadTile));
  for (let i = 0; i < 100 && need.some((t) => tiles.get(t.key) === "loading"); i++) await new Promise((r) => setTimeout(r, 100));
  return { missing: need.filter((t) => typeof tiles.get(t.key) !== "object").length };
}

/* ---------- drawing ---------- */

type RGB = [number, number, number];
export const MAP_STYLES: Record<TravelMapStyle, { label: string; water: RGB; land: RGB; ink: RGB; route: string; dark?: boolean }> = {
  paper: { label: "Paper", water: [226, 217, 198], land: [246, 240, 226], ink: [122, 98, 66], route: "#c2452d" },
  mist: { label: "Mist", water: [212, 221, 228], land: [243, 246, 248], ink: [84, 104, 122], route: "#e2572b" },
  sea: { label: "Sea", water: [20, 72, 88], land: [44, 106, 116], ink: [190, 228, 222], route: "#ffc65c", dark: true },
  night: { label: "Night", water: [14, 18, 30], land: [33, 40, 58], ink: [168, 184, 220], route: "#ffb648", dark: true },
};

const css = (c: RGB, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function trace(ctx: CanvasRenderingContext2D, l: Line, v: MapView, ox: number, W: number, H: number, close: boolean, step: number) {
  const kx = W / 2 - (v.cx - ox) * v.scale, ky = H / 2 - v.cy * v.scale;
  const p = l.pts, n = p.length, m = 20;
  const side = (x: number, y: number) => (x < -m ? 1 : x > W + m ? 2 : 0) | (y < -m ? 4 : y > H + m ? 8 : 0);
  let lx = p[0] * v.scale + kx, ly = p[1] * v.scale + ky;
  let out = side(lx, ly), px = lx, py = ly, held = false;
  ctx.moveTo(lx, ly);
  for (let i = 2; i < n; i += 2) {
    const x = p[i] * v.scale + kx, y = p[i + 1] * v.scale + ky, here = side(x, y);
    // A stretch that stays off one side of the frame only needs its two ends.
    if (out & here && i < n - 2) { out &= here; px = x; py = y; held = true; continue; }
    if (held) { ctx.lineTo(px, py); lx = px; ly = py; held = false; }
    out = here;
    // Points that land on the same pixel add nothing but time.
    if (i < n - 2 && Math.abs(x - lx) < step && Math.abs(y - ly) < step) continue;
    ctx.lineTo(x, y);
    lx = x; ly = y;
  }
  if (close) ctx.closePath();
}

export interface MapOptions { style: TravelMapStyle; streets: boolean; towns: boolean; font: string; /** Text and line scale, 1 on a 1080 frame. */ unit: number; /** In motion: simpler outlines, which draw faster and look the same. */ moving?: boolean }

/** A street tile recoloured to the map style, so it sits back like the drawn map does. Kept per tile. */
const tinted = new WeakMap<HTMLImageElement, { style: TravelMapStyle; canvas: HTMLCanvasElement }>();
function tintedTile(img: HTMLImageElement, style: TravelMapStyle) {
  const had = tinted.get(img);
  if (had?.style === style) return had.canvas;
  const s = MAP_STYLES[style], canvas = had?.canvas ?? document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, 256, 256);
  const data = ctx.getImageData(0, 0, 256, 256), d = data.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = (0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]) / 255;
    const wet = Math.max(0, Math.min(1, (d[i + 2] - d[i] - 16) / 30));
    const ink = Math.max(0, Math.min(1, (0.95 - lum) * 1.25)) * (1 - wet);
    for (let k = 0; k < 3; k++) d[i + k] = lerp(lerp(s.land[k], s.ink[k], ink), s.water[k], wet);
  }
  ctx.putImageData(data, 0, 0);
  tinted.set(img, { style, canvas });
  return canvas;
}

/**
 * Draws the loaded street tiles that belong to the view `of`, as seen from `v`
 * (the same view, or one moving towards or away from it). Returns whether they cover most of it.
 */
export function drawStreets(ctx: CanvasRenderingContext2D, of: MapView, v: MapView, W: number, H: number, style: TravelMapStyle) {
  const need = tilesIn(of, W, H), k = v.scale / of.scale;
  const ox = W / 2 + (of.cx - v.cx) * v.scale - (W / 2) * k, oy = H / 2 + (of.cy - v.cy) * v.scale - (H / 2) * k;
  let have = 0;
  for (const t of need) {
    const img = tiles.get(t.key);
    if (typeof img !== "object") continue;
    have++;
    const x = Math.round(ox + t.x * k), y = Math.round(oy + t.y * k);
    ctx.drawImage(tintedTile(img, style), x, y, Math.round(ox + (t.x + t.size) * k) - x, Math.round(oy + (t.y + t.size) * k) - y);
  }
  return have > need.length / 2;
}

/** Fetches the tiles of these views once the caller has stopped moving: never one batch per step of a drag. */
export function requestStreets(views: MapView[], W: number, H: number) {
  const timer = `${W}x${H}`;
  clearTimeout(tileTimers.get(timer));
  const missing = views.flatMap((v) => tilesIn(v, W, H)).filter((t) => !tiles.has(t.key));
  if (missing.length) tileTimers.set(timer, setTimeout(() => missing.forEach(loadTile), 350));
}

export interface Town { name: string; x: number; y: number }
type Box = [number, number, number, number];

/** The largest towns in a view whose names fit without touching each other or the `keep` boxes (px). */
export function townsIn(ctx: CanvasRenderingContext2D, v: MapView, W: number, H: number, font: string, unit: number, keep: Box[] = []): Town[] {
  loadPlaces().catch(() => {});
  const hw = W / 2 / v.scale, hh = H / 2 / v.scale, size = 19 * unit;
  const boxes = [...keep], out: Town[] = [];
  ctx.save();
  ctx.font = `500 ${size}px ${font}`;
  for (const p of places) {
    if (out.length >= 26) break;
    if (Math.abs(p.y - v.cy) > hh) continue;
    for (let ox = Math.ceil(v.cx - hw - p.x); ox <= v.cx + hw - p.x; ox++) {
      const at = toScreen(v, { x: p.x + ox, y: p.y }, W, H);
      const w = ctx.measureText(p.name).width + size;
      const b: Box = [at.x - size, at.y - size * 1.4, at.x + w + size, at.y + size * 1.4];
      if (b[2] > W || b[0] < 0 || boxes.some((q) => q[0] < b[2] && q[2] > b[0] && q[1] < b[3] && q[3] > b[1])) continue;
      boxes.push(b);
      out.push({ name: p.name, x: p.x + ox, y: p.y });
    }
  }
  ctx.restore();
  return out;
}

export function drawTowns(ctx: CanvasRenderingContext2D, towns: Town[], v: MapView, W: number, H: number, style: TravelMapStyle, font: string, unit: number) {
  const size = 19 * unit;
  ctx.save();
  ctx.font = `500 ${size}px ${font}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = css(MAP_STYLES[style].ink, 0.75);
  for (const p of towns) {
    const at = toScreen(v, p, W, H);
    ctx.beginPath();
    ctx.arc(at.x, at.y, 3.4 * unit, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillText(p.name, at.x + size * 0.55, at.y);
  }
  ctx.restore();
}

/** Draws the map itself, unfaded. Starts loading whatever is missing and calls `onMapChange` listeners when it lands. */
export function drawMap(ctx: CanvasRenderingContext2D, v: MapView, W: number, H: number, o: MapOptions) {
  const s = MAP_STYLES[o.style], step = o.moving ? 3 : 0.8;
  const want = detailFor(v, W);
  loadWorld("50m").catch(() => {});
  if (want === "10m") loadWorld("10m").catch(() => {});
  const world = worlds[want] ?? worlds["50m"] ?? worlds["10m"];
  ctx.save();
  ctx.fillStyle = css(s.water);
  ctx.fillRect(0, 0, W, H);
  const hw = W / 2 / v.scale, hh = H / 2 / v.scale;
  const seen = (l: Line, ox: number) =>
    l.x1 + ox > v.cx - hw && l.x0 + ox < v.cx + hw && l.y1 > v.cy - hh && l.y0 < v.cy + hh;
  const copies: number[] = [];
  // One extra each side: unwrapped outlines can poke past the edge of their own copy.
  for (let k = Math.floor(v.cx - hw) - 1; k <= Math.floor(v.cx + hw) + 1; k++) copies.push(k);

  if (world) {
    ctx.lineJoin = "round";
    for (const ox of copies) {
      ctx.beginPath();
      for (const poly of world.land) if (seen(poly[0], ox)) for (const r of poly) trace(ctx, r, v, ox, W, H, true, step);
      ctx.fillStyle = css(s.land);
      ctx.fill("evenodd");
      ctx.strokeStyle = css(s.ink, 0.55);
      ctx.lineWidth = 1.6 * o.unit;
      ctx.stroke();
      ctx.beginPath();
      for (const b of world.borders) if (seen(b, ox)) trace(ctx, b, v, ox, W, H, false, step);
      ctx.strokeStyle = css(s.ink, 0.4);
      ctx.lineWidth = 1.3 * o.unit;
      ctx.setLineDash([7 * o.unit, 5 * o.unit]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  let covered = false;
  if (o.streets) {
    covered = drawStreets(ctx, v, v, W, H, o.style);
    requestStreets([v], W, H);
  }
  // Town names, unless the street map already carries its own.
  if (o.towns && !covered) drawTowns(ctx, townsIn(ctx, v, W, H, o.font, o.unit), v, W, H, o.style, o.font, o.unit);
  ctx.restore();
}
