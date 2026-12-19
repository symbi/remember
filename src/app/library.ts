/**
 * Game library, picker and achievements logic (M5c) — pure functions
 * over the playable index and the v2 game store. DOM-free so every
 * number and list the UI shows is unit-testable.
 *
 * Honesty rules:
 * - Only M5b-verified playable words can enter the game pool, the
 *   picker or a game. The rest of the 7,811-word catalog is never
 *   presented as playable.
 * - Achieved words are excluded from random-add candidates; they come
 *   back only through an explicit restore.
 * - Counts are computed from the data at call time.
 */

import type { PlayableWord } from "./data";
import {
  achievementSource,
  getGameProgress,
  isAchieved,
  isInPool,
  type AchievementSource,
  type StoreData,
} from "./game-store";
import type { InProgressData } from "./run-snapshot";

export const LEVELS: readonly string[] = ["N1", "N2", "N3", "N4", "N5"];

/** Playable words of one level that can still be added to the pool. */
export function addableWords(
  words: readonly PlayableWord[],
  store: StoreData,
): PlayableWord[] {
  return words.filter(
    (w) => !isInPool(store, w.id) && !isAchieved(store, w.id),
  );
}

/**
 * Randomly pick up to `count` addable words of a level (for the
 * "Random +10 / +20" actions). Achieved and already-pooled words
 * are never picked.
 */
export function pickRandomAddable(
  words: readonly PlayableWord[],
  store: StoreData,
  count: number,
  rng: () => number,
): PlayableWord[] {
  const pool = addableWords(words, store);
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rng() * (i + 1)));
    [shuffled[i], shuffled[j]] = [
      shuffled[j] as PlayableWord,
      shuffled[i] as PlayableWord,
    ];
  }
  return shuffled.slice(0, Math.max(0, count));
}

/** Case-insensitive search across text / reading / English meaning. */
export function filterPlayable(
  words: readonly PlayableWord[],
  query: string,
): PlayableWord[] {
  const q = query.trim().toLowerCase();
  if (q === "") return [...words];
  return words.filter(
    (w) =>
      w.text.toLowerCase().includes(q) ||
      w.reading.toLowerCase().includes(q) ||
      w.meaningEn.toLowerCase().includes(q),
  );
}

export interface PoolCard {
  word: PlayableWord;
  gamesPlayed: number;
  clears: number;
}

/** Game-pool words of one level with their play history. */
export function poolCards(
  words: readonly PlayableWord[],
  store: StoreData,
  level: string,
): PoolCard[] {
  return words
    .filter((w) => w.level === level && isInPool(store, w.id))
    .map((w) => {
      const game = getGameProgress(store, w.id);
      return { word: w, gamesPlayed: game.gamesPlayed, clears: game.clears };
    });
}

export interface AchievementCard {
  word: PlayableWord;
  achievedAt: number;
  /** completed / self_assessed_early / legacy — shown in separate
   * sections, never merged into one "remembered" bucket. */
  source: AchievementSource;
  gamesPlayed: number;
  clears: number;
}

/** Achieved words of one level, newest first. */
export function achievementCards(
  words: readonly PlayableWord[],
  store: StoreData,
  level: string,
): AchievementCard[] {
  return words
    .filter((w) => w.level === level && isAchieved(store, w.id))
    .map((w) => {
      const game = getGameProgress(store, w.id);
      return {
        word: w,
        achievedAt: store.achievements[w.id]?.achievedAt ?? 0,
        source: achievementSource(store.achievements[w.id]),
        gamesPlayed: game.gamesPlayed,
        clears: game.clears,
      };
    })
    .sort((a, b) => b.achievedAt - a.achievedAt);
}

export interface HomeSummary {
  poolCount: number;
  achievedCount: number;
  poolByLevel: Record<string, number>;
}

/** The three numbers the home screen leads with. */
export function homeSummary(
  words: readonly PlayableWord[],
  store: StoreData,
): HomeSummary {
  const poolByLevel: Record<string, number> = {};
  for (const level of LEVELS) poolByLevel[level] = 0;
  let poolCount = 0;
  for (const w of words) {
    if (isInPool(store, w.id)) {
      poolCount += 1;
      poolByLevel[w.level] = (poolByLevel[w.level] ?? 0) + 1;
    }
  }
  return {
    poolCount,
    achievedCount: Object.keys(store.achievements).length,
    poolByLevel,
  };
}

/** A random word from the game pool (optionally one level). */
export function pickRandomFromPool(
  words: readonly PlayableWord[],
  store: StoreData,
  rng: () => number,
  level?: string,
): PlayableWord | null {
  const pool = words.filter(
    (w) => isInPool(store, w.id) && (level === undefined || w.level === level),
  );
  if (pool.length === 0) return null;
  const index = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
  return pool[index] ?? null;
}

export interface InProgressCard {
  word: PlayableWord;
  clearedArrows: number;
  totalArrows: number;
  savedAt: number;
}

/**
 * Unfinished games with a saved snapshot, most recently saved first.
 * Snapshots whose word is no longer playable are skipped (the record
 * itself is left alone). Progress is the real cleared/total count —
 * never rounded up into a fake completion.
 */
export function inProgressCards(
  words: readonly PlayableWord[],
  inProgress: InProgressData,
): InProgressCard[] {
  const byId = new Map(words.map((w) => [w.id, w]));
  const cards: InProgressCard[] = [];
  for (const snapshot of Object.values(inProgress.runs)) {
    const word = byId.get(snapshot.wordId);
    if (word === undefined) continue;
    cards.push({
      word,
      clearedArrows: snapshot.cleared.length,
      totalArrows: snapshot.level.arrows.length,
      savedAt: snapshot.savedAt,
    });
  }
  return cards.sort((a, b) => b.savedAt - a.savedAt);
}

/**
 * Pick the next word after a skip / self-assessment: a random
 * candidate that is NEVER the word just left, so skipping cannot
 * immediately reopen the same word. Null when no other candidate.
 */
export function pickNextWord(
  candidates: readonly PlayableWord[],
  excludeWordId: string,
  rng: () => number,
): PlayableWord | null {
  const pool = candidates.filter((w) => w.id !== excludeWordId);
  if (pool.length === 0) return null;
  const index = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
  return pool[index] ?? null;
}
