"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { activeVideos, renderFrame } from "@/lib/render";
import type { FontSet } from "@/lib/text";
import { REEL_H, REEL_W, type Project, type Timeline } from "@/lib/types";

export interface PreviewHandle {
  seek: (t: number) => void;
  play: () => void;
  pause: () => void;
}

interface Props {
  project: Project;
  timeline: Timeline;
  fonts: FontSet | null;
  /** Nothing to show yet. */
  empty: boolean;
  /** Whether there is anything that moves (false for a photo-only still). */
  canPlay: boolean;
  /** Scene whose text can be dragged around on the preview. */
  draggableSceneId: string | null;
  onMoveText: (sceneId: string, x: number, y: number) => void;
  onTime: (t: number) => void;
}

const fmt = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;

export const Preview = forwardRef<PreviewHandle, Props>(function Preview(
  { project, timeline, fonts, empty, canPlay, draggableSceneId, onMoveText, onTime },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const state = useRef({ project, timeline, fonts, t: 0, playing: false, last: 0, lastReport: 0, dirty: 30 });
  state.current.project = project;
  state.current.timeline = timeline;
  state.current.fonts = fonts;
  // Any new props: redraw for ~half a second (covers video frames arriving after a seek).
  state.current.dirty = 30;
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [dragging, setDragging] = useState(false);

  const syncVideos = useCallback((t: number, live: boolean) => {
    const { project, timeline } = state.current;
    const active = activeVideos(project, timeline, t);
    const ids = new Set(active.map((a) => a.media.id));
    for (const m of Object.values(project.media)) if (m.video && !ids.has(m.id) && !m.video.paused) m.video.pause();
    for (const { media, time } of active) {
      const v = media.video!;
      if (live) {
        if (Math.abs(v.currentTime - time) > 0.25) v.currentTime = time;
        if (v.paused) v.play().catch(() => {});
      } else {
        if (!v.paused) v.pause();
        if (Math.abs(v.currentTime - time) > 0.03) v.currentTime = time;
      }
    }
  }, []);

  const draw = useCallback(() => {
    const c = canvasRef.current;
    const s = state.current;
    if (!c || !s.fonts) return;
    renderFrame(c.getContext("2d")!, s.project, s.timeline, s.t, s.fonts);
  }, []);

  const report = useCallback((force = false) => {
    const now = performance.now();
    if (force || now - state.current.lastReport > 90) {
      state.current.lastReport = now;
      setTime(state.current.t);
      onTime(state.current.t);
    }
  }, [onTime]);

  // Main loop.
  useEffect(() => {
    let raf = 0;
    const loop = (now: number) => {
      const s = state.current;
      if (s.playing) {
        const dt = Math.min(0.1, (now - s.last) / 1000);
        s.t += dt;
        if (s.t >= s.timeline.total) s.t = 0; // loop like a reel
        if (s.timeline.total <= 0) { s.playing = false; setPlaying(false); }
        syncVideos(s.t, true);
        report();
      }
      s.last = now;
      // While paused, stop redrawing once things settle: saves battery on phones.
      if (s.playing || s.dirty > 0) {
        draw();
        if (!s.playing) s.dirty--;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [draw, report, syncVideos]);

  useEffect(() => {
    if (state.current.t > timeline.total) { state.current.t = 0; report(true); }
    if (!state.current.playing) syncVideos(state.current.t, false);
  }, [timeline, report, syncVideos]);

  const seek = useCallback((t: number) => {
    state.current.t = Math.max(0, Math.min(t, Math.max(0, state.current.timeline.total - 0.001)));
    state.current.dirty = 30;
    syncVideos(state.current.t, state.current.playing);
    report(true);
  }, [report, syncVideos]);
  const play = useCallback(() => { state.current.playing = true; setPlaying(true); }, []);
  const pause = useCallback(() => {
    state.current.playing = false;
    state.current.dirty = 30;
    setPlaying(false);
    syncVideos(state.current.t, false);
  }, [syncVideos]);
  useImperativeHandle(ref, () => ({ seek, play, pause }), [seek, play, pause]);

  const moveFromEvent = (e: React.PointerEvent) => {
    if (!draggableSceneId) return;
    const r = canvasRef.current!.getBoundingClientRect();
    const x = Math.min(0.92, Math.max(0.08, (e.clientX - r.left) / r.width));
    const y = Math.min(0.92, Math.max(0.06, (e.clientY - r.top) / r.height));
    onMoveText(draggableSceneId, x, y);
  };

  return (
    <div className="preview">
      <div className={`phone ${draggableSceneId ? "can-drag" : ""} ${dragging ? "dragging" : ""}`}>
        <canvas
          ref={canvasRef}
          width={REEL_W}
          height={REEL_H}
          onPointerDown={(e) => {
            if (!draggableSceneId) return;
            (e.target as HTMLElement).setPointerCapture(e.pointerId);
            setDragging(true);
            moveFromEvent(e);
          }}
          onPointerMove={(e) => dragging && moveFromEvent(e)}
          onPointerUp={() => setDragging(false)}
          onPointerCancel={() => setDragging(false)}
        />
        <div className="safe-guides" aria-hidden />
        {empty && (
          <div className="empty-state">
            <div className="empty-orb" />
            <p>{project.mode === "still" ? "Your still appears here" : "Your reel appears here"}</p>
            <span>Drop up to 25 photos or clips to begin</span>
            <label htmlFor="media-input" className="primary empty-add">Add photos & clips</label>
          </div>
        )}
      </div>
      {canPlay ? (<div className="transport">
        <button className="round-btn" onClick={() => (playing ? pause() : play())} disabled={empty} aria-label={playing ? "Pause" : "Play"}>
          {playing ? (
            <svg viewBox="0 0 24 24" width="18" height="18"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" /><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" /></svg>
          ) : (
            <svg viewBox="0 0 24 24" width="18" height="18"><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg>
          )}
        </button>
        <input
          className="scrubber"
          type="range"
          min={0}
          max={Math.max(0.01, timeline.total)}
          step={0.01}
          value={Math.min(time, timeline.total)}
          onChange={(e) => seek(parseFloat(e.target.value))}
          aria-label="Scrub"
        />
        <span className="time">{fmt(time)} / {fmt(timeline.total)}</span>
      </div>) : !empty && <p className="still-note">Still image · 1080 × 1920</p>}
      {draggableSceneId && <p className="drag-hint">Drag on the preview to place your text</p>}
    </div>
  );
});
