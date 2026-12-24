import { rng } from "./director";
import { REEL_H, REEL_W, type RGB, type TextSpec, type TextStyleId } from "./types";

export interface FontSet {
  sans: string;
  serif: string;
  mono: string;
  display: string;
  script: string;
}

export const TEXT_STYLES: { id: TextStyleId; label: string; hint: string }[] = [
  { id: "editorial", label: "Editorial", hint: "Serif italics, words float up between hairlines" },
  { id: "classic", label: "Classic", hint: "Bold, clean, softly shadowed" },
  { id: "pill", label: "Pill", hint: "Colored highlight behind each line" },
  { id: "neon", label: "Neon", hint: "Glowing script that flickers on" },
  { id: "typewriter", label: "Typewriter", hint: "Types itself out, caret and all" },
  { id: "strong", label: "Strong", hint: "Condensed caps that slam in" },
];

// ---------- color helpers ----------
export const hex = (c: RGB) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
export function parseHex(h: string): RGB {
  const s = h.replace("#", "");
  const n = parseInt(s.length === 3 ? s.split("").map((c) => c + c).join("") : s, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export const lum = ([r, g, b]: RGB) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const rgba = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
/** Pushes a color to be vivid & light enough to read as an accent on dark. */
export function accentize(c: RGB): RGB {
  const max = Math.max(...c), min = Math.min(...c);
  let out: RGB = c;
  if (max - min < 40) out = mix(c, [255, 190, 150], 0.5); // greyish → warm it
  const l = lum(out);
  if (l < 0.55) out = mix(out, [255, 255, 255], (0.55 - l) * 1.2);
  return out;
}

// ---------- easing ----------
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const easeOut = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);
export const easeInOut = (x: number) => { x = clamp01(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
export const easeBack = (x: number) => { x = clamp01(x); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };

// ---------- layout ----------
interface StyleMetrics {
  font: (px: number) => string;
  px: number;
  lineH: number;
  upper?: boolean;
  tracking?: number;
}

function metrics(style: TextStyleId, fonts: FontSet, size: number): StyleMetrics {
  switch (style) {
    case "classic": return { font: (p) => `800 ${p}px ${fonts.sans}`, px: 84 * size, lineH: 1.15 };
    case "pill": return { font: (p) => `700 ${p}px ${fonts.sans}`, px: 70 * size, lineH: 1.42 };
    case "neon": return { font: (p) => `400 ${p}px ${fonts.script}`, px: 104 * size, lineH: 1.3 };
    case "typewriter": return { font: (p) => `400 ${p}px ${fonts.mono}`, px: 56 * size, lineH: 1.4 };
    case "editorial": return { font: (p) => `italic 500 ${p}px ${fonts.serif}`, px: 98 * size, lineH: 1.12 };
    case "strong": return { font: (p) => `400 ${p}px ${fonts.display}`, px: 150 * size, lineH: 0.98, upper: true };
  }
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number) {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { lines.push(""); continue; }
    let line = words[0];
    for (const w of words.slice(1)) {
      const test = line + " " + w;
      if (ctx.measureText(test).width > maxW) { lines.push(line); line = w; }
      else line = test;
    }
    lines.push(line);
  }
  return lines;
}

interface TextCtx {
  /** Time since this text appeared, seconds. */
  t: number;
  /** How long the text is on screen. */
  dur: number;
  fonts: FontSet;
  accent: RGB;
  seed: number;
}

/**
 * Draws a text block with its signature animation. All animation is a pure
 * function of `t`, so preview and export render identical frames.
 */
export function drawText(ctx: CanvasRenderingContext2D, spec: TextSpec, tc: TextCtx) {
  const raw = spec.text.trim();
  if (!raw) return;
  const m = metrics(spec.style, tc.fonts, spec.size);
  const text = m.upper ? raw.toUpperCase() : raw;
  const maxW = REEL_W * 0.8;
  ctx.save();
  ctx.font = m.font(m.px);
  ctx.textBaseline = "middle";
  let px = m.px;
  let lines = wrap(ctx, text, maxW);
  // Shrink to fit absurdly long single words.
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
  if (widest > maxW) {
    px *= maxW / widest;
    ctx.font = m.font(px);
    lines = wrap(ctx, text, maxW);
  }
  const lh = px * m.lineH;
  const blockH = lh * lines.length;
  const widths = lines.map((l) => ctx.measureText(l).width);
  const blockW = Math.max(...widths);
  const cx = spec.x * REEL_W;
  // Keep the whole block inside the frame, whatever the drag position.
  const cy = Math.max(blockH / 2 + 60, Math.min(REEL_H - blockH / 2 - 60, spec.y * REEL_H));
  const lineX = (i: number) =>
    spec.align === "center" ? cx - widths[i] / 2 : spec.align === "left" ? cx - blockW / 2 : cx + blockW / 2 - widths[i];
  const lineY = (i: number) => cy - blockH / 2 + lh * (i + 0.5);

  const user = spec.color ? parseHex(spec.color) : null;
  const outT = clamp01((tc.dur - tc.t) / 0.35); // 1 → 0 during the last 0.35s
  ctx.globalAlpha = easeOut(outT);
  ctx.translate(0, (1 - easeOut(outT)) * -24);
  ctx.textAlign = "left";

  const forWords = (fn: (word: string, x: number, y: number, k: number) => void) => {
    let k = 0;
    lines.forEach((line, i) => {
      let x = lineX(i);
      const parts = line.split(" ");
      parts.forEach((w, j) => {
        fn(w, x, lineY(i), k++);
        x += ctx.measureText(w + (j < parts.length - 1 ? " " : "")).width;
      });
    });
  };

  switch (spec.style) {
    case "classic": {
      const color = user ?? [255, 255, 255];
      const p = easeOut(tc.t / 0.5);
      ctx.globalAlpha *= p;
      ctx.shadowColor = "rgba(0,0,0,0.38)";
      ctx.shadowBlur = 22;
      ctx.shadowOffsetY = 4;
      ctx.fillStyle = rgba(color);
      lines.forEach((l, i) => ctx.fillText(l, lineX(i), lineY(i) + (1 - p) * 40));
      break;
    }
    case "pill": {
      const bg = user ?? tc.accent;
      const fg: RGB = lum(bg) > 0.6 ? [17, 17, 20] : [255, 255, 255];
      const padX = px * 0.38, padY = lh * 0.5;
      lines.forEach((l, i) => {
        if (!l) return;
        const p = easeBack((tc.t - i * 0.08) / 0.45);
        const w = (widths[i] + padX * 2) * Math.max(0, p);
        const x0 = lineX(i) + widths[i] / 2 - w / 2;
        ctx.fillStyle = rgba(bg);
        roundRect(ctx, x0, lineY(i) - padY, w, padY * 2, Math.min(padY, 26));
        ctx.fill();
      });
      lines.forEach((l, i) => {
        const p = easeOut((tc.t - 0.15 - i * 0.08) / 0.3);
        ctx.save();
        ctx.globalAlpha *= p;
        ctx.fillStyle = rgba(fg);
        ctx.fillText(l, lineX(i), lineY(i) + 2);
        ctx.restore();
      });
      break;
    }
    case "neon": {
      const glow = user ?? tc.accent;
      const r = rng(tc.seed);
      // Deterministic flicker during the first 0.7s.
      const frame = Math.floor(tc.t * 30);
      let on = 1;
      if (tc.t < 0.7) {
        for (let f = 0; f <= frame; f++) r();
        on = r() > 0.45 ? 1 : 0.15;
        if (tc.t < 0.08) on = 0;
      }
      ctx.globalAlpha *= on;
      const core = mix(glow, [255, 255, 255], 0.75);
      for (const [blur, a] of [[60, 0.9], [28, 0.9], [10, 1]] as const) {
        ctx.shadowColor = rgba(glow, a);
        ctx.shadowBlur = blur;
        ctx.fillStyle = rgba(core);
        lines.forEach((l, i) => ctx.fillText(l, lineX(i), lineY(i)));
      }
      break;
    }
    case "typewriter": {
      const color = user ?? [255, 255, 255];
      const total = text.replace(/\n/g, "").length;
      const cps = Math.max(16, total / Math.max(0.6, tc.dur * 0.55));
      let shown = Math.floor(tc.t * cps);
      ctx.fillStyle = rgba(color);
      ctx.shadowColor = "rgba(0,0,0,0.35)";
      ctx.shadowBlur = 14;
      let caret: [number, number] | null = null;
      lines.forEach((l, i) => {
        if (shown <= 0) return;
        const part = l.slice(0, shown);
        shown -= l.length + 1;
        ctx.fillText(part, lineX(i), lineY(i));
        caret = [lineX(i) + ctx.measureText(part).width + 6, lineY(i)];
      });
      if (!caret) caret = [lineX(0), lineY(0)];
      const done = tc.t * cps >= total;
      if (!done || Math.floor(tc.t * 2.2) % 2 === 0) {
        ctx.fillStyle = rgba(user ?? tc.accent);
        ctx.fillRect(caret[0], caret[1] - px * 0.55, px * 0.08, px * 1.1);
      }
      break;
    }
    case "editorial": {
      const color = user ?? [255, 255, 255];
      const rule = user ? mix(user, [255, 255, 255], 0.3) : tc.accent;
      // Hairlines draw outward from the center.
      const rp = easeInOut(tc.t / 0.7);
      const rw = (blockW * 0.5 + 40) * rp;
      ctx.fillStyle = rgba(rule, 0.9);
      const top = cy - blockH / 2 - 44, bot = cy + blockH / 2 + 36;
      ctx.fillRect(cx - rw, top, rw * 2, 3);
      ctx.fillRect(cx - rw, bot, rw * 2, 3);
      ctx.shadowColor = "rgba(0,0,0,0.3)";
      ctx.shadowBlur = 18;
      forWords((w, x, y, k) => {
        const p = easeOut((tc.t - 0.15 - k * 0.09) / 0.55);
        if (p <= 0) return;
        ctx.save();
        ctx.globalAlpha *= p;
        ctx.fillStyle = rgba(color);
        ctx.fillText(w, x, y + (1 - p) * 34);
        ctx.restore();
      });
      break;
    }
    case "strong": {
      const color = user ?? [255, 255, 255];
      const shadow = user ? mix(user, [0, 0, 0], 0.55) : tc.accent;
      lines.forEach((l, i) => {
        const p = clamp01((tc.t - i * 0.14) / 0.28);
        if (p <= 0) return;
        const s = 1 + (1 - easeOut(p)) * 0.5;
        const x = lineX(i) + widths[i] / 2, y = lineY(i);
        ctx.save();
        ctx.globalAlpha *= Math.min(1, p * 2);
        ctx.translate(x, y);
        ctx.scale(s, s);
        ctx.fillStyle = rgba(shadow);
        ctx.fillText(l, -widths[i] / 2 + 9, 9);
        ctx.fillStyle = rgba(color);
        ctx.fillText(l, -widths[i] / 2, 0);
        ctx.restore();
      });
      break;
    }
  }
  ctx.restore();
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
