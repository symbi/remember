/** A grid cell as [x, y]. */
export type Cell = [x: number, y: number];

/** A direction as [dx, dy]; one of the four cardinal directions. */
export type Dir = [dx: number, dy: number];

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

export interface Word {
  id: string;
  level: string;
  text: string;
  reading: string;
  meaning_en?: string;
  meaning_zh?: string;
  audio: string;
}
