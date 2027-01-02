"use client";

import { useRef, useState } from "react";
import { MAX_ITEMS, type MediaItem } from "@/lib/types";

interface Props {
  items: MediaItem[];
  busy: { done: number; total: number } | null;
  errors: string[];
  onFiles: (files: File[]) => void;
  onRemove: (id: string) => void;
  onReorder: (from: number, to: number) => void;
  onPick: (id: string) => void;
  /** Highlights one item. */
  selectedId?: string | null;
  /** Small note on a thumbnail. */
  tagOf?: (m: MediaItem) => string | null;
  /** Replaces the line under the thumbnails. */
  orderHint?: string;
}

export function Library({ items, busy, errors, onFiles, onRemove, onReorder, onPick, selectedId, tagOf, orderHint }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const full = items.length >= MAX_ITEMS;

  return (
    <aside className="panel library">
      <div className="panel-head">
        <h2>Library</h2>
        <span className={`count ${full ? "full" : ""}`}>{items.length}/{MAX_ITEMS}</span>
      </div>

      {/* A real <label> for the input: the most reliable way to open the iOS photo picker. */}
      <label
        htmlFor={full ? undefined : "media-input"}
        className={`dropzone ${over ? "over" : ""} ${full ? "disabled" : ""}`}
        aria-disabled={full}
        onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (e.dataTransfer.files.length) onFiles([...e.dataTransfer.files]);
        }}
      >
        <span className="dz-icon">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M12 16V4m0 0l-4.5 4.5M12 4l4.5 4.5" /><path d="M4 15v3a2 2 0 002 2h12a2 2 0 002-2v-3" /></svg>
        </span>
        <strong>{full ? "Library full" : "Add photos & clips"}</strong>
        <small>JPG · PNG · HEIC · MP4 · MOV</small>
      </label>
      <input
        ref={input}
        id="media-input"
        className="file-input"
        type="file"
        multiple
        disabled={full}
        accept="image/*,video/*,.heic,.heif"
        onChange={(e) => {
          // Copy before resetting: the FileList is live.
          const files = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = "";
          if (files.length) onFiles(files);
        }}
      />

      {busy && (
        <div className="importing">
          <div className="bar"><i style={{ width: `${(busy.done / busy.total) * 100}%` }} /></div>
          <span>Developing {busy.done}/{busy.total}…</span>
        </div>
      )}
      {errors.length > 0 && (
        <ul className="errors">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
      )}

      <ul className="thumbs">
        {items.map((m, i) => (
          <li
            key={m.id}
            draggable
            className={`${dragIdx === i ? "dragging" : ""} ${selectedId === m.id ? "picked" : ""}`}
            onDragStart={(e) => { setDragIdx(i); e.dataTransfer.effectAllowed = "move"; }}
            onDragOver={(e) => { if (dragIdx !== null) e.preventDefault(); }}
            onDrop={(e) => { e.preventDefault(); if (dragIdx !== null && dragIdx !== i) onReorder(dragIdx, i); setDragIdx(null); }}
            onDragEnd={() => setDragIdx(null)}
            onClick={() => onPick(m.id)}
            title={m.name}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={m.thumbUrl} alt="" />
            <span className="idx">{i + 1}</span>
            {m.kind === "video" && <span className="badge">▶ {m.duration ? `${m.duration.toFixed(0)}s` : ""}</span>}
            {tagOf?.(m) && <span className="tag">{tagOf(m)}</span>}
            <button className="x" aria-label={`Remove ${m.name}`} onClick={(e) => { e.stopPropagation(); onRemove(m.id); }}>×</button>
            {/* Touch screens can't drag-reorder reliably, so they get arrows. */}
            <span className="nudge">
              <button aria-label={`Move ${m.name} earlier`} disabled={i === 0} onClick={(e) => { e.stopPropagation(); onReorder(i, i - 1); }}>‹</button>
              <button aria-label={`Move ${m.name} later`} disabled={i === items.length - 1} onClick={(e) => { e.stopPropagation(); onReorder(i, i + 1); }}>›</button>
            </span>
          </li>
        ))}
      </ul>
      {items.length > 1 && <p className="hint"><span className="hint-pointer">Drag</span><span className="hint-touch">Use ‹ ›</span> to reorder · {orderHint ?? "photos flow through your scenes in this order"}</p>}
    </aside>
  );
}
