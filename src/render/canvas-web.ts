import type { Arrow, Level } from "../core/types";
import { bodyPolyline, buildFlyPath, type FlyPath } from "./arrow-path";
import { assignInkPixels } from "./component-map";
import { KANA_FONT_PX, KANA_HALF_HEIGHT } from "./kana-label";
import { THEME } from "./theme";

/**
 * Canvas 2D renderer for one board. Handles devicePixelRatio, draws the
 * pre-rendered glyph PNG as background, arrows as polylines with heads,
 * and the dots left by cleared arrows. It never runs its own animation
 * loop: the app calls draw() per frame only while an animation runs.
 */
export interface DrawOptions {
  /** Arrow currently flying out, with its tail advance in board px. */
  flying?: { arrow: Arrow; tailAdvance: number } | undefined;
  /** Arrow being shaken (blocked click), with x offset in board px. */
  shaking?: { arrowId: number; offsetX: number } | undefined;
  /** Arrow highlighted by the hint button. */
  highlightId?: number | undefined;
  /**
   * Exit-ray preview for one arrow (see render/ray-preview.ts):
   * a dashed line from the arrow's head through `cells`; when
   * `blockedBy` is set, the blocking arrow's head is ringed.
   */
  rayPreview?:
    | {
        arrow: Arrow;
        cells: ReadonlyArray<readonly [number, number]>;
        blockedBy: number | null;
      }
    | undefined;
  /**
   * Completed stroke units to recolour. The renderer assigns
   * every glyph pixel to a unit (pixel-level BFS through the
   * glyph's own ink, seeded by the units' cells — see
   * assignInkPixels) and recolors only the completed units'
   * pixels, so colour covers a finished stroke completely but
   * never overflows onto a neighbouring stroke. `signature`
   * identifies the completed set and `partition` the word's unit
   * partition, so the renderer can cache both the ownership map
   * and the recoloured layer; the signature "ALL" recolours the
   * whole glyph (fallback for words without stroke data).
   */
  completedUnits?:
    | {
        signature: string;
        partition: string;
        completed: readonly number[];
        units: ReadonlyArray<ReadonlyArray<number>>;
        /** Per-unit KanjiVG centreline samples (cell units). */
        samples?: ReadonlyArray<readonly number[] | undefined>;
      }
    | undefined;
  /**
   * Kana fly-through labels (prototype): pills drawn on top of the
   * board at board-px centres, with per-frame opacity/scale/flash
   * computed by the app (see render/kana-label.ts).
   */
  kanaLabels?:
    | ReadonlyArray<{
        text: string;
        x: number;
        y: number;
        opacity: number;
        scale: number;
        flash: boolean;
      }>
    | undefined;
}

export class BoardRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private glyph: HTMLImageElement | null = null;
  /** The glyph silhouette recoloured to the completion colour. */
  private silhouette: HTMLCanvasElement | null = null;
  /** Cached recoloured layer for one completed-set signature. */
  private completedLayer: {
    signature: string;
    partition: string;
    canvas: HTMLCanvasElement;
  } | null = null;
  /** Per-glyph-pixel unit ownership for one unit partition. */
  private ownerMap: { partition: string; owners: Int32Array } | null = null;
  private paths = new Map<number, FlyPath>();
  /** CSS pixel width of the canvas element (set by resize). */
  cssWidth = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (ctx === null) throw new Error("Canvas 2D is not available");
    this.ctx = ctx;
  }

  /** Load the glyph background PNG for a word (public/glyphs/<id>.png). */
  loadGlyph(wordId: string): Promise<void> {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        this.glyph = img;
        this.silhouette = null;
        this.completedLayer = null;
        this.ownerMap = null;
        resolve();
      };
      img.onerror = () => {
        this.glyph = null;
        resolve();
      };
      img.src = `${import.meta.env.BASE_URL}glyphs/${wordId}.png`;
    });
  }

  /** Size the canvas for its container, honouring devicePixelRatio. */
  resize(cssWidth: number, level: Level): void {
    const { cols, rows, cell } = level.grid;
    const boardW = cols * cell;
    const boardH = rows * cell;
    const cssHeight = (cssWidth * boardH) / boardW;
    const dpr = window.devicePixelRatio || 1;
    this.canvas.style.width = `${cssWidth}px`;
    this.canvas.style.height = `${cssHeight}px`;
    this.canvas.width = Math.round(cssWidth * dpr);
    this.canvas.height = Math.round(cssHeight * dpr);
    this.cssWidth = cssWidth;
    this.paths = new Map(
      level.arrows.map((a) => [a.id, buildFlyPath(a, level.grid)]),
    );
  }

  draw(
    level: Level,
    alive: ReadonlySet<number>,
    dots: ReadonlyArray<readonly [number, number]>,
    options: DrawOptions = {},
  ): void {
    const { ctx } = this;
    const { cols, rows, cell } = level.grid;
    const boardW = cols * cell;
    const boardH = rows * cell;
    const k = this.canvas.width / boardW;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, boardW, boardH);

    if (this.glyph !== null) {
      ctx.drawImage(this.glyph, 0, 0, boardW, boardH);
    }

    // Completed character components are recoloured over the
    // glyph (under the arrows and dots, so play state stays
    // readable): the glyph silhouette in the completion colour,
    // clipped to each completed component's extended region, so
    // the whole glyph part changes colour with no purple left.
    if (
      options.completedUnits !== undefined &&
      (options.completedUnits.signature === "ALL" ||
        options.completedUnits.completed.length > 0)
    ) {
      const layer = this.ensureCompletedLayer(
        options.completedUnits,
        level.grid,
      );
      if (layer !== null) ctx.drawImage(layer, 0, 0, boardW, boardH);
    }

    // Dots left behind by cleared arrows.
    ctx.fillStyle = THEME.dot;
    for (const [x, y] of dots) {
      ctx.beginPath();
      ctx.arc(
        (x + 0.5) * cell,
        (y + 0.5) * cell,
        THEME.dotRadius,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }

    // Exit-ray preview (under the arrows, so they stay readable).
    if (options.rayPreview !== undefined) {
      const { arrow, cells, blockedBy } = options.rayPreview;
      const color = blockedBy === null ? THEME.subtitle : THEME.alert;
      const head = arrow.cells[arrow.cells.length - 1] as [number, number];
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo((head[0] + 0.5) * cell, (head[1] + 0.5) * cell);
      for (const [x, y] of cells) {
        ctx.lineTo((x + 0.5) * cell, (y + 0.5) * cell);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      if (blockedBy !== null) {
        const blocker = level.arrows.find((a) => a.id === blockedBy);
        const bh = blocker?.cells[blocker.cells.length - 1];
        if (bh !== undefined) {
          ctx.strokeStyle = color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(
            (bh[0] + 0.5) * cell,
            (bh[1] + 0.5) * cell,
            cell * 0.46,
            0,
            Math.PI * 2,
          );
          ctx.stroke();
        }
      } else if (cells.length > 0) {
        const last = cells[cells.length - 1] as readonly [number, number];
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(
          (last[0] + 0.5) * cell,
          (last[1] + 0.5) * cell,
          2.2,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }

    for (const arrow of level.arrows) {
      if (options.flying?.arrow.id === arrow.id) {
        const path = this.paths.get(arrow.id);
        if (path !== undefined) {
          this.strokePolyline(
            bodyPolyline(path, options.flying.tailAdvance),
            arrow,
            THEME.arrow,
          );
        }
        continue;
      }
      if (!alive.has(arrow.id)) continue;
      const isHighlight = options.highlightId === arrow.id;
      const isShaking = options.shaking?.arrowId === arrow.id;
      const isPreviewed = options.rayPreview?.arrow.id === arrow.id;
      const color =
        isHighlight || isShaking
          ? THEME.alert
          : isPreviewed
            ? options.rayPreview?.blockedBy === null
              ? THEME.subtitle
              : THEME.alert
            : THEME.arrow;
      const offsetX = isShaking ? (options.shaking?.offsetX ?? 0) : 0;
      const pts = arrow.cells.map(
        (c) =>
          [(c[0] + 0.5) * cell + offsetX, (c[1] + 0.5) * cell] as [
            number,
            number,
          ],
      );
      this.strokePolyline(pts, arrow, color);
    }

    // Kana fly-through labels, on top of everything else.
    for (const label of options.kanaLabels ?? []) {
      const fontPx = KANA_FONT_PX * label.scale;
      ctx.save();
      ctx.globalAlpha = label.opacity * 0.94;
      ctx.font = `700 ${fontPx}px "Hiragino Sans", "Noto Sans JP", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const halfW = (ctx.measureText(label.text).width / 2 + 8) * label.scale;
      const halfH = KANA_HALF_HEIGHT * label.scale;
      ctx.fillStyle = label.flash ? THEME.alert : "rgba(36, 16, 66, 0.88)";
      ctx.beginPath();
      ctx.roundRect(
        label.x - halfW,
        label.y - halfH,
        halfW * 2,
        halfH * 2,
        halfH,
      );
      ctx.fill();
      ctx.fillStyle = "#FFF7E6";
      ctx.fillText(label.text, label.x, label.y + 0.5);
      ctx.restore();
    }
  }

  /**
   * Build (and cache) the completion-colour layer: the glyph
   * silhouette tinted with THEME.complete, kept only on pixels
   * owned by completed units. Ownership is computed once per
   * partition (see ownerMapFor): every glyph pixel belongs to
   * the unit whose ink core it connects to through the glyph's
   * own ink, so colour fills a finished stroke completely —
   * including the anti-aliased fringes the cell mask never
   * sampled — and never overflows onto a neighbouring stroke.
   * Rebuilt only when the completed set (signature) changes.
   * All layer canvases live at the glyph image's natural
   * resolution and are drawn scaled to the board like the glyph
   * itself.
   */
  private ensureCompletedLayer(
    completed: {
      signature: string;
      partition: string;
      completed: readonly number[];
      units: ReadonlyArray<ReadonlyArray<number>>;
    },
    grid: { cols: number; rows: number },
  ): HTMLCanvasElement | null {
    if (this.glyph === null) return null;
    if (
      this.completedLayer?.signature === completed.signature &&
      this.completedLayer?.partition === completed.partition
    ) {
      return this.completedLayer.canvas;
    }
    if (this.silhouette === null) {
      const sil = document.createElement("canvas");
      sil.width = this.glyph.naturalWidth;
      sil.height = this.glyph.naturalHeight;
      const sctx = sil.getContext("2d");
      if (sctx === null) return null;
      sctx.drawImage(this.glyph, 0, 0);
      sctx.globalCompositeOperation = "source-in";
      sctx.fillStyle = THEME.complete;
      sctx.fillRect(0, 0, sil.width, sil.height);
      this.silhouette = sil;
    }
    const layer = document.createElement("canvas");
    layer.width = this.silhouette.width;
    layer.height = this.silhouette.height;
    const lctx = layer.getContext("2d");
    if (lctx === null) return null;
    if (completed.signature === "ALL") {
      lctx.drawImage(this.silhouette, 0, 0);
    } else {
      const owners = this.ownerMapFor(completed, grid);
      if (owners === null) return null;
      const sctx = this.silhouette.getContext("2d");
      if (sctx === null) return null;
      const img = sctx.getImageData(0, 0, layer.width, layer.height);
      const done = new Set(completed.completed);
      // A completed stroke paints its whole band solid — no
      // satellite filtering: with corridor ownership (see
      // ownerMapFor) a stroke's pixels form its band by
      // construction, and deleting "small components" punched
      // holes into completed strokes (owner report on 運命,
      // 2026-12-05: 一笔就要涂实, no gaps mid-stroke).
      for (let i = 0; i < owners.length; i++) {
        if (!done.has(owners[i] as number)) {
          img.data[i * 4 + 3] = 0;
        }
      }
      lctx.putImageData(img, 0, 0);
    }
    this.completedLayer = {
      signature: completed.signature,
      partition: completed.partition,
      canvas: layer,
    };
    return layer;
  }

  /**
   * Per-pixel unit ownership for the current glyph and unit
   * partition (cached per partition). Ownership follows the
   * strokes' KanjiVG centrelines with a corridor rule (owner
   * reports on 器 and 運命, 2026-12-05):
   *
   * - Every ink pixel measures its distance to every unit's
   *   centreline samples. A pixel lying inside a unit's band
   *   corridor (within ~1.2 cells of its centreline) belongs
   *   to the EARLIEST such unit: a junction or crossing square
   *   is part of the band of the stroke that was written
   *   first, so a completed stroke always paints SOLID — a
   *   later stroke crossing it cannot punch a purple hole in
   *   its band, and a stroke ending at a junction (a 口's
   *   横折) takes the corner square with it.
   * - A pixel inside no corridor belongs to its nearest
   *   centreline's unit.
   * - Ink no sample comes near (deep junction interiors) is
   *   filled from the nearest owned ink (assignInkPixels).
   *
   * Units without centreline samples contribute their cell
   * centres as pseudo-samples.
   */
  private ownerMapFor(
    completed: {
      partition: string;
      units: ReadonlyArray<ReadonlyArray<number>>;
      samples?: ReadonlyArray<readonly number[] | undefined>;
    },
    grid: { cols: number; rows: number },
  ): Int32Array | null {
    if (this.ownerMap?.partition === completed.partition) {
      return this.ownerMap.owners;
    }
    if (this.glyph === null) return null;
    const width = this.glyph.naturalWidth;
    const height = this.glyph.naturalHeight;
    const src = document.createElement("canvas");
    src.width = width;
    src.height = height;
    const sctx = src.getContext("2d");
    if (sctx === null) return null;
    sctx.drawImage(this.glyph, 0, 0);
    const data = sctx.getImageData(0, 0, width, height).data;
    const cellW = width / grid.cols;
    const cellH = height / grid.rows;
    const ink = new Uint8Array(width * height);
    for (let i = 0; i < width * height; i++) {
      if ((data[i * 4 + 3] as number) >= 32) ink[i] = 1;
    }
    // Sample points (glyph px) per unit, bucketed by board
    // cell for neighbourhood search.
    const bucket = Math.max(4, Math.floor(Math.min(cellW, cellH)));
    const bw = Math.ceil(width / bucket);
    const bh = Math.ceil(height / bucket);
    const buckets = new Map<number, number[]>();
    const pxs: number[] = [];
    const pys: number[] = [];
    const pus: number[] = [];
    const addPoint = (x: number, y: number, unit: number): void => {
      const idx = pxs.length;
      pxs.push(x);
      pys.push(y);
      pus.push(unit);
      const key =
        Math.min(bh - 1, Math.floor(y / bucket)) * bw +
        Math.min(bw - 1, Math.floor(x / bucket));
      const list = buckets.get(key);
      if (list === undefined) buckets.set(key, [idx]);
      else list.push(idx);
    };
    completed.units.forEach((cells, unit) => {
      const samples = completed.samples?.[unit];
      if (samples !== undefined && samples.length >= 2) {
        for (let p = 0; p + 1 < samples.length; p += 2) {
          addPoint(
            ((samples[p] as number) / grid.cols) * width,
            ((samples[p + 1] as number) / grid.rows) * height,
            unit,
          );
        }
      } else {
        for (const f of cells) {
          addPoint(
            ((f % grid.cols) + 0.5) * cellW,
            (Math.floor(f / grid.cols) + 0.5) * cellH,
            unit,
          );
        }
      }
    });
    const halfThick = 1.2 * Math.min(cellW, cellH);
    const half2 = halfThick * halfThick;
    const owners = new Int32Array(width * height).fill(-1);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (ink[i] !== 1) continue;
        const bx = Math.floor(x / bucket);
        const by = Math.floor(y / bucket);
        let bestD2 = Infinity;
        let bestUnit = -1;
        let corridorUnit = -1;
        // Expanding bucket rings; a sample in ring r is at
        // least (r - 1) * bucket px away, so once that bound
        // exceeds both the corridor width and the best
        // distance found, nothing later can win.
        for (let r = 0; r <= 4; r++) {
          for (let dy = -r; dy <= r; dy++) {
            for (let dx = -r; dx <= r; dx++) {
              if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
              const nx = bx + dx;
              const ny = by + dy;
              if (nx < 0 || ny < 0 || nx >= bw || ny >= bh) {
                continue;
              }
              const list = buckets.get(ny * bw + nx);
              if (list === undefined) continue;
              for (const si of list) {
                const ddx = (pxs[si] as number) - x;
                const ddy = (pys[si] as number) - y;
                const d2 = ddx * ddx + ddy * ddy;
                if (d2 < bestD2) {
                  bestD2 = d2;
                  bestUnit = pus[si] as number;
                }
                if (
                  d2 <= half2 &&
                  (corridorUnit === -1 || (pus[si] as number) < corridorUnit)
                ) {
                  corridorUnit = pus[si] as number;
                }
              }
            }
          }
          const bound = r * bucket;
          if (
            corridorUnit !== -1 &&
            bestUnit !== -1 &&
            bound > halfThick &&
            bound * bound > bestD2
          ) {
            break;
          }
        }
        owners[i] = corridorUnit !== -1 ? corridorUnit : bestUnit;
      }
    }
    // Fill any ink the search left unowned from the nearest
    // owned ink pixel.
    const filled = assignInkPixels(width, height, ink, owners);
    this.ownerMap = { partition: completed.partition, owners: filled };
    return filled;
  }

  private strokePolyline(
    pts: Array<[number, number]>,
    arrow: Arrow,
    color: string,
  ): void {
    if (pts.length === 0) return;
    const { ctx } = this;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = THEME.arrowLineWidth;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    const first = pts[0] as [number, number];
    ctx.moveTo(first[0], first[1]);
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i] as [number, number];
      ctx.lineTo(p[0], p[1]);
    }
    ctx.stroke();
    // Arrowhead at the last point, oriented along the arrow's direction.
    const head = pts[pts.length - 1] as [number, number];
    const [dx, dy] = arrow.dir;
    const len = THEME.arrowHeadLength;
    const back: [number, number] = [head[0] - dx * len, head[1] - dy * len];
    const perp: [number, number] = [-dy, dx];
    const half = len * 0.45;
    ctx.beginPath();
    ctx.moveTo(head[0] + dx * 2, head[1] + dy * 2);
    ctx.lineTo(back[0] + perp[0] * half, back[1] + perp[1] * half);
    ctx.lineTo(back[0] - perp[0] * half, back[1] - perp[1] * half);
    ctx.closePath();
    ctx.fill();
  }

  /** Fly-path for an arrow (for the app's animation timing). */
  flyPath(arrow: Arrow): FlyPath | undefined {
    return this.paths.get(arrow.id);
  }
}
