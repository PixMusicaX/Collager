/**
 * Fonts for Phantom mode. Every font is kept as a ready-to-use CSS family list,
 * so canvas code writes `${size}px ${family}` without quoting.
 * The free lookalikes come from next/font (see app/layout.tsx) as CSS variables.
 */
export interface PhantomFont {
  label: string;
  css: string;
}

const FREE: [label: string, cssVar: string][] = [
  ["Anton", "--font-display"],
  ["Archivo Black", "--p5-archivo"],
  ["Bebas Neue", "--p5-bebas"],
  ["Bangers", "--p5-bangers"],
  ["Oswald", "--p5-oswald"],
  ["Permanent Marker", "--p5-marker"],
];

export const freeFonts: PhantomFont[] = FREE.map(([label]) => ({ label, css: `"${label}", Impact, sans-serif` }));
export const userFonts: PhantomFont[] = [];

let body = "Impact, sans-serif";

/** Reads the next/font families from CSS and waits for them to load. */
export async function loadFreeFonts() {
  const css = getComputedStyle(document.documentElement);
  FREE.forEach(([label, v], i) => {
    const val = css.getPropertyValue(v).trim();
    if (val) freeFonts[i] = { label, css: val };
  });
  body = freeFonts.find((f) => f.label === "Oswald")?.css ?? body;
  await Promise.all(
    freeFonts.flatMap((f) => [document.fonts.load(`64px ${f.css}`), document.fonts.load(`700 64px ${f.css}`)].map((p) => p.catch(() => []))),
  );
}

const familyOf = (name: string) => name.replace(/^.*[\\/]/, "").replace(/\.[^.]+$/, "").replace(/["\\]/g, "");

/** Registers font files picked by the user; each becomes a family named after its file. */
export async function addFontFiles(files: Iterable<File>) {
  for (const f of files) {
    const family = familyOf(f.name);
    const ff = new FontFace(family, await f.arrayBuffer());
    await ff.load();
    document.fonts.add(ff);
    if (!userFonts.some((u) => u.label === family)) userFonts.push({ label: family, css: `"${family}", Impact, sans-serif` });
  }
}

export const allFonts = () => [...userFonts, ...freeFonts];

/** Letter pool for ransom-note text. */
export function ransomPool(mixFallback: boolean): string[] {
  if (!userFonts.length) return freeFonts.map((f) => f.css);
  return (mixFallback ? [...userFonts, ...freeFonts] : userFonts).map((f) => f.css);
}

export function headlineFamily(label: string): string {
  return (allFonts().find((f) => f.label === label) ?? userFonts[0] ?? freeFonts[0]).css;
}

export const bodyFamily = () => body;
