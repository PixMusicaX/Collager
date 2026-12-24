export const REEL_W = 1080;
export const REEL_H = 1920;
export const FPS = 30;
export const MAX_ITEMS = 25;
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

export type ModeId = "reel" | "still";

/** Most photos one collage scene can hold. */
export const MAX_PER_SCENE = 5;

export interface ReelStructure {
  /** Photos per scene; 0 = let the director vary it. */
  perScene: number;
  /** Layout for every scene, where the photo count allows; "auto" = mix. */
  layout: LayoutId | "auto";
}

export interface Project {
  mode: ModeId;
  still: StillSettings;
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
