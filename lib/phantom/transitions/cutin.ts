import type { Transition } from '../types';
import { W, H, D, clamp, lerp, easeOutCubic, easeInCubic } from '../util';
import { drawScaled, tint } from './common';

/** Battle skill cut-in: a thin tilted strip slices across a red-tinted frame, the next photo pans inside it, then the strip opens up. */
export const cutin: Transition = {
  id: 'cutin',
  name: 'Skill Cut-in',
  draw({ ctx, a, b, p, rng, accent }) {
    const tilt = (rng() < 0.5 ? -1 : 1) * (0.06 + rng() * 0.07);
    const dir = rng() < 0.5 ? 1 : -1;
    const focusY = 0.32 + rng() * 0.16;
    const lines = Array.from({ length: 30 }, () => ({ y: rng() * H, len: 200 + rng() * 700, w: 2 + rng() * 6, off: rng() }));
    const open = easeOutCubic(clamp(p / 0.16));
    const grow = easeInCubic(clamp((p - 0.66) / 0.34));
    const R = D + 100;
    const half = 175 * open + grow * H * 1.2;

    // Background: outgoing frame tinted red/black with horizontal speed lines.
    drawScaled(ctx, a, 1 + 0.06 * clamp(p / 0.7));
    tint(ctx, accent, 0.6 * open);
    ctx.fillStyle = '#000';
    ctx.globalAlpha = 0.3 * open;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 0.55 * open * (1 - grow);
    ctx.fillStyle = '#fff';
    for (const l of lines) {
      const x = (((l.off * (W + l.len) + p * 3200 * dir) % (W + l.len)) + (W + l.len)) % (W + l.len) - l.len;
      ctx.fillRect(x, l.y, l.len, l.w);
    }
    ctx.globalAlpha = 1;

    if (open <= 0) return;
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(tilt * (1 - grow));
    const edge = 30 * open;
    ctx.fillStyle = '#000';
    ctx.fillRect(-R, -half - edge, R * 2, (half + edge) * 2);
    ctx.fillStyle = '#fff';
    ctx.fillRect(-R, -half - edge * 0.45, R * 2, (half + edge * 0.45) * 2);
    ctx.beginPath();
    ctx.rect(-R, -half, R * 2, half * 2);
    ctx.clip();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const zoom = lerp(1.8, 1, grow);
    const pan = lerp(240, -240, clamp((p - 0.05) / 0.65)) * dir * (1 - grow);
    drawScaled(ctx, b, zoom, pan, (0.5 - focusY) * H * zoom * (1 - grow));
    // Streaks racing through the strip.
    ctx.globalAlpha = 0.7 * (1 - grow);
    ctx.fillStyle = '#fff';
    for (const l of lines.slice(0, 10)) {
      const x = (((l.off * (W + l.len) - p * 5000 * dir) % (W + l.len)) + (W + l.len)) % (W + l.len) - l.len;
      ctx.fillRect(x, H / 2 + (l.y / H - 0.5) * 300, l.len * 0.6, l.w * 0.6);
    }
    ctx.restore();
  },
};
