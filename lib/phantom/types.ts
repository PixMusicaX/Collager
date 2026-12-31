import type { PhantomWeather as Weather } from '../types';
export type { Weather };

export interface TransitionCtx {
  ctx: CanvasRenderingContext2D;
  /** Outgoing frame (W×H). */
  a: HTMLCanvasElement;
  /** Incoming frame (W×H). */
  b: HTMLCanvasElement;
  /** Progress 0..1. Must show `a` untouched at 0 and `b` untouched at 1. */
  p: number;
  /** Fresh per frame from the cut seed, so draws are deterministic. */
  rng: () => number;
  seed: number;
  accent: string;
  text: string;
  /** CSS font-family list. */
  headlineFont: string;
  /** CSS font-family lists for ransom letters. */
  fonts: string[];
  /** In-game dates of the outgoing / incoming slides. */
  dateA: Date;
  dateB: Date;
  /** Time-of-day labels of the outgoing / incoming slides. */
  todA: string;
  todB: string;
  weatherA: Weather;
  weatherB: Weather;
}

export interface Transition {
  id: string;
  name: string;
  draw(t: TransitionCtx): void;
}
