/**
 * Shared glyph rendering for build-masks: lays a word out on the
 * 40x36 board (9px cells, 360x324) with the bundled Noto Sans JP
 * (Japanese glyph shapes, SIL OFL 1.1 - see assets/fonts/OFL.txt).
 */
import { createCanvas, GlobalFonts, type SKRSContext2D } from "@napi-rs/canvas";

export const GLYPH_CONFIG = {
  cols: 40,
  rows: 36,
  cell: 9,
  weight: 800,
  fontFamily: "Noto Sans JP",
  fontPath: "assets/fonts/NotoSansJP[wght].ttf",
  /** Alpha threshold (of 255) for the 5-point mask test. */
  alphaThreshold: 140,
  /** Sample offset in px around a cell centre for the mask test. */
  sampleOffset: 3,
  glyphColor: "#A98BE0",
  /** Font size per character count (index = chars - 1). */
  fontSizes: [300, 172, 118, 92],
} as const;

let registered = false;

export function boardWidth(scale = 1): number {
  return GLYPH_CONFIG.cols * GLYPH_CONFIG.cell * scale;
}

export function boardHeight(scale = 1): number {
  return GLYPH_CONFIG.rows * GLYPH_CONFIG.cell * scale;
}

function fontSizeFor(charCount: number): number {
  const sizes = GLYPH_CONFIG.fontSizes as readonly number[];
  return sizes[charCount - 1] ?? Math.floor(360 / charCount);
}

function ensureFontRegistered(): void {
  if (!registered) {
    GlobalFonts.registerFromPath(
      GLYPH_CONFIG.fontPath,
      GLYPH_CONFIG.fontFamily,
    );
    registered = true;
  }
}

function drawWord(
  ctx: SKRSContext2D,
  text: string,
  scale: number,
  fillStyle: string,
): void {
  const chars = [...text];
  const size = fontSizeFor(chars.length) * scale;
  ctx.font = `${GLYPH_CONFIG.weight} ${size}px "${GLYPH_CONFIG.fontFamily}"`;
  ctx.fillStyle = fillStyle;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const slotWidth = boardWidth(scale) / chars.length;
  chars.forEach((ch, i) => {
    ctx.fillText(ch, slotWidth * (i + 0.5), boardHeight(scale) / 2, slotWidth);
  });
}

/** Draw the word centred on a fresh canvas at the given pixel scale. */
export function renderWordCanvas(
  text: string,
  scale: number,
  fillStyle: string,
): ReturnType<typeof createCanvas> {
  ensureFontRegistered();
  const canvas = createCanvas(boardWidth(scale), boardHeight(scale));
  drawWord(canvas.getContext("2d"), text, scale, fillStyle);
  return canvas;
}

/**
 * Reusable glyph renderer for bulk generation (build-glyphs renders
 * 6,411 words). Creating a fresh @napi-rs/canvas per word leaks native
 * memory: measured ~1.2 MB of RSS growth per 720x648 canvas that is
 * never returned (JS heap stays flat), so a full-catalog run OOM-kills
 * the build container. Reusing one canvas and clearing it between
 * words keeps memory flat and produces byte-identical PNGs.
 */
export function createGlyphRenderer(
  scale: number,
  fillStyle: string,
): { renderPng: (text: string) => Buffer } {
  ensureFontRegistered();
  const canvas = createCanvas(boardWidth(scale), boardHeight(scale));
  const ctx = canvas.getContext("2d");
  return {
    renderPng(text: string): Buffer {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawWord(ctx, text, scale, fillStyle);
      return canvas.encodeSync("png");
    },
  };
}

/**
 * Build the boolean mask: a cell is "in the glyph" when the alpha at its
 * centre and at centre +/- sampleOffset on both axes all exceed the
 * threshold (DESIGN section 3, 5-point rule).
 */
export function buildMask(text: string): boolean[][] {
  const canvas = renderWordCanvas(text, 1, "#000000");
  const ctx = canvas.getContext("2d");
  const { cols, rows, cell, alphaThreshold, sampleOffset } = GLYPH_CONFIG;
  const image = ctx.getImageData(0, 0, boardWidth(), boardHeight());
  const alphaAt = (x: number, y: number): number => {
    const px = Math.round(x);
    const py = Math.round(y);
    if (px < 0 || px >= boardWidth() || py < 0 || py >= boardHeight()) {
      return 0;
    }
    return image.data[(py * boardWidth() + px) * 4 + 3] ?? 0;
  };
  const mask: boolean[][] = [];
  for (let row = 0; row < rows; row++) {
    const line: boolean[] = [];
    for (let col = 0; col < cols; col++) {
      const cx = (col + 0.5) * cell;
      const cy = (row + 0.5) * cell;
      const points: Array<[number, number]> = [
        [cx, cy],
        [cx - sampleOffset, cy],
        [cx + sampleOffset, cy],
        [cx, cy - sampleOffset],
        [cx, cy + sampleOffset],
      ];
      line.push(points.every(([x, y]) => alphaAt(x, y) > alphaThreshold));
    }
    mask.push(line);
  }
  return mask;
}
