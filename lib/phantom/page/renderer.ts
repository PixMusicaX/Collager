import type { Cut, Photo, Settings, Slide, Weather } from './types';
import { W, H, clamp, hash, lerp, mulberry32, TAU } from '../util';
import { TRANSITIONS, TRANSITION_MAP } from '../transitions';
import { headlineFamily, ransomPool } from '../fonts';
import { drawCaption, drawDateHud, drawTitleCard, timeOfDay } from '../hud';

export function buildSlides(photos: Photo[], s: Settings): Slide[] {
  if (!photos.length) return [];
  return [
    ...(s.introOn ? [{ kind: 'intro' as const }] : []),
    ...photos.map((photo) => ({ kind: 'photo' as const, photo })),
    ...(s.outroOn ? [{ kind: 'outro' as const }] : []),
  ];
}

/** Timeline: [hold 0][trans 0→1][hold 1][trans 1→2]...[hold n-1] */
export function totalDuration(n: number, s: Settings): number {
  return n ? n * s.photoDur + (n - 1) * s.transDur : 0;
}
export const photoStart = (i: number, s: Settings) => i * (s.photoDur + s.transDur);
export const cutStart = (i: number, s: Settings) => photoStart(i, s) + s.photoDur;

function parseDate(str: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date();
}

/** The calendar transition is reserved for cuts into a photo that starts a new day. */
export const CALENDAR_ID = 'calendar';
export const startsNewDay = (sl: Slide | undefined) => sl?.kind === 'photo' && sl.photo.dayStep > 0;

/** In-game date of slide i: the start date plus every day jump up to and including slide i. */
export function slideDate(i: number, slides: Slide[], s: Settings): Date {
  let days = 0;
  for (let k = 0; k <= i && k < slides.length; k++) {
    const sl = slides[k];
    if (sl.kind === 'photo') days += sl.photo.dayStep;
  }
  const d = parseDate(s.startDate);
  d.setDate(d.getDate() + days);
  return d;
}

/** Weather of slide i: the start weather, overridden by each photo that sets one, carried forward until changed. */
export function slideWeather(i: number, slides: Slide[], s: Settings): Weather {
  let w = s.startWeather;
  for (let k = 0; k <= i && k < slides.length; k++) {
    const sl = slides[k];
    if (sl.kind === 'photo' && sl.photo.weather) w = sl.photo.weather;
  }
  return w;
}

/**
 * Time-of-day label of slide i: photos sharing a date run evenly from EARLY MORNING to LATE NIGHT.
 * The intro borrows the first photo's label, the outro the last one's.
 */
export function slideTimeOfDay(i: number, slides: Slide[]): string {
  const photoIdx: number[] = [];
  const dayOf: number[] = [];
  let days = 0;
  slides.forEach((sl, k) => {
    if (sl.kind === 'photo') {
      days += sl.photo.dayStep;
      photoIdx.push(k);
      dayOf.push(days);
    }
  });
  if (!photoIdx.length) return timeOfDay(0, 1);
  const kind = slides[i]?.kind;
  const p = kind === 'photo' ? photoIdx.indexOf(i) : kind === 'intro' ? 0 : photoIdx.length - 1;
  const sameDay = dayOf.filter((d) => d === dayOf[p]).length;
  const j = p - dayOf.indexOf(dayOf[p]);
  return timeOfDay(j, sameDay);
}

/** Cover-fit a photo into the frame, with optional Ken Burns drift across its on-screen life (prog 0..1). */
export function drawPhoto(ctx: CanvasRenderingContext2D, bmp: ImageBitmap, prog: number, seed: number, kenBurns: boolean) {
  const base = Math.max(W / bmp.width, H / bmp.height);
  let s = 1, ox = 0, oy = 0;
  if (kenBurns) {
    const r = mulberry32(seed);
    const lo = 1.04, hi = 1.12 + r() * 0.06;
    s = r() < 0.5 ? lerp(lo, hi, prog) : lerp(hi, lo, prog);
    const ang = r() * TAU, k = (prog - 0.5) * 2;
    const exX = (bmp.width * base * s - W) / 2, exY = (bmp.height * base * s - H) / 2;
    ox = Math.cos(ang) * k * Math.min(60, exX * 0.9);
    oy = Math.sin(ang) * k * Math.min(60, exY * 0.9);
  }
  const dw = bmp.width * base * s, dh = bmp.height * base * s;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(bmp, (W - dw) / 2 + ox, (H - dh) / 2 + oy, dw, dh);
}

function makeBuffer(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  return [c, c.getContext('2d')!];
}

export class Renderer {
  private a: HTMLCanvasElement;
  private b: HTMLCanvasElement;
  private ca: CanvasRenderingContext2D;
  private cb: CanvasRenderingContext2D;

  constructor(private ctx: CanvasRenderingContext2D) {
    [this.a, this.ca] = makeBuffer();
    [this.b, this.cb] = makeBuffer();
  }

  render(t: number, slides: Slide[], cuts: Cut[], s: Settings) {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    const n = slides.length;
    if (!n) return this.placeholder(s);

    const seg = s.photoDur + s.transDur;
    const i = clamp(Math.floor(t / seg), 0, n - 1);
    const local = t - i * seg;
    if (i === n - 1 || local < s.photoDur) {
      this.slide(ctx, slides, i, t, s);
      return;
    }

    const p = clamp((local - s.photoDur) / s.transDur);
    this.slide(this.ca, slides, i, t, s);
    this.slide(this.cb, slides, i + 1, t, s);
    const cut = cuts[i];
    const tr = startsNewDay(slides[i + 1]) ? TRANSITION_MAP[CALENDAR_ID] : TRANSITION_MAP[cut?.type] ?? TRANSITIONS[0];
    const seed = cut?.seed ?? 1;
    ctx.save();
    try {
      tr.draw({
        ctx, a: this.a, b: this.b, p, seed,
        rng: mulberry32(seed),
        accent: s.accent,
        text: s.text.trim() || 'TAKE YOUR HEART',
        headlineFont: headlineFamily(s.headlineFont),
        fonts: ransomPool(s.mixFallback),
        dateA: slideDate(i, slides, s),
        dateB: slideDate(i + 1, slides, s),
        todA: slideTimeOfDay(i, slides),
        todB: slideTimeOfDay(i + 1, slides),
        weatherA: slideWeather(i, slides, s),
        weatherB: slideWeather(i + 1, slides, s),
      });
    } catch (e) {
      console.error(`Transition "${tr.id}" failed`, e);
      ctx.drawImage(p < 0.5 ? this.a : this.b, 0, 0);
    }
    ctx.restore();
  }

  private slide(ctx: CanvasRenderingContext2D, slides: Slide[], i: number, t: number, s: Settings) {
    ctx.save();
    const sl = slides[i];
    const age = t - photoStart(i, s);
    if (sl.kind !== 'photo') {
      drawTitleCard(
        ctx, sl.kind, sl.kind === 'intro' ? s.introText : s.outroText, age,
        s.accent, ransomPool(s.mixFallback), hash(s.seed, sl.kind === 'intro' ? 1 : 2),
      );
    } else {
      const n = slides.length;
      const start = photoStart(i, s) - (i > 0 ? s.transDur : 0);
      const end = photoStart(i, s) + s.photoDur + (i < n - 1 ? s.transDur : 0);
      const ph = sl.photo;
      drawPhoto(ctx, ph.bmp, clamp((t - start) / (end - start)), hash(s.seed, ph.kb), s.kenBurns);
      const font = headlineFamily(s.headlineFont);
      if (s.hudDate) {
        drawDateHud(ctx, slideDate(i, slides, s), slideTimeOfDay(i, slides), slideWeather(i, slides, s), s.accent, font);
      }
      if (s.captions) drawCaption(ctx, s.speaker, ph.caption, age, s.accent, font);
    }
    ctx.restore();
  }

  private placeholder(s: Settings) {
    const ctx = this.ctx;
    ctx.fillStyle = '#0b0b0b';
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(-0.22);
    ctx.fillStyle = s.accent;
    ctx.fillRect(-W, -170, W * 2, 340);
    ctx.fillStyle = '#000';
    ctx.fillRect(-W, 150, W * 2, 40);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `150px ${headlineFamily(s.headlineFont)}`;
    ctx.fillText('DROP PHOTOS', 0, -20);
    ctx.font = `56px ${headlineFamily(s.headlineFont)}`;
    ctx.fillStyle = '#000';
    ctx.fillText('TAKE YOUR TIME', 0, 110);
    ctx.restore();
  }
}
