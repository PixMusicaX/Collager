"use client";

import { MAP_STYLES, type LatLng } from "@/lib/geo";
import { NEST_SIZES } from "@/lib/nest";
import { VIBES } from "@/lib/render";
import type { MediaItem, NestAspect, PhotoShape, Project, TravelMapStyle, TravelPhoto, TravelSettings, VibeId } from "@/lib/types";
import { PlacePicker } from "./PlacePicker";

interface Props {
  project: Project;
  duration: number;
  spanKm: number;
  selected: MediaItem | null;
  near?: LatLng;
  missing: number;
  onTravel: (patch: Partial<TravelSettings>) => void;
  onPhoto: (id: string, patch: Partial<TravelPhoto>) => void;
  onPlace: (id: string, at: LatLng, name?: string) => void;
  onPlaceRest: (id: string) => void;
  onSort: () => void;
  onProject: (patch: Partial<Pick<Project, "vibe" | "grain">>) => void;
  onDeselect: () => void;
}

const SHAPES: [PhotoShape, string][] = [["auto", "Auto"], ["square", "Square"], ["portrait", "Portrait"], ["landscape", "Landscape"]];

function Slider({ label, value, min, max, step, fmt, onChange }: {
  label: string; value: number; min: number; max: number; step: number; fmt: (v: number) => string; onChange: (v: number) => void;
}) {
  return (
    <div className="top-gap">
      <label className="row-label">{label} <span>{fmt(value)}</span></label>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => onChange(parseFloat(e.target.value))} />
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle top-gap">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span />
      {label}
    </label>
  );
}

function ShapeRow({ value, onChange }: { value: PhotoShape; onChange: (s: PhotoShape) => void }) {
  return (
    <div className="seg wide shape-row">
      {SHAPES.map(([id, label]) => (
        <button key={id} className={value === id ? "on" : ""} onClick={() => onChange(id)}>
          <span className={`aspect-ico shape-${id}`} />
          {label}
        </button>
      ))}
    </div>
  );
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function TravelInspector({
  project, duration, spanKm, selected, near, missing, onTravel, onPhoto, onPlace, onPlaceRest, onSort, onProject, onDeselect,
}: Props) {
  const s = project.travel, n = project.order.length;
  const photo = selected ? s.photos[selected.id] ?? {} : null;
  const dated = project.order.filter((id) => s.photos[id]?.takenAt).length;

  return (
    <aside className="panel inspector">
      <div className="panel-head"><h2>Travel</h2></div>

      <section>
        <label className="row-label">Frame <span>{NEST_SIZES[s.aspect].w} × {NEST_SIZES[s.aspect].h}</span></label>
        <div className="seg wide">
          {(Object.keys(NEST_SIZES) as NestAspect[]).map((a) => (
            <button key={a} className={s.aspect === a ? "on" : ""} onClick={() => onTravel({ aspect: a })}>
              <span className={`aspect-ico aspect-${a}`} />
              {NEST_SIZES[a].label.split(" ")[0]}
            </button>
          ))}
        </div>
      </section>

      {selected && photo ? (
        <section>
          <label className="row-label">
            This photo
            <button className="link" onClick={onDeselect}>done</button>
          </label>
          <p className="hint nest-sel">#{project.order.indexOf(selected.id) + 1} · {selected.name}</p>
          <p className={`note ${photo.loc ? "" : "warn"}`}>
            {photo.loc
              ? <>{photo.source === "photo" ? "Location from the photo" : "Location set by you"} · {photo.loc.lat.toFixed(4)}, {photo.loc.lng.toFixed(4)}</>
              : <>This file has no location saved in it. Search for the place, or tap the map.</>}
          </p>
          <PlacePicker
            photoId={selected.id} value={photo.loc} near={near} style={s.style} streets={s.streets}
            onPick={(at, name) => onPlace(selected.id, at, name)}
          />
          {photo.loc && (
            <>
              <div className="nest-text top-gap">
                <label className="row-label" htmlFor="place-name">Name on the map</label>
                <input
                  id="place-name" type="text" maxLength={40} placeholder="e.g. Old harbour" value={photo.place ?? ""}
                  onChange={(e) => onPhoto(selected.id, { place: e.target.value })}
                />
              </div>
              {missing > 0 && (
                <button className="link" onClick={() => onPlaceRest(selected.id)}>
                  Use this place for the {missing} without one
                </button>
              )}
              <label className="row-label top-gap">Shape</label>
              <ShapeRow value={photo.shape ?? s.shape} onChange={(shape) => onPhoto(selected.id, { shape })} />
              <Slider label="Size" value={photo.size ?? 1} min={0.5} max={1.5} step={0.05} fmt={pct} onChange={(size) => onPhoto(selected.id, { size })} />
              <Slider label="Crop position" value={photo.crop ?? 0.5} min={0} max={1} step={0.01} fmt={pct} onChange={(crop) => onPhoto(selected.id, { crop })} />
            </>
          )}
        </section>
      ) : (
        <section>
          <label className="row-label">Photos</label>
          <p className={`note ${missing ? "warn" : ""}`}>
            {!n ? <>Add photos and their saved locations set the route.</>
              : missing ? <><b>{missing}</b> of {n} {missing === 1 ? "has" : "have"} no location yet. Tap one marked <b>No place</b> in the library to set it.</>
              : <>Tap a photo to change its place, shape or size. <b>{n}</b> {n === 1 ? "slide" : "slides"} · <b>{duration.toFixed(1)}s</b></>}
          </p>
          <ShapeRow value={s.shape} onChange={(shape) => onTravel({ shape })} />
          <Slider label="Photo size" value={s.size} min={0.5} max={1.1} step={0.05} fmt={pct} onChange={(size) => onTravel({ size })} />
          <Toggle label="Slight tilt" checked={s.tilt} onChange={(tilt) => onTravel({ tilt })} />
          {dated > 1 && <button className="link" onClick={onSort}>Sort by date taken</button>}
        </section>
      )}

      <section>
        <label className="row-label">Map</label>
        <div className="map-styles">
          {(Object.keys(MAP_STYLES) as TravelMapStyle[]).map((id) => {
            const m = MAP_STYLES[id];
            return (
              <button key={id} className={`vibe ${s.style === id ? "on" : ""}`} onClick={() => onTravel({ style: id })}>
                <i style={{ background: `linear-gradient(135deg, rgb(${m.land}) 52%, rgb(${m.water}) 52%)` }} />
                {m.label}
              </button>
            );
          })}
        </div>
        <Slider label="Fade" value={s.fade} min={0} max={0.9} step={0.01} fmt={pct} onChange={(fade) => onTravel({ fade })} />
        <Slider label="Zoom at stops" value={s.zoom} min={0.3} max={3} step={0.01} fmt={pct} onChange={(zoom) => onTravel({ zoom })} />
        <Toggle label="Town names" checked={s.towns} onChange={(towns) => onTravel({ towns })} />
        <Toggle label="Street detail" checked={s.streets} onChange={(streets) => onTravel({ streets })} />
        <p className="hint">
          {s.streets
            ? "Streets load from OpenStreetMap, which sees the map area you're viewing. Your photos stay on this device."
            : n > missing && spanKm < 80
              ? "Your stops are close together. Street detail shows the roads between them; it loads from OpenStreetMap, which sees the map area (never your photos)."
              : "Off: the map is drawn on this device and nothing is sent anywhere."}
        </p>
      </section>

      <section>
        <label className="row-label">Route</label>
        <div className="seg wide">
          {(["dashed", "solid", "dotted"] as const).map((l) => (
            <button key={l} className={s.line === l ? "on" : ""} onClick={() => onTravel({ line: l })}>{l[0].toUpperCase() + l.slice(1)}</button>
          ))}
        </div>
        <Toggle label="Curved" checked={s.curved} onChange={(curved) => onTravel({ curved })} />
        <Toggle label="Start and end on the whole route" checked={s.overview} onChange={(overview) => onTravel({ overview })} />
        <Toggle label="Place names at stops" checked={s.labels} onChange={(labels) => onTravel({ labels })} />
        <div className="swatches top-gap">
          <button className={`swatch auto ${s.routeColor === null ? "on" : ""}`} onClick={() => onTravel({ routeColor: null })}>Auto</button>
          {["#c2452d", "#1f6f8b", "#2e7d4f", "#7a3ea8", "#1b1b1f"].map((c) => (
            <button key={c} className={`swatch ${s.routeColor === c ? "on" : ""}`} style={{ background: c }} onClick={() => onTravel({ routeColor: c })} aria-label={`Route colour ${c}`} />
          ))}
          <label className="swatch custom"><input type="color" aria-label="Custom route colour" value={s.routeColor ?? MAP_STYLES[s.style].route} onChange={(e) => onTravel({ routeColor: e.target.value })} />+</label>
        </div>
      </section>

      <section>
        <label className="row-label">Title</label>
        <div className="nest-text">
          <input type="text" maxLength={40} aria-label="Title" placeholder="e.g. Two weeks in Japan" value={s.title} onChange={(e) => onTravel({ title: e.target.value })} />
          <input type="text" maxLength={60} aria-label="Subtitle" placeholder="e.g. April 2026" value={s.subtitle} onChange={(e) => onTravel({ subtitle: e.target.value })} />
        </div>
        {!s.overview && <p className="hint">The title shows over the whole route. Turn on “Start and end on the whole route” to see it.</p>}
      </section>

      <section>
        <label className="row-label">Timing</label>
        <Slider label="Each photo" value={s.perPhoto} min={1} max={8} step={0.1} fmt={(v) => `${v.toFixed(1)}s`} onChange={(perPhoto) => onTravel({ perPhoto })} />
        <Slider label="Travel to the next stop" value={s.perLeg} min={0.6} max={5} step={0.1} fmt={(v) => `${v.toFixed(1)}s`} onChange={(perLeg) => onTravel({ perLeg })} />
      </section>

      <section>
        <label className="row-label">Vibe</label>
        <div className="vibes">
          {(Object.keys(VIBES) as VibeId[]).map((v) => (
            <button key={v} className={`vibe vibe-${v} ${project.vibe === v ? "on" : ""}`} onClick={() => onProject({ vibe: v })}>
              <i />
              {VIBES[v].label}
            </button>
          ))}
        </div>
        <Toggle label="Film grain" checked={project.grain} onChange={(grain) => onProject({ grain })} />
      </section>
      <p className="hint">Map: Natural Earth. Places: GeoNames (CC BY 4.0).</p>
    </aside>
  );
}
