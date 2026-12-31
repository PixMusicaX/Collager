import type { Weather } from './types';
import { W, H, TAU, clamp, easeOutBack, mulberry32 } from './util';
import { halftone, outlinedText, polyPath } from './transitions/common';
import { drawLetter, layoutRansom } from './ransomText';
import { bodyFamily } from './fonts';

export const WEATHERS: { id: Weather; label: string }[] = [
  { id: 'sun', label: '☀ Sunny' },
  { id: 'cloud', label: '☁ Cloudy' },
  { id: 'rain', label: '☂ Rain' },
  { id: 'snow', label: '❄ Snow' },
];

export const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
export const MONTHS = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
const TIMES = ['EARLY MORNING', 'MORNING', 'LUNCHTIME', 'AFTERNOON', 'AFTER SCHOOL', 'EVENING', 'LATE NIGHT'];

function drawWeather(ctx: CanvasRenderingContext2D, kind: Weather, x: number, y: number, r: number, accent: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = 'round';
  if (kind === 'sun') {
    ctx.rotate(0.2);
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU, rr = i % 2 ? r * 0.72 : r * 1.25;
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.6, 0, TAU);
    ctx.fillStyle = accent;
    ctx.fill();
  } else {
    const blobs: [number, number, number][] = [[-r * 0.55, r * 0.1, r * 0.5], [r * 0.05, -r * 0.2, r * 0.68], [r * 0.6, r * 0.12, r * 0.48]];
    for (const [lw, color] of [[14, '#000'], [0, '#fff']] as const) {
      ctx.beginPath();
      for (const [bx, by, br] of blobs) {
        ctx.moveTo(bx + br, by);
        ctx.arc(bx, by, br, 0, TAU);
      }
      if (lw) { ctx.lineWidth = lw; ctx.strokeStyle = color; ctx.stroke(); }
      else { ctx.fillStyle = color; ctx.fill(); }
    }
    if (kind === 'rain') {
      ctx.strokeStyle = '#3d8bff';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = -1; i <= 1; i++) {
        ctx.moveTo(i * r * 0.5, r * 0.75);
        ctx.lineTo(i * r * 0.5 - r * 0.2, r * 1.2);
      }
      ctx.stroke();
    } else if (kind === 'snow') {
      // Six-armed flakes: black outline pass, then white.
      ctx.lineCap = 'round';
      for (const [lw, color] of [[9, '#000'], [4, '#fff']] as const) {
        ctx.lineWidth = lw;
        ctx.strokeStyle = color;
        ctx.beginPath();
        for (const fx of [-0.55, 0, 0.55]) {
          const cx = fx * r, cy = r * (fx ? 0.95 : 1.15), fr = r * 0.2;
          for (let k = 0; k < 3; k++) {
            const a = (k / 3) * Math.PI;
            ctx.moveTo(cx - Math.cos(a) * fr, cy - Math.sin(a) * fr);
            ctx.lineTo(cx + Math.cos(a) * fr, cy + Math.sin(a) * fr);
          }
        }
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

/**
 * Time-of-day label for photo `j` of `n` photos on the same day, spread evenly
 * from EARLY MORNING (first photo) to LATE NIGHT (last photo).
 */
export function timeOfDay(j: number, n: number): string {
  if (n <= 1) return 'DAYTIME';
  return TIMES[Math.round((clamp(j, 0, n - 1) * (TIMES.length - 1)) / (n - 1))];
}

/** The top-left in-game calendar widget: big M/D, weekday tag, weather icon and time-of-day strip. */
export function drawDateHud(
  ctx: CanvasRenderingContext2D, date: Date, tod: string, weather: Weather, accent: string, font: string, alpha = 1,
) {
  if (alpha <= 0) return;
  const md = `${date.getMonth() + 1}/${date.getDate()}`;
  const wd = DAYS[date.getDay()];

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(64, 70);
  ctx.rotate(-0.08);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  ctx.font = `170px ${font}`;
  const mdW = ctx.measureText(md).width;
  outlinedText(ctx, md, 12, 172, accent, '#000', 20);
  outlinedText(ctx, md, 0, 160, '#fff', '#000', 20);

  ctx.save();
  ctx.translate(mdW + 34, 76);
  ctx.rotate(0.1);
  ctx.font = `64px ${font}`;
  const ww = ctx.measureText(wd).width;
  polyPath(ctx, [-16, -60, ww + 20, -68, ww + 14, 14, -12, 20]);
  ctx.fillStyle = '#000';
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.fillStyle = date.getDay() === 0 ? accent : date.getDay() === 6 ? '#3d8bff' : '#fff';
  ctx.fillText(wd, 0, 0);
  ctx.restore();

  drawWeather(ctx, weather, mdW + 84, 138, 38, accent);

  ctx.save();
  ctx.translate(26, 236);
  ctx.transform(1, 0, -0.3, 1, 0, 0);
  ctx.font = `46px ${font}`;
  const tw = ctx.measureText(tod).width;
  ctx.fillStyle = '#000';
  ctx.fillRect(-4, -46, tw + 44, 64);
  ctx.fillStyle = '#fff';
  ctx.fillRect(-12, -52, tw + 44, 62);
  ctx.fillStyle = '#000';
  ctx.fillText(tod, 10, 0);
  ctx.restore();

  ctx.restore();
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && ctx.measureText(next).width > maxW) {
      lines.push(cur);
      cur = word;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, maxLines);
}

/** P5 dialogue box: jagged black box, skewed name tag, typewriter text, blinking "next" arrow. */
export function drawCaption(
  ctx: CanvasRenderingContext2D, speaker: string, text: string, age: number, accent: string, nameFont: string,
) {
  const pop = clamp((age - 0.1) / 0.22);
  if (pop <= 0 || !text.trim()) return;
  const cx = 540, cy = 1650;
  const box = [46, 1500, 1022, 1468, 1038, 1800, 36, 1834];

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, easeOutBack(pop));
  ctx.translate(-cx, -cy);

  ctx.save();
  ctx.translate(16, 16);
  polyPath(ctx, box);
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.restore();
  polyPath(ctx, box);
  ctx.fillStyle = '#000';
  ctx.fill();
  polyPath(ctx, [68, 1520, 1000, 1490, 1012, 1782, 58, 1810]);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 5;
  ctx.stroke();

  if (speaker.trim()) {
    ctx.save();
    ctx.translate(92, 1474);
    ctx.rotate(-0.07);
    ctx.font = `66px ${nameFont}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const nw = ctx.measureText(speaker.toUpperCase()).width;
    polyPath(ctx, [-22, -64, nw + 40, -72, nw + 30, 14, -32, 22]);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = '#000';
    ctx.fillText(speaker.toUpperCase(), 6, 0);
    ctx.restore();
  }

  ctx.font = `700 54px ${bodyFamily()}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#fff';
  const lines = wrap(ctx, text.trim(), 880, 3);
  const total = lines.reduce((s, l) => s + l.length + 1, -1);
  let left = Math.max(0, Math.floor((age - 0.32) * 40));
  lines.forEach((line, i) => {
    if (left <= 0) return;
    ctx.fillText(line.slice(0, left), 104, 1606 + i * 74);
    left -= line.length + 1;
  });

  if (Math.floor((age - 0.32) * 40) >= total && Math.floor(age * 2.5) % 2 === 0) {
    polyPath(ctx, [948, 1752, 990, 1752, 969, 1784]);
    ctx.fillStyle = accent;
    ctx.fill();
  }
  ctx.restore();
}

function rays(ctx: CanvasRenderingContext2D, cx: number, cy: number, n: number, rot: number, color: string) {
  const R = Math.hypot(W, H);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < n; i += 2) {
    const a0 = rot + (i / n) * TAU, a1 = rot + ((i + 1) / n) * TAU;
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R);
    ctx.lineTo(cx + Math.cos(a1) * R, cy + Math.sin(a1) * R);
    ctx.closePath();
  }
  ctx.fill();
}

/** Intro / outro title slide. `age` is seconds since the slide's hold started. */
export function drawTitleCard(
  ctx: CanvasRenderingContext2D, kind: 'intro' | 'outro', text: string, age: number,
  accent: string, fonts: string[], seed: number,
) {
  const intro = kind === 'intro';
  ctx.fillStyle = intro ? accent : '#000';
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.globalAlpha = intro ? 0.85 : 0.55;
  rays(ctx, W / 2, H * 0.45, 28, age * 0.12, intro ? '#000' : accent);
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = 0.25;
  ctx.fillStyle = halftone(ctx, intro ? '#000' : accent, 24, 6);
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-0.2);
  ctx.fillStyle = intro ? '#fff' : accent;
  ctx.fillRect(-W * 1.5, -362, W * 3, 18);
  ctx.fillRect(-W * 1.5, 344, W * 3, 18);
  ctx.fillStyle = intro ? '#000' : '#fff';
  ctx.fillRect(-W * 1.5, -330, W * 3, 660);
  ctx.restore();

  const { letters, scale } = layoutRansom(ctx, text.trim() || 'TAKE YOUR TIME', mulberry32(seed), fonts, accent, {
    maxH: 620,
  });
  letters.forEach((l, k) => {
    const tk = 0.12 + (k / Math.max(letters.length, 1)) * 0.5;
    const pop = clamp((age - tk) / 0.08);
    if (pop > 0) drawLetter(ctx, l, easeOutBack(pop) * scale);
  });
}
