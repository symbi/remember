import type { Arrow, Level } from "../core/types";
import { bodyPolyline, buildFlyPath, type FlyPath } from "./arrow-path";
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
   * Completed character components to recolour: extended board
   * regions (flat cell indices) whose glyph pixels are redrawn in
   * the completion colour, covering the glyph completely — no
   * purple fringe. `signature` identifies the completed set so the
   * renderer can cache the recoloured layer; the signature "ALL"
   * recolours the whole glyph (fallback for words without
   * component data). See render/component-map.ts.
   */
  completedRegions?:
    | {
        signature: string;
        regions: ReadonlyArray<ReadonlyArray<number>>;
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
    canvas: HTMLCanvasElement;
  } | null = null;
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
      options.completedRegions !== undefined &&
      (options.completedRegions.signature === "ALL" ||
        options.completedRegions.regions.length > 0)
    ) {
      const layer = this.ensureCompletedLayer(
        options.completedRegions,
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
   * silhouette tinted with THEME.complete, kept only inside the
   * completed components' extended regions. Rebuilt only when the
   * completed set (signature) changes. All layer canvases live at
   * the glyph image's natural resolution and are drawn scaled to
   * the board like the glyph itself.
   */
  private ensureCompletedLayer(
    completed: {
      signature: string;
      regions: ReadonlyArray<ReadonlyArray<number>>;
    },
    grid: { cols: number; rows: number },
  ): HTMLCanvasElement | null {
    if (this.glyph === null) return null;
    if (this.completedLayer?.signature === completed.signature) {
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
      const cellW = layer.width / grid.cols;
      const cellH = layer.height / grid.rows;
      for (const region of completed.regions) {
        const mask = document.createElement("canvas");
        mask.width = layer.width;
        mask.height = layer.height;
        const mctx = mask.getContext("2d");
        if (mctx === null) return null;
        mctx.fillStyle = "#FFFFFF";
        for (const f of region) {
          const x = f % grid.cols;
          const y = Math.floor(f / grid.cols);
          // +1 so neighbouring cells tile without hairline gaps.
          mctx.fillRect(x * cellW, y * cellH, cellW + 1, cellH + 1);
        }
        const tmp = document.createElement("canvas");
        tmp.width = layer.width;
        tmp.height = layer.height;
        const tctx = tmp.getContext("2d");
        if (tctx === null) return null;
        tctx.drawImage(this.silhouette, 0, 0);
        tctx.globalCompositeOperation = "destination-in";
        tctx.drawImage(mask, 0, 0);
        lctx.drawImage(tmp, 0, 0);
      }
    }
    this.completedLayer = { signature: completed.signature, canvas: layer };
    return layer;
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
