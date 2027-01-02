"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { countryName, drawMap, loadPlaces, mercator, onMapChange, parseCoords, searchPlaces, toScreen, unproject, type LatLng, type MapView } from "@/lib/geo";
import type { TravelMapStyle } from "@/lib/types";

interface Props {
  /** The photo being placed; the map recentres when it changes. */
  photoId: string;
  value?: LatLng;
  /** Where to open the map when the photo has no place yet. */
  near?: LatLng;
  style: TravelMapStyle;
  streets: boolean;
  /** `name` comes with a search result; a tap on the map or typed coordinates have none. */
  onPick: (at: LatLng, name?: string) => void;
}

const MIN = 260, MAX = 256 * 2 ** 18;
const clampView = (v: MapView): MapView => ({
  cx: ((v.cx % 1) + 1) % 1,
  cy: Math.max(0.02, Math.min(0.98, v.cy)),
  scale: Math.max(MIN, Math.min(MAX, v.scale)),
});

/** Search for a place, paste coordinates, or tap the map. */
export function PlacePicker({ photoId, value, near, style, streets, onPick }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<MapView>({ cx: 0.5, cy: 0.4, scale: 330 });
  const [size, setSize] = useState({ w: 300, h: 220 });
  const [query, setQuery] = useState("");
  const [loaded, setLoaded] = useState(0);
  const drag = useRef<{ x: number; y: number; view: MapView; moved: boolean } | null>(null);

  useEffect(() => onMapChange(() => setLoaded((n) => n + 1)), []);
  useEffect(() => { loadPlaces().catch(() => {}); }, []);

  useEffect(() => {
    const el = canvas.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth || 300, h: el.clientHeight || 220 }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const start = value ?? near;
  const startRef = useRef(start);
  startRef.current = start;
  useEffect(() => {
    setQuery("");
    const s = startRef.current;
    if (!s) return setView({ cx: 0.5, cy: 0.4, scale: 330 });
    const p = mercator(s);
    setView((v) => clampView({ cx: p.x, cy: p.y, scale: Math.max(v.scale, 9000) }));
  }, [photoId]);

  const lat = value?.lat, lng = value?.lng;
  useEffect(() => {
    const c = canvas.current!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(size.w * dpr);
    c.height = Math.round(size.h * dpr);
    const ctx = c.getContext("2d")!;
    const v = { ...view, scale: view.scale * dpr };
    drawMap(ctx, v, c.width, c.height, { style, streets, towns: true, font: getComputedStyle(c).fontFamily, unit: 0.58 * dpr });
    if (lat === undefined || lng === undefined) return;
    const p = mercator({ lat, lng });
    p.x += Math.round(view.cx - p.x);
    const at = toScreen(v, p, c.width, c.height);
    ctx.translate(at.x, at.y);
    ctx.scale(dpr, dpr);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-4, -8, -10, -12, -10, -19);
    ctx.arc(0, -19, 10, Math.PI, 0);
    ctx.bezierCurveTo(10, -12, 4, -8, 0, 0);
    ctx.fillStyle = "#ff5a36";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#fff";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -19, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = "#fff";
    ctx.fill();
  }, [view, size, style, streets, lat, lng, loaded]);

  const zoomBy = (k: number, px = size.w / 2, py = size.h / 2) => setView((v) => {
    const scale = Math.max(MIN, Math.min(MAX, v.scale * k));
    const wx = v.cx + (px - size.w / 2) / v.scale, wy = v.cy + (py - size.h / 2) / v.scale;
    return clampView({ cx: wx - (px - size.w / 2) / scale, cy: wy - (py - size.h / 2) / scale, scale });
  });
  const zoomRef = useRef(zoomBy);
  zoomRef.current = zoomBy;
  useEffect(() => {
    // React's wheel listener is passive, and the page mustn't scroll along.
    const el = canvas.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomRef.current(Math.exp(-e.deltaY * 0.0022), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const choose = (at: LatLng, name?: string) => {
    onPick(at, name);
    setQuery("");
    const p = mercator(at);
    setView((v) => clampView({ cx: p.x, cy: p.y, scale: Math.max(v.scale, 30000) }));
  };

  const coords = parseCoords(query);
  // `loaded` is a dependency because the place list may arrive after typing starts.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const found = useMemo(() => (coords ? [] : searchPlaces(query)), [query, loaded]);

  return (
    <div className="place-picker">
      <div className="nest-text place-search">
        <input
          type="text" value={query} placeholder="Search a town, or paste coordinates" aria-label="Search for a place"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setQuery("");
            if (e.key !== "Enter") return;
            if (coords) choose(coords);
            else if (found[0]) choose(found[0], found[0].name);
          }}
        />
        {query.trim().length > 1 && (
          <ul className="place-results">
            {coords && <li><button onClick={() => choose(coords)}>Use {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}</button></li>}
            {found.map((p, i) => (
              <li key={`${p.lat},${p.lng},${i}`}>
                <button onClick={() => choose(p, p.name)}>{p.name} <small>{countryName(p.country)}</small></button>
              </li>
            ))}
            {!coords && !found.length && <li className="hint">No town by that name. Tap the spot on the map instead.</li>}
          </ul>
        )}
      </div>
      <div className="place-map">
        <canvas
          ref={canvas}
          aria-label="Map. Tap to place the photo."
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, view, moved: false };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const dx = e.clientX - d.x, dy = e.clientY - d.y;
            if (!d.moved && Math.hypot(dx, dy) < 5) return;
            d.moved = true;
            setView(clampView({ ...d.view, cx: d.view.cx - dx / d.view.scale, cy: d.view.cy - dy / d.view.scale }));
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            drag.current = null;
            if (!d || d.moved) return;
            const r = e.currentTarget.getBoundingClientRect();
            onPick(unproject(view.cx + (e.clientX - r.left - size.w / 2) / view.scale, view.cy + (e.clientY - r.top - size.h / 2) / view.scale));
          }}
          onPointerCancel={() => { drag.current = null; }}
        />
        <div className="place-zoom">
          <button onClick={() => zoomBy(2)} aria-label="Zoom in">+</button>
          <button onClick={() => zoomBy(0.5)} aria-label="Zoom out">−</button>
        </div>
        {streets && <span className="place-credit">© OpenStreetMap contributors</span>}
      </div>
    </div>
  );
}
