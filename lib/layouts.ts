import { rng } from "./director";
import { REEL_H, REEL_W, type LayoutId } from "./types";

export type Frame = "none" | "round" | "card" | "polaroid" | "film" | "taped";
export type Entrance = "fade" | "rise" | "pop" | "drop" | "slide-l" | "slide-r" | "wipe";

export interface Tile {
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number; // radians
  frame: Frame;
  radius: number;
  delay: number; // seconds
  entrance: Entrance;
  /** Ken Burns direction, -1..1 per axis. */
  pan: [number, number];
  zoomFrom: number;
  zoomTo: number;
}

export interface LayoutResult {
  tiles: Tile[];
  decor?: { kind: "film"; x: number; y: number; w: number; h: number };
  /** Vertical drift of the whole composition across the scene (px). */
  drift: number;
}

const deg = (d: number) => (d * Math.PI) / 180;

export function computeLayout(layout: LayoutId, aspects: number[], seed: number): LayoutResult {
  const r = rng(seed);
  const pan = (): [number, number] => [r() * 2 - 1, r() * 2 - 1];
  const kb = () => {
    const zoomIn = r() > 0.35;
    return zoomIn ? { zoomFrom: 1.02, zoomTo: 1.14 } : { zoomFrom: 1.14, zoomTo: 1.03 };
  };
  const base = (t: Partial<Tile> & Pick<Tile, "x" | "y" | "w" | "h">, i: number, stagger = 0.12): Tile => ({
    rot: 0,
    frame: "round",
    radius: 36,
    delay: i * stagger,
    entrance: "rise",
    pan: pan(),
    ...kb(),
    ...t,
  });
  const M = 60;

  switch (layout) {
    case "hero":
      return {
        tiles: [base({ x: 0, y: 0, w: REEL_W, h: REEL_H, frame: "none", radius: 0, entrance: "fade", zoomFrom: 1.0, zoomTo: 1.12 }, 0)],
        drift: 0,
      };
    case "framed": {
      const a = aspects[0] || 0.75;
      const w = 900;
      const h = Math.max(640, Math.min(1380, w / a));
      return {
        tiles: [base({ x: (REEL_W - w) / 2, y: (REEL_H - h) / 2 - 20, w, h, frame: "card", radius: 28, entrance: "pop", rot: deg((r() - 0.5) * 3) }, 0)],
        drift: 24,
      };
    }
    case "stack": {
      const g = 28, top = 240, h = (REEL_H - top * 2 - 60 - g) / 2 + 30;
      return {
        tiles: [
          base({ x: M, y: top, w: REEL_W - 2 * M, h, entrance: "slide-l" }, 0),
          base({ x: M, y: top + h + g, w: REEL_W - 2 * M, h, entrance: "slide-r" }, 1, 0.18),
        ],
        drift: 0,
      };
    }
    case "tilt-pair":
      return {
        tiles: [
          base({ x: 70, y: 250, w: 620, h: 860, rot: deg(-5 - r() * 2), frame: "card", radius: 20, entrance: "drop" }, 0),
          base({ x: 390, y: 820, w: 620, h: 860, rot: deg(4 + r() * 2), frame: "card", radius: 20, entrance: "drop" }, 1, 0.28),
        ],
        drift: 30,
      };
    case "trio": {
      const g = 24, top = 230, bigH = 820, smallW = (REEL_W - 2 * M - g) / 2;
      return {
        tiles: [
          base({ x: M, y: top, w: REEL_W - 2 * M, h: bigH, entrance: "wipe" }, 0),
          base({ x: M, y: top + bigH + g, w: smallW, h: 560, entrance: "rise" }, 1, 0.16),
          base({ x: M + smallW + g, y: top + bigH + g, w: smallW, h: 560, entrance: "rise" }, 2, 0.16),
        ],
        drift: 0,
      };
    }
    case "filmstrip": {
      const n = Math.max(2, Math.min(4, aspects.length));
      const fx = 190, fw = REEL_W - 2 * fx, g = 36;
      const fh = n === 2 ? 620 : n === 3 ? 450 : 340;
      const total = fh * n + g * (n - 1);
      const y0 = (REEL_H - total) / 2;
      return {
        tiles: Array.from({ length: n }, (_, i) => i).map((i) =>
          base({ x: fx, y: y0 + i * (fh + g), w: fw, h: fh, frame: "film", radius: 6, entrance: "fade" }, i, 0.22),
        ),
        decor: { kind: "film", x: fx - 70, y: -200, w: fw + 140, h: REEL_H + 400 },
        drift: -90,
      };
    }
    case "grid": {
      // 4 → 2×2, 5–6 → 2×3, 7–8 → 2×4, 9 → 3×3; an incomplete last row is centred.
      const n = Math.max(4, Math.min(9, aspects.length));
      const cols = n === 9 ? 3 : 2;
      const rows = Math.ceil(n / cols);
      const g = n > 6 ? 18 : 24;
      const top = n <= 4 ? 300 : 230;
      const w = (REEL_W - 2 * M - g * (cols - 1)) / cols;
      const h = (REEL_H - 2 * top - g * (rows - 1)) / rows;
      return {
        tiles: Array.from({ length: n }, (_, i) => {
          const row = Math.floor(i / cols), col = i % cols;
          const inRow = row === rows - 1 ? n - row * cols : cols;
          const offset = ((cols - inRow) * (w + g)) / 2;
          // Tiles pop in as a diagonal wave.
          return base({
            x: M + offset + col * (w + g), y: top + row * (h + g), w, h,
            entrance: "pop", radius: n > 6 ? 24 : 36, delay: (row + col) * (n > 4 ? 0.08 : 0.1),
          }, i);
        }),
        drift: 0,
      };
    }
    case "scatter": {
      const n = aspects.length;
      let spots: number[][];
      let pw: number;
      if (n <= 5) {
        pw = n >= 5 ? 520 : 580;
        spots = (
          n <= 3
            ? [[0.36, 0.3], [0.64, 0.5], [0.4, 0.7]]
            : n === 4
              ? [[0.32, 0.28], [0.68, 0.37], [0.34, 0.62], [0.67, 0.72]]
              : [[0.3, 0.27], [0.7, 0.33], [0.32, 0.64], [0.69, 0.72], [0.5, 0.48]]
        ).slice(0, n);
      } else {
        // 6–9: a jittered grid of smaller prints that still overlap like a pile.
        const cols = n <= 6 ? 2 : 3, rows = Math.ceil(n / cols);
        const ax = 110, ay = 250, aw = REEL_W - 220, ah = REEL_H - 560;
        const cw = aw / cols, ch = ah / rows;
        pw = Math.min(500, cw * (cols === 2 ? 1.12 : 1.3));
        spots = Array.from({ length: n }, (_, i) => {
          const row = Math.floor(i / cols), col = i % cols;
          const inRow = row === rows - 1 ? n - row * cols : cols;
          const off = ((cols - inRow) * cw) / 2;
          return [(ax + off + (col + 0.5) * cw + (r() - 0.5) * cw * 0.3) / REEL_W, (ay + (row + 0.5) * ch + (r() - 0.5) * ch * 0.25) / REEL_H];
        });
      }
      const ph = pw * 1.2;
      // More prints drop faster so the last one still lands early in the scene.
      const stagger = Math.min(0.3, 1.5 / n);
      return {
        tiles: spots.map(([cx, cy], i) =>
          base(
            {
              x: cx * REEL_W - pw / 2 + (r() - 0.5) * 60,
              y: cy * REEL_H - ph / 2 + (r() - 0.5) * 60,
              w: pw,
              h: ph,
              rot: deg((r() - 0.5) * 22),
              frame: "polaroid",
              radius: 6,
              entrance: "drop",
            },
            i,
            stagger,
          ),
        ),
        drift: 18,
      };
    }
    case "mosaic": {
      const g = 22, top = 230, colA = 560, colB = REEL_W - 2 * M - g - colA;
      const bigH = 900, smallH = (bigH - g) / 2, bottomY = top + bigH + g, bottomH = 500;
      return {
        tiles: [
          base({ x: M, y: top, w: colA, h: bigH, entrance: "wipe" }, 0),
          base({ x: M + colA + g, y: top, w: colB, h: smallH, entrance: "slide-r" }, 1, 0.12),
          base({ x: M + colA + g, y: top + smallH + g, w: colB, h: smallH, entrance: "slide-r" }, 2, 0.12),
          base({ x: M, y: bottomY, w: colB, h: bottomH, entrance: "rise" }, 3, 0.12),
          base({ x: M + colB + g, y: bottomY, w: colA, h: bottomH, entrance: "rise" }, 4, 0.12),
        ],
        drift: 0,
      };
    }
  }
}
