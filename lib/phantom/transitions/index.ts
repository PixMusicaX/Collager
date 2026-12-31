import type { Transition } from '../types';
import { slash } from './slash';
import { starburst } from './starburst';
import { shatter } from './shatter';
import { callingCard } from './callingCard';
import { ransom } from './ransom';
import { stripes } from './stripes';
import { punch } from './punch';
import { menu } from './menu';
import { pauseMenu } from './pauseMenu';
import { calendar } from './calendar';
import { cutin } from './cutin';
import { banner } from './banner';

export const TRANSITIONS: Transition[] = [
  pauseMenu, calendar, cutin, banner,
  slash, starburst, shatter, callingCard, ransom, stripes, punch, menu,
];
export const TRANSITION_MAP: Record<string, Transition> = Object.fromEntries(TRANSITIONS.map((t) => [t.id, t]));
