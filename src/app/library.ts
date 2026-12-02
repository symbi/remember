/**
 * Home & library data logic (M4c) — pure functions over the word list,
 * the metadata overlay, the playable set and the M4b progress store.
 * Kept DOM-free so every number the UI shows is unit-testable.
 *
 * Vocabulary honesty rules (task book §5/§7):
 * - "Playable" means the word is in the playable set (it has generated
 *   levels and is part of the game). Audio presence alone never makes
 *   a word playable.
 * - All counts are computed from the data at call time; nothing is
 *   hard-coded.
 * - Priority is OUR study order ("学习优先级"), never a frequency or
 *   official ranking. Levels are OpenJLPT community-list membership,
 *   not official JLPT classifications.
 */

import type { Word } from "../core/types";
import {
  getGameProgress,
  getReviewStatus,
  type ProgressData,
  type ReviewStatus,
} from "./progress";
import { metadataFor, type JlptLevel, type Scene } from "./word-metadata";

export interface LibraryRow {
  wordId: string;
  text: string;
  reading: string;
  meaningEn: string;
  /** Our study order (1 = first); null = not ordered yet. */
  priority: number | null;
  scenes: Scene[];
  playable: boolean;
  gamesPlayed: number;
  clears: number;
  reviewStatus: ReviewStatus;
}

export function buildRows(
  words: readonly Word[],
  progress: ProgressData,
  playableIds: ReadonlySet<string>,
): LibraryRow[] {
  return words.map((word) => {
    const meta = metadataFor(word.id);
    const game = getGameProgress(progress, word.id);
    return {
      wordId: word.id,
      text: word.text,
      reading: word.reading,
      meaningEn: word.meaning_en ?? "",
      priority: meta.priority,
      scenes: meta.scenes,
      playable: playableIds.has(word.id),
      gamesPlayed: game.gamesPlayed,
      clears: game.clears,
      reviewStatus: getReviewStatus(progress, word.id),
    };
  });
}

export interface LibraryFilters {
  query: string;
  playable: "all" | "playable" | "unplayable";
  playState: "all" | "unplayed" | "played" | "cleared";
  scene: Scene | "all";
  priority: "all" | "with" | "without";
  review: ReviewStatus | "all";
}

export const DEFAULT_FILTERS: LibraryFilters = {
  query: "",
  playable: "all",
  playState: "all",
  scene: "all",
  priority: "all",
  review: "all",
};

export function filterRows(
  rows: readonly LibraryRow[],
  filters: LibraryFilters,
): LibraryRow[] {
  const query = filters.query.trim().toLowerCase();
  return rows.filter((row) => {
    if (query !== "") {
      const hit =
        row.text.toLowerCase().includes(query) ||
        row.reading.toLowerCase().includes(query) ||
        row.meaningEn.toLowerCase().includes(query);
      if (!hit) return false;
    }
    if (filters.playable === "playable" && !row.playable) return false;
    if (filters.playable === "unplayable" && row.playable) return false;
    if (filters.playState === "unplayed" && row.gamesPlayed > 0) return false;
    if (filters.playState === "played" && row.gamesPlayed === 0) return false;
    if (filters.playState === "cleared" && row.clears === 0) return false;
    if (filters.scene !== "all" && !row.scenes.includes(filters.scene)) {
      return false;
    }
    if (filters.priority === "with" && row.priority === null) return false;
    if (filters.priority === "without" && row.priority !== null) return false;
    if (filters.review !== "all" && row.reviewStatus !== filters.review) {
      return false;
    }
    return true;
  });
}

/** Default order: curated study priority first (ascending), then list order. */
export function sortRows(rows: readonly LibraryRow[]): LibraryRow[] {
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const pa = a.row.priority ?? Number.POSITIVE_INFINITY;
      const pb = b.row.priority ?? Number.POSITIVE_INFINITY;
      if (pa !== pb) return pa - pb;
      return a.index - b.index;
    })
    .map(({ row }) => row);
}

export interface HomeStats {
  /** Words in the imported list for the level. */
  totalWords: number;
  /** Words that can actually be played right now. */
  playableCount: number;
  /** Playable words played at least once. */
  playedPlayable: number;
  /** Playable words cleared at least once. */
  clearedPlayable: number;
  /** Words the USER manually marked mastered (any word in the list). */
  masteredTotal: number;
}

export function computeHomeStats(rows: readonly LibraryRow[]): HomeStats {
  let playableCount = 0;
  let playedPlayable = 0;
  let clearedPlayable = 0;
  let masteredTotal = 0;
  for (const row of rows) {
    if (row.playable) {
      playableCount += 1;
      if (row.gamesPlayed > 0) playedPlayable += 1;
      if (row.clears > 0) clearedPlayable += 1;
    }
    if (row.reviewStatus === "mastered") masteredTotal += 1;
  }
  return {
    totalWords: rows.length,
    playableCount,
    playedPlayable,
    clearedPlayable,
    masteredTotal,
  };
}

export interface LevelCard {
  level: JlptLevel;
  /** True only when an imported word list exists for the level. */
  enabled: boolean;
  totalWords: number;
}

/**
 * Level entry cards for the home page, N1 → N5. A level is enabled only
 * when words were actually imported for it — counts are never invented
 * for levels we do not have.
 */
export function levelCards(
  wordCountByLevel: Readonly<Partial<Record<JlptLevel, number>>>,
): LevelCard[] {
  const order: JlptLevel[] = ["N1", "N2", "N3", "N4", "N5"];
  return order.map((level) => {
    const totalWords = wordCountByLevel[level] ?? 0;
    return { level, enabled: totalWords > 0, totalWords };
  });
}

/**
 * Pick a random PLAYABLE word id. The pool is the playable set only —
 * never the whole library — so a word without levels can never be
 * picked. `rng` is injected for testability.
 */
export function pickRandomPlayableId(
  rows: readonly LibraryRow[],
  rng: () => number,
): string | null {
  const pool = rows.filter((row) => row.playable);
  if (pool.length === 0) return null;
  const index = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
  return pool[index]?.wordId ?? null;
}
