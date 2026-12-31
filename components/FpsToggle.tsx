"use client";

import type { FrameRate } from "@/lib/types";

/** 30 / 60 fps choice for the export. */
export function FpsToggle({ value, onChange }: { value: FrameRate; onChange: (fps: FrameRate) => void }) {
  return (
    <div className="seg fps-toggle" role="radiogroup" aria-label="Export frame rate">
      {([30, 60] as FrameRate[]).map((f) => (
        <button key={f} role="radio" aria-checked={value === f} className={value === f ? "on" : ""} onClick={() => onChange(f)}>
          {f}fps
        </button>
      ))}
    </div>
  );
}
