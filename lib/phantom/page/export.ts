import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, canEncodeVideo } from 'mediabunny';
import { W, H } from '../util';

export interface ExportOpts {
  canvas: HTMLCanvasElement;
  fps: number;
  duration: number;
  bitrate: number;
  drawFrame: (t: number) => void;
  onProgress: (f: number) => void;
  cancel: { requested: boolean };
}

export interface ExportResult {
  blob: Blob;
  ext: string;
}

export class CancelledError extends Error {}

export async function exportVideo(o: ExportOpts): Promise<ExportResult> {
  let ok = false;
  try {
    ok = typeof VideoEncoder !== 'undefined' && (await canEncodeVideo('avc', { width: W, height: H, bitrate: o.bitrate }));
  } catch { /* no WebCodecs */ }
  if (ok) {
    try {
      return await exportWebCodecs(o);
    } catch (e) {
      if (e instanceof CancelledError) throw e;
      console.warn('WebCodecs export failed, falling back to MediaRecorder', e);
    }
  }
  return exportRecorder(o);
}

/** Frame-exact offline encode: H.264 in MP4 (WebCodecs through Mediabunny). */
async function exportWebCodecs(o: ExportOpts): Promise<ExportResult> {
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const source = new CanvasSource(o.canvas, { codec: 'avc', bitrate: o.bitrate, keyFrameInterval: 2 });
  output.addVideoTrack(source, { frameRate: o.fps });
  await output.start();
  const total = Math.ceil(o.duration * o.fps);
  try {
    for (let i = 0; i < total; i++) {
      if (o.cancel.requested) throw new CancelledError('cancelled');
      const t = i / o.fps;
      o.drawFrame(t);
      await source.add(t, 1 / o.fps);
      if (i % 3 === 0) {
        o.onProgress(i / total);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  }
  o.onProgress(1);
  return { blob: new Blob([output.target.buffer!], { type: 'video/mp4' }), ext: 'mp4' };
}

/** Fallback for browsers without WebCodecs: real-time capture of the canvas. */
async function exportRecorder(o: ExportOpts): Promise<ExportResult> {
  const stream = o.canvas.captureStream(o.fps);
  const mime =
    ['video/mp4;codecs=avc1.64002a', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((m) =>
      MediaRecorder.isTypeSupported(m),
    ) ?? '';
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: o.bitrate });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((r) => (rec.onstop = () => r()));
  rec.start(250);

  const t0 = performance.now();
  await new Promise<void>((resolve) => {
    const step = () => {
      const t = (performance.now() - t0) / 1000;
      if (t >= o.duration || o.cancel.requested) {
        o.drawFrame(o.duration);
        resolve();
        return;
      }
      o.drawFrame(t);
      o.onProgress(t / o.duration);
      requestAnimationFrame(step);
    };
    step();
  });
  rec.stop();
  await stopped;
  stream.getTracks().forEach((tr) => tr.stop());
  if (o.cancel.requested) throw new CancelledError('cancelled');
  const type = mime.split(';')[0] || 'video/webm';
  return { blob: new Blob(chunks, { type }), ext: type.includes('mp4') ? 'mp4' : 'webm' };
}
