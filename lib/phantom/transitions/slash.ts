import type { Transition } from '../types';
import { W, H, D, lerp } from '../util';
import { drawScaled } from './common';

/** A red blade sweeps diagonally across, revealing the next photo behind it. */
export const slash: Transition = {
  id: 'slash',
  name: 'Red Slash',
  draw({ ctx, a, b, p, rng, accent }) {
    const ang = (10 + rng() * 22) * (Math.PI / 180) * (rng() < 0.5 ? 1 : -1);
    const dir = rng() < 0.5 ? 1 : -1;
    const e = p * p * (3 - 2 * p);
    const R = D + 160;
    const x = lerp(-R, R, e) * dir;

    ctx.drawImage(a, 0, 0);

    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(ang);
    ctx.beginPath();
    if (dir > 0) ctx.rect(-R * 2, -R * 2, x + R * 2, R * 4);
    else ctx.rect(x, -R * 2, R * 4, R * 4);
    ctx.clip();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawScaled(ctx, b, 1.08 - 0.08 * e);
    ctx.restore();

    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(ang);
    const band = (off: number, w: number, color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(x + off * dir - w / 2, -R * 2, w, R * 4);
    };
    band(0, 230, '#000');
    band(10, 150, accent);
    band(95, 16, '#fff');
    // Speed streaks running ahead of the blade.
    ctx.globalAlpha = 0.85 * Math.sin(Math.PI * p);
    for (let i = 0; i < 4; i++) {
      const off = 180 + rng() * 260;
      const len = 300 + rng() * 700;
      const y = (rng() - 0.5) * H;
      ctx.fillStyle = i % 2 ? '#fff' : accent;
      ctx.fillRect(x + off * dir - 4, y, 8 + rng() * 10, len);
    }
    ctx.restore();
  },
};
