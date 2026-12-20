import { describe, expect, it } from "vitest";
import {
  dateKeyLocal,
  dailyProgress,
  drawDailyWordIds,
  ensureDailyChallenge,
  nextDailyWordId,
  recordDailyClear,
  redrawDailyChallenge,
} from "../src/app/daily";
import { addToPool, emptyStore, type StoreData } from "../src/app/game-store";

/** Deterministic rng cycling through a fixed sequence. */
function seqRng(values: number[]): () => number {
  let i = 0;
  return () => values[i++ % values.length] as number;
}

function storeWithPool(ids: string[]): StoreData {
  const store = emptyStore();
  addToPool(store, ids, 1);
  return store;
}

const POOL = Array.from({ length: 30 }, (_, i) => `w${i + 1}`);
const TODAY = "2026-12-02";
const TOMORROW = "2026-12-03";

describe("dateKeyLocal", () => {
  it("uses the local calendar date", () => {
    expect(dateKeyLocal(new Date(2026, 11, 2, 23, 59))).toBe("2026-12-02");
    expect(dateKeyLocal(new Date(2026, 0, 5, 0, 1))).toBe("2026-01-05");
  });
});

describe("drawDailyWordIds", () => {
  it("draws distinct words, requested draw size respected", () => {
    for (const size of [5, 10, 20]) {
      const ids = drawDailyWordIds(POOL, size, seqRng([0.13, 0.57, 0.91]));
      expect(ids.length).toBe(size);
      expect(new Set(ids).size).toBe(size);
      expect(ids.every((id) => POOL.includes(id))).toBe(true);
    }
  });

  it("a small pool is used in full, never padded from outside", () => {
    const ids = drawDailyWordIds(["a", "b", "c"], 10, seqRng([0.3]));
    expect(ids.length).toBe(3);
    expect(new Set(ids)).toEqual(new Set(["a", "b", "c"]));
  });
});

describe("ensureDailyChallenge", () => {
  it("same-day snapshot is stable across regeneration calls", () => {
    const store = storeWithPool(POOL);
    const first = ensureDailyChallenge(store, TODAY, 10, seqRng([0.2, 0.8]));
    const second = ensureDailyChallenge(store, TODAY, 10, seqRng([0.99]));
    expect(second).toBe(first);
    expect(second.wordIds).toEqual(first.wordIds);
  });

  it("words added later the same day do not join today's snapshot", () => {
    const store = storeWithPool(POOL.slice(0, 12));
    const first = ensureDailyChallenge(store, TODAY, 10, seqRng([0.4]));
    addToPool(store, ["late-joiner"], 5);
    const second = ensureDailyChallenge(store, TODAY, 10, seqRng([0.4]));
    expect(second.wordIds).toEqual(first.wordIds);
    expect(second.wordIds).not.toContain("late-joiner");
  });

  it("a new day generates a fresh snapshot that may include new words", () => {
    const store = storeWithPool(POOL);
    const day1 = ensureDailyChallenge(store, TODAY, 10, seqRng([0.1]));
    const day2 = ensureDailyChallenge(store, TOMORROW, 10, seqRng([0.9]));
    expect(day2.dateKey).toBe(TOMORROW);
    expect(day2.completedWordIds).toEqual([]);
    expect(day2.wordIds).not.toEqual(day1.wordIds);
  });

  it("an empty-pool snapshot regenerates once the pool has words", () => {
    const store = emptyStore();
    const empty = ensureDailyChallenge(store, TODAY, 10, seqRng([0.5]));
    expect(empty.wordIds).toEqual([]);
    addToPool(store, POOL.slice(0, 7), 2);
    const filled = ensureDailyChallenge(store, TODAY, 10, seqRng([0.5]));
    expect(filled.wordIds.length).toBe(7);
  });

  it("redraw explicitly replaces today's snapshot and resets progress", () => {
    const store = storeWithPool(POOL);
    const first = ensureDailyChallenge(store, TODAY, 10, seqRng([0.15]));
    recordDailyClear(store, first.wordIds[0] as string, TODAY);
    const redrawn = redrawDailyChallenge(store, TODAY, 10, seqRng([0.85]));
    expect(redrawn.completedWordIds).toEqual([]);
    expect(redrawn.wordIds).not.toEqual(first.wordIds);
  });

  it("changing the size via redraw stores the new size", () => {
    const store = storeWithPool(POOL);
    ensureDailyChallenge(store, TODAY, 10, seqRng([0.3]));
    const resized = redrawDailyChallenge(store, TODAY, 5, seqRng([0.3]));
    expect(resized.size).toBe(5);
    expect(resized.wordIds.length).toBe(5);
  });
});

describe("recordDailyClear / progress", () => {
  it("counts each challenge word once, only on the snapshot's day", () => {
    const store = storeWithPool(POOL);
    const daily = ensureDailyChallenge(store, TODAY, 10, seqRng([0.25]));
    const target = daily.wordIds[0] as string;
    expect(recordDailyClear(store, target, TODAY)).toBe(true);
    expect(recordDailyClear(store, target, TODAY)).toBe(false);
    expect(recordDailyClear(store, target, TOMORROW)).toBe(false);
    expect(recordDailyClear(store, "not-in-challenge", TODAY)).toBe(false);
    expect(dailyProgress(daily)).toEqual({
      done: 1,
      total: 10,
      complete: false,
    });
    expect(nextDailyWordId(daily)).not.toBe(target);
  });

  it("completing every word completes the challenge", () => {
    const store = storeWithPool(POOL.slice(0, 5));
    const daily = ensureDailyChallenge(store, TODAY, 10, seqRng([0.6]));
    for (const id of daily.wordIds) recordDailyClear(store, id, TODAY);
    expect(dailyProgress(daily).complete).toBe(true);
    expect(nextDailyWordId(daily)).toBeNull();
  });
});
