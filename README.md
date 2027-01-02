# collager26

**100 frames · one story.** A home page (`/`) and four studios, switched from the navbar in each header: **Default** (`/default`, living photo collages and 1080×1920 silent reels), **Nest** (`/nest`, nested zoom-out videos), **Travel** (`/travel`, slideshows along a faded route map) and **Royal** (`/royal`, a Persona 5–style transition randomizer; `/phantom` redirects there). Built with Next.js.

```bash
npm install
npm run dev     # http://localhost:3000
npm run build && npm start
```

## What it does

- **Import** up to 100 photos/clips from the device (JPG, PNG, WebP, **HEIC/HEIF**, MP4, MOV, WebM). HEIC decodes natively where the browser can (Safari) and falls back to `heic2any` (WASM) elsewhere. Everything stays in the browser: no uploads to a server.
- **The Director** groups media into collage scenes with an edited rhythm: a single-photo opener, then varied group sizes across 9 layouts (full bleed, framed, stack, tilt pair, trio, film strip, grid, polaroid pile, mosaic). **Remix** re-cuts the whole edit in one tap.
- **Your structure, your call**: set **photos per scene** (Auto or 1–5) and a **layout preset** (Auto mix or any one layout) for the whole reel. Per scene, pick photos to reorder them, send one to the previous/next scene, or split/merge scenes. Reordering the library pours photos through your existing scenes without undoing those edits.
- **Palette-synced backdrop**: each photo's dominant colors drive a slowly drifting gradient behind the collage, and it morphs into the next scene's colors at each cut. Text set to "Auto" color picks its accent from the same palette.
- **Story-style text**: text cards between scenes (the **Aa** buttons in the timeline) or captions on any scene, in 6 animated styles: Editorial, Classic, Pill, Neon, Typewriter and Strong. Drag on the preview to position the text. Text cards can sit on the photo colors, a dreamy blur of the previous photo, or a solid color.
- **Vibes** (Natural, Film, Dream, Mono, Velvet) plus optional film grain. **Pace** (Chill, Groove, Snap) sets the scene timing.
- **Video**: clips play inside scenes with an adjustable start point. If the reel contains any video, it is capped at **20 s** and the scenes are tightened to fit.
- **Still mode** (toggle at the top): every photo and clip, up to 100, in one 1080×1920 frame. Five styles: Polaroid pile, Scrapbook (taped prints on paper), Masonry, Contact sheet (with frame numbers) and Spotlight (the first clip becomes the hero). It has a backdrop (photo colors, paper or solid), vibe, grain and an optional draggable title. With only photos it exports a **PNG**. If there is a clip, it plays in its own spot while everything else stays still, and the export is a silent **MP4** as long as the longest clip (max 20 s, shorter clips loop).
- **Nest** (`/nest`, its own page with a teal theme): a recursive zoom-out. Each photo fills the frame and holds the whole previous frame as a window. Like the reference edit, the window starts at 80% at the cut, then every 1/6 s snaps to 0.8× its size and one step closer to its spot, and never settles before the next cut. The photo behind it stays still. Pick **portrait 1080×1920, square 1080×1080 or landscape 1920×1080**. Choose stepped or smooth motion, steps per second, seconds per photo, window size at the cut, shrink per step, and a window shadow. Tap a photo in the library to **reposition it**: drag on the preview to move it inside the frame and zoom in up to 3×, or switch to *Its window* and drag to place where the previous frame lands (or leave that automatic and reshuffle). Optional overlay text runs across the whole video; drag it on the preview to move it for the whole video, or pick a photo and choose *Text* to give that photo its own spot (*Headline* moves its headline the same way), any photo can carry a big headline, and vibe and grain apply. The lead clip plays; nested clips show their poster frame.
- **Travel** (`/travel`): a slideshow over a faded map. The camera rests at each stop while its photos play one at a time, then follows the route to the next stop, pulling back for long hops. It can open and close on the whole route, with a title. Each photo's place is read from its own GPS data (JPEG, HEIC, PNG, WebP, MP4/MOV), or set by hand: search a town, paste coordinates or a full Google Maps link, or tap the map. Consecutive photos from one spot share a stop; photos without a place are left out. Frame in **portrait, square or landscape**, and crop photos square, portrait or landscape too. Four map styles, a fade slider, dashed/solid/dotted route, seconds per photo and per hop, **Sort by date taken**. Exports a silent **MP4**. The map is drawn from bundled data; the optional **Street detail** loads OpenStreetMap tiles (off by default: their server sees the area viewed, never the photos). Routes link stops directly; they don't follow roads.
- **Royal** (`/royal`, formerly Phantom Reel): Persona 5–style transitions with the original UI: Randomize, per-cut lock and reroll, the date/weather HUD and new-day Calendar cut, dialogue captions, intro/outro ransom-note cards, the random pool, timing, 30/60 fps and 12/20/40 Mbps export, and your own font files.
- **Save / Open projects**: every page has Save and Open. A project is one `.c26` file holding the settings and the original photos and clips, so it reopens exactly as you left it. Each page opens only its own projects; Royal projects don't include fonts you added yourself.
- **Export**: frame-accurate H.264 MP4 at **30 or 60 fps** (toggle next to the export button), no audio, using WebCodecs and Mediabunny (faster than real time). Browsers without WebCodecs fall back to real-time `MediaRecorder` (MP4 or WebM).

## Code map

| File | Role |
| --- | --- |
| `lib/media.ts` | File import, HEIC conversion, video probing, palette extraction |
| `lib/director.ts` | Scene grouping, remix, pacing, timeline |
| `lib/layouts.ts` | Tile geometry and motion for each layout |
| `lib/text.ts` | Text styles and their animations |
| `lib/still.ts` | Still-mode layouts for 1–100 items and their renderer |
| `lib/projectFile.ts` | The `.c26` project file: save, open, and the studio pages' helpers |
| `lib/nest.ts` | Nest: the stepped recursive zoom-out renderer, frame sizes, window spots |
| `lib/travel.ts` | Travel: stops, route, camera moves, slides, renderer |
| `lib/geo.ts` | Travel's map: projection, coastlines, place search, street tiles |
| `lib/exif.ts` | Reads GPS and date from photos and clips |
| `scripts/build-travel-data.mjs` | Rebuilds `public/travel` (Natural Earth, public domain; GeoNames, CC BY 4.0) |
| `lib/phantom/*` | Royal engine: transitions, HUD, ransom lettering, fonts; `page/` is the `/royal` app (renderer, export, UI bindings) |
| `lib/render.ts` | `renderFrame(t)`: the single deterministic renderer used by preview and export |
| `lib/export.ts` | WebCodecs MP4 export (Mediabunny) with a MediaRecorder fallback |
| `components/*` | UI: library, preview, inspectors, timeline; `NestStudio`, `PhantomReelApp`, the `AppNav` navbar and `FpsToggle` |
| `app/(studio)` (`/`, `/nest`, `/travel`), `app/royal` | The pages; studio and Royal each have their own root layout (switching between them is a full page load) |
