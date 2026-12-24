import type { MediaItem, RGB } from "./types";

const MAX_EDGE = 2048;

let idCounter = 0;
export const uid = (p = "m") => `${p}${Date.now().toString(36)}${(idCounter++).toString(36)}`;

export function isHeic(file: File) {
  const t = file.type.toLowerCase();
  return t === "image/heic" || t === "image/heif" || /\.(heic|heif)$/i.test(file.name);
}

export function isVideo(file: File) {
  return file.type.startsWith("video/") || /\.(mp4|mov|m4v|webm)$/i.test(file.name);
}

export function isImage(file: File) {
  return file.type.startsWith("image/") || isHeic(file) || /\.(jpe?g|png|webp|gif|avif)$/i.test(file.name);
}

async function heicToBlob(file: File): Promise<Blob> {
  // Safari can decode HEIC natively; try that first because it is much faster.
  try {
    const bmp = await createImageBitmap(file);
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    c.getContext("2d")!.drawImage(bmp, 0, 0);
    bmp.close();
    return await new Promise<Blob>((res, rej) =>
      c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob failed"))), "image/jpeg", 0.92),
    );
  } catch {
    const heic2any = (await import("heic2any")).default;
    const out = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.92 });
    return Array.isArray(out) ? out[0] : out;
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => res(img);
    img.onerror = () => rej(new Error("Could not decode image"));
    img.src = src;
  });
}

function scaledCanvas(src: CanvasImageSource, w: number, h: number, maxEdge: number) {
  const s = Math.min(1, maxEdge / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * s));
  c.height = Math.max(1, Math.round(h * s));
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/** Extracts a small palette, ranking colors by frequency and vividness. */
export function extractPalette(src: CanvasImageSource, w: number, h: number): RGB[] {
  const c = scaledCanvas(src, w, h, 48);
  const data = c.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data;
  const buckets = new Map<number, { r: number; g: number; b: number; n: number }>();
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const e = buckets.get(key) ?? { r: 0, g: 0, b: 0, n: 0 };
    e.r += r; e.g += g; e.b += b; e.n++;
    buckets.set(key, e);
  }
  const scored = [...buckets.values()].map((e) => {
    const rgb: RGB = [e.r / e.n, e.g / e.n, e.b / e.n];
    const max = Math.max(...rgb), min = Math.min(...rgb);
    const sat = max === 0 ? 0 : (max - min) / max;
    const light = max / 255;
    const score = e.n * (0.35 + sat * 1.4) * (light < 0.12 || light > 0.97 ? 0.3 : 1);
    return { rgb, score };
  });
  scored.sort((a, b) => b.score - a.score);
  const out: RGB[] = [];
  for (const s of scored) {
    if (out.every((o) => dist(o, s.rgb) > 60)) out.push(s.rgb.map(Math.round) as RGB);
    if (out.length === 4) break;
  }
  while (out.length < 2) out.push([40, 40, 60]);
  return out;
}

const dist = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function makeTiny(src: CanvasImageSource, w: number, h: number) {
  return scaledCanvas(src, w, h, 40);
}

function thumbUrlOf(src: CanvasImageSource, w: number, h: number) {
  return scaledCanvas(src, w, h, 320).toDataURL("image/jpeg", 0.8);
}

async function importImage(file: File): Promise<MediaItem> {
  const blob = isHeic(file) ? await heicToBlob(file) : file;
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    const w = img.naturalWidth, h = img.naturalHeight;
    const bitmap = scaledCanvas(img, w, h, MAX_EDGE);
    return {
      id: uid(),
      kind: "image",
      name: file.name,
      bitmap,
      tiny: makeTiny(img, w, h),
      thumbUrl: thumbUrlOf(img, w, h),
      width: bitmap.width,
      height: bitmap.height,
      palette: extractPalette(img, w, h),
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function once(el: HTMLElement, ev: string, timeout = 15000) {
  return new Promise<void>((res, rej) => {
    const t = setTimeout(() => rej(new Error(`Timed out waiting for ${ev}`)), timeout);
    el.addEventListener(ev, () => { clearTimeout(t); res(); }, { once: true });
    el.addEventListener("error", () => { clearTimeout(t); rej(new Error("Video could not be decoded")); }, { once: true });
  });
}

async function importVideo(file: File): Promise<MediaItem> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.crossOrigin = "anonymous";
  video.src = url;
  await once(video, "loadeddata");
  const w = video.videoWidth, h = video.videoHeight;
  // Poster from ~0.4s in, to skip black first frames.
  video.currentTime = Math.min(0.4, (video.duration || 1) / 3);
  await once(video, "seeked");
  const poster = scaledCanvas(video, w, h, 1280);
  return {
    id: uid(),
    kind: "video",
    name: file.name,
    bitmap: poster,
    tiny: makeTiny(video, w, h),
    thumbUrl: thumbUrlOf(video, w, h),
    width: w,
    height: h,
    palette: extractPalette(video, w, h),
    video,
    videoUrl: url,
    duration: video.duration,
    trimStart: 0,
  };
}

export async function importFile(file: File): Promise<MediaItem> {
  if (isVideo(file)) return importVideo(file);
  if (isImage(file)) return importImage(file);
  throw new Error(`${file.name}: unsupported file type`);
}

export function disposeMedia(m: MediaItem) {
  if (m.videoUrl) URL.revokeObjectURL(m.videoUrl);
  if (m.video) {
    m.video.pause();
    m.video.removeAttribute("src");
    m.video.load();
  }
}
