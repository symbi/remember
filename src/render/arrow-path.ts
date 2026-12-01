import type { Arrow, Cell } from "../core/types";

/**
 * Geometry for the fly-out animation (DESIGN 3.5): the arrow slides like
 * a snake along its own path extended past the head, in the head's
 * direction, until its tail has left the board. All units are board px
 * (cell centres, cell = level.grid.cell).
 */
export interface FlyPath {
  /** Polyline points from tail to head, then along the exit ray. */
  points: Array<[number, number]>;
  /** Cumulative arc length at each point. */
  cumulative: number[];
  /** Arc length of the arrow's own body. */
  bodyLength: number;
  /** Arc length the tail must travel until the whole body is off-board. */
  exitDistance: number;
}

function cellCenter(cell: Cell, cellSize: number): [number, number] {
  return [(cell[0] + 0.5) * cellSize, (cell[1] + 0.5) * cellSize];
}

export function buildFlyPath(
  arrow: Arrow,
  grid: { cols: number; rows: number; cell: number },
): FlyPath {
  const cellSize = grid.cell;
  const points: Array<[number, number]> = arrow.cells.map((c) =>
    cellCenter(c, cellSize),
  );
  const head = arrow.cells[arrow.cells.length - 1] as Cell;
  const [dx, dy] = arrow.dir;
  // Extend past the head until the tail can fully leave the board: the
  // head must travel the body's length beyond the board edge.
  const stepsToEdge =
    dx > 0
      ? grid.cols - head[0]
      : dx < 0
        ? head[0] + 1
        : dy > 0
          ? grid.rows - head[1]
          : head[1] + 1;
  const extensionSteps = stepsToEdge + arrow.cells.length;
  for (let k = 1; k <= extensionSteps; k++) {
    points.push(cellCenter([head[0] + dx * k, head[1] + dy * k], cellSize));
  }
  const cumulative: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1] as [number, number];
    const cur = points[i] as [number, number];
    cumulative.push(
      (cumulative[i - 1] as number) +
        Math.hypot(cur[0] - prev[0], cur[1] - prev[1]),
    );
  }
  const bodyLength = (arrow.cells.length - 1) * cellSize;
  const total = cumulative[cumulative.length - 1] as number;
  return { points, cumulative, bodyLength, exitDistance: total - bodyLength };
}

/** Point at arc length `s` along the path (clamped to the ends). */
export function pointAt(path: FlyPath, s: number): [number, number] {
  const { points, cumulative } = path;
  const clamped = Math.max(
    0,
    Math.min(s, cumulative[cumulative.length - 1] as number),
  );
  let i = 1;
  while (i < cumulative.length - 1 && (cumulative[i] as number) < clamped) i++;
  const s0 = cumulative[i - 1] as number;
  const s1 = cumulative[i] as number;
  const p0 = points[i - 1] as [number, number];
  const p1 = points[i] as [number, number];
  const t = s1 === s0 ? 0 : (clamped - s0) / (s1 - s0);
  return [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t];
}

/**
 * The visible body polyline when the tail has advanced `tailAdvance`
 * board px along the path: from arc length tailAdvance to
 * tailAdvance + bodyLength.
 */
export function bodyPolyline(
  path: FlyPath,
  tailAdvance: number,
  segments = 24,
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i <= segments; i++) {
    out.push(pointAt(path, tailAdvance + (path.bodyLength * i) / segments));
  }
  return out;
}
