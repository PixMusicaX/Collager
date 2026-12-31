import type { Transition } from '../types';
import { W, H, lerp, easeOutCubic, easeInCubic } from '../util';
import { drawScaled, halftone } from './common';

const CW = 640, CH = 960;
const cards = new Map<string, HTMLCanvasElement>();

function makeCard(accent: string, text: string, font: string): HTMLCanvasElement {
  const key = `${accent}|${text}|${font}`;
  const hit = cards.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = CW;
  c.height = CH;
  const g = c.getContext('2d')!;

  g.fillStyle = accent;
  g.fillRect(0, 0, CW, CH);
  g.globalAlpha = 0.2;
  g.fillStyle = halftone(g, '#000', 20, 4.5);
  g.fillRect(0, 0, CW, CH);
  g.globalAlpha = 1;

  // Ink slash behind the title.
  g.fillStyle = '#000';
  g.beginPath();
  g.moveTo(0, 470); g.lineTo(CW, 400); g.lineTo(CW, 560); g.lineTo(0, 650);
  g.closePath();
  g.fill();

  // Top hat emblem.
  g.fillStyle = '#000';
  g.beginPath();
  g.moveTo(215, 300); g.lineTo(232, 120); g.lineTo(408, 120); g.lineTo(425, 300);
  g.closePath();
  g.fill();
  g.beginPath();
  g.ellipse(320, 305, 190, 34, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#fff';
  g.beginPath();
  g.moveTo(222, 238); g.lineTo(418, 238); g.lineTo(421, 270); g.lineTo(219, 270);
  g.closePath();
  g.fill();

  // Title, one word per line, alternating boxes.
  const words = text.toUpperCase().split(/\s+/).filter(Boolean).slice(0, 4);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const lineH = 300 / Math.max(words.length, 1);
  words.forEach((w, i) => {
    g.font = `100px ${font}`;
    const size = Math.min(lineH * 0.95, (100 * 520) / Math.max(g.measureText(w).width, 1));
    g.font = `${size}px ${font}`;
    const tw = g.measureText(w).width;
    const y = 380 + lineH * (i + 0.5);
    g.save();
    g.translate(CW / 2, y);
    g.rotate(i % 2 ? 0.05 : -0.06);
    g.fillStyle = i % 2 ? '#fff' : accent;
    g.fillRect(-tw / 2 - 16, -size * 0.48, tw + 32, size * 0.96);
    g.fillStyle = i % 2 ? '#000' : '#fff';
    g.fillText(w, 0, size * 0.04);
    g.restore();
  });

  g.font = `34px ${font}`;
  g.fillStyle = '#000';
  g.fillText('THE PHANTOM THIEVES', CW / 2, 860);

  g.strokeStyle = '#000';
  g.lineWidth = 22;
  g.strokeRect(11, 11, CW - 22, CH - 22);
  g.strokeStyle = '#fff';
  g.lineWidth = 5;
  g.strokeRect(36, 36, CW - 72, CH - 72);

  cards.set(key, c);
  return c;
}

/** A calling card spins in, slams to fill the screen, then flies off revealing the next photo. */
export const callingCard: Transition = {
  id: 'card',
  name: 'Calling Card',
  draw({ ctx, a, b, p, rng, accent, text, headlineFont }) {
    const card = makeCard(accent, text, headlineFont);
    const side = rng() < 0.5 ? 1 : -1;
    const tilt = -0.12 * side;
    let cx: number, cy: number, rot: number, s: number;

    if (p < 0.6) {
      drawScaled(ctx, a, 1 + 0.06 * p);
      ctx.fillStyle = '#000';
      ctx.globalAlpha = 0.45 * Math.min(1, p / 0.45);
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
      if (p < 0.45) {
        const e = easeOutCubic(p / 0.45);
        cx = lerp(W / 2 + side * W * 0.9, W / 2, e);
        cy = lerp(H * 1.25, H / 2, e);
        rot = lerp(side * Math.PI * 3, tilt, e);
        s = lerp(0.3, 1, e);
      } else {
        const e = easeInCubic((p - 0.45) / 0.15);
        cx = W / 2; cy = H / 2; rot = tilt;
        s = lerp(1, 3.8, e);
      }
    } else {
      const e = easeInCubic((p - 0.6) / 0.4);
      drawScaled(ctx, b, 1.15 - 0.15 * easeOutCubic((p - 0.6) / 0.4));
      cx = W / 2 - side * 2600 * e;
      cy = H / 2 - 3000 * e;
      rot = tilt - side * e * 0.9;
      s = 3.8;
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.scale(s, s);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(-CW / 2 + 18, -CH / 2 + 18, CW, CH);
    ctx.drawImage(card, -CW / 2, -CH / 2);
    ctx.restore();

    // Impact flash when the card fills the screen.
    const flash = 1 - Math.abs(p - 0.6) / 0.06;
    if (flash > 0) {
      ctx.fillStyle = '#fff';
      ctx.globalAlpha = flash * 0.7;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
  },
};
