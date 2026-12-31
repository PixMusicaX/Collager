import type { Transition } from '../types';
import { W, H, lerp, easeOutBack, easeInCubic, clamp } from '../util';
import { drawScaled, polyPath } from './common';

/** The next photo slides in inside a tilted, jagged P5 menu panel, which then blows up to fill the screen. */
export const menu: Transition = {
  id: 'menu',
  name: 'Jagged Panel',
  draw({ ctx, a, b, p, rng, accent }) {
    const side = rng() < 0.5 ? 1 : -1;
    const hw = 470, hh = 680;
    const j = () => (rng() - 0.5) * 120;
    const pts = [
      -hw + j(), -hh + j(), j() * 2, -hh - 40 + j(), hw + j(), -hh + j(), hw + 40 + j(), j() * 2,
      hw + j(), hh + j(), j() * 2, hh + 40 + j(), -hw + j(), hh + j(), -hw - 40 + j(), j() * 2,
    ];
    const tilt = -0.1 * side;

    let cx: number, rot: number, s: number;
    if (p < 0.55) {
      const e = easeOutBack(clamp(p / 0.55));
      cx = lerp(W / 2 + side * W * 1.2, W / 2, e);
      rot = lerp(side * 0.5, tilt, e);
      s = 0.75;
    } else {
      const e = easeInCubic((p - 0.55) / 0.45);
      cx = W / 2;
      rot = lerp(tilt, 0, e);
      s = lerp(0.75, 2.6, e);
    }

    drawScaled(ctx, a, 1 + 0.05 * p);
    ctx.fillStyle = '#000';
    ctx.globalAlpha = 0.4 * clamp(p / 0.4);
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;

    ctx.save();
    ctx.translate(cx, H / 2);
    ctx.rotate(rot);
    ctx.scale(s, s);
    ctx.save();
    ctx.translate(40 * side, 40);
    polyPath(ctx, pts);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.restore();
    polyPath(ctx, pts);
    ctx.lineJoin = 'miter';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 56;
    ctx.stroke();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 22;
    ctx.stroke();
    ctx.clip();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawScaled(ctx, b, 1.1 - 0.1 * p);
    ctx.restore();
  },
};
