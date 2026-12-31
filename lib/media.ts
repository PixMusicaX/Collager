import type { MediaItem, RGB } from "./types";

// 1920 covers a full-bleed 1080x1920 frame; phones get a little less to stay under iOS memory caps.
const maxEdge = () => (isAppleMobile() ? 1600 : 1920);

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
  const heic2any = (await import("heic2any")).default;
  const out = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.92 });
  return Array.isArray(out) ? out[0] : out;
}

/** iPhone/iPad (incl. iPadOS that reports as Mac). */
export const isAppleMobile = () =>
  typeof navigator !== "undefined" &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => res(img);
    img.onerror = () => rej(new Error("Could not decode image"));
    img.src = src;
  });
}

/** Releases a canvas' backing store right away (iOS keeps it otherwise). */
function release(c: HTMLCanvasElement) {
  c.width = 0;
  c.height = 0;
}

/** Downscales into a JPEG-backed image element and frees the temporary canvas. */
async function compactImage(src: CanvasImageSource, w: number, h: number, edge: number) {
  const c = scaledCanvas(src, w, h, edge);
  const width = c.width, height = c.height;
  const blob = await new Promise<Blob>((res, rej) =>
    c.toBlob((b) => (b ? res(b) : rej(new Error("Could not encode image"))), "image/jpeg", 0.92),
  );
  release(c);
  const url = URL.createObjectURL(blob);
  const img = await loadImage(url);
  return { img, url, width, height };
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
  release(c);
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
  const c = scaledCanvas(src, w, h, 320);
  const url = c.toDataURL("image/jpeg", 0.8);
  release(c);
  return url;
}

async function importImage(file: File): Promise<MediaItem> {
  // Safari decodes HEIC itself; everywhere else falls back to heic2any (WASM).
  let url = URL.createObjectURL(file);
  let img: HTMLImageElement;
  try {
    img = await loadImage(url);
  } catch (e) {
    URL.revokeObjectURL(url);
    if (!isHeic(file)) throw e;
    url = URL.createObjectURL(await heicToBlob(file));
    img = await loadImage(url);
  }
  try {
    const w = img.naturalWidth, h = img.naturalHeight;
    const work = await compactImage(img, w, h, maxEdge());
    return {
      id: uid(),
      kind: "image",
      name: file.name,
      bitmap: work.img,
      bitmapUrl: work.url,
      tiny: makeTiny(work.img, work.width, work.height),
      thumbUrl: thumbUrlOf(work.img, work.width, work.height),
      width: work.width,
      height: work.height,
      palette: extractPalette(work.img, work.width, work.height),
    };
  } finally {
    URL.revokeObjectURL(url);
    img.removeAttribute("src");
  }
}

function once(el: HTMLElement, ev: string, timeout = 15000) {
  return new Promise<void>((res, rej) => {
    const t = setTimeout(() => rej(new Error(`Timed out waiting for ${ev}`)), timeout);
    el.addEventListener(ev, () => { clearTimeout(t); res(); }, { once: true });
    el.addEventListener("error", () => { clearTimeout(t); rej(new Error("Video could not be decoded")); }, { once: true });
  });
}

function videoPool() {
  let pool = document.getElementById("collager26-video-pool");
  if (!pool) {
    pool = document.createElement("div");
    pool.id = "collager26-video-pool";
    pool.setAttribute("aria-hidden", "true");
    pool.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;overflow:hidden;opacity:0;pointer-events:none;";
    document.body.appendChild(pool);
  }
  return pool;
}

async function importVideo(file: File): Promise<MediaItem> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.setAttribute("playsinline", "");
  video.setAttribute("muted", "");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.crossOrigin = "anonymous";
  video.src = url;
  videoPool().appendChild(video);
  await once(video, "loadedmetadata");
  const w = video.videoWidth, h = video.videoHeight;
  // Poster from ~0.4s in, to skip black first frames.
  video.currentTime = Math.min(0.4, (video.duration || 1) / 3);
  await once(video, "seeked");
  const poster = await compactImage(video, w, h, 1280);
  return {
    id: uid(),
    kind: "video",
    name: file.name,
    bitmap: poster.img,
    bitmapUrl: poster.url,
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
  let m: MediaItem;
  if (isVideo(file)) m = await importVideo(file);
  else if (isImage(file)) m = await importImage(file);
  else throw new Error(`${file.name}: unsupported file type`);
  m.file = file;
  return m;
}

export function disposeMedia(m: MediaItem) {
  if (m.videoUrl) URL.revokeObjectURL(m.videoUrl);
  if (m.bitmapUrl) URL.revokeObjectURL(m.bitmapUrl);
  if (m.video) {
    m.video.pause();
    m.video.removeAttribute("src");
    m.video.load();
    m.video.remove();
  }
}
