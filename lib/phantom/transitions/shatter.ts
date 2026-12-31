import type { Transition } from '../types';
import { W, H, clamp, easeOutCubic, mulberry32 } from '../util';
import { drawScaled, polyPath } from './common';

interface Shard {
  pts: number[];
  cx: number; cy: number;
  bx: number; by: number; bw: number; bh: number;
  vx: number; vy: number; vr: number;
  delay: number;
}

const cache = new Map<number, Shard[]>();

function shardsFor(seed: number): Shard[] {
  const hit = cache.get(seed);
  if (hit) return hit;
  const r = mulberry32(seed ^ 0x5bd1e995);
  const cols = 5 + Math.floor(r() * 3), rows = 9 + Math.floor(r() * 4);
  const cw = W / cols, ch = H / rows;
  const grid: [number, number][][] = [];
  for (let j = 0; j <= rows; j++) {
    grid.push([]);
    for (let i = 0; i <= cols; i++) {
      const edgeX = i === 0 || i === cols, edgeY = j === 0 || j === rows;
      grid[j].push([
        i * cw + (edgeX ? 0 : (r() - 0.5) * cw * 0.76),
        j * ch + (edgeY ? 0 : (r() - 0.5) * ch * 0.76),
      ]);
    }
  }
  const ix = W * (0.3 + r() * 0.4), iy = H * (0.3 + r() * 0.4);
  const maxD = Math.hypot(W, H);
  const shards: Shard[] = [];
  const add = (...p: [number, number][]) => {
    const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
    const cx = (xs[0] + xs[1] + xs[2]) / 3, cy = (ys[0] + ys[1] + ys[2]) / 3;
    const bx = Math.floor(Math.min(...xs)) - 2, by = Math.floor(Math.min(...ys)) - 2;
    const dx = cx - ix, dy = cy - iy, dist = Math.hypot(dx, dy) + 1;
    const speed = 0.6 + r() * 0.8;
    shards.push({
      pts: p.flat(), cx, cy, bx, by,
      bw: Math.ceil(Math.max(...xs)) + 2 - bx,
      bh: Math.ceil(Math.max(...ys)) + 2 - by,
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed - 0.35,
      vr: (r() - 0.5) * 3.2,
      delay: (dist / maxD) * 0.3 + r() * 0.05,
    });
  };
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const p00 = grid[j][i], p10 = grid[j][i + 1], p01 = grid[j + 1][i], p11 = grid[j + 1][i + 1];
      if (r() < 0.5) { add(p00, p10, p11); add(p00, p11, p01); }
      else { add(p00, p10, p01); add(p10, p11, p01); }
    }
  cache.set(seed, shards);
  return shards;
}

/** The frame cracks from an impact point, then shatters into flying glass. */
export const shatter: Transition = {
  id: 'shatter',
  name: 'Shatter',
  draw({ ctx, a, b, p, seed, accent }) {
    const shards = shardsFor(seed);
    const crack = 0.16;

    if (p < crack) {
      const q = p / crack;
      const sx = Math.sin(p * 140) * 14 * q, sy = -sx * 0.6;
      ctx.drawImage(a, sx, sy);
      ctx.lineJoin = 'round';
      for (const [color, lw] of [['#000', 7], ['#fff', 3]] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        ctx.beginPath();
        for (const s of shards) {
          if (s.delay > q * 0.36) continue;
          ctx.moveTo(s.pts[0] + sx, s.pts[1] + sy);
          for (let i = 2; i < 6; i += 2) ctx.lineTo(s.pts[i] + sx, s.pts[i + 1] + sy);
          ctx.closePath();
        }
        ctx.stroke();
      }
      ctx.fillStyle = '#fff';
      ctx.globalAlpha = q ** 4 * 0.6;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
      return;
    }

    const q = (p - crack) / (1 - crack);
    drawScaled(ctx, b, 1.12 - 0.12 * easeOutCubic(q));
    ctx.fillStyle = '#000';
    ctx.globalAlpha = 0.5 * (1 - q);
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;

    for (const s of shards) {
      const tt = clamp((q - s.delay) / 0.65);
      if (tt >= 1) continue;
      const m = tt * tt;
      ctx.save();
      ctx.globalAlpha = 1 - clamp((tt - 0.7) / 0.3);
      ctx.translate(s.cx + s.vx * m * 1500, s.cy + s.vy * m * 1500 + m * m * 900);
      ctx.rotate(s.vr * m);
      ctx.scale(1 + 0.25 * m, 1 + 0.25 * m);
      ctx.translate(-s.cx, -s.cy);
      polyPath(ctx, s.pts);
      ctx.save();
      ctx.clip();
      ctx.drawImage(a, s.bx, s.by, s.bw, s.bh, s.bx, s.by, s.bw, s.bh);
      ctx.restore();
      ctx.strokeStyle = tt > 0 ? accent : '#fff';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }

    if (q < 0.15) {
      ctx.fillStyle = '#fff';
      ctx.globalAlpha = (1 - q / 0.15) * 0.6;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
  },
};
