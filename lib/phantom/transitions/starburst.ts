import type { Transition } from '../types';
import { W, H, TAU, easeInCubic, easeOutCubic } from '../util';
import { drawScaled, halftone } from './common';

/** All-Out Attack style: a red/black starburst explodes over the frame, then blows open onto the next one. */
export const starburst: Transition = {
  id: 'starburst',
  name: 'All-Out Burst',
  draw({ ctx, a, b, p, rng, accent }) {
    const n = 18 + Math.floor(rng() * 10);
    const widths = Array.from({ length: n }, () => 0.5 + rng());
    const sum = widths.reduce((s, w) => s + w, 0);
    const angles = [0];
    for (const w of widths) angles.push(angles[angles.length - 1] + (w / sum) * TAU);
    const rot0 = rng() * TAU;
    const spin = (rng() < 0.5 ? -1 : 1) * (0.4 + rng() * 0.5);
    const cx = W / 2 + (rng() - 0.5) * 360;
    const cy = H / 2 + (rng() - 0.5) * 600;
    const R = Math.hypot(W, H) * 1.1;
    const rot = rot0 + spin * p;

    const rays = (r: number) => {
      for (let i = 0; i < n; i++) {
        const a0 = rot + angles[i], a1 = rot + angles[i + 1];
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r);
        ctx.lineTo(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r);
        ctx.closePath();
        ctx.fillStyle = i % 2 ? accent : '#000';
        ctx.fill();
      }
      // Halftone texture over the burst.
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const a0 = rot + angles[i];
        ctx.lineTo(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r);
      }
      ctx.closePath();
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = halftone(ctx, '#000', 24, 6);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 7;
      ctx.beginPath();
      for (let i = 0; i < n; i += 2) {
        const a0 = rot + angles[i];
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r);
      }
      ctx.stroke();
    };

    if (p < 0.5) {
      const q = easeInCubic(p / 0.5);
      drawScaled(ctx, a, 1 + 0.12 * q);
      rays(q * R);
    } else {
      const q = easeOutCubic((p - 0.5) / 0.5);
      drawScaled(ctx, b, 1.2 - 0.2 * q);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, H);
      ctx.arc(cx, cy, q * R, 0, TAU, true);
      ctx.clip('evenodd');
      rays(R);
      ctx.restore();
    }
  },
};
