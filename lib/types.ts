export const REEL_W = 1080;
export const REEL_H = 1920;
/** Default export frame rate; projects can pick 30 or 60. */
export const FPS = 30;
export type FrameRate = 30 | 60;
export const MAX_ITEMS = 100;
/** When any video is in the reel, the whole reel is capped at this length. */
export const VIDEO_REEL_CAP = 20;

export type RGB = [number, number, number];

export interface MediaItem {
  id: string;
  kind: "image" | "video";
  name: string;
  /** Downscaled bitmap for images, poster frame for videos. */
  bitmap: CanvasImageSource;
  /** Object URL backing `bitmap` when it is an image element. */
  bitmapUrl?: string;
  /** Tiny version, upscaled at draw time for a cheap, beautiful blur. */
  tiny: HTMLCanvasElement;
  thumbUrl: string;
  width: number;
  height: number;
  /** Dominant colors, most vivid first. */
  palette: RGB[];
  video?: HTMLVideoElement;
  videoUrl?: string;
  duration?: number;
  trimStart?: number;
  /** The file it came from, kept so projects can be saved with their originals. */
  file?: File;
}

export type TextStyleId = "classic" | "pill" | "neon" | "typewriter" | "editorial" | "strong";

export interface TextSpec {
  text: string;
  style: TextStyleId;
  /** null = auto, derived from the surrounding photos' palette. */
  color: string | null;
  /** Position of the text block center, 0..1 of the frame. */
  x: number;
  y: number;
  size: number; // 0.6 .. 1.6 multiplier
  align: "left" | "center" | "right";
}

export type LayoutId =
  | "hero"
  | "framed"
  | "stack"
  | "tilt-pair"
  | "trio"
  | "filmstrip"
  | "grid"
  | "scatter"
  | "mosaic";

export interface CollageScene {
  id: string;
  kind: "collage";
  mediaIds: string[];
  layout: LayoutId;
  /** Optional manual duration in seconds. */
  duration?: number;
  caption?: TextSpec;
  seed: number;
}

export type CardBackground = "palette" | "blur" | "solid";

export interface TextScene {
  id: string;
  kind: "text";
  text: TextSpec;
  background: CardBackground;
  solid: string;
  duration?: number;
  seed: number;
}

export type Scene = CollageScene | TextScene;

export type StillStyleId = "pile" | "scrapbook" | "masonry" | "contact" | "spotlight";
export type StillBackdrop = "palette" | "paper" | "solid";

export interface StillSettings {
  style: StillStyleId;
  seed: number;
  caption?: TextSpec;
  backdrop: StillBackdrop;
  solid: string;
}

/** Longest a still-with-video export runs. */
export const STILL_VIDEO_CAP = 20;

export type VibeId = "natural" | "film" | "dream" | "mono" | "velvet";
export type PaceId = "chill" | "groove" | "snap";

export type ModeId = "reel" | "still" | "nest" | "travel";

/** Weather in the Royal HUD (shared with lib/phantom). */
export type PhantomWeather = "sun" | "cloud" | "rain" | "snow";

export interface NestPhoto {
  /** Big title drawn on this photo (it shrinks away with the photo). */
  headline: string;
  /** Where this photo's window (the previous frame) ends up; unset = seeded spot. */
  target?: { x: number; y: number };
  /** Framing: which part of the photo shows (0..1 each way; 0.5 = centred). */
  focus?: { x: number; y: number };
  /** Framing: zoom into the photo, 1 = just fills the frame. */
  zoom?: number;
  /** Where the overlay text sits while this photo leads (overrides the video's spot). */
  textPos?: { x: number; y: number };
  /** Where this photo's headline sits (centre x, top y); default top centre. */
  headlinePos?: { x: number; y: number };
}

export type NestAspect = "portrait" | "square" | "landscape";

/**
 * Nest: every photo holds the whole previous frame as a window that shrinks
 * in steps, so the video keeps zooming out through your photos.
 */
export interface NestSettings {
  aspect: NestAspect;
  /** Seconds each photo leads. */
  perPhoto: number;
  /** Window steps per second (the reference edit snaps 6 times a second). */
  stepRate: number;
  /** Size of the previous frame at the cut, 0..1 of the frame. */
  insetStart: number;
  /** Each step shrinks the window by this factor. */
  shrink: number;
  /** "stepped" snaps like the reference; "smooth" glides. */
  motion: "stepped" | "smooth";
  /** Seeds the window spots you haven't placed. */
  seed: number;
  shadow: boolean;
  textOn: boolean;
  left: string;
  right: string;
  /** Where the overlay text sits for the whole video (its centre); unset = middle. */
  textPos?: { x: number; y: number };
  headlineColor: string;
  photos: Record<string, NestPhoto>;
}

export type TravelMapStyle = "paper" | "mist" | "sea" | "night";
/** The shape a photo is cropped to; "auto" keeps the photo's own. */
export type PhotoShape = "auto" | "square" | "portrait" | "landscape";

export interface TravelPhoto {
  /** Where it was taken; unset = left out of the slideshow. */
  loc?: { lat: number; lng: number };
  /** Whether the location came from the photo's own GPS or was set by hand. */
  source?: "photo" | "manual";
  /** The name shown at its stop. */
  place?: string;
  /** When it was taken (for sorting), from the photo. */
  takenAt?: number;
  /** Overrides the page's default shape. */
  shape?: PhotoShape;
  /** Size multiplier for this photo. */
  size?: number;
  /** Which part shows when cropped, along the cropped direction (0..1; 0.5 = centred). */
  crop?: number;
}

/** Travel: a slideshow over a faded map that moves along the route from stop to stop. */
export interface TravelSettings {
  aspect: NestAspect;
  shape: PhotoShape;
  /** Photo size multiplier. */
  size: number;
  tilt: boolean;
  style: TravelMapStyle;
  /** How far the map sinks back, 0..1. */
  fade: number;
  towns: boolean;
  /** OpenStreetMap street tiles (the only thing that leaves the device: which area to draw). */
  streets: boolean;
  /** How close the map sits at each stop, 1 = automatic. */
  zoom: number;
  /** Open and close on the whole route. */
  overview: boolean;
  line: "dashed" | "solid" | "dotted";
  curved: boolean;
  /** null = the map style's own colour. */
  routeColor: string | null;
  labels: boolean;
  title: string;
  subtitle: string;
  /** Seconds each photo shows, and seconds to travel to the next stop (far ones take longer). */
  perPhoto: number;
  perLeg: number;
  photos: Record<string, TravelPhoto>;
}

/** Output frame size: Nest and Travel can be portrait, square or landscape; everything else is 1080×1920. */
export function frameSize(p: Pick<Project, "mode" | "nest" | "travel">): { w: number; h: number } {
  if (p.mode === "nest" || p.mode === "travel") {
    const { aspect } = p[p.mode];
    if (aspect === "square") return { w: 1080, h: 1080 };
    if (aspect === "landscape") return { w: 1920, h: 1080 };
  }
  return { w: REEL_W, h: REEL_H };
}

/** Most photos one collage scene can hold. */
export const MAX_PER_SCENE = 9;

export interface ReelStructure {
  /** Photos per scene; 0 = let the director vary it. */
  perScene: number;
  /** Layout for every scene, where the photo count allows; "auto" = mix. */
  layout: LayoutId | "auto";
}

export interface Project {
  mode: ModeId;
  still: StillSettings;
  nest: NestSettings;
  travel: TravelSettings;
  /** Export frame rate. */
  fps: FrameRate;
  structure: ReelStructure;
  media: Record<string, MediaItem>;
  order: string[];
  scenes: Scene[];
  vibe: VibeId;
  pace: PaceId;
  grain: boolean;
}

/** A scene placed on the timeline. */
export interface TimedScene {
  scene: Scene;
  start: number;
  duration: number;
  index: number;
}

export interface Timeline {
  items: TimedScene[];
  total: number;
  capped: boolean;
}
