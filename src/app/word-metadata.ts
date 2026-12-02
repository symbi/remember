/**
 * Curated word metadata (M4b) — the overlay next to the OpenJLPT source
 * list. Full field definitions, sources and maintenance rules live in
 * `docs/word-metadata.md`; the short version:
 *
 * - `jlptLevel`: which OpenJLPT list the word came from. Community list
 *   membership, not an official JLPT classification (JLPT publishes no
 *   official vocabulary lists).
 * - `priority`: OUR study order (1 = learn first), hand-curated. It is
 *   not a frequency ranking and must never be presented as one. `null`
 *   means "not ordered yet".
 * - `scenes`: usage scenes from the controlled vocabulary below,
 *   hand-assigned. Empty means "not classified yet" — never guess.
 *
 * The overlay is a separate file (`data/words/metadata.json`) so the
 * OpenJLPT source data in `n5.json` is never overwritten by curation.
 */

import metadataData from "../../data/words/metadata.json";

export type JlptLevel = "N1" | "N2" | "N3" | "N4" | "N5";
export const JLPT_LEVELS: readonly JlptLevel[] = ["N1", "N2", "N3", "N4", "N5"];

/** Controlled scene vocabulary; extend only via docs/word-metadata.md. */
export const SCENES = [
  "日常生活",
  "学校",
  "工作",
  "交通",
  "饮食",
  "时间",
  "健康",
  "家庭",
  "购物",
  "通讯",
] as const;
export type Scene = (typeof SCENES)[number];

export interface WordMetadata {
  jlptLevel: JlptLevel | null;
  priority: number | null;
  scenes: Scene[];
}

const EMPTY: WordMetadata = { jlptLevel: null, priority: null, scenes: [] };

interface RawEntry {
  jlptLevel?: unknown;
  priority?: unknown;
  scenes?: unknown;
}

const BY_ID = new Map<string, WordMetadata>();
const raw = (metadataData as { entries?: Record<string, RawEntry> }).entries;
if (raw !== undefined) {
  for (const [wordId, entry] of Object.entries(raw)) {
    const level =
      typeof entry.jlptLevel === "string" &&
      (JLPT_LEVELS as readonly string[]).includes(entry.jlptLevel)
        ? (entry.jlptLevel as JlptLevel)
        : null;
    const priority =
      typeof entry.priority === "number" &&
      Number.isInteger(entry.priority) &&
      entry.priority > 0
        ? entry.priority
        : null;
    const scenes = Array.isArray(entry.scenes)
      ? entry.scenes.filter(
          (s): s is Scene =>
            typeof s === "string" && (SCENES as readonly string[]).includes(s),
        )
      : [];
    BY_ID.set(wordId, { jlptLevel: level, priority, scenes });
  }
}

/** Metadata for a word; unknown words get the empty record, never a guess. */
export function metadataFor(wordId: string): WordMetadata {
  return BY_ID.get(wordId) ?? EMPTY;
}

export function allMetadata(): ReadonlyMap<string, WordMetadata> {
  return BY_ID;
}
