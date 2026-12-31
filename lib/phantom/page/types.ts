export interface Photo {
  id: string;
  name: string;
  bmp: ImageBitmap;
  thumb: string;
  kb: number;
  caption: string;
  /** Days the in-game date jumps forward when this photo starts (0 = same day). */
  dayStep: number;
  /** Weather from this photo on ('' = keep whatever was set before). */
  weather: Weather | '';
  /** The file it came from, kept so projects can be saved with their originals. */
  file?: File;
}

import type { Weather } from '../types';
export type { Weather };

export type Slide = { kind: 'photo'; photo: Photo } | { kind: 'intro' } | { kind: 'outro' };

export interface Cut {
  type: string;
  seed: number;
  locked: boolean;
}

export interface Settings {
  photoDur: number;
  transDur: number;
  fps: number;
  kenBurns: boolean;
  accent: string;
  text: string;
  headlineFont: string;
  mixFallback: boolean;
  seed: number;
  bitrate: number;
  pool: string[];
  introOn: boolean;
  introText: string;
  outroOn: boolean;
  outroText: string;
  hudDate: boolean;
  startDate: string;
  startWeather: Weather;
  captions: boolean;
  speaker: string;
}

