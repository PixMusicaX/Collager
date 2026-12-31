import type { Transition } from '../types';
import { W, H, D, TAU, clamp, dayNumber, lerp,easeOutCubic, easeInCubic, easeInOutCubic, easeOutBack } from '../util';
import { drawScaled, halftone } from './common';
import { DAYS, MONTHS, drawDateHud } from '../hud';

const CW = 200, CH = 176;
const dayNum = dayNumber;
const cell = (idx: number): [number, number] => [((idx % 7) - 3) * CW, (Math.floor(idx / 7) - 2.5) * CH];

/**
 * Day-change calendar: the board slides up, today gets crossed out, the highlight hops to the next day,
 * and the camera dives into that day's square, which holds the next photo.
 */
export const calendar: Transition = {
  id: 'calendar',
  name: 'Calendar',
  draw({ ctx, a, b, p, accent, headlineFont, dateA, dateB, todA, todB, weatherA, weatherB }) {
    const start = new Date(dateA);
    start.setDate(start.getDate() - start.getDay() - 14);
    const s0 = dayNum(start);
    const ia = dayNum(dateA) - s0;
    const ib = clamp(dayNum(dateB) - s0, 0, 41);
    const month = dateA.getMonth();

    const inE = easeOutCubic(clamp(p / 0.28));
    const move = easeInOutCubic(clamp((p - 0.42) / 0.14));
    const zoomE = easeInCubic(clamp((p - 0.66) / 0.34));
    const [ax, ay] = cell(ia), [bx, by] = cell(ib);
    const fx = lerp(ax, bx, move), fy = lerp(ay, by, move);
    const z = lerp(0.82, 1.05, inE) * Math.pow(16, zoomE);
    const rot = lerp(-0.44, -0.14, inE) * (1 - zoomE);
    const today = move < 0.5 ? ia : ib;

    drawScaled(ctx, a, 1 + 0.05 * inE);

    ctx.save();
    ctx.translate(W / 2, H / 2 + (1 - inE) * H * 1.8);
    ctx.rotate(rot);
    ctx.fillStyle = accent;
    ctx.fillRect(-D * 1.6, -D - 110, D * 3.2, 40);
    ctx.fillStyle = '#0d0d0d';
    ctx.fillRect(-D * 1.6, -D - 70, D * 3.2, D * 3.4);
    ctx.save();
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = halftone(ctx, accent, 26, 6);
    ctx.fillRect(-D * 1.6, -D - 70, D * 3.2, D * 3.4);
    ctx.restore();

    ctx.scale(z, z);
    ctx.translate(-fx, -fy);

    // Month + weekday header.
    const top = -2.5 * CH - CH / 2;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = `150px ${headlineFont}`;
    ctx.fillStyle = accent;
    ctx.fillText(MONTHS[month], -3.5 * CW + 12, top - 150 + 10);
    ctx.fillStyle = '#fff';
    ctx.fillText(MONTHS[month], -3.5 * CW, top - 150);
    ctx.textAlign = 'center';
    ctx.font = `50px ${headlineFont}`;
    DAYS.forEach((d, k) => {
      ctx.fillStyle = k === 0 ? accent : k === 6 ? '#3d8bff' : '#fff';
      ctx.fillText(d, (k - 3) * CW, top - 40);
    });

    // Day cells.
    ctx.font = `100px ${headlineFont}`;
    for (let idx = 0; idx < 42; idx++) {
      const [cx, cy] = cell(idx);
      const d = new Date(start);
      d.setDate(d.getDate() + idx);
      const isToday = idx === today;
      ctx.fillStyle = isToday ? '#fff' : d.getMonth() === month ? '#1d1d1d' : '#121212';
      ctx.fillRect(cx - CW / 2 + 5, cy - CH / 2 + 5, CW - 10, CH - 10);
      const dow = d.getDay();
      ctx.globalAlpha = d.getMonth() === month ? 1 : 0.35;
      ctx.fillStyle = isToday ? '#000' : idx < ia ? '#666' : dow === 0 ? accent : dow === 6 ? '#3d8bff' : '#fff';
      ctx.fillText(String(d.getDate()), cx, cy + 6);
      ctx.globalAlpha = 1;
      if (idx < ia) {
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.75;
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(cx - 55, cy - 50); ctx.lineTo(cx + 55, cy + 50);
        ctx.moveTo(cx + 55, cy - 50); ctx.lineTo(cx - 55, cy + 50);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    // Today gets slashed out.
    if (ib !== ia) {
      const x1 = clamp((p - 0.32) / 0.05), x2 = clamp((p - 0.37) / 0.05);
      ctx.strokeStyle = accent;
      ctx.lineCap = 'round';
      ctx.lineWidth = 20;
      ctx.beginPath();
      if (x1 > 0) { ctx.moveTo(ax - 70, ay - 62); ctx.lineTo(ax - 70 + 140 * x1, ay - 62 + 124 * x1); }
      if (x2 > 0) { ctx.moveTo(ax + 70, ay - 62); ctx.lineTo(ax + 70 - 140 * x2, ay - 62 + 124 * x2); }
      ctx.stroke();
      // Multi-day jump: days in between get crossed off as the highlight sweeps past them.
      ctx.lineWidth = 14;
      for (let idx = ia + 1; idx < ib; idx++) {
        const k = clamp(move * (ib - ia) - (idx - ia) + 0.5);
        if (k <= 0) continue;
        const [cx, cy] = cell(idx);
        ctx.beginPath();
        ctx.moveTo(cx - 55 * k, cy - 50 * k); ctx.lineTo(cx + 55 * k, cy + 50 * k);
        ctx.moveTo(cx + 55 * k, cy - 50 * k); ctx.lineTo(cx - 55 * k, cy + 50 * k);
        ctx.stroke();
      }
    }

    // Jagged highlight ring that hops to the next day.
    const ringS = 1 + 0.3 * Math.sin(Math.PI * move) + (move >= 1 ? 0.15 * (1 - easeOutBack(clamp((p - 0.56) / 0.08))) : 0);
    ctx.save();
    ctx.translate(fx, fy);
    ctx.scale(ringS, ringS);
    ctx.rotate(p * 2);
    ctx.beginPath();
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * TAU, r = i % 2 ? 112 : 132;
      ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
    }
    ctx.closePath();
    ctx.lineJoin = 'miter';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 22;
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 12;
    ctx.stroke();
    ctx.restore();

    // The next photo lives inside the target day's square.
    if (zoomE > 0) {
      ctx.beginPath();
      ctx.rect(bx - CW / 2 + 5, by - CH / 2 + 5, CW - 10, CH - 10);
      ctx.clip();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = clamp(zoomE * 8);
      drawScaled(ctx, b, 1.1 - 0.1 * zoomE);
    }
    ctx.restore();

    drawDateHud(
      ctx, move < 0.5 ? dateA : dateB, move < 0.5 ? todA : todB, move < 0.5 ? weatherA : weatherB,
      accent, headlineFont, inE * (1 - clamp(zoomE * 4)),
    );
  },
};
