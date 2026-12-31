import type { Transition } from '../types';
import { W, H, D, clamp, lerp, easeInOutCubic, easeOutBack } from '../util';
import { drawScaled, halftone } from './common';
import { drawLetter, layoutRansom } from '../ransomText';

/** Ransom-note letters stamp in over a black panel, then the panel tears away onto the next photo. */
export const ransom: Transition = {
  id: 'ransom',
  name: 'Ransom Note',
  draw({ ctx, a, b, p, rng, accent, text, fonts }) {
    const ang = (rng() < 0.5 ? -1 : 1) * (0.18 + rng() * 0.2);
    const R = D + 300;
    const { letters, scale } = layoutRansom(ctx, text, rng, fonts, accent);

    const panel = (from: number, to: number, color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(from, -R * 2, to - from, R * 4);
    };
    let exitE = 0;
    if (p < 0.32) {
      const e = easeInOutCubic(p / 0.32);
      const x = lerp(-R - 200, R + 200, e);
      ctx.drawImage(a, 0, 0);
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.rotate(ang);
      panel(-R * 2, x, accent);
      panel(-R * 2, x - 140, '#000');
      ctx.restore();
    } else if (p < 0.68) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
    } else {
      exitE = easeInOutCubic((p - 0.68) / 0.32);
      const x = lerp(-R - 200, R + 200, exitE);
      drawScaled(ctx, b, 1.08 - 0.08 * exitE);
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.rotate(ang);
      panel(x, R * 2, accent);
      panel(x + 140, R * 2, '#000');
      ctx.restore();
    }
    if (p > 0.2 && exitE < 1) {
      ctx.save();
      ctx.globalAlpha = 0.28 * clamp((p - 0.2) / 0.12) * (1 - exitE);
      ctx.fillStyle = halftone(ctx, accent, 26, 6);
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    if (exitE >= 1) return;
    letters.forEach((l, k) => {
      const tk = 0.1 + (k / Math.max(letters.length, 1)) * 0.3;
      const pop = clamp((p - tk) / 0.07);
      if (pop <= 0) return;
      ctx.globalAlpha = 1 - exitE;
      drawLetter(
        ctx, l, easeOutBack(pop) * scale * (1 + 0.5 * exitE),
        (l.x - W / 2) * exitE * 0.6, (l.y - H / 2) * exitE * 0.6, 1 + exitE * 2,
      );
    });
    ctx.globalAlpha = 1;
  },
};
