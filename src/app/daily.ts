/**
 * Daily challenge (M5c) — pure logic over the game store.
 *
 * Rules (task book §3, D-015):
 * - Words are drawn from the CURRENT game pool only — never from
 *   outside it, never duplicated; a small pool is used in full.
 * - The first generation of a day persists a snapshot (local date +
 *   word ids); refreshes and restarts on the same day return the
 *   same list. Words added later join from the next day.
 * - The snapshot changes only when the day rolls over or the user
 *   explicitly redraws (Reroll). There is no user-facing size
 *   selector; new challenges use DEFAULT_DAILY_SIZE internally.
 * - Completion counts each word once, and only for a clear that
 *   happens on the snapshot's own day.
 * - Dates are the device's LOCAL calendar dates; no server involved.
 */

import { EXCLUDED_WORD_IDS } from "./data";
import type { DailyChallenge, StoreData } from "./game-store";

export const DEFAULT_DAILY_SIZE = 10;

/** Local calendar date key, e.g. "2026-12-02". */
export function dateKeyLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Fisher–Yates shuffle of a copy; `rng` is injected for tests. */
export function shuffled<T>(items: readonly T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rng() * (i + 1)));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

/** Draw up to `size` distinct words from the pool. */
export function drawDailyWordIds(
  poolIds: readonly string[],
  size: number,
  rng: () => number,
): string[] {
  return shuffled(poolIds, rng).slice(0, Math.max(0, size));
}

function generate(
  data: StoreData,
  dateKey: string,
  size: number,
  rng: () => number,
): DailyChallenge {
  return {
    v: 1,
    dateKey,
    size,
    // Curation-excluded words never enter a new daily challenge, even
    // if an older pool still contains them (their records are kept).
    wordIds: drawDailyWordIds(
      Object.keys(data.gamePool).filter((id) => !EXCLUDED_WORD_IDS.has(id)),
      size,
      rng,
    ),
    completedWordIds: [],
  };
}

/**
 * Return today's challenge, generating and storing the snapshot when
 * there is none for today yet. An existing snapshot for today is
 * returned unchanged (same size included) — redraws are an explicit
 * operation below. One exception: a snapshot generated
 * while the pool was empty is regenerated once the pool has words,
 * so a first-day player is never stuck with an empty challenge.
 */
export function ensureDailyChallenge(
  data: StoreData,
  dateKey: string,
  size: number,
  rng: () => number,
): DailyChallenge {
  const existing = data.dailyChallenge;
  if (existing !== null && existing.dateKey === dateKey) {
    if (
      existing.wordIds.length > 0 ||
      Object.keys(data.gamePool).length === 0
    ) {
      return existing;
    }
  }
  const created = generate(data, dateKey, size, rng);
  data.dailyChallenge = created;
  return created;
}

/** Explicit user redraw: a fresh snapshot for today at the given size. */
export function redrawDailyChallenge(
  data: StoreData,
  dateKey: string,
  size: number,
  rng: () => number,
): DailyChallenge {
  const created = generate(data, dateKey, size, rng);
  data.dailyChallenge = created;
  return created;
}

/**
 * Record that a daily-challenge word was cleared today. Counts once
 * per word; clears of non-challenge words, stale snapshots and repeat
 * clears change nothing. Returns true when progress changed.
 */
export function recordDailyClear(
  data: StoreData,
  wordId: string,
  dateKey: string,
): boolean {
  const daily = data.dailyChallenge;
  if (daily === null || daily.dateKey !== dateKey) return false;
  if (!daily.wordIds.includes(wordId)) return false;
  if (daily.completedWordIds.includes(wordId)) return false;
  daily.completedWordIds.push(wordId);
  return true;
}

export function dailyProgress(daily: DailyChallenge): {
  done: number;
  total: number;
  complete: boolean;
} {
  const total = daily.wordIds.length;
  const done = daily.completedWordIds.length;
  return { done, total, complete: total > 0 && done >= total };
}

/** The next uncompleted word of today's challenge, if any. */
export function nextDailyWordId(daily: DailyChallenge): string | null {
  for (const wordId of daily.wordIds) {
    if (!daily.completedWordIds.includes(wordId)) return wordId;
  }
  return null;
}
