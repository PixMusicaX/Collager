# collager25

**25 frames · one story.** Living photo collages and 1080×1920 silent reels, built with Next.js.

```bash
npm install
npm run dev     # http://localhost:3000
npm run build && npm start
```

## What it does

- **Import** up to 25 photos/clips from the device (JPG, PNG, WebP, **HEIC/HEIF**, MP4, MOV, WebM). HEIC decodes natively where the browser can (Safari) and falls back to `heic2any` (WASM) elsewhere. Everything stays in the browser: no uploads to a server.
- **The Director** groups media into collage scenes with an edited rhythm: a single-photo opener, then varied group sizes across 9 layouts (full bleed, framed, stack, tilt pair, trio, film strip, grid, polaroid pile, mosaic). **Remix** re-cuts the whole edit in one tap.
- **Your structure, your call**: set **photos per scene** (Auto or 1–5) and a **layout preset** (Auto mix or any one layout) for the whole reel. Per scene, pick photos to reorder them, send one to the previous/next scene, or split/merge scenes. Reordering the library pours photos through your existing scenes without undoing those edits.
- **Palette-synced backdrop**: each photo's dominant colors drive a slowly drifting gradient behind the collage, and it morphs into the next scene's colors at each cut. Text set to "Auto" color picks its accent from the same palette.
- **Story-style text**: text cards between scenes (the **Aa** buttons in the timeline) or captions on any scene, in 6 animated styles: Editorial, Classic, Pill, Neon, Typewriter and Strong. Drag on the preview to position the text. Text cards can sit on the photo colors, a dreamy blur of the previous photo, or a solid color.
- **Vibes** (Natural, Film, Dream, Mono, Velvet) plus optional film grain. **Pace** (Chill, Groove, Snap) sets the scene timing.
- **Video**: clips play inside scenes with an adjustable start point. If the reel contains any video, it is capped at **20 s** and the scenes are tightened to fit.
- **Still mode** (toggle at the top): every photo and clip, up to 25, in one 1080×1920 frame. Five styles: Polaroid pile, Scrapbook (taped prints on paper), Masonry, Contact sheet (with frame numbers) and Spotlight (the first clip becomes the hero). It has a backdrop (photo colors, paper or solid), vibe, grain and an optional draggable title. With only photos it exports a **PNG**. If there is a clip, it plays in its own spot while everything else stays still, and the export is a silent **MP4** as long as the longest clip (max 20 s, shorter clips loop).
- **Export**: frame-accurate H.264 MP4 at 1080×1920, 30 fps, no audio, using WebCodecs and Mediabunny (faster than real time). Browsers without WebCodecs fall back to real-time `MediaRecorder` (MP4 or WebM).

## Code map

| File | Role |
| --- | --- |
| `lib/media.ts` | File import, HEIC conversion, video probing, palette extraction |
| `lib/director.ts` | Scene grouping, remix, pacing, timeline |
| `lib/layouts.ts` | Tile geometry and motion for each layout |
| `lib/text.ts` | Text styles and their animations |
| `lib/still.ts` | Still-mode layouts for 1–25 items and their renderer |
| `lib/render.ts` | `renderFrame(t)`: the single deterministic renderer used by preview and export |
| `lib/export.ts` | WebCodecs MP4 export (Mediabunny) with a MediaRecorder fallback |
| `components/*` | Studio UI: library, preview, inspector, timeline |
