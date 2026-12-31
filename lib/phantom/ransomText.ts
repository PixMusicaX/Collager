import { W, H } from './util';
import { pick, polyPath } from './transitions/common';

export interface Letter {
  ch: string; font: string; size: number; rot: number;
  bg: string; fg: string; w: number; h: number;
  x: number; y: number; jag: number[];
}

export interface RansomLayout {
  letters: Letter[];
  scale: number;
}

interface LayoutOpts {
  cx?: number;
  cy?: number;
  maxW?: number;
  maxH?: number;
  maxScale?: number;
}

/** Cut-out magazine letters: random font/colors/tilt per letter, wrapped into centered lines. */
export function layoutRansom(
  ctx: CanvasRenderingContext2D, text: string, rng: () => number, fonts: string[], accent: string, o: LayoutOpts = {},
): RansomLayout {
  const { cx = W / 2, cy = H / 2, maxW = 880, maxH = 1500, maxScale = 2.2 } = o;
  const styles: [string, string][] = [['#000', '#fff'], ['#fff', '#000'], [accent, '#000'], [accent, '#fff'], ['#fff', accent]];
  const words = text.toUpperCase().split(/\s+/).filter(Boolean);
  const byWord: Letter[][] = words.map((w) =>
    Array.from(w).map((ch) => {
      const font = pick(rng, fonts);
      const size = 120 + rng() * 70;
      const [bg, fg] = pick(rng, styles);
      ctx.font = `${size}px ${font}`;
      const c = rng() < 0.3 ? ch.toLowerCase() : ch;
      const pad = size * 0.14;
      return {
        ch: c, font, size, rot: (rng() - 0.5) * 0.4, bg, fg,
        w: ctx.measureText(c).width + pad * 2, h: size * 1.15, x: 0, y: 0,
        jag: Array.from({ length: 8 }, () => (rng() - 0.5) * size * 0.12),
      };
    }),
  );

  const gap = -6, wordGap = 46;
  const wordW = byWord.map((ls) => ls.reduce((s, l) => s + l.w + gap, -gap));
  let scale = Math.min(maxScale, maxW / Math.max(...wordW, 1));
  const lines: number[][] = [];
  let cur: number[] = [], curW = 0;
  wordW.forEach((ww, i) => {
    const add = (cur.length ? wordGap : 0) + ww * scale;
    if (cur.length && curW + add > maxW) { lines.push(cur); cur = []; curW = 0; }
    curW += cur.length ? wordGap + ww * scale : ww * scale;
    cur.push(i);
  });
  if (cur.length) lines.push(cur);
  scale = Math.min(scale, maxH / (lines.length * 220));

  const lineH = 220 * scale;
  const letters: Letter[] = [];
  lines.forEach((ln, li) => {
    const lw = ln.reduce((s, wi) => s + wordW[wi] * scale, 0) + wordGap * (ln.length - 1);
    let x = cx - lw / 2;
    const y = cy - (lines.length * lineH) / 2 + lineH * (li + 0.5);
    ln.forEach((wi) => {
      for (const l of byWord[wi]) {
        l.x = x + (l.w * scale) / 2;
        l.y = y + (rng() - 0.5) * 30 * scale;
        x += (l.w + gap) * scale;
        letters.push(l);
      }
      x += wordGap - gap * scale;
    });
  });
  return { letters, scale };
}

/** Draw one letter at its layout position. `s` is the total scale (layout scale × pop). */
export function drawLetter(ctx: CanvasRenderingContext2D, l: Letter, s: number, dx = 0, dy = 0, rotMul = 1) {
  ctx.save();
  ctx.translate(l.x + dx, l.y + dy);
  ctx.rotate(l.rot * rotMul);
  ctx.scale(s, s);
  const hw = l.w / 2, hh = l.h / 2, j = l.jag;
  const box = [-hw + j[0], -hh + j[1], hw + j[2], -hh + j[3], hw + j[4], hh + j[5], -hw + j[6], hh + j[7]];
  ctx.translate(10, 12);
  polyPath(ctx, box);
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fill();
  ctx.translate(-10, -12);
  polyPath(ctx, box);
  ctx.fillStyle = l.bg;
  ctx.fill();
  ctx.font = `${l.size}px ${l.font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = l.fg;
  ctx.fillText(l.ch, 0, l.size * 0.05);
  ctx.restore();
}
