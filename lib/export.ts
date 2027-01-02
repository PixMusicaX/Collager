import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, canEncodeVideo } from "mediabunny";
import { activeVideos, renderFrame } from "./render";
import type { FontSet } from "./text";
import { frameSize, type Project, type Timeline } from "./types";

/** More frames need more bits for the same look. */
const bitrateFor = (project: Project) => (project.fps === 60 ? 16_000_000 : 10_000_000);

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

function makeCanvas(project: Project) {
  const { w, h } = frameSize(project);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

async function canUseMediabunny(project: Project) {
  if (typeof VideoEncoder === "undefined") return false;
  try {
    const { w, h } = frameSize(project);
    return await canEncodeVideo("avc", { width: w, height: h, bitrate: bitrateFor(project) });
  } catch {
    return false;
  }
}

/** Frame-accurate, faster-than-realtime MP4 export via WebCodecs (through Mediabunny). */
async function exportWebCodecs(
  project: Project, tl: Timeline, fonts: FontSet,
  onProgress: (p: number) => void, signal: AbortSignal, prepare?: (t: number) => Promise<void>,
): Promise<ExportResult> {
  const canvas = makeCanvas(project);
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: "in-memory" }),
    target: new BufferTarget(),
  });
  const FPS = project.fps;
  const source = new CanvasSource(canvas, { codec: "avc", bitrate: bitrateFor(project), keyFrameInterval: 2 });
  output.addVideoTrack(source, { frameRate: FPS });
  await output.start();
  Object.values(project.media).forEach((m) => m.video?.pause());

  const frames = Math.ceil(tl.total * FPS);
  try {
    for (let i = 0; i < frames; i++) {
      if (signal.aborted) throw new DOMException("Export cancelled", "AbortError");
      const t = i / FPS;
      await prepare?.(t);
      for (const { media, time } of activeVideos(project, tl, t)) await seek(media.video!, time);
      renderFrame(ctx, project, tl, t, fonts);
      // Resolves once the encoder and muxer are ready for more: built-in backpressure.
      await source.add(t, 1 / FPS);
      if (i % 3 === 0) { onProgress(i / frames); await sleep(0); }
    }
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  }
  onProgress(1);
  return { blob: new Blob([output.target.buffer!], { type: "video/mp4" }), ext: "mp4", engine: "webcodecs" };
}

/** Realtime fallback for browsers without WebCodecs H.264 encoding. */
async function exportRecorder(
  project: Project, tl: Timeline, fonts: FontSet,
  onProgress: (p: number) => void, signal: AbortSignal,
): Promise<ExportResult> {
  const canvas = makeCanvas(project);
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const mime = ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find((m) =>
    MediaRecorder.isTypeSupported(m),
  );
  if (!mime) throw new Error("This browser can't record video. Try a recent Chrome, Edge or Safari.");
  renderFrame(ctx, project, tl, 0, fonts);
  const FPS = project.fps;
  const stream = canvas.captureStream(FPS);
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrateFor(project) });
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
      for (const { media, time, hold } of active) {
        const v = media.video!;
        if (hold) {
          if (!v.paused) v.pause();
          if (Math.abs(v.currentTime - time) > 0.03) v.currentTime = time;
          continue;
        }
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
  /** Loads anything a frame needs before it is drawn. */
  prepare?: (t: number) => Promise<void>,
): Promise<ExportResult> {
  if (tl.total <= 0) {
    // A still with no video is simply a full-resolution image.
    const canvas = makeCanvas(project);
    renderFrame(canvas.getContext("2d", { alpha: false })!, project, tl, 0, fonts);
    const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Could not encode image"))), "image/png"));
    onProgress(1);
    return { blob, ext: "png", engine: "image" };
  }
  if (await canUseMediabunny(project)) {
    try {
      return await exportWebCodecs(project, tl, fonts, onProgress, signal, prepare);
    } catch (e) {
      if ((e as Error)?.name === "AbortError") throw e;
      console.warn("WebCodecs export failed, falling back to MediaRecorder", e);
    }
  }
  return exportRecorder(project, tl, fonts, onProgress, signal);
}
