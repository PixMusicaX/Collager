import type { Transition } from '../types';
import { W, H, TAU, clamp, easeInCubic, easeOutCubic } from '../util';
import { drawScaled } from './common';

/** Hard zoom-punch with a red tint while a halftone dot wave floods the screen and drains away. */
export const punch: Transition = {
  id: 'punch',
  name: 'Halftone Punch',
  draw({ ctx, a, b, p, rng, accent }) {
    const flip = rng() < 0.5;
    const color = rng() < 0.65 ? accent : '#000';
    const ph = p < 0.5 ? easeInCubic(p / 0.5) : 1 - easeOutCubic((p - 0.5) / 0.5);
    const img = p < 0.5 ? a : b;
    const s = 1 + 0.5 * ph;

    drawScaled(ctx, img, s);
    ctx.globalAlpha = 0.22 * ph;
    drawScaled(ctx, img, s * 1.06);
    drawScaled(ctx, img, s * 1.13);
    ctx.globalAlpha = 0.5 * ph;
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    const sp = 40, maxR = sp * 0.76;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let row = -1; row * sp < H + sp; row++) {
      const y = row * sp;
      const xo = row % 2 ? sp / 2 : 0;
      for (let x = -sp + xo; x < W + sp; x += sp) {
        const d = (flip ? x / W : 1 - x / W) * 0.5 + (y / H) * 0.5;
        const r = clamp(ph * 1.8 - d * 0.8) * maxR;
        if (r < 0.5) continue;
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, TAU);
      }
    }
    ctx.fill();
  },
};
