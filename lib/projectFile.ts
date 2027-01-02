/*
 * Project files (.c26): one file holding a page's settings and the original
 * photos and clips, so a project reopens exactly as it was saved.
 *
 * Layout: "C26PROJ1" · uint32 manifest length (little endian) · manifest JSON ·
 * the media files back to back, in manifest order. Opening slices the file, so
 * big clips are never read into memory at once.
 */

import type { MediaItem, Project } from "./types";

const MAGIC = "C26PROJ1";

export type ProjectKind = "default" | "nest" | "travel" | "royal";
/** The pages that share the studio Project. */
export type StudioKind = Exclude<ProjectKind, "royal">;

export interface SavedMedia {
  /** The id the project refers to it by. */
  id: string;
  name: string;
  type: string;
  size: number;
  /** Extra per-file state (clip trim, captions…). */
  extra?: Record<string, unknown>;
}

export interface ProjectManifest<S = unknown> {
  version: 1;
  kind: ProjectKind;
  savedAt: string;
  state: S;
  media: SavedMedia[];
}

export interface OpenedProject<S = unknown> {
  manifest: ProjectManifest<S>;
  /** The saved files, keyed by media id, with their original names and types. */
  files: Map<string, File>;
}

export const PROJECT_EXT = ".c26";

export function buildProjectFile<S>(kind: ProjectKind, state: S, media: (SavedMedia & { file: Blob })[]): Blob {
  const manifest: ProjectManifest<S> = {
    version: 1,
    kind,
    savedAt: new Date().toISOString(),
    state,
    media: media.map(({ file, ...m }) => ({ ...m, size: file.size })),
  };
  const json = new TextEncoder().encode(JSON.stringify(manifest));
  const head = new Uint8Array(MAGIC.length + 4);
  head.set(new TextEncoder().encode(MAGIC), 0);
  new DataView(head.buffer).setUint32(MAGIC.length, json.length, true);
  return new Blob([head, json, ...media.map((m) => m.file)], { type: "application/octet-stream" });
}

export async function readProjectFile<S>(file: File, expect: ProjectKind): Promise<OpenedProject<S>> {
  const head = new Uint8Array(await file.slice(0, MAGIC.length + 4).arrayBuffer());
  if (head.length < MAGIC.length + 4 || new TextDecoder().decode(head.subarray(0, MAGIC.length)) !== MAGIC) {
    throw new Error("That isn't a collager26 project file.");
  }
  const len = new DataView(head.buffer).getUint32(MAGIC.length, true);
  let at = MAGIC.length + 4;
  const manifest = JSON.parse(await file.slice(at, at + len).text()) as ProjectManifest<S>;
  at += len;
  if (manifest.version !== 1) throw new Error("This project was saved by a newer version of collager26.");
  if (manifest.kind !== expect) {
    const page = { default: "Default", nest: "Nest", travel: "Travel", royal: "Royal" }[manifest.kind] ?? manifest.kind;
    throw new Error(`This is a ${page} project. Open it from the ${page} page.`);
  }
  const files = new Map<string, File>();
  for (const m of manifest.media) {
    files.set(m.id, new File([file.slice(at, at + m.size)], m.name, { type: m.type }));
    at += m.size;
  }
  if (at > file.size) throw new Error("This project file is incomplete.");
  return { manifest, files };
}

/** Save a blob with a file name: the save dialog where the browser has one, else a download. */
export async function saveBlob(blob: Blob, name: string) {
  const w = window as unknown as {
    showSaveFilePicker?: (o: unknown) => Promise<{ createWritable: () => Promise<{ write: (b: Blob) => Promise<void>; close: () => Promise<void> }> }>;
  };
  if (w.showSaveFilePicker) {
    try {
      const h = await w.showSaveFilePicker({
        suggestedName: name,
        types: [{ description: "collager26 project", accept: { "application/octet-stream": [PROJECT_EXT] } }],
      });
      const out = await h.createWritable();
      await out.write(blob);
      await out.close();
      return true;
    } catch (e) {
      if ((e as Error).name === "AbortError") return false;
      // Fall through to a plain download.
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

/** Ask for a project file to open. */
export function pickProjectFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = `${PROJECT_EXT},application/octet-stream`;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

export function projectFileName(kind: ProjectKind) {
  return `collager26-${kind}-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}${PROJECT_EXT}`;
}

/* ---------- Default, Nest and Travel: the studio Project ---------- */


/** The Project without its in-memory media (bitmaps, video elements). */
export type SavedStudio = Omit<Project, "media">;

/**
 * The best file we have for a media item: its original, else the copy the page
 * holds (the clip's own data, or the photo as the page decoded it). Items added
 * before originals were kept still save this way.
 */
async function fileFor(m: MediaItem): Promise<{ blob: Blob; name: string; type: string; original: boolean }> {
  if (m.file) return { blob: m.file, name: m.name, type: m.file.type, original: true };
  const base = m.name.replace(/\.[^.]+$/, "");
  const url = m.kind === "video" ? m.videoUrl : m.bitmapUrl;
  if (url) {
    try {
      const blob = await (await fetch(url)).blob();
      if (blob.size) {
        const type = blob.type || (m.kind === "video" ? "video/mp4" : "image/jpeg");
        const ext = type.split("/")[1]?.replace("jpeg", "jpg").replace("quicktime", "mov") ?? "bin";
        return { blob, name: m.kind === "video" ? m.name : `${base}.${ext}`, type, original: false };
      }
    } catch { /* fall through */ }
  }
  if (m.kind === "video") throw new Error(`${m.name}: the clip's data is gone. Re-add it and save again.`);
  // Last resort: re-encode what's on screen.
  const c = document.createElement("canvas");
  c.width = m.width;
  c.height = m.height;
  c.getContext("2d")!.drawImage(m.bitmap, 0, 0, m.width, m.height);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error(`${m.name}: couldn't copy it`))), "image/jpeg", 0.92));
  return { blob, name: `${base}.jpg`, type: "image/jpeg", original: false };
}

/** Builds a studio page's project file; `copies` counts items saved from the page's copy rather than the original. */
export async function studioProjectBlob(kind: StudioKind, project: Project) {
  const { media, ...state } = project;
  const items = project.order.map((id) => media[id]).filter(Boolean);
  const files = await Promise.all(items.map(fileFor));
  const blob = buildProjectFile<SavedStudio>(kind, state, items.map((m, i) => ({
    id: m.id, name: files[i].name, type: files[i].type, size: files[i].blob.size, file: files[i].blob,
    extra: m.trimStart ? { trimStart: m.trimStart } : undefined,
  })));
  return { blob, copies: files.filter((f) => !f.original).length };
}

/**
 * Re-imports a saved studio project's files with `importFile`, keeping their
 * saved ids so scenes, order and per-photo settings still line up.
 */
export async function openStudioProject(
  file: File, kind: StudioKind, importFile: (f: File) => Promise<MediaItem>,
  onProgress: (done: number, total: number) => void,
): Promise<{ state: SavedStudio; media: Record<string, MediaItem>; errors: string[] }> {
  const { manifest, files } = await readProjectFile<SavedStudio>(file, kind);
  const media: Record<string, MediaItem> = {};
  const errors: string[] = [];
  let done = 0;
  const list = manifest.media;
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const s = list[next++];
      try {
        const m = await importFile(files.get(s.id)!);
        m.id = s.id;
        if (typeof s.extra?.trimStart === "number") m.trimStart = s.extra.trimStart;
        media[s.id] = m;
      } catch (e) {
        errors.push(`${s.name}: ${(e as Error).message}`);
      }
      onProgress(++done, list.length);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  const state = manifest.state;
  // Anything that failed to load drops out cleanly.
  state.order = state.order.filter((id) => media[id]);
  state.scenes = state.scenes
    .map((sc) => (sc.kind === "collage" ? { ...sc, mediaIds: sc.mediaIds.filter((id) => media[id]) } : sc))
    .filter((sc) => sc.kind !== "collage" || sc.mediaIds.length);
  return { state, media, errors };
}
