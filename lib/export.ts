import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import { activeVideos, renderFrame } from "./render";
import type { FontSet } from "./text";
import { FPS, REEL_H, REEL_W, type Project, type Timeline } from "./types";

export interface ExportResult {
  blob: Blob;
  ext: "mp4" | "webm" | "png";
  engine: "webcodecs" | "recorder" | "image";
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function seek(v: HTMLVideoElement, time: number) {
  if (Math.abs(v.currentTime - time) < 0.002 && v.readyState >= 2) return Promise.resolve();
  return new Promise<void>((res) => {
    const done = () => { v.removeEventListener("seeked", done); clearTimeout(timer); res(); };
    const timer = setTimeout(done, 2000);
    v.addEventListener("seeked", done);
    v.currentTime = time;
  });
}

function makeCanvas() {
  const c = document.createElement("canvas");
  c.width = REEL_W;
  c.height = REEL_H;
  return c;
}

async function pickCodec(): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === "undefined") return null;
  for (const codec of ["avc1.640028", "avc1.4d0028", "avc1.640032", "avc1.42e032"]) {
    const config: VideoEncoderConfig = {
      codec,
      width: REEL_W,
      height: REEL_H,
      bitrate: 10_000_000,
      framerate: FPS,
      avc: { format: "avc" },
    };
    try {
      const s = await VideoEncoder.isConfigSupported(config);
      if (s.supported) return config;
    } catch { /* try next */ }
  }
  return null;
}

/** Frame-accurate, faster-than-realtime MP4 export via WebCodecs. */
async function exportWebCodecs(
  config: VideoEncoderConfig,
  project: Project, tl: Timeline, fonts: FontSet,
  onProgress: (p: number) => void, signal: AbortSignal,
): Promise<ExportResult> {
  const canvas = makeCanvas();
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: "avc", width: REEL_W, height: REEL_H, frameRate: FPS },
    fastStart: "in-memory",
  });
  let failure: unknown = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => { failure = e; },
  });
  encoder.configure(config);
  Object.values(project.media).forEach((m) => m.video?.pause());

  const frames = Math.ceil(tl.total * FPS);
  for (let i = 0; i < frames; i++) {
    if (signal.aborted) { encoder.close(); throw new DOMException("Export cancelled", "AbortError"); }
    if (failure) throw failure;
    const t = i / FPS;
    for (const { media, time } of activeVideos(project, tl, t)) await seek(media.video!, time);
    renderFrame(ctx, project, tl, t, fonts);
    const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
    encoder.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
    frame.close();
    while (encoder.encodeQueueSize > 8) await sleep(4);
    if (i % 3 === 0) { onProgress(i / frames); await sleep(0); }
  }
  await encoder.flush();
  encoder.close();
  if (failure) throw failure;
  muxer.finalize();
  onProgress(1);
  return { blob: new Blob([muxer.target.buffer], { type: "video/mp4" }), ext: "mp4", engine: "webcodecs" };
}

/** Realtime fallback for browsers without WebCodecs H.264 encoding. */
async function exportRecorder(
  project: Project, tl: Timeline, fonts: FontSet,
  onProgress: (p: number) => void, signal: AbortSignal,
): Promise<ExportResult> {
  const canvas = makeCanvas();
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const mime = ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find((m) =>
    MediaRecorder.isTypeSupported(m),
  );
  if (!mime) throw new Error("This browser can't record video. Try a recent Chrome, Edge or Safari.");
  renderFrame(ctx, project, tl, 0, fonts);
  const stream = canvas.captureStream(FPS);
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 10_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((r) => (rec.onstop = () => r()));
  rec.start(250);
  const t0 = performance.now();
  await new Promise<void>((resolve) => {
    const tick = () => {
      const t = (performance.now() - t0) / 1000;
      if (signal.aborted || t >= tl.total) return resolve();
      const active = activeVideos(project, tl, t);
      const ids = new Set(active.map((a) => a.media.id));
      Object.values(project.media).forEach((m) => { if (m.video && !ids.has(m.id)) m.video.pause(); });
      for (const { media, time } of active) {
        const v = media.video!;
        if (Math.abs(v.currentTime - time) > 0.3) v.currentTime = time;
        if (v.paused) v.play().catch(() => {});
      }
      renderFrame(ctx, project, tl, t, fonts);
      onProgress(t / tl.total);
      requestAnimationFrame(tick);
    };
    tick();
  });
  rec.stop();
  await stopped;
  stream.getTracks().forEach((t) => t.stop());
  Object.values(project.media).forEach((m) => m.video?.pause());
  if (signal.aborted) throw new DOMException("Export cancelled", "AbortError");
  onProgress(1);
  const isMp4 = mime.startsWith("video/mp4");
  return { blob: new Blob(chunks, { type: mime.split(";")[0] }), ext: isMp4 ? "mp4" : "webm", engine: "recorder" };
}

export async function exportReel(
  project: Project, tl: Timeline, fonts: FontSet,
  onProgress: (p: number) => void, signal: AbortSignal,
): Promise<ExportResult> {
  if (tl.total <= 0) {
    // A still with no video is simply a full-resolution image.
    const canvas = makeCanvas();
    renderFrame(canvas.getContext("2d", { alpha: false })!, project, tl, 0, fonts);
    const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Could not encode image"))), "image/png"));
    onProgress(1);
    return { blob, ext: "png", engine: "image" };
  }
  const config = await pickCodec();
  if (config) {
    try {
      return await exportWebCodecs(config, project, tl, fonts, onProgress, signal);
    } catch (e) {
      if ((e as Error)?.name === "AbortError") throw e;
      console.warn("WebCodecs export failed, falling back to MediaRecorder", e);
    }
  }
  return exportRecorder(project, tl, fonts, onProgress, signal);
}
