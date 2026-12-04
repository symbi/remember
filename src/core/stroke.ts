import { cellKey, ray } from "./rules";
import { solve } from "./solver";
import { validateLevel } from "./validate";
import type { Arrow, Cell, Dir, Level } from "./types";

/**
 * Stroke-following level generation (prototype).
 *
 * ONE standard stroke = ONE continuous arrow. Arrows are carved from
 * REAL stroke centre-lines: polylines sampled from KanjiVG stroke
 * paths (CC BY-SA 3.0, pinned r20250816 — see LICENSES.md and
 * docs/stroke-following-prototype.md). A composite stroke (横折,
 * 竖折, 横折钩, …) stays a single arrow that turns with the fold; it
 * is never split into a horizontal arrow plus a vertical arrow.
 * Stroke order, geometry, start/end and direction all come from the
 * source data; nothing here re-segments, re-orders or re-draws a
 * stroke.
 *
 * Mapping pipeline: each stroke polyline is quantized onto the 40x36
 * board against the character's glyph mask (see quantizeStroke). At a
 * crossing, the crossing cell belongs to the EARLIER stroke (stroke
 * order); the later stroke either starts/ends one cell in, or takes a
 * one-cell detour inside its own ink. If a stroke cannot be mapped
 * faithfully, generation returns null — the caller must report the
 * character as unmapped rather than substitute a non-stroke level.
 *
 * Two layers, one source: the grid cells above are the LOGIC layer
 * (blocking / solver / validation need discrete cells), while
 * strokeVisualPath exposes the same stroke as a continuous
 * board-space polyline — the VISUAL layer. Grid quantization cannot
 * represent diagonals (they become staircases), curves, or a hook's
 * retrace (loop erasure removes it), and an arrow's `dir` is one of
 * four cardinal directions; renderers must therefore draw the visual
 * path and take arrowhead directions from pathEndTangent.
 *
 * A level is returned only after validateLevel(level, mask) passes
 * AND the solver finds a clearing order (which validateLevel then
 * replays).
 */

export interface StrokeInput {
  /** Sampled centre-line polyline in KanjiVG 109x109 design space. */
  points: ReadonlyArray<readonly [number, number]>;
  /** KanjiVG stroke type label (e.g. "㇕a"), when known. */
  type?: string;
}

export interface StrokeArrowInfo {
  /** 0-based stroke position (stroke order is preserved). */
  strokeIndex: number;
  /** KanjiVG stroke type label, "" when unknown. */
  type: string;
  /** Direction changes inside this arrow (its folds/turns). */
  turns: number;
  /** Cells that are one-cell detours around a crossing cell. */
  detourCells: number;
}

export interface StrokeLevelMetrics {
  /** Arrow count — always equals the character's stroke count. */
  arrows: number;
  /** Total direction changes across all arrows. */
  turns: number;
  /** Longest chain in the blocking graph (A blocked by B blocked by…). */
  dependencyDepth: number;
  /** Total one-cell crossing detours across all arrows. */
  detourCells: number;
}

export interface StrokeLevelResult {
  level: Level;
  metrics: StrokeLevelMetrics;
  /** Per-arrow stroke metadata, aligned with level.arrows. */
  strokeArrows: StrokeArrowInfo[];
  /**
   * Continuous board-space path of each stroke, aligned with
   * level.arrows (cell units, floats). This is the VISUAL truth: the
   * stroke's real trajectory — diagonals, curves, folds and the hook
   * retrace included — mapped with the same transform the quantizer
   * uses. The grid cells in level.arrows remain the LOGIC truth
   * (blocking, solver, validation); renderers should draw
   * visualPaths and derive arrowheads from pathEndTangent, never
   * from the axis-aligned grid steps.
   */
  visualPaths: Array<Array<[number, number]>>;
}

/** Max spacing between consecutive visual-path points, in cells. */
export const VISUAL_MAX_GAP = 0.3;

/**
 * Map one stroke's design-space samples to a continuous board-space
 * polyline (cell units). Unlike quantizeStroke this does NOT snap to
 * cells, erase loops or trim the tail: the full trajectory survives,
 * so a 撇 stays a true diagonal, a curve stays a curve, and a hook's
 * retrace stays visible. Points are densified by linear interpolation
 * so consecutive points are at most VISUAL_MAX_GAP cells apart —
 * dense enough that connecting them renders as a smooth curve, not a
 * visible polyline staircase.
 */
export function strokeVisualPath(
  points: ReadonlyArray<readonly [number, number]>,
  transform: StrokeTransform,
): Array<[number, number]> {
  const { scale, offX, offY } = transform;
  const mapped = points.map(
    ([x, y]) => [offX + x * scale, offY + y * scale] as [number, number],
  );
  const out: Array<[number, number]> = [];
  for (let i = 0; i < mapped.length; i++) {
    const cur = mapped[i] as [number, number];
    if (i === 0) {
      out.push(cur);
      continue;
    }
    const prev = mapped[i - 1] as [number, number];
    const dist = Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
    const inserts = Math.floor(dist / VISUAL_MAX_GAP);
    for (let k = 1; k <= inserts; k++) {
      const t = k / (inserts + 1);
      out.push([
        prev[0] + (cur[0] - prev[0]) * t,
        prev[1] + (cur[1] - prev[1]) * t,
      ]);
    }
    out.push(cur);
  }
  return out;
}

/**
 * Unit tangent of a continuous path at its end: the direction from
 * the point `windowCells` of arc length before the end to the end
 * itself. This is the direction the stroke was moving when the brush
 * stopped — arrowheads and fly-out motion follow it, so a 撇's head
 * points down-left and a hook's head points back up-left, instead of
 * being forced onto a cardinal direction. Returns null for a
 * degenerate (zero-length) path.
 */
export function pathEndTangent(
  points: ReadonlyArray<readonly [number, number]>,
  windowCells = 1.25,
): [number, number] | null {
  if (points.length < 2) return null;
  const end = points[points.length - 1] as readonly [number, number];
  let acc = 0;
  let anchor: readonly [number, number] = points[0] as readonly [
    number,
    number,
  ];
  for (let i = points.length - 1; i > 0; i--) {
    const a = points[i] as readonly [number, number];
    const b = points[i - 1] as readonly [number, number];
    acc += Math.hypot(a[0] - b[0], a[1] - b[1]);
    anchor = b;
    if (acc >= windowCells) break;
  }
  const dx = end[0] - anchor[0];
  const dy = end[1] - anchor[1];
  const len = Math.hypot(dx, dy);
  if (len === 0) return null;
  return [dx / len, dy / len];
}

/** Longest chain in the blocking graph of a (solvable) level. */
export function dependencyDepth(level: Level): number {
  const owner = new Map<string, number>();
  for (const arrow of level.arrows) {
    for (const [x, y] of arrow.cells) owner.set(cellKey(x, y), arrow.id);
  }
  const blockers = new Map<number, Set<number>>();
  for (const arrow of level.arrows) {
    const set = new Set<number>();
    for (const [x, y] of ray(arrow, level.grid)) {
      const other = owner.get(cellKey(x, y));
      if (other !== undefined && other !== arrow.id) set.add(other);
    }
    blockers.set(arrow.id, set);
  }
  const memo = new Map<number, number>();
  const depthOf = (id: number, seen: Set<number>): number => {
    const cached = memo.get(id);
    if (cached !== undefined) return cached;
    if (seen.has(id)) return 0;
    seen.add(id);
    let best = 0;
    for (const b of blockers.get(id) ?? []) {
      best = Math.max(best, depthOf(b, seen));
    }
    seen.delete(id);
    const depth = best + 1;
    memo.set(id, depth);
    return depth;
  };
  let max = 0;
  for (const arrow of level.arrows)
    max = Math.max(max, depthOf(arrow.id, new Set()));
  return max;
}

/**
 * Count a path's real turns (folds). A direction change counts only
 * when the new direction persists for at least two steps: a diagonal
 * stroke quantizes to a one-step staircase, which is a straight
 * diagonal, not a series of folds.
 */
function countTurns(cells: Cell[]): number {
  const steps: Array<[number, number]> = [];
  for (let i = 1; i < cells.length; i++) {
    const [x0, y0] = cells[i - 1] as Cell;
    const [x1, y1] = cells[i] as Cell;
    steps.push([x1 - x0, y1 - y0]);
  }
  let turns = 0;
  for (let i = 1; i + 1 < steps.length; i++) {
    const [ax, ay] = steps[i - 1] as [number, number];
    const [bx, by] = steps[i] as [number, number];
    const [cx, cy] = steps[i + 1] as [number, number];
    if ((ax !== bx || ay !== by) && bx === cx && by === cy) turns++;
  }
  return turns;
}

interface MaskBox {
  minCol: number;
  maxCol: number;
  minRow: number;
  maxRow: number;
}

function maskBox(mask: boolean[][]): MaskBox | null {
  let box: MaskBox | null = null;
  mask.forEach((row, y) => {
    row.forEach((filled, x) => {
      if (!filled) return;
      if (box === null) box = { minCol: x, maxCol: x, minRow: y, maxRow: y };
      else {
        box.minCol = Math.min(box.minCol, x);
        box.maxCol = Math.max(box.maxCol, x);
        box.minRow = Math.min(box.minRow, y);
        box.maxRow = Math.max(box.maxRow, y);
      }
    });
  });
  return box;
}

/** Nearest in-mask cell to a continuous board position, or null. */
function snapToMask(
  mask: boolean[][],
  fx: number,
  fy: number,
  maxRadius: number,
  prev?: Cell,
): Cell | null {
  const cx = Math.floor(fx);
  const cy = Math.floor(fy);
  let best: Cell | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let dy = -maxRadius; dy <= maxRadius; dy++) {
    for (let dx = -maxRadius; dx <= maxRadius; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (!(mask[y]?.[x] ?? false)) continue;
      // Distance from the cell centre to the continuous point; the
      // row/col tie-breaks keep the choice deterministic. A cell that
      // continues the path (adjacent to the previous cell) beats a
      // marginally closer cell that would make the path jump.
      const dist = Math.hypot(x + 0.5 - fx, y + 0.5 - fy);
      const jumps =
        prev !== undefined &&
        Math.max(Math.abs(x - prev[0]), Math.abs(y - prev[1])) > 1
          ? 500
          : 0;
      const score = dist * 1000 + jumps + y * 40 + x;
      if (score < bestScore) {
        bestScore = score;
        best = [x, y];
      }
    }
  }
  return best;
}

/**
 * Shortest in-mask path between two cells (BFS), excluding the start
 * cell and including the end cell. A greedy straight walk is not
 * enough: a thin diagonal stroke's ink can have a one-cell notch, and
 * the faithful route detours by a cell inside the glyph. Returns null
 * when no route exists within the step budget.
 */
function bridge(mask: boolean[][], from: Cell, to: Cell): Cell[] | null {
  const MAX_STEPS = 14;
  const key = (x: number, y: number) => y * 64 + x;
  const prev = new Map<number, Cell>();
  const queue: Cell[] = [from];
  prev.set(key(from[0], from[1]), from);
  while (queue.length > 0) {
    const cur = queue.shift() as Cell;
    if (cur[0] === to[0] && cur[1] === to[1]) {
      const path: Cell[] = [];
      let node: Cell = cur;
      while (!(node[0] === from[0] && node[1] === from[1])) {
        path.unshift(node);
        node = prev.get(key(node[0], node[1])) as Cell;
      }
      return path.length <= MAX_STEPS ? path : null;
    }
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = cur[0] + dx;
      const ny = cur[1] + dy;
      if (!(mask[ny]?.[nx] ?? false)) continue;
      if (prev.has(key(nx, ny))) continue;
      prev.set(key(nx, ny), cur);
      queue.push([nx, ny]);
    }
  }
  return null;
}

export interface StrokeTransform {
  scale: number;
  offX: number;
  offY: number;
}

/**
 * Compute the design-space -> board transform for one character.
 *
 * The KanjiVG design box and the font's em box place the glyph
 * differently, so mapping box-to-box misaligns the strokes. Instead
 * the union bounding box of the character's stroke CENTRE-LINES is
 * mapped onto the mask's ink bounding box (uniform scale, centred):
 * both boxes describe the glyph's extent, so strokes land inside the
 * rendered glyph. Returns null for an empty mask or no points.
 */
export function strokeTransform(
  strokes: ReadonlyArray<StrokeInput>,
  mask: boolean[][],
): StrokeTransform | null {
  const box = maskBox(mask);
  if (box === null) return null;
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let count = 0;
  for (const stroke of strokes) {
    for (const [x, y] of stroke.points) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      count++;
    }
  }
  if (count === 0 || maxX <= minX || maxY <= minY) return null;
  const spanCols = box.maxCol - box.minCol + 1;
  const spanRows = box.maxRow - box.minRow + 1;
  const scale = Math.min(spanCols / (maxX - minX), spanRows / (maxY - minY));
  return {
    scale,
    offX: box.minCol + (spanCols - (maxX - minX) * scale) / 2 - minX * scale,
    offY: box.minRow + (spanRows - (maxY - minY) * scale) / 2 - minY * scale,
  };
}

/**
 * Quantize one stroke polyline onto the board against the character
 * mask, using a transform from strokeTransform(). Every produced cell
 * is inside the mask and consecutive cells are orthogonally adjacent.
 * The walk is loop-erased (at board resolution a hook can double back
 * over its own cells; the simplified walk keeps the stroke's final
 * trajectory and is simple by construction) and must not end on a
 * one-cell direction change (a calligraphic stop tick is not a fold).
 * Returns null when the stroke cannot be mapped faithfully — callers
 * must treat that as "no authentic path for this stroke".
 */
export function quantizeStroke(
  points: ReadonlyArray<readonly [number, number]>,
  mask: boolean[][],
  transform: StrokeTransform,
): Cell[] | null {
  if (points.length === 0) return null;
  const { scale, offX, offY } = transform;

  const path: Cell[] = [];
  for (const [px, py] of points) {
    const fx = offX + px * scale;
    const fy = offY + py * scale;
    const snapped = snapToMask(mask, fx, fy, 2, path[path.length - 1]);
    if (snapped === null) return null;
    const last = path[path.length - 1];
    if (last === undefined) {
      path.push(snapped);
      continue;
    }
    if (last[0] === snapped[0] && last[1] === snapped[1]) continue;
    const manhattan =
      Math.abs(snapped[0] - last[0]) + Math.abs(snapped[1] - last[1]);
    if (manhattan === 1) {
      path.push(snapped);
      continue;
    }
    const mid = bridge(mask, last, snapped);
    if (mid === null) return null;
    path.push(...mid);
  }
  // Loop erasure: whenever the walk revisits a cell, erase the
  // excursion in between and continue from that cell.
  const indexOf = new Map<string, number>();
  const simple: Cell[] = [];
  for (const cell of path) {
    const key = cellKey(cell[0], cell[1]);
    const seen = indexOf.get(key);
    if (seen !== undefined) {
      for (let i = simple.length - 1; i > seen; i--) {
        const [x, y] = simple[i] as Cell;
        indexOf.delete(cellKey(x, y));
      }
      simple.length = seen + 1;
    } else {
      indexOf.set(key, simple.length);
      simple.push(cell);
    }
  }
  path.length = 0;
  path.push(...simple);
  // No one-cell direction change at the tail (see header comment).
  while (path.length >= 3) {
    const a = path[path.length - 3] as Cell;
    const b = path[path.length - 2] as Cell;
    const c = path[path.length - 1] as Cell;
    if (b[0] - a[0] === c[0] - b[0] && b[1] - a[1] === c[1] - b[1]) break;
    path.pop();
  }
  return path.length >= 2 ? path : null;
}

export interface StrokeGenInput {
  /** Stable id copied into the level (e.g. "stroke-proto-6c38"). */
  wordId: string;
  /** The character's strokes, in standard stroke order. */
  strokes: ReadonlyArray<StrokeInput>;
  mask: boolean[][];
}

/**
 * Build the stroke-true level for one character: exactly one arrow
 * per stroke, in stroke order. Deterministic (no randomness at all).
 * Returns null when any stroke cannot be mapped, a crossing cannot be
 * resolved inside the later stroke's ink, or the assembled level
 * fails validateLevel / solver replay.
 */
export function generateStrokeLevel(
  input: StrokeGenInput,
): StrokeLevelResult | null {
  const transform = strokeTransform(input.strokes, input.mask);
  if (transform === null) return null;

  const occupied = new Set<string>();
  const arrows: Arrow[] = [];
  const strokeArrows: StrokeArrowInfo[] = [];
  const visualPaths: Array<Array<[number, number]>> = [];

  for (let si = 0; si < input.strokes.length; si++) {
    const stroke = input.strokes[si] as StrokeInput;
    const path = quantizeStroke(stroke.points, input.mask, transform);
    if (path === null) return null;
    // The visual path is the stroke's full continuous trajectory; it
    // is deliberately NOT trimmed at crossings (the ink is continuous
    // there even though the grid cells belong to the earlier stroke).
    visualPaths.push(strokeVisualPath(stroke.points, transform));

    // The crossing cells belong to the earlier stroke: trim any
    // leading/trailing run of already-occupied cells.
    let start = 0;
    while (
      start < path.length &&
      occupied.has(cellKey((path[start] as Cell)[0], (path[start] as Cell)[1]))
    ) {
      start++;
    }
    let end = path.length;
    while (
      end > start &&
      occupied.has(
        cellKey((path[end - 1] as Cell)[0], (path[end - 1] as Cell)[1]),
      )
    ) {
      end--;
    }
    const core = path.slice(start, end);
    if (core.length < 2) return null;

    // Middle occupied cells (crossings): detour by one cell inside
    // this stroke's ink, keeping the arrow continuous.
    const cells: Cell[] = [];
    let detours = 0;
    for (let j = 0; j < core.length; j++) {
      const cell = core[j] as Cell;
      if (!occupied.has(cellKey(cell[0], cell[1]))) {
        cells.push(cell);
        continue;
      }
      const prev = cells[cells.length - 1] as Cell;
      // Next cell of this stroke that is still free (detour anchor).
      let nextFree: Cell | undefined;
      for (let k = j + 1; k < core.length; k++) {
        const cand = core[k] as Cell;
        if (!occupied.has(cellKey(cand[0], cand[1]))) {
          nextFree = cand;
          break;
        }
      }
      const inArrow = new Set(cells.map(([x, y]) => cellKey(x, y)));
      const options: Cell[] = (
        [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ] as const
      )
        .map(([dx, dy]) => [cell[0] + dx, cell[1] + dy] as Cell)
        .filter(
          ([x, y]) =>
            (input.mask[y]?.[x] ?? false) &&
            !occupied.has(cellKey(x, y)) &&
            !inArrow.has(cellKey(x, y)) &&
            Math.abs(x - prev[0]) + Math.abs(y - prev[1]) === 1,
        );
      const detour =
        options.find(
          ([x, y]) =>
            nextFree !== undefined &&
            Math.abs(x - nextFree[0]) + Math.abs(y - nextFree[1]) <= 1,
        ) ?? options[0];
      if (detour === undefined) return null;
      cells.push(detour);
      detours++;
    }

    const last = cells[cells.length - 1] as Cell;
    const prevCell = cells[cells.length - 2] as Cell;
    const dir: Dir = [
      Math.sign(last[0] - prevCell[0]),
      Math.sign(last[1] - prevCell[1]),
    ] as Dir;
    arrows.push({ id: arrows.length, cells, dir });
    for (const [x, y] of cells) occupied.add(cellKey(x, y));
    strokeArrows.push({
      strokeIndex: si,
      type: stroke.type ?? "",
      turns: countTurns(cells),
      detourCells: detours,
    });
  }

  const level: Level = {
    wordId: input.wordId,
    grid: { cols: 40, rows: 36, cell: 9 },
    seed: 0,
    arrows,
    solution: [],
  };
  const solution = solve(level);
  if (solution === null) return null;
  level.solution = solution;
  if (validateLevel(level, input.mask).length > 0) return null;

  return {
    level,
    metrics: {
      arrows: arrows.length,
      turns: strokeArrows.reduce((sum, s) => sum + s.turns, 0),
      dependencyDepth: dependencyDepth(level),
      detourCells: strokeArrows.reduce((sum, s) => sum + s.detourCells, 0),
    },
    strokeArrows,
    visualPaths,
  };
}
