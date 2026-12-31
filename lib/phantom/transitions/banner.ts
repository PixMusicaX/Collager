import type { Transition } from '../types';
import { W, H, D, clamp, lerp, easeOutCubic, easeInCubic } from '../util';
import { drawScaled, halftone, invert, outlinedText, pick, tint } from './common';

const PHRASES = ['HOLD UP!', '1 MORE!', 'BATON PASS', 'SHOWTIME!', 'RANK UP!!', 'TAKE YOUR TIME', 'CRITICAL!'];

/** Battle banner: impact flash, a black banner slams across with a giant callout, then splits apart onto the next photo. */
export const banner: Transition = {
  id: 'banner',
  name: 'Banner Slam',
  draw({ ctx, a, b, p, rng, accent, headlineFont }) {
    const phrase = pick(rng, PHRASES);
    const tilt = (rng() < 0.5 ? -1 : 1) * (0.16 + rng() * 0.1);
    const R = D + 300;

    const bandIn = easeOutCubic(clamp((p - 0.06) / 0.14));
    const textIn = easeOutCubic(clamp((p - 0.1) / 0.16));
    const fill = easeInCubic(clamp((p - 0.4) / 0.2));
    const split = easeInCubic(clamp((p - 0.62) / 0.3));
    const bandH = lerp(440, R * 2.2, fill);

    if (split > 0) {
      drawScaled(ctx, b, 1.12 - 0.12 * split);
    } else {
      const shake = p > 0.06 && p < 0.26 ? Math.sin(p * 220) * 24 * (1 - (p - 0.06) / 0.2) : 0;
      drawScaled(ctx, a, 1 + 0.08 * clamp(p / 0.6), shake, -shake * 0.5);
      tint(ctx, accent, 0.65 * clamp((p - 0.1) / 0.1));
      ctx.save();
      ctx.globalAlpha = 0.3 * clamp((p - 0.1) / 0.1);
      ctx.fillStyle = halftone(ctx, '#000', 22, 5.5);
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      if (p > 0.06 && p < 0.1) invert(ctx);
    }

    if (bandIn <= 0) return;
    ctx.font = `200px ${headlineFont}`;
    const size = Math.min(300, (200 * 980) / Math.max(ctx.measureText(phrase).width, 1));

    const half = (sign: -1 | 1) => {
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.rotate(tilt);
      ctx.translate(sign * split * R * 4.4 - (1 - bandIn) * R * 4, 0);
      ctx.beginPath();
      ctx.rect(-R * 2, sign < 0 ? -R * 2 : 0, R * 4, R * 2);
      ctx.clip();
      ctx.fillStyle = accent;
      ctx.fillRect(-R * 2, -bandH / 2 - 26, R * 4, bandH + 52);
      ctx.fillStyle = '#fff';
      ctx.fillRect(-R * 2, -bandH / 2 - 12, R * 4, bandH + 24);
      ctx.fillStyle = '#000';
      ctx.fillRect(-R * 2, -bandH / 2, R * 4, bandH);
      ctx.save();
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = halftone(ctx, accent, 26, 6);
      ctx.fillRect(-R * 2, -bandH / 2, R * 4, bandH);
      ctx.restore();

      ctx.translate((1 - textIn) * 1800 + (1 - fill) * -30 * (p - 0.26), 0);
      ctx.transform(1, 0, -0.18, 1, 0, 0);
      ctx.font = `${size}px ${headlineFont}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      outlinedText(ctx, phrase, 14, 18, accent, accent, 16);
      outlinedText(ctx, phrase, 0, 0, '#fff', '#000', 16);
      ctx.restore();
    };
    half(-1);
    half(1);
  },
};
