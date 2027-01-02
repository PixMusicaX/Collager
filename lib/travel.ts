import {
  MAP_STYLES, OSM_CREDIT, drawMap, drawStreets, drawTowns, mapReady, mapVersion, mercator, requestStreets, toScreen, townsIn,
  type MapView, type Town,
} from "./geo";
import { VIBES, drawFinish } from "./render";
import { easeBack, easeInOut, easeOut, type FontSet } from "./text";
import { frameSize, type MediaItem, type Project, type TravelPhoto, type TravelSettings } from "./types";

/*
 * Travel: a slideshow over a faded map. Located photos become stops, in
 * library order. The camera rests at a stop while its photos play, then
 * follows the route to the next one. Everything is a function of time, like
 * the other modes.
 */

export const DEFAULT_TRAVEL: TravelSettings = {
  aspect: "portrait",
  shape: "auto",
  size: 1,
  tilt: true,
  style: "paper",
  fade: 0.35,
  towns: true,
  streets: false,
  zoom: 1,
  overview: true,
  line: "dashed",
  curved: true,
  routeColor: null,
  labels: true,
  title: "",
  subtitle: "",
  perPhoto: 2.5,
  perLeg: 1.8,
  photos: {},
};

const EARTH_KM = 40075;

interface Pt { x: number; y: number }
interface Rect { x: number; y: number; w: number; h: number }
/** What the camera looks at: a world point, where it sits in the frame (px), and the world width of the frame's short side. */
interface Shot { at: Pt; anchor: Pt; span: number }
interface Stop { at: Pt; label: string; /** Name position in the overview, from the pin (px); null = no room. */ labelOff: Pt | null }
interface Slide { id: string; stop: number; start: number; end: number; first: boolean; last: boolean; index: number }
/** The camera resting (from === to) or flying between two shots. Shot -1 is the whole route. */
interface Move { from: number; to: number; start: number; end: number }
interface Plan { stops: Stop[]; legs: Pt[][]; slides: Slide[]; moves: Move[]; shots: Map<number, Shot>; total: number }

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const unit = (W: number, H: number) => Math.min(W, H) / 1080;
/** World units per km at a latitude. */
const perKm = (y: number) => Math.cosh(Math.PI * (1 - 2 * y)) / EARTH_KM;

const viewOf = (s: Shot, W: number, H: number): MapView => {
  const scale = Math.min(W, H) / s.span;
  return { cx: s.at.x - (s.anchor.x - W / 2) / scale, cy: s.at.y - (s.anchor.y - H / 2) / scale, scale };
};

/** Where the photo and the current pin sit: pin below the photo, or beside it in a wide frame. */
function frameLayout(W: number, H: number) {
  if (W > H) return { box: { x: W * 0.3, y: H * 0.09, w: W * 0.655, h: H * 0.82 }, pin: { x: W * 0.15, y: H * 0.5 } };
  if (W === H) return { box: { x: W * 0.09, y: H * 0.055, w: W * 0.82, h: H * 0.7 }, pin: { x: W * 0.5, y: H * 0.845 } };
  return { box: { x: W * 0.07, y: H * 0.09, w: W * 0.86, h: H * 0.63 }, pin: { x: W * 0.5, y: H * 0.815 } };
}

/* ---------- planning ---------- */

function legPath(a: Pt, b: Pt, curved: boolean): Pt[] {
  const dx = b.x - a.x, dy = b.y - a.y;
  // Always bows to the same side, so a there-and-back trip shows two lines.
  const bow = curved ? 0.17 : 0;
  const c = { x: (a.x + b.x) / 2 + dy * bow, y: (a.y + b.y) / 2 - dx * bow };
  return Array.from({ length: 41 }, (_, i) => {
    const t = i / 40, u = 1 - t;
    return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
  });
}
function along(leg: Pt[], f: number): Pt {
  const e = clamp(f) * (leg.length - 1), k = Math.min(leg.length - 2, Math.floor(e));
  return { x: mix(leg[k].x, leg[k + 1].x, e - k), y: mix(leg[k].y, leg[k + 1].y, e - k) };
}

/**
 * Smooth zoom-and-pan (van Wijk & Nuij): pulls back just enough to cross the
 * distance at an even pace, then closes in. Returns how far along (0..1) and the span.
 */
function flight(d: number, w0: number, w1: number) {
  if (d < w0 * 1e-6) {
    const S = Math.abs(Math.log(w1 / w0)) / Math.SQRT2;
    return { S, at: (f: number) => ({ p: f, span: w0 * Math.pow(w1 / w0, f) }) };
  }
  const b0 = (w1 * w1 - w0 * w0 + 4 * d * d) / (4 * w0 * d), b1 = (w1 * w1 - w0 * w0 - 4 * d * d) / (4 * w1 * d);
  // asinh(-b) is ln(√(b²+1) − b) without its rounding trouble when b is large.
  const r0 = Math.asinh(-b0), r1 = Math.asinh(-b1), S = (r1 - r0) / Math.SQRT2;
  return {
    S,
    at: (f: number) => {
      const r = r0 + (r1 - r0) * f;
      return { p: clamp((w0 / (2 * d)) * (Math.cosh(r0) * Math.tanh(r) - Math.sinh(r0))), span: (w0 * Math.cosh(r0)) / Math.cosh(r) };
    },
  };
}

const overlap = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** In the overview, names go on whichever side of their pin is free; ones with no room are left out. */
function placeLabels(stops: Stop[], shot: Shot, W: number, H: number) {
  const u = unit(W, H), view = viewOf(shot, W, H);
  const pins = stops.map((s) => toScreen(view, s.at, W, H));
  const taken: Rect[] = pins.map((p) => ({ x: p.x - 20 * u, y: p.y - 20 * u, w: 40 * u, h: 40 * u }));
  stops.forEach((s, i) => {
    if (!s.label) return;
    const w = (s.label.length * 15.5 + 14) * u, h = 38 * u;
    for (const [dx, dy] of [[0, 43], [0, -43], [w / 2 / u + 28, 0], [-w / 2 / u - 28, 0], [w / 2 / u + 10, 40], [-w / 2 / u - 10, 40]]) {
      const x = clamp(pins[i].x + dx * u, w / 2, W - w / 2), y = pins[i].y + dy * u;
      const r = { x: x - w / 2, y: y - h / 2, w, h };
      if (taken.some((q) => overlap(r, q) > 1)) continue;
      s.labelOff = { x: x - pins[i].x, y: y - pins[i].y };
      taken.push(r);
      break;
    }
  });
}

let cache: { key: string; plan: Plan } | null = null;

function planTravel(project: Project, W: number, H: number): Plan | null {
  const s = project.travel;
  const ids = project.order.filter((id) => project.media[id] && s.photos[id]?.loc);
  if (!ids.length) return null;
  const key = JSON.stringify([
    W, H, s.zoom, s.overview, s.curved, s.labels, !!(s.title.trim() || s.subtitle.trim()), s.perPhoto, s.perLeg,
    ids.map((id) => [id, s.photos[id].loc, s.photos[id].place]),
  ]);
  if (cache?.key === key) return cache.plan;

  // Take the short way round: each photo sits within half a world of the one before.
  let prev: number | null = null;
  const world = ids.map((id) => {
    const p = mercator(s.photos[id].loc!);
    if (prev !== null) p.x += Math.round(prev - p.x);
    prev = p.x;
    return p;
  });
  const xs = world.map((p) => p.x), ys = world.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const km = perKm((y0 + y1) / 2);

  // Photos taken at about the same spot, one after another, share a stop.
  const near = Math.max(Math.hypot(x1 - x0, y1 - y0) * 0.012, 0.3 * km);
  const stops: Stop[] = [], groups: string[][] = [];
  ids.forEach((id, i) => {
    const label = s.labels ? s.photos[id].place?.trim() ?? "" : "", last = stops[stops.length - 1];
    if (last && dist(last.at, world[i]) <= near) {
      groups[groups.length - 1].push(id);
      last.label ||= label;
    } else {
      stops.push({ at: world[i], label, labelOff: null });
      groups.push([id]);
    }
  });
  const legs = stops.slice(1).map((b, i) => legPath(stops[i].at, b.at, s.curved));

  // At a stop the nearest neighbour on the route sits about half a frame away, within reason.
  const { pin } = frameLayout(W, H), side = Math.min(W, H);
  const shots = new Map<number, Shot>();
  stops.forEach((st, i) => {
    const hops = [stops[i - 1], stops[i + 1]].filter(Boolean).map((o) => dist(o.at, st.at));
    const k = perKm(st.at.y);
    const span = hops.length ? clamp(Math.min(...hops) * 2, 1.5 * k, 1200 * k) : 300 * k;
    shots.set(i, { at: st.at, anchor: pin, span: span / s.zoom });
  });
  const whole: Shot = {
    at: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 },
    anchor: { x: W / 2, y: H * 0.56 }, // A touch low, leaving the top for the title.
    span: stops.length > 1 ? Math.max(((x1 - x0) * side) / (W * 0.66), ((y1 - y0) * side) / (H * 0.54), 1.5 * km) : 1500 * km,
  };
  shots.set(-1, whole);
  placeLabels(stops, whole, W, H);

  const moves: Move[] = [], slides: Slide[] = [];
  let t = 0;
  const rest = (shot: number, d: number) => { moves.push({ from: shot, to: shot, start: t, end: t += d }); };
  const fly = (from: number, to: number) => {
    const a = shots.get(from)!, b = shots.get(to)!;
    // Hops that need a big pull-back get up to twice the time.
    const d = s.perLeg * clamp(flight(dist(a.at, b.at), a.span, b.span).S / 2.4, 1, 2);
    moves.push({ from, to, start: t, end: t += d });
  };
  if (s.overview) { rest(-1, s.title.trim() || s.subtitle.trim() ? 2.2 : 1.3); fly(-1, 0); }
  groups.forEach((g, i) => {
    if (i) fly(i - 1, i);
    const t0 = t;
    g.forEach((id, k) => slides.push({
      id, stop: i, start: t0 + k * s.perPhoto, end: t0 + (k + 1) * s.perPhoto, first: !k, last: k === g.length - 1, index: slides.length,
    }));
    rest(i, g.length * s.perPhoto);
  });
  if (s.overview) { fly(stops.length - 1, -1); rest(-1, 2.4); }
  const plan = { stops, legs, slides, moves, shots, total: t };
  cache = { key, plan };
  return plan;
}

const planOf = (project: Project) => { const { w, h } = frameSize(project); return planTravel(project, w, h); };

export const travelDuration = (project: Project) => planOf(project)?.total ?? 0;

/** When a photo is well on screen, or null if it isn't in the slideshow. */
export function travelSlideTime(project: Project, id: string) {
  const sl = planOf(project)?.slides.find((x) => x.id === id);
  return sl ? (sl.start + sl.end) / 2 : null;
}

/** How much ground the closest stop shows, in km across the frame's shorter side. */
export function travelSpanKm(project: Project) {
  const plan = planOf(project);
  return plan ? Math.min(...plan.stops.map((s, i) => plan.shots.get(i)!.span / perKm(s.at.y))) : Infinity;
}

const moveAt = (plan: Plan, t: number) => plan.moves.find((m) => t < m.end) ?? plan.moves[plan.moves.length - 1];

/** For exports: makes sure the map data (and streets) are loaded before each frame. `onGaps` hears about tiles that failed. */
export function travelLoader(project: Project, onGaps: (n: number) => void) {
  const { w, h } = frameSize(project), plan = planTravel(project, w, h);
  let at: Move | null = null;
  return async (t: number) => {
    const m = plan && moveAt(plan, t);
    if (!m || m === at) return;
    at = m;
    for (const i of new Set([m.from, m.to])) {
      const { missing } = await mapReady(viewOf(plan.shots.get(i)!, w, h), w, h, project.travel.streets);
      if (missing && m.from === m.to) onGaps(missing);
    }
  };
}

/* ---------- camera ---------- */

interface Camera { view: MapView; move: Move; f: number; /** Position along the move, 0..1 of its distance. */ p: number; /** 1 when the whole route is in view. */ wide: number }

function cameraAt(plan: Plan, t: number, W: number, H: number): Camera {
  const m = moveAt(plan, t), a = plan.shots.get(m.from)!, b = plan.shots.get(m.to)!;
  if (m.from === m.to) return { view: viewOf(a, W, H), move: m, f: 1, p: 1, wide: m.from < 0 ? 1 : 0 };
  const f = clamp((t - m.start) / (m.end - m.start)), e = (1 - Math.cos(Math.PI * f)) / 2;
  const { p, span } = flight(dist(a.at, b.at), a.span, b.span).at(e);
  const at = m.from >= 0 && m.to >= 0 ? along(plan.legs[m.from], p) : { x: mix(a.at.x, b.at.x, p), y: mix(a.at.y, b.at.y, p) };
  const anchor = { x: mix(a.anchor.x, b.anchor.x, e), y: mix(a.anchor.y, b.anchor.y, e) };
  return { view: viewOf({ at, anchor, span }, W, H), move: m, f, p, wide: m.from < 0 ? 1 - e : m.to < 0 ? e : 0 };
}

/* ---------- the faded map ---------- */

let towns: { key: string; by: Map<number, Town[]> } | null = null;

function townsAt(ctx: CanvasRenderingContext2D, plan: Plan, shot: number, fonts: FontSet, W: number, H: number) {
  const key = `${cache?.key}|${mapVersion()}|${fonts.sans}`;
  if (towns?.key !== key) towns = { key, by: new Map() };
  let list = towns.by.get(shot);
  if (!list) {
    const u = unit(W, H), view = viewOf(plan.shots.get(shot)!, W, H);
    // Clear of the pins and the stop names.
    const keep = plan.stops.flatMap((s, i): [number, number, number, number][] => {
      const p = toScreen(view, s.at, W, H), w = s.label.length * (i === shot ? 14 : 8) * u;
      const off = shot < 0 ? s.labelOff ?? { x: 0, y: 0 } : { x: 0, y: 62 * u };
      return [[p.x - 30 * u, p.y - 30 * u, p.x + 30 * u, p.y + 30 * u], [p.x + off.x - w, p.y + off.y - 30 * u, p.x + off.x + w, p.y + off.y + 30 * u]];
    });
    towns.by.set(shot, list = townsIn(ctx, view, W, H, fonts.sans, u, keep));
  }
  return list;
}

/** Streets and town names belong to the places the camera rests, and fade while it flies between them. */
function paintMap(ctx: CanvasRenderingContext2D, plan: Plan | null, cam: Camera | null, view: MapView, s: TravelSettings, fonts: FontSet, W: number, H: number) {
  const u = unit(W, H);
  drawMap(ctx, view, W, H, { style: s.style, streets: false, towns: false, font: fonts.sans, unit: u, moving: !!cam && cam.move.from !== cam.move.to });
  if (plan && cam) {
    const { from, to } = cam.move, resting = from === to;
    const ends: [number, number, number][] = resting ? [[to, 1, 1]]
      : [[from, clamp((0.9 - cam.f) / 0.4), clamp(1 - cam.f / 0.3)], [to, clamp((cam.f - 0.1) / 0.4), clamp((cam.f - 0.7) / 0.3)]];
    for (const [shot, street, town] of ends) {
      const of = viewOf(plan.shots.get(shot)!, W, H);
      let covered = false;
      if (s.streets) {
        // Seen from much further out, a stop's streets would be a small square patch.
        ctx.globalAlpha = street * (resting ? 1 : clamp((view.scale / of.scale - 0.45) / 0.35));
        if (ctx.globalAlpha > 0.01) covered = drawStreets(ctx, of, view, W, H, s.style);
      }
      if (s.towns && !covered && town > 0) {
        ctx.globalAlpha = town;
        drawTowns(ctx, townsAt(ctx, plan, shot, fonts, W, H), view, W, H, s.style, fonts.sans, u);
      }
      ctx.globalAlpha = 1;
    }
    if (s.streets && resting) {
      const next = plan.moves[plan.moves.indexOf(cam.move) + 1]?.to;
      requestStreets([to, next].filter((i) => i !== undefined).map((i) => viewOf(plan.shots.get(i)!, W, H)), W, H);
    }
  }
  const [r, g, b] = MAP_STYLES[s.style].land;
  ctx.fillStyle = `rgba(${r},${g},${b},${s.fade})`;
  ctx.fillRect(0, 0, W, H);
  // And it dissolves towards the edges.
  const edge = ctx.createRadialGradient(0, 0, 0.55, 0, 0, 1.3);
  edge.addColorStop(0, `rgba(${r},${g},${b},0)`);
  edge.addColorStop(1, `rgba(${r},${g},${b},${0.35 + s.fade * 0.65})`);
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(W / 2, H / 2);
  ctx.fillStyle = edge;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

let base: { key: string; canvas: HTMLCanvasElement } | null = null;

/** While the camera rests the map doesn't change, so it is drawn once and reused. */
function restingMap(plan: Plan | null, cam: Camera | null, view: MapView, s: TravelSettings, fonts: FontSet, W: number, H: number) {
  const key = JSON.stringify([view, cam?.move, s.style, s.fade, s.towns, s.streets, W, H, mapVersion(), fonts.sans, plan && cache?.key]);
  if (base?.key === key) return base.canvas;
  const canvas = base?.canvas ?? document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  paintMap(canvas.getContext("2d")!, plan, cam, view, s, fonts, W, H);
  base = { key, canvas };
  return canvas;
}

/* ---------- route and pins ---------- */

/** The part of a→b inside the frame (with a margin), as fractions, or null. */
function clip(a: Pt, b: Pt, W: number, H: number): [number, number] | null {
  const m = 60, dx = b.x - a.x, dy = b.y - a.y;
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[-dx, a.x + m], [dx, W + m - a.x], [-dy, a.y + m], [dy, H + m - a.y]]) {
    if (!p) { if (q < 0) return null; continue; }
    if (p < 0) t0 = Math.max(t0, q / p); else t1 = Math.min(t1, q / p);
  }
  return t0 < t1 ? [t0, t1] : null;
}

/** Strokes a polyline, skipping what's off the frame: up close a long leg can run for millions of pixels. */
function strokeRoute(ctx: CanvasRenderingContext2D, pts: Pt[], dash: number[], W: number, H: number) {
  const period = dash.reduce((a, b) => a + b, 0);
  let run = 0, open = false;
  ctx.setLineDash(dash);
  const end = () => { if (open) ctx.stroke(); open = false; };
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], len = dist(a, b), c = clip(a, b, W, H);
    if (c) {
      if (!open || c[0] > 0) {
        end();
        ctx.beginPath();
        ctx.lineDashOffset = period ? (run + len * c[0]) % period : 0;
        ctx.moveTo(mix(a.x, b.x, c[0]), mix(a.y, b.y, c[0]));
        open = true;
      }
      ctx.lineTo(mix(a.x, b.x, c[1]), mix(a.y, b.y, c[1]));
      if (c[1] < 1) end();
    } else end();
    run += len;
  }
  end();
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
}

function drawRoute(ctx: CanvasRenderingContext2D, plan: Plan, cam: Camera, t: number, s: TravelSettings, color: string, W: number, H: number) {
  const u = unit(W, H), halo = `rgba(${MAP_STYLES[s.style].land.join(",")},0.6)`;
  const dash = s.line === "dashed" ? [20 * u, 15 * u] : s.line === "dotted" ? [0.1, 16 * u] : [];
  const width = (s.line === "dotted" ? 8 : 5.5) * u;
  ctx.save();
  ctx.lineJoin = ctx.lineCap = "round";
  plan.legs.forEach((leg, i) => {
    const m = plan.moves.find((x) => x.from === i && x.to === i + 1)!;
    const now = cam.move === m, done = now ? cam.p : t >= m.end ? 1 : 0;
    const pts = leg.map((p) => toScreen(cam.view, p, W, H));
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    if (done < 1) {
      // The way ahead, faint.
      ctx.globalAlpha = 0.32;
      strokeRoute(ctx, pts, dash, W, H);
      ctx.globalAlpha = 1;
    }
    if (!done) return;
    const head = toScreen(cam.view, along(leg, done), W, H);
    const gone = done < 1 ? [...pts.slice(0, Math.floor(done * 40) + 1), head] : pts;
    ctx.strokeStyle = halo;
    ctx.lineWidth = 13 * u;
    strokeRoute(ctx, gone, [], W, H);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    strokeRoute(ctx, gone, dash, W, H);
  });
  ctx.restore();
}

/** The marker that leads the way while the camera follows the route. */
function drawTraveller(ctx: CanvasRenderingContext2D, plan: Plan, cam: Camera, color: string, W: number, H: number) {
  const { from, to } = cam.move;
  if (from < 0 || to < 0 || from === to) return;
  const u = unit(W, H), leg = plan.legs[from];
  const at = toScreen(cam.view, along(leg, cam.p), W, H);
  const a = along(leg, cam.p - 0.02), b = along(leg, cam.p + 0.02);
  const size = 30 * u * Math.min(1, easeOut(cam.f / 0.15), easeOut((1 - cam.f) / 0.15));
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.75, -size * 0.8);
  ctx.lineTo(-size * 0.35, 0);
  ctx.lineTo(-size * 0.75, size * 0.8);
  ctx.closePath();
  ctx.lineJoin = "round";
  ctx.lineWidth = 9 * u;
  ctx.strokeStyle = "#fff";
  ctx.shadowColor = "rgba(0,0,0,0.3)";
  ctx.shadowBlur = 12 * u;
  ctx.stroke();
  ctx.shadowColor = "transparent";
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function drawStops(ctx: CanvasRenderingContext2D, plan: Plan, cam: Camera, t: number, s: TravelSettings, color: string, fonts: FontSet, W: number, H: number) {
  const u = unit(W, H), map = MAP_STYLES[s.style], { from, to } = cam.move;
  const resting = from === to;
  plan.stops.forEach((stop, i) => {
    const at = toScreen(cam.view, stop.at, W, H);
    if (at.x < -300 * u || at.x > W + 300 * u || at.y < -150 * u || at.y > H + 150 * u) return;
    // 1 while this is the stop we're at; rises on the way in, falls on the way out.
    const here = resting ? (i === to ? 1 : 0) : i === to ? easeInOut((cam.f - 0.6) / 0.4) : i === from ? easeInOut(1 - cam.f / 0.4) : 0;
    const arrive = plan.moves.find((m) => m.to === i)!.start;
    const visited = t >= arrive && (resting || i !== to || cam.f > 0.9);
    const r = mix(19, 27, here) * u;
    ctx.save();
    ctx.translate(at.x, at.y);
    if (i === to && resting) {
      // A slow ripple marks where we are.
      const q = ((t - cam.move.start) % 1.8) / 1.8;
      ctx.globalAlpha = 0.45 * (1 - q);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(0, 0, r * (1 + q * 1.5), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.shadowColor = "rgba(0,0,0,0.3)";
    ctx.shadowBlur = 10 * u;
    ctx.fillStyle = visited ? color : "#fff";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.lineWidth = 4 * u;
    ctx.strokeStyle = visited ? "#fff" : color;
    ctx.stroke();
    ctx.fillStyle = !visited ? "#2b2118" : map.dark && !s.routeColor ? "#1a1206" : "#fff";
    ctx.font = `800 ${r * 1.05}px ${fonts.sans}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(i + 1), 0, 1.5 * u);

    const show = Math.max(here, stop.labelOff ? cam.wide : 0);
    if (stop.label && show > 0) {
      const off = stop.labelOff ?? { x: 0, y: 43 * u }, big = Math.max(here, 1 - cam.wide);
      const px = mix(27, 50, big) * u;
      ctx.globalAlpha = show;
      ctx.font = `700 ${px}px ${fonts.sans}`;
      const room = 2 * Math.min(at.x, W - at.x) - 30 * u, w = ctx.measureText(stop.label).width;
      if (big > 0.5 && room > 0 && w > room) ctx.font = `700 ${Math.max(22 * u, (px * room) / w)}px ${fonts.sans}`;
      ctx.lineJoin = "round";
      ctx.lineWidth = mix(8, 12, big) * u;
      ctx.strokeStyle = `rgb(${map.land.join(",")})`;
      ctx.fillStyle = map.dark ? "#fff" : "#2b2118";
      const x = mix(off.x, 0, big), y = mix(off.y, 72 * u, big);
      ctx.strokeText(stop.label, x, y);
      ctx.fillText(stop.label, x, y);
    }
    ctx.restore();
  });
}

/* ---------- slides ---------- */

const IN = 0.55, EARLY = 0.25, OUT = 0.4;

function slideSize(m: MediaItem, photo: TravelPhoto, s: TravelSettings, box: Rect) {
  const shape = photo.shape ?? s.shape;
  const r = shape === "square" ? 1 : shape === "portrait" ? 3 / 4 : shape === "landscape" ? 4 / 3 : clamp(m.width / m.height, 0.56, 1.9);
  const w = Math.min(box.w, box.h * r) * clamp(s.size * (photo.size ?? 1), 0.3, 1.1);
  return { w, h: w / r };
}

function drawSlide(ctx: CanvasRenderingContext2D, project: Project, sl: Slide, t: number, W: number, H: number) {
  const s = project.travel, m = project.media[sl.id], photo = s.photos[sl.id];
  const age = t - sl.start + EARLY, left = sl.end - EARLY + OUT - t;
  if (!m || !photo || age <= 0 || left <= 0) return;
  const u = unit(W, H), { box, pin } = frameLayout(W, H), { w, h } = slideSize(m, photo, s, box);
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  const enter = clamp(age / IN), leave = 1 - clamp(left / OUT);
  let x = cx, y = cy, k = 1, alpha = 1, rot = s.tilt ? (((sl.index * 37) % 11) - 5) * 0.007 : 0;
  if (sl.first) {
    // Grows out of the pin it belongs to.
    const g = easeBack(enter);
    x = mix(pin.x, cx, g); y = mix(pin.y, cy, g); k = Math.max(0.01, g);
    alpha = clamp(enter * 4);
  } else {
    const g = easeOut(enter);
    x += (1 - g) * W * 0.3; rot += (1 - g) * 0.1; alpha = clamp(enter * 2.5);
  }
  if (leave > 0) {
    const g = leave * leave;
    if (sl.last) {
      x = mix(x, pin.x, g); y = mix(y, pin.y, g); k *= Math.max(0.01, 1 - g);
      alpha *= clamp((1 - leave) * 4);
    } else {
      // The next photo is already landing on top.
      x -= g * W * 0.1; k *= 1 - g * 0.06; alpha *= 1 - leave;
    }
  }
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(k, k);
  const b = Math.max(8 * u, Math.min(w, h) * 0.024);
  ctx.save();
  ctx.shadowColor = "rgba(20,14,6,0.42)";
  ctx.shadowBlur = 48 * u;
  ctx.shadowOffsetY = 18 * u;
  ctx.fillStyle = "#fffdf8";
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.restore();
  const filter = VIBES[project.vibe].filter;
  if (filter !== "none" && "filter" in ctx) ctx.filter = filter;
  const iw = w - b * 2, ih = h - b * 2;
  const src: CanvasImageSource = m.video && m.video.readyState >= 2 ? m.video : m.bitmap;
  // A slow push in keeps a still photo alive.
  const push = m.kind === "image" ? 1 + 0.05 * clamp(age / (sl.end - sl.start + OUT)) : 1;
  const z = Math.max(iw / m.width, ih / m.height) * push, dw = m.width * z, dh = m.height * z, crop = photo.crop ?? 0.5;
  ctx.beginPath();
  ctx.rect(-iw / 2, -ih / 2, iw, ih);
  ctx.clip();
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, -iw / 2 + (iw - dw) * crop, -ih / 2 + (ih - dh) * crop, dw, dh);
  ctx.restore();
}

function drawTitle(ctx: CanvasRenderingContext2D, s: TravelSettings, alpha: number, fonts: FontSet, W: number, H: number) {
  const title = s.title.trim(), sub = s.subtitle.trim();
  if (alpha <= 0 || (!title && !sub)) return;
  const u = unit(W, H), map = MAP_STYLES[s.style];
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(W / 2, H * (H > W ? 0.15 : 0.13));
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.strokeStyle = `rgba(${map.land.join(",")},0.85)`;
  ctx.fillStyle = map.dark ? "#fff" : "#2b2118";
  const line = (text: string, font: (px: number) => string, px: number, y: number, halo: number) => {
    ctx.font = font(px);
    const w = ctx.measureText(text).width;
    if (w > W * 0.88) ctx.font = font((px * W * 0.88) / w);
    ctx.lineWidth = halo;
    ctx.strokeText(text, 0, y);
    ctx.fillText(text, 0, y);
  };
  if (title) line(title, (px) => `italic 600 ${px}px ${fonts.serif}`, 104 * u, sub ? -28 * u : 0, 16 * u);
  if (sub) line(sub, (px) => `400 ${px}px ${fonts.mono}`, 33 * u, title ? 54 * u : 0, 10 * u);
  ctx.restore();
}

export function renderTravel(ctx: CanvasRenderingContext2D, project: Project, t: number, fonts: FontSet) {
  const W = ctx.canvas.width, H = ctx.canvas.height, u = unit(W, H);
  const s = project.travel, style = MAP_STYLES[s.style];
  const plan = planTravel(project, W, H), cam = plan && cameraAt(plan, t, W, H);
  // The whole world until something is placed.
  const view = cam?.view ?? { cx: 0.5, cy: 0.42, scale: Math.max(W, H) * 1.05 };
  if (cam && cam.move.from !== cam.move.to) paintMap(ctx, plan, cam, view, s, fonts, W, H);
  else ctx.drawImage(restingMap(plan, cam, view, s, fonts, W, H), 0, 0);
  if (plan && cam) {
    const color = s.routeColor ?? style.route;
    drawRoute(ctx, plan, cam, t, s, color, W, H);
    drawStops(ctx, plan, cam, t, s, color, fonts, W, H);
    drawTraveller(ctx, plan, cam, color, W, H);
    for (const sl of plan.slides) drawSlide(ctx, project, sl, t, W, H);
  }
  drawTitle(ctx, s, cam ? clamp(cam.wide * 2 - 1) : 1, fonts, W, H);
  drawFinish(ctx, project, Math.floor(t * 30), t);
  if (s.streets) {
    // Required by OpenStreetMap wherever its map shows.
    ctx.save();
    ctx.font = `500 ${17 * u}px ${fonts.sans}`;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    const w = ctx.measureText(OSM_CREDIT).width + 20 * u;
    ctx.fillStyle = `rgba(${style.land.join(",")},0.8)`;
    ctx.fillRect(W - w - 36 * u, H - 54 * u, w, 30 * u);
    ctx.fillStyle = style.dark ? "#fff" : "#2b2118";
    ctx.fillText(OSM_CREDIT, W - 46 * u, H - 39 * u);
    ctx.restore();
  }
}

/** A clip plays (looping) while its slide is on screen. */
export function travelVideos(project: Project, t: number) {
  return (planOf(project)?.slides ?? []).flatMap((sl) => {
    const media = project.media[sl.id], age = t - sl.start + EARLY;
    if (media?.kind !== "video" || !media.video || age < 0 || t > sl.end - EARLY + OUT) return [];
    const start = media.trimStart ?? 0, len = Math.max(0.1, (media.duration ?? 0) - start - 0.05);
    return [{ media, time: start + (age % len) }];
  });
}
