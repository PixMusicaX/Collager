import type { Transition } from '../types';
import { W, H, D, clamp, easeOutCubic, easeInCubic } from '../util';
import { drawScaled } from './common';

/** Diagonal red/black/white bars shutter in from alternating sides, then shutter out. */
export const stripes: Transition = {
  id: 'stripes',
  name: 'Stripe Shutter',
  draw({ ctx, a, b, p, rng, accent }) {
    const n = 6 + Math.floor(rng() * 4);
    const ang = (rng() < 0.5 ? -1 : 1) * (0.25 + rng() * 0.3);
    const palette = [accent, '#000', '#fff'];
    const start = Math.floor(rng() * 3);
    const delays = Array.from({ length: n }, () => rng() * 0.12);
    const R = D + 200;
    const h = (2 * R) / n;

    if (p < 0.5) drawScaled(ctx, a, 1);
    else drawScaled(ctx, b, 1.08 - 0.08 * easeOutCubic((p - 0.5) / 0.5));

    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(ang);
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#000';
    for (let i = 0; i < n; i++) {
      const dir = i % 2 ? 1 : -1;
      const o = p < 0.5
        ? -1 + easeOutCubic(clamp((p - delays[i]) / 0.38))
        : easeInCubic(clamp((p - 0.5 - delays[i]) / 0.38));
      if (o <= -1 || o >= 1) continue;
      const x = -R + o * 2 * R * dir;
      ctx.fillStyle = palette[(start + i) % 3];
      ctx.fillRect(x, -R + i * h, 2 * R, h + 1);
      ctx.strokeRect(x, -R + i * h, 2 * R, h + 1);
    }
    ctx.restore();
  },
};
