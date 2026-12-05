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
): ReadonlyArray<{ cells: number[] }> {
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
        const st = raw as { char?: unknown; cells?: unknown };
        if (
          typeof st?.char !== "string" ||
          !Array.isArray(st?.cells) ||
          !st.cells.every((n) => Number.isInteger(n) && (n as number) >= 0)
        ) {
          throw new Error("components file: bad stroke");
        }
        return {
          char: st.char,
          cells: [...(st.cells as number[])].sort((a, b) => a - b),
        };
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

/**
 * Extend the ink partition to the WHOLE board: every board cell is
 * assigned to its nearest component (multi-source BFS from the ink
 * cells, 8-way). The renderer colours the glyph through these
 * regions so a completed component's glyph strokes are covered
 * completely — the mask only samples the glyph's core, and colouring
 * just the ink cells left a purple fringe of glyph edges. Region
 * boundaries fall midway between components, i.e. in the blank
 * space between strokes wherever the strokes do not touch.
 */
export function extendPartition(
  components: readonly { cells: number[] }[],
  cols: number,
  rows: number,
): number[][] {
  const owner = new Int32Array(cols * rows).fill(-1);
  const queue: number[] = [];
  components.forEach((component, index) => {
    for (const f of component.cells) {
      if (f >= 0 && f < owner.length && owner[f] === -1) {
        owner[f] = index;
        queue.push(f);
      }
    }
  });
  for (let qi = 0; qi < queue.length; qi++) {
    const f = queue[qi] as number;
    const index = owner[f] as number;
    const x = f % cols;
    const y = Math.floor(f / cols);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const nf = ny * cols + nx;
        if (owner[nf] === -1) {
          owner[nf] = index;
          queue.push(nf);
        }
      }
    }
  }
  const regions: number[][] = components.map(() => []);
  for (let f = 0; f < owner.length; f++) {
    const index = owner[f] as number;
    if (index >= 0) (regions[index] as number[]).push(f);
  }
  return regions;
}

/** All ink cells of a mask, as flat indices (whole-word fallback). */
export function inkCellsOf(mask: readonly (readonly boolean[])[]): number[] {
  const out: number[] = [];
  mask.forEach((row, y) => {
    row.forEach((cellOn, x) => {
      if (cellOn) out.push(y * row.length + x);
    });
  });
  return out;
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
