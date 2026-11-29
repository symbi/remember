/** A grid cell as [x, y]. */
export type Cell = [x: number, y: number];

/** A direction as [dx, dy]; exactly one of the four cardinal directions. */
export type Dir =
  readonly [1, 0] | readonly [-1, 0] | readonly [0, 1] | readonly [0, -1];

export interface Arrow {
  id: number;
  cells: Cell[];
  dir: Dir;
}

export interface Level {
  wordId: string;
  grid: {
    cols: number;
    rows: number;
    cell: number;
  };
  seed: number;
  arrows: Arrow[];
  solution: number[];
}

/** JLPT level label. */
export type JlptLevel = "N5" | "N4" | "N3" | "N2" | "N1";

export interface Word {
  id: string;
  level: JlptLevel;
  text: string;
  reading: string;
  meaning_en?: string;
  meaning_zh?: string;
  audio: string;
}
