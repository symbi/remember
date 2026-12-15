import { clearArrow, createState, isBlocked } from "../core/rules";
import type { Arrow, Level } from "../core/types";

/**
 * Character-component completion (pure logic).
 *
 * A word may ship component data (public/components/<wordId>.json,
 * built offline from KanjiVG's top-level element groups — see
 * scripts/build-components.ts): the glyph's ink cells partitioned
 * into components (radicals / parts). While playing, each arrow is
 * assigned to the component that owns most of its cells; when every
 * arrow of a component has been cleared, that component's cells are
 * reported as completed so the renderer can light them up.
 *
 * Words without component data get no per-component result here —
 * the app falls back to lighting the whole glyph once the word is
 * fully cleared.
 */

export interface WordComponent {
  char: string;
  label: string;
  /** Flat cell indices (y * cols + x) into the word's board grid. */
  cells: number[];
}

export interface WordStroke {
  char: string;
  /** Flat cell indices (y * cols + x) into the word's board grid. */
  cells: number[];
  /**
   * KanjiVG centreline samples for this stroke, flattened
   * [x0, y0, x1, y1, ...] in board cell units (floats), when the
   * data carries them. The renderer seeds per-pixel colour
   * ownership from the centreline so stroke bands split at
   * corners and junctions along the strokes themselves.
   */
  samples?: number[];
}

export interface WordComponents {
  wordId: string;
  text: string;
  components: WordComponent[];
  /** Individual KanjiVG strokes, in order (the completion units). */
  strokes: WordStroke[];
}

/**
 * The completion units of a word: its individual strokes when the
 * data carries them, else its components. A unit lights up as soon
 * as ITS arrows are cleared — stroke by stroke, not all at once.
 */
export function unitsOf(
  file: WordComponents,
): ReadonlyArray<{ char: string; cells: number[]; samples?: number[] }> {
  return file.strokes.length > 0 ? file.strokes : file.components;
}

/** Validate + normalize a components JSON file. Throws on bad data. */
export function parseComponentsFile(json: unknown): WordComponents {
  const root = json as {
    wordId?: unknown;
    text?: unknown;
    components?: unknown;
    strokes?: unknown;
  };
  if (
    typeof root?.wordId !== "string" ||
    typeof root?.text !== "string" ||
    !Array.isArray(root?.components)
  ) {
    throw new Error("components file: bad shape");
  }
  const components = root.components.map((raw) => {
    const c = raw as { char?: unknown; label?: unknown; cells?: unknown };
    if (
      typeof c?.char !== "string" ||
      typeof c?.label !== "string" ||
      !Array.isArray(c?.cells) ||
      !c.cells.every((n) => Number.isInteger(n) && (n as number) >= 0)
    ) {
      throw new Error("components file: bad component");
    }
    return {
      char: c.char,
      label: c.label,
      cells: [...(c.cells as number[])].sort((a, b) => a - b),
    };
  });
  if (components.length === 0) {
    throw new Error("components file: no components");
  }
  const strokes: WordStroke[] = Array.isArray(root.strokes)
    ? root.strokes.map((raw) => {
        const st = raw as {
          char?: unknown;
          cells?: unknown;
          samples?: unknown;
        };
        if (
          typeof st?.char !== "string" ||
          !Array.isArray(st?.cells) ||
          !st.cells.every((n) => Number.isInteger(n) && (n as number) >= 0)
        ) {
          throw new Error("components file: bad stroke");
        }
        {
          const samples =
            Array.isArray(st.samples) &&
            st.samples.length >= 4 &&
            st.samples.length % 2 === 0 &&
            st.samples.every((n) => typeof n === "number" && Number.isFinite(n))
              ? [...(st.samples as number[])]
              : undefined;
          return {
            char: st.char,
            cells: [...(st.cells as number[])].sort((a, b) => a - b),
            ...(samples !== undefined ? { samples } : {}),
          };
        }
      })
    : [];
  return { wordId: root.wordId, text: root.text, components, strokes };
}

/**
 * Assign each arrow to a component: the owner of the majority of
 * the arrow's body cells. Ties go to the component whose first
 * owned cell appears earliest along the arrow's path (deterministic
 * for a given level). Arrows owning no component cells are left
 * unassigned and block nothing.
 */
export function assignArrowsToComponents(
  components: readonly { cells: number[] }[],
  level: Level,
): Map<number, number> {
  const owner = new Map<number, number>();
  components.forEach((component, index) => {
    for (const f of component.cells) owner.set(f, index);
  });
  const cols = level.grid.cols;
  const result = new Map<number, number>();
  for (const arrow of level.arrows) {
    const counts = new Map<number, number>();
    for (const [x, y] of arrow.cells) {
      const o = owner.get(y * cols + x);
      if (o !== undefined) counts.set(o, (counts.get(o) ?? 0) + 1);
    }
    let best = -1;
    let bestCount = 0;
    for (const [index, count] of counts) {
      if (count > bestCount) {
        best = index;
        bestCount = count;
      }
    }
    if (best >= 0) result.set(arrow.id, best);
  }
  return result;
}

/**
 * Indices of the components that are complete: a component has at
 * least one assigned arrow and none of its arrows are still alive.
 * Derived purely from the alive set, so retries, difficulty
 * switches and new games can never inherit a stale completion.
 */
export function completedComponentIndices(
  components: readonly { cells: number[] }[],
  assignment: ReadonlyMap<number, number>,
  arrows: readonly Arrow[],
  alive: ReadonlySet<number>,
): number[] {
  const assigned = components.map(() => 0);
  const remaining = components.map(() => 0);
  for (const arrow of arrows) {
    const index = assignment.get(arrow.id);
    if (index === undefined) continue;
    assigned[index] = (assigned[index] ?? 0) + 1;
    if (alive.has(arrow.id)) remaining[index] = (remaining[index] ?? 0) + 1;
  }
  const out: number[] = [];
  components.forEach((_, index) => {
    if ((assigned[index] ?? 0) > 0 && (remaining[index] ?? 0) === 0) {
      out.push(index);
    }
  });
  return out;
}

/** Flat indices of every completed component's own ink cells. */
export function completedComponentCells(
  components: readonly { cells: number[] }[],
  assignment: ReadonlyMap<number, number>,
  arrows: readonly Arrow[],
  alive: ReadonlySet<number>,
): number[] {
  return completedComponentIndices(
    components,
    assignment,
    arrows,
    alive,
  ).flatMap((index) => components[index]?.cells ?? []);
}

/** Flat indices of every ink cell of a boolean mask. */
export function inkCellsOf(mask: boolean[][]): number[] {
  const out: number[] = [];
  mask.forEach((row, y) => {
    row.forEach((cellOn, x) => {
      if (cellOn) out.push(y * row.length + x);
    });
  });
  return out;
}

/**
 * Assign every ink pixel of a raster to a unit: multi-source BFS
 * (4-way) that travels ONLY through ink pixels, starting from
 * seeded pixels. This is the anti-overflow ownership rule used
 * for completion colouring: a completed stroke's colour can
 * spread along its own glyph band (including anti-aliased
 * fringes the cell mask never sampled) but can never cross a
 * background gap onto a neighbouring stroke, and where two
 * bands touch, the boundary falls midway between their cores.
 *
 * ink: 1 where the raster has glyph ink. seeds: owner unit per
 * pixel or -1. Returns the owner per pixel (-1 for non-ink and
 * for ink pixels unreachable from any seed).
 */
export function assignInkPixels(
  width: number,
  height: number,
  ink: Uint8Array,
  seeds: Int32Array,
): Int32Array {
  const owners = new Int32Array(width * height).fill(-1);
  const queue: number[] = [];
  for (let i = 0; i < width * height; i++) {
    if (ink[i] === 1 && (seeds[i] ?? -1) >= 0) {
      owners[i] = seeds[i] as number;
      queue.push(i);
    }
  }
  for (let qi = 0; qi < queue.length; qi++) {
    const p = queue[qi] as number;
    const owner = owners[p] as number;
    const x = p % width;
    const y = Math.floor(p / width);
    const visit = (n: number): void => {
      if (ink[n] === 1 && owners[n] === -1) {
        owners[n] = owner;
        queue.push(n);
      }
    };
    if (x > 0) visit(p - 1);
    if (x < width - 1) visit(p + 1);
    if (y > 0) visit(p - width);
    if (y < height - 1) visit(p + width);
  }
  return owners;
}

/**
 * Per-pixel unit ownership for completion colouring. Ownership
 * follows the strokes' KanjiVG centrelines with a corridor rule
 * (owner reports on 器 and 運命, 2026-12-05):
 *
 * - Every ink pixel measures its distance to every unit's
 *   centreline samples. A pixel lying inside a unit's band
 *   corridor (within ~1.2 cells of its centreline) belongs to
 *   the EARLIEST such unit: a junction or crossing square is
 *   part of the band of the stroke that was written first, so
 *   a completed stroke always paints SOLID — a later stroke
 *   crossing it cannot punch a purple hole in its band, and a
 *   stroke ending at a junction (a 口's 横折) takes the corner
 *   square with it.
 * - A pixel inside no corridor belongs to its nearest
 *   centreline's unit.
 * - Ink no sample comes near (deep junction interiors) is
 *   filled from the nearest owned ink (assignInkPixels).
 *
 * Candidacy rule (owner report on 戸, 2026-12-15): a unit may
 * only own pixels in a connected ink component its centreline
 * actually enters. 戸's top band is one ink component, but its
 * bottom-right corner is geometrically nearer the NEXT stroke's
 * centreline (which runs in a separate component below a
 * background gap), so nearest-centreline left a purple wedge in
 * the completed top stroke. Restricting candidates per ink
 * component to units with a sample on that component's ink
 * keeps each band whole without touching junction behaviour
 * (crossing strokes share a component and stay candidates).
 * Fallbacks preserve the old behaviour for degenerate data: a
 * unit whose samples land on no ink is a candidate everywhere,
 * and a component no unit enters accepts every unit.
 *
 * Units without centreline samples contribute their cell
 * centres as pseudo-samples. samples are flattened
 * [x, y, ...] in board cell units, as in WordStroke.
 */
export function computeOwnerMap(
  width: number,
  height: number,
  ink: Uint8Array,
  units: ReadonlyArray<ReadonlyArray<number>>,
  samples: ReadonlyArray<readonly number[] | undefined> | undefined,
  grid: { cols: number; rows: number },
): Int32Array {
  const cellW = width / grid.cols;
  const cellH = height / grid.rows;
  // Label connected ink components (4-way).
  const compOf = new Int32Array(width * height).fill(-1);
  let compCount = 0;
  const stack: number[] = [];
  for (let start = 0; start < width * height; start++) {
    if (ink[start] !== 1 || compOf[start] !== -1) continue;
    const comp = compCount++;
    compOf[start] = comp;
    stack.push(start);
    while (stack.length > 0) {
      const p = stack.pop() as number;
      const x = p % width;
      const y = Math.floor(p / width);
      const ns = [
        x > 0 ? p - 1 : -1,
        x < width - 1 ? p + 1 : -1,
        y > 0 ? p - width : -1,
        y < height - 1 ? p + width : -1,
      ];
      for (const n of ns) {
        if (n >= 0 && ink[n] === 1 && compOf[n] === -1) {
          compOf[n] = comp;
          stack.push(n);
        }
      }
    }
  }
  // Sample points (glyph px) per unit, bucketed by board cell
  // for neighbourhood search.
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
  units.forEach((cells, unit) => {
    const unitSamples = samples?.[unit];
    if (unitSamples !== undefined && unitSamples.length >= 2) {
      for (let p = 0; p + 1 < unitSamples.length; p += 2) {
        addPoint(
          ((unitSamples[p] as number) / grid.cols) * width,
          ((unitSamples[p + 1] as number) / grid.rows) * height,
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
  // Candidacy: allowed[comp][unit] = 1 when the unit may own
  // pixels of that ink component.
  const allowed: Uint8Array[] = Array.from(
    { length: compCount },
    () => new Uint8Array(units.length),
  );
  const unitEntered = new Uint8Array(units.length);
  const compEntered = new Uint8Array(compCount);
  for (let si = 0; si < pxs.length; si++) {
    const cx = Math.round(pxs[si] as number);
    const cy = Math.round(pys[si] as number);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || x >= width || y < 0 || y >= height) continue;
        const comp = compOf[y * width + x] as number;
        if (comp >= 0) {
          (allowed[comp] as Uint8Array)[pus[si] as number] = 1;
          unitEntered[pus[si] as number] = 1;
          compEntered[comp] = 1;
        }
      }
    }
  }
  for (let comp = 0; comp < compCount; comp++) {
    const row = allowed[comp] as Uint8Array;
    // A component no centreline enters (its stroke's samples
    // miss the rendered ink, e.g. 呼's diagonal) keeps the old
    // nearest-centreline behaviour for every unit; without
    // this, only nowhere-entered units would be candidates and
    // their samples may be too far away to seed any pixel,
    // leaving the component unowned forever.
    if (compEntered[comp] === 0) {
      row.fill(1);
      continue;
    }
    for (let unit = 0; unit < units.length; unit++) {
      // A unit that entered no component keeps the old
      // everywhere-candidate behaviour.
      if (unitEntered[unit] === 0) row[unit] = 1;
    }
  }
  const halfThick = 1.2 * Math.min(cellW, cellH);
  const half2 = halfThick * halfThick;
  const owners = new Int32Array(width * height).fill(-1);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (ink[i] !== 1) continue;
      const compAllowed = allowed[compOf[i] as number] as Uint8Array;
      const bx = Math.floor(x / bucket);
      const by = Math.floor(y / bucket);
      let bestD2 = Infinity;
      let bestUnit = -1;
      let corridorUnit = -1;
      // Expanding bucket rings; a sample in ring r is at
      // least (r - 1) * bucket px away, so once that bound
      // exceeds both the corridor width and the best distance
      // found, nothing later can win.
      for (let r = 0; r <= 4; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            const nx = bx + dx;
            const ny = by + dy;
            if (nx < 0 || ny < 0 || nx >= bw || ny >= bh) continue;
            const list = buckets.get(ny * bw + nx);
            if (list === undefined) continue;
            for (const si of list) {
              if (compAllowed[pus[si] as number] !== 1) continue;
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
  // Fill any ink the search left unowned from the nearest owned
  // ink pixel (BFS through ink, so never across components).
  return assignInkPixels(width, height, ink, owners);
}

/**
 * For every unit, the arrows whose body cells overlap the unit at
 * all. Used for units that own no arrow outright (possible for
 * tiny strokes): such a unit completes when every overlapping
 * arrow has been cleared — its neighbourhood is gone, so the
 * stroke itself is fully exposed.
 */
export function unitWatchers(
  units: readonly { cells: number[] }[],
  level: Level,
): Array<ReadonlySet<number>> {
  const cellUnit = new Map<number, number>();
  units.forEach((unit, index) => {
    for (const f of unit.cells) cellUnit.set(f, index);
  });
  const watchers = units.map(() => new Set<number>());
  for (const arrow of level.arrows) {
    const seen = new Set<number>();
    for (const [x, y] of arrow.cells) {
      const index = cellUnit.get(y * level.grid.cols + x);
      if (index !== undefined) seen.add(index);
    }
    for (const index of seen) watchers[index]?.add(arrow.id);
  }
  return watchers;
}

/**
 * Indices of the completed units (strokes): a unit with owned
 * arrows completes when all of them are cleared; a unit with no
 * owned arrows completes when every arrow overlapping it is
 * cleared. Derived purely from the alive set — retries and new
 * games never inherit a completion.
 *
 * STROKE-ORDER rule (owner, 2026-12-05): colour also respects
 * the writing order WITHIN each character. A stroke lights only
 * when it is complete AND every earlier stroke of the same
 * character is lit too — the green always forms a prefix of the
 * character's stroke sequence, so a lower stroke can never light
 * while an upper one is still purple. Characters are
 * independent: one character's prefix never gates another's.
 */
export function completedUnitIndices(
  units: readonly { cells: number[]; char?: string }[],
  assignment: ReadonlyMap<number, number>,
  watchers: readonly ReadonlySet<number>[],
  arrows: readonly Arrow[],
  alive: ReadonlySet<number>,
): number[] {
  const owned = units.map(() => 0);
  const remaining = units.map(() => 0);
  for (const arrow of arrows) {
    const index = assignment.get(arrow.id);
    if (index === undefined) continue;
    owned[index] = (owned[index] ?? 0) + 1;
    if (alive.has(arrow.id)) remaining[index] = (remaining[index] ?? 0) + 1;
  }
  const complete = units.map((_, index) => {
    if ((owned[index] ?? 0) > 0) return (remaining[index] ?? 0) === 0;
    const watch = watchers[index];
    if (watch === undefined || watch.size === 0) return false;
    for (const id of watch) {
      if (alive.has(id)) return false;
    }
    return true;
  });
  const out: number[] = [];
  let i = 0;
  while (i < units.length) {
    let j = i + 1;
    const ch = units[i]?.char;
    if (ch !== undefined) {
      while (j < units.length && units[j]?.char === ch) j++;
    }
    for (let u = i; u < j; u++) {
      if (!complete[u]) break;
      out.push(u);
    }
    i = j;
  }
  return out;
}

/**
 * Satellite cleanup for completion colouring: a unit's owned
 * pixels should form essentially ONE mass (its glyph band).
 * Boundary artifacts can hand a unit a small detached blob
 * inside a neighbouring stroke's band — e.g. 粋's first stroke
 * owned a two-cell strip on the vertical stroke's edge, which
 * lit up as a stray green patch (owner report, 2026-12-05).
 * Returns a 0/1 mask of the unit's pixels that survive: the
 * largest 4-connected component, plus any other component at
 * least `minFraction` of its size (a stroke genuinely split by
 * a crossing keeps its substantial parts).
 */
export function mainComponentMask(
  width: number,
  height: number,
  owners: Int32Array,
  ink: Uint8Array,
  unit: number,
  minFraction: number,
): Uint8Array {
  const keep = new Uint8Array(width * height);
  const seen = new Uint8Array(width * height);
  const components: number[][] = [];
  for (let start = 0; start < width * height; start++) {
    if (seen[start] === 1 || ink[start] !== 1 || owners[start] !== unit) {
      continue;
    }
    const comp: number[] = [];
    const stack = [start];
    seen[start] = 1;
    while (stack.length > 0) {
      const p = stack.pop() as number;
      comp.push(p);
      const x = p % width;
      const y = Math.floor(p / width);
      const ns = [
        x > 0 ? p - 1 : -1,
        x < width - 1 ? p + 1 : -1,
        y > 0 ? p - width : -1,
        y < height - 1 ? p + width : -1,
      ];
      for (const n of ns) {
        if (n >= 0 && seen[n] === 0 && ink[n] === 1 && owners[n] === unit) {
          seen[n] = 1;
          stack.push(n);
        }
      }
    }
    components.push(comp);
  }
  let largest = 0;
  for (const comp of components) largest = Math.max(largest, comp.length);
  const minSize = largest * minFraction;
  for (const comp of components) {
    if (comp.length >= minSize) {
      for (const p of comp) keep[p] = 1;
    }
  }
  return keep;
}

/**
 * Stroke-order score of a level: the fraction of its arrows the
 * stroke-order greedy clears before stalling. The greedy plays
 * only arrows whose stroke unit is unlocked (every earlier unit
 * of the same character fully cleared); unassigned arrows are
 * always playable. 1 means the board can be cleared strictly in
 * stroke order — the property the ordered generator guarantees
 * and the verified pipeline checks. Pure simulation on the
 * core rules; used by generation gates and tests.
 */
export function strokeOrderScore(
  units: readonly { char: string; cells: number[] }[],
  level: Level,
): number {
  if (level.arrows.length === 0) return 1;
  const assignment = assignArrowsToComponents(units, level);
  const state = createState(level);
  const aliveInUnit = units.map(() => 0);
  for (const a of level.arrows) {
    const u = assignment.get(a.id);
    if (u !== undefined) aliveInUnit[u] = (aliveInUnit[u] ?? 0) + 1;
  }
  const groupStart: number[] = [];
  units.forEach((u, i) => {
    if (i === 0 || units[i - 1]?.char !== u.char) groupStart.push(i);
  });
  const unlocked = (u: number): boolean => {
    let start = 0;
    for (const g of groupStart) if (g <= u) start = g;
    for (let i = start; i < u; i++) {
      if ((aliveInUnit[i] ?? 0) > 0) return false;
    }
    return true;
  };
  let cleared = 0;
  let remaining = level.arrows.length;
  while (remaining > 0) {
    let progressed = false;
    for (const a of level.arrows) {
      if (!state.alive.has(a.id)) continue;
      const u = assignment.get(a.id);
      if (u !== undefined && !unlocked(u)) continue;
      if (isBlocked(state, a.id)) continue;
      clearArrow(state, a.id);
      if (u !== undefined) aliveInUnit[u] = (aliveInUnit[u] ?? 0) - 1;
      remaining--;
      cleared++;
      progressed = true;
    }
    if (!progressed) break;
  }
  return cleared / level.arrows.length;
}
