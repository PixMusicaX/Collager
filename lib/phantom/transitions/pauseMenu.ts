import type { Transition } from '../types';
import { W, H, D, clamp, lerp, easeOutCubic, easeInCubic, easeOutBack, easeInOutCubic } from '../util';
import { drawScaled, halftone, invert, polyPath, tint } from './common';

const ITEMS = ['SKILL', 'ITEM', 'EQUIP', 'PERSONA', 'STATUS', 'CONFIDANT', 'CALENDAR', 'SYSTEM'];
const ROW_H = 150;
const rowY = (k: number) => H / 2 - (ITEMS.length * ROW_H) / 2 + (k + 0.5) * ROW_H + 60;
const rowRight = (k: number) => W - 40 - k * 26;

interface Glyph { ch: string; size: number; dy: number; rot: number; w: number }

/**
 * The pause menu: red backdrop slams in, the outgoing photo becomes the tilted "character" panel,
 * the jagged item list slides in, the cursor hops down and selects, and the selection bar opens onto the next photo.
 */
export const pauseMenu: Transition = {
  id: 'pause',
  name: 'Pause Menu',
  draw({ ctx, a, b, p, rng, accent, headlineFont }) {
    const sel = 2 + Math.floor(rng() * 5);
    const words: Glyph[][] = ITEMS.map((w) =>
      Array.from(w).map((ch, i) => ({
        ch,
        size: 118 * (i === 0 ? 1.25 : 0.82 + rng() * 0.3),
        dy: (rng() - 0.5) * 16,
        rot: (rng() - 0.5) * 0.14,
        w: 0,
      })),
    );
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    for (const g of words.flat()) {
      ctx.font = `${g.size}px ${headlineFont}`;
      g.w = ctx.measureText(g.ch).width * 0.92;
    }
    const widthOf = (k: number) => words[k].reduce((s, g) => s + g.w, 0);

    // --- Backdrop ---
    const R = D + 200;
    const bg = easeInOutCubic(clamp(p / 0.22));
    drawScaled(ctx, a, 1 + 0.04 * p);
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(-0.42);
    const x = lerp(R + 260, -R, bg);
    ctx.fillStyle = '#000';
    ctx.fillRect(x - 160, -R * 2, R * 4, R * 4);
    ctx.fillStyle = accent;
    ctx.fillRect(x, -R * 2, R * 4, R * 4);
    ctx.restore();
    if (bg > 0) {
      ctx.save();
      ctx.globalAlpha = 0.22 * bg;
      ctx.fillStyle = halftone(ctx, '#000', 26, 6.5);
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = bg;
      ctx.translate(W / 2, H / 2);
      ctx.rotate(-0.42);
      ctx.fillStyle = '#000';
      ctx.fillRect(-R, 380, R * 2, 90);
      ctx.fillRect(-R, -700, R * 2, 36);
      ctx.restore();
    }

    // --- Outgoing photo as the tilted character panel ---
    const pe = easeOutBack(clamp((p - 0.08) / 0.2));
    if (pe > 0) {
      const px = lerp(-520, 300, pe), py = 1080;
      const sc = 0.56;
      const shape = [-W / 2, -H / 2 + 40, W / 2 - 60, -H / 2, W / 2, H / 2 - 50, -W / 2 + 50, H / 2];
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(0.07);
      ctx.scale(sc, sc);
      ctx.save();
      ctx.translate(28, 28);
      polyPath(ctx, shape);
      ctx.fillStyle = '#000';
      ctx.fill();
      ctx.restore();
      polyPath(ctx, shape);
      ctx.lineJoin = 'miter';
      ctx.lineWidth = 34;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
      ctx.clip();
      ctx.drawImage(a, -W / 2, -H / 2, W, H);
      tint(ctx, accent, 0.22);
      ctx.restore();
    }

    // --- Cursor ---
    const steps = clamp(Math.floor((p - 0.34) / 0.045) + 1, 0, sel);
    const stepT = clamp(((p - 0.34) % 0.045) / 0.03);
    const cursorK = p < 0.34 ? 0 : steps < sel ? lerp(steps - 1, steps, easeOutCubic(stepT)) : sel;
    const selected = p >= 0.34 && steps >= sel;
    const bump = selected ? 1 + 0.14 * Math.sin(Math.PI * clamp((p - 0.62) / 0.1)) : 1;
    const ck = Math.max(0, cursorK);
    const cy = lerp(rowY(Math.floor(ck)), rowY(Math.ceil(ck)), ck % 1);
    const cw = lerp(widthOf(Math.floor(ck)), widthOf(Math.ceil(ck)), ck % 1);
    const cr = lerp(rowRight(Math.floor(ck)), rowRight(Math.ceil(ck)), ck % 1);
    const cursorIn = clamp((p - 0.3) / 0.05);

    // White jagged highlight with black drop shadow under the hovered row.
    if (cursorIn > 0) {
      const hw = cw / 2 + 50, hh = ROW_H * 0.5;
      const hl = [-hw - 30, -hh + 6, hw + 10, -hh - 8, hw + 40, hh - 4, -hw, hh + 10];
      ctx.save();
      ctx.globalAlpha = cursorIn;
      ctx.translate(cr - cw / 2, cy);
      ctx.rotate(-0.06);
      if (selected) ctx.scale(bump, bump);
      ctx.translate(16, 16);
      polyPath(ctx, hl);
      ctx.fillStyle = '#000';
      ctx.fill();
      ctx.translate(-16, -16);
      polyPath(ctx, hl);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.restore();
    }

    // --- Items ---
    const itemsOut = easeInCubic(clamp((p - 0.7) / 0.18));
    ITEMS.forEach((_, k) => {
      const e = easeOutBack(clamp((p - 0.1 - k * 0.02) / 0.1));
      if (e <= 0) return;
      const isSel = k === Math.round(cursorK) && cursorIn > 0;
      const off = (1 - e) * 800 + (k === sel ? 0 : itemsOut * 900);
      const right = rowRight(k) + off;
      const w = widthOf(k);
      ctx.save();
      ctx.translate(right - w / 2, rowY(k));
      ctx.rotate(-0.06);
      if (k === sel) ctx.scale(bump, bump);

      let gx = -w / 2;
      for (const g of words[k]) {
        ctx.save();
        ctx.translate(gx + g.w / 2, g.dy);
        ctx.rotate(g.rot);
        ctx.font = `${g.size}px ${headlineFont}`;
        ctx.textAlign = 'center';
        ctx.lineJoin = 'round';
        if (isSel) {
          ctx.fillStyle = k === sel && selected ? accent : '#000';
          ctx.fillText(g.ch, 0, 0);
        } else {
          ctx.lineWidth = 12;
          ctx.strokeStyle = '#000';
          ctx.strokeText(g.ch, 0, 0);
          ctx.fillStyle = '#fff';
          ctx.fillText(g.ch, 0, 0);
        }
        ctx.restore();
        gx += g.w;
      }
      ctx.restore();
    });

    // Select impact.
    if (p > 0.62 && p < 0.655) invert(ctx);

    // --- Selection bar opens onto the next photo ---
    const open = easeInCubic(clamp((p - 0.72) / 0.28));
    if (open > 0) {
      const sy = rowY(sel);
      const half = lerp(ROW_H * 0.45, H * 1.3, open);
      ctx.save();
      ctx.translate(W / 2, lerp(sy, H / 2, open));
      ctx.rotate(-0.06 * (1 - open));
      ctx.fillStyle = '#000';
      ctx.fillRect(-R, -half - 30, R * 2, half * 2 + 60);
      ctx.fillStyle = '#fff';
      ctx.fillRect(-R, -half - 16, R * 2, half * 2 + 32);
      ctx.beginPath();
      ctx.rect(-R, -half, R * 2, half * 2);
      ctx.clip();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      drawScaled(ctx, b, 1.1 - 0.1 * open);
      ctx.restore();
    }
  },
};
