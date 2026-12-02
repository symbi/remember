/**
 * Curated word metadata — the SPARSE overlay next to the OpenJLPT
 * source lists (M4b, sparse since M5a review). Full field definitions,
 * sources and maintenance rules live in `docs/word-metadata.md`; the
 * short version:
 *
 * - The overlay (`data/words/metadata.json`) stores an entry ONLY for
 *   words with hand-curated values. A word without an entry resolves to
 *   defaults: priority `null`, scenes `[]` — never a guess.
 * - `jlptLevel` is NOT stored in the overlay: it comes from the word's
 *   own `level` field (which OpenJLPT list the word came from).
 *   Community list membership, not an official JLPT classification
 *   (JLPT publishes no official vocabulary lists).
 * - `priority`: OUR study order (1 = learn first), hand-curated. It is
 *   not a frequency ranking and must never be presented as one.
 * - `scenes`: usage scenes from the controlled vocabulary below,
 *   hand-assigned. Empty means "not classified yet".
 *
 * Works for any catalog word (N1-N5): pass the word (or its id + level)
 * to `metadataFor`.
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

/** Resolved metadata for one word (overlay values + the word's level). */
export interface WordMetadata {
  jlptLevel: JlptLevel | null;
  priority: number | null;
  scenes: Scene[];
}

/** What the sparse overlay actually stores: curated values only. */
export interface CuratedMetadata {
  priority: number | null;
  scenes: Scene[];
}

interface RawEntry {
  priority?: unknown;
  scenes?: unknown;
}

const BY_ID = new Map<string, CuratedMetadata>();
const raw = (metadataData as { entries?: Record<string, RawEntry> }).entries;
if (raw !== undefined) {
  for (const [wordId, entry] of Object.entries(raw)) {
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
    BY_ID.set(wordId, { priority, scenes });
  }
}

function asLevel(level: unknown): JlptLevel | null {
  return typeof level === "string" &&
    (JLPT_LEVELS as readonly string[]).includes(level)
    ? (level as JlptLevel)
    : null;
}

/**
 * Metadata for a word from any level's catalog. Accepts the word itself
 * (anything carrying `id` and `level`) or an id plus its level. Words
 * without a curated overlay entry get defaults; the level always comes
 * from the word, never from the overlay.
 */
export function metadataFor(
  word: { id: string; level?: unknown } | string,
  level?: unknown,
): WordMetadata {
  const id = typeof word === "string" ? word : word.id;
  const ownLevel = typeof word === "string" ? level : word.level;
  const curated = BY_ID.get(id);
  return {
    jlptLevel: asLevel(ownLevel),
    priority: curated?.priority ?? null,
    scenes: curated?.scenes ?? [],
  };
}

/** The sparse overlay itself: only words with hand-curated values. */
export function allMetadata(): ReadonlyMap<string, CuratedMetadata> {
  return BY_ID;
}
