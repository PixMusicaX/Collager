import { W, H } from '../util';

/** Draw a W×H frame scaled around the center (plus optional offset). */
export function drawScaled(ctx: CanvasRenderingContext2D, img: CanvasImageSource, s: number, ox = 0, oy = 0) {
  if (s === 1 && !ox && !oy) {
    ctx.drawImage(img, 0, 0, W, H);
    return;
  }
  ctx.save();
  ctx.translate(W / 2 + ox, H / 2 + oy);
  ctx.scale(s, s);
  ctx.drawImage(img, -W / 2, -H / 2, W, H);
  ctx.restore();
}

export function polyPath(ctx: CanvasRenderingContext2D, pts: number[]) {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
}

const patterns = new Map<string, CanvasPattern>();

/** Repeating halftone-dot pattern. */
export function halftone(ctx: CanvasRenderingContext2D, color: string, size = 22, r = 5.5): CanvasPattern {
  const key = `${color}|${size}|${r}`;
  let pat = patterns.get(key);
  if (!pat) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d')!;
    g.fillStyle = color;
    g.beginPath();
    g.arc(size / 4, size / 4, r, 0, Math.PI * 2);
    g.arc((size * 3) / 4, (size * 3) / 4, r, 0, Math.PI * 2);
    g.fill();
    pat = ctx.createPattern(c, 'repeat')!;
    patterns.set(key, pat);
  }
  return pat;
}

/** Full-frame color inversion: P5's one-frame "impact" flash. */
export function invert(ctx: CanvasRenderingContext2D, alpha = 1) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'difference';
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

/** Red tint that keeps blacks black, like P5's battle/menu backdrops. */
export function tint(ctx: CanvasRenderingContext2D, color: string, alpha: number) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

/** Text with a thick outline (stroke first, then fill). */
export function outlinedText(
  ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fill: string, stroke: string, lw: number,
) {
  ctx.lineJoin = 'round';
  ctx.lineWidth = lw;
  ctx.strokeStyle = stroke;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

export const pick =<T>(rng: () => number, arr: T[]): T => arr[Math.floor(rng() * arr.length)];
