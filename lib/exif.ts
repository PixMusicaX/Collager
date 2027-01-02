/*
 * Reads where and when a photo or clip was taken, from the original file.
 * Works on JPEG, HEIC, PNG and WebP (they all embed the same TIFF block) and
 * on the location tag phones write into MP4/MOV. Nothing leaves the browser.
 */

export interface PhotoMeta {
  loc?: { lat: number; lng: number };
  /** Local wall-clock time it was taken, as a sortable number. */
  takenAt?: number;
}

const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
const validLoc = (lat: number, lng: number) =>
  Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);

/** "2024:06:01 14:03:22" → ms (as if UTC: only used for ordering). */
function parseDate(s: string | undefined) {
  const m = s?.match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/);
  if (!m || m[1] === "0000") return undefined;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
}

/** Parses a TIFF block starting at `base`; null when it isn't a usable one. */
function parseTiff(b: Uint8Array, base: number): PhotoMeta | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const le = b[base] === 0x49;
  const u16 = (o: number) => v.getUint16(base + o, le);
  const u32 = (o: number) => v.getUint32(base + o, le);
  type Entry = { type: number; count: number; at: number };
  const dir = (o: number) => {
    const tags = new Map<number, Entry>();
    const n = u16(o);
    if (n > 512) throw new Error("bad directory");
    for (let i = 0; i < n; i++) {
      const e = o + 2 + i * 12;
      const type = u16(e + 2), count = u32(e + 4);
      const bytes = ([0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8][type] ?? 1) * count;
      tags.set(u16(e), { type, count, at: bytes > 4 ? u32(e + 8) : e + 8 });
    }
    return tags;
  };
  const str = (e?: Entry) => (e ? ascii(b, base + e.at, Math.min(e.count, 64)).replace(/\0.*$/, "") : undefined);
  const degrees = (e?: Entry) => {
    if (!e || e.type !== 5 || e.count < 1) return NaN;
    let out = 0;
    for (let i = 0; i < Math.min(3, e.count); i++) {
      const num = u32(e.at + i * 8), den = u32(e.at + i * 8 + 4);
      if (den) out += num / den / 60 ** i;
      else if (i === 0) return NaN;
    }
    return out;
  };
  try {
    const root = dir(u32(4));
    const sub = root.get(0x8769), gps = root.get(0x8825);
    const meta: PhotoMeta = {};
    const exif = sub ? dir(u32(sub.at)) : null;
    meta.takenAt = parseDate(str(exif?.get(0x9003))) ?? parseDate(str(root.get(0x0132)));
    if (gps) {
      const g = dir(u32(gps.at));
      const lat = degrees(g.get(2)) * (str(g.get(1)) === "S" ? -1 : 1);
      const lng = degrees(g.get(4)) * (str(g.get(3)) === "W" ? -1 : 1);
      if (validLoc(lat, lng)) meta.loc = { lat, lng };
    }
    return meta;
  } catch {
    return null; // Ran off the end, or not really TIFF.
  }
}

/** Finds the metadata block by its marker, wherever the container put it. */
function scanImage(b: Uint8Array): PhotoMeta {
  let best: PhotoMeta = {};
  for (let i = 4; i < b.length - 8; i++) {
    const le = b[i] === 0x49 && b[i + 1] === 0x49 && b[i + 2] === 0x2a && b[i + 3] === 0;
    const be = b[i] === 0x4d && b[i + 1] === 0x4d && b[i + 2] === 0 && b[i + 3] === 0x2a;
    if (!le && !be) continue;
    // JPEG/HEIC: "Exif\0\0" right before; PNG: "eXIf"; WebP: "EXIF" + length.
    if (!/exif/i.test(ascii(b, Math.max(0, i - 10), Math.min(10, i)))) continue;
    const meta = parseTiff(b, i);
    if (meta?.loc) return meta;
    if (meta?.takenAt && !best.takenAt) best = meta;
  }
  return best;
}

async function readVideo(file: File): Promise<PhotoMeta> {
  // The tags sit in the "moov" box, at the start or the end of the file.
  const MB = 1 << 20;
  const parts = file.size <= 12 * MB ? [file] : [file.slice(0, 4 * MB), file.slice(file.size - 8 * MB)];
  for (const p of parts) {
    const text = new TextDecoder("latin1").decode(await p.arrayBuffer());
    if (!text.includes("\u00a9xyz") && !text.includes("location.ISO6709")) continue;
    for (const m of text.matchAll(/([+-]\d{2}\.\d{2,})([+-]\d{3}\.\d{2,})/g)) {
      const lat = parseFloat(m[1]), lng = parseFloat(m[2]);
      if (validLoc(lat, lng)) return { loc: { lat, lng } };
    }
  }
  return {};
}

export async function readPhotoMeta(file: File, video: boolean): Promise<PhotoMeta> {
  try {
    if (video) return await readVideo(file);
    return scanImage(new Uint8Array(await file.arrayBuffer()));
  } catch {
    return {};
  }
}
