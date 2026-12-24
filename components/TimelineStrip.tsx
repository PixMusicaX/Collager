"use client";

import { Fragment } from "react";
import { LAYOUT_LABELS } from "@/lib/director";
import type { MediaItem, Timeline } from "@/lib/types";

interface Props {
  timeline: Timeline;
  media: Record<string, MediaItem>;
  selectedId: string | null;
  time: number;
  onSelect: (id: string, start: number) => void;
  onInsertText: (index: number) => void;
}

export function TimelineStrip({ timeline, media, selectedId, time, onSelect, onInsertText }: Props) {
  if (!timeline.items.length) return <div className="timeline empty">Scenes will line up here</div>;
  return (
    <div className="timeline">
      <div className="tl-track">
        <button className="tl-insert" onClick={() => onInsertText(0)} title="Add a text card here">
          <span>Aa</span>
        </button>
        {timeline.items.map((it) => {
          const s = it.scene;
          const active = time >= it.start && time < it.start + it.duration;
          const width = Math.max(84, Math.min(220, it.duration * 46));
          return (
            <Fragment key={s.id}>
              <button
                className={`tl-scene ${s.kind} ${selectedId === s.id ? "selected" : ""} ${active ? "active" : ""}`}
                style={{ width }}
                onClick={() => onSelect(s.id, it.start)}
              >
                {s.kind === "collage" ? (
                  <span className="tl-thumbs">
                    {s.mediaIds.slice(0, 4).map((id) =>
                      media[id] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={id} src={media[id].thumbUrl} alt="" />
                      ) : null,
                    )}
                  </span>
                ) : (
                  <span className={`tl-text style-${s.text.style}`}>{s.text.text || "Text"}</span>
                )}
                <span className="tl-meta">
                  <em>{s.kind === "collage" ? LAYOUT_LABELS[s.layout] : "Text card"}</em>
                  <b>{it.duration.toFixed(1)}s</b>
                </span>
                {s.kind === "collage" && s.caption?.text && <span className="tl-cap">Aa</span>}
                {active && <i className="tl-progress" style={{ width: `${((time - it.start) / it.duration) * 100}%` }} />}
              </button>
              <button className="tl-insert" onClick={() => onInsertText(it.index + 1)} title="Add a text card here">
                <span>Aa</span>
              </button>
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}
