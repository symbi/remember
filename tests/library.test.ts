import { describe, expect, it } from "vitest";
import {
  achievementCards,
  addableWords,
  filterPlayable,
  homeSummary,
  pickRandomAddable,
  pickRandomFromPool,
  poolCards,
} from "../src/app/library";
import {
  addToPool,
  emptyStore,
  markRemembered,
  recordGameStart,
  recordGameClear,
  newSessionToken,
} from "../src/app/game-store";
import type { PlayableWord } from "../src/app/data";

function word(id: string, level: string, text = id): PlayableWord {
  return {
    id,
    level,
    text,
    reading: `${text} reading`,
    meaningEn: `${text} meaning`,
    audioAssetId: `a-${id}`,
  };
}

const WORDS: PlayableWord[] = [
  word("w1", "N5", "学校"),
  word("w2", "N5", "先生"),
  word("w3", "N5", "友達"),
  word("w4", "N4", "天気"),
  word("w5", "N4", "電車"),
];

describe("addableWords / pickRandomAddable", () => {
  it("excludes pooled and achieved words", () => {
    const store = emptyStore();
    addToPool(store, ["w1"], 1);
    markRemembered(store, "w2", 2);
    expect(addableWords(WORDS, store).map((w) => w.id)).toEqual([
      "w3",
      "w4",
      "w5",
    ]);
  });

  it("random add never picks pooled/achieved and respects the count", () => {
    const store = emptyStore();
    addToPool(store, ["w1"], 1);
    markRemembered(store, "w2", 2);
    const picked = pickRandomAddable(WORDS, store, 2, () => 0);
    expect(picked.length).toBe(2);
    expect(picked.map((w) => w.id)).not.toContain("w1");
    expect(picked.map((w) => w.id)).not.toContain("w2");
    expect(new Set(picked.map((w) => w.id)).size).toBe(2);
    // Asking for more than available returns everything available.
    expect(pickRandomAddable(WORDS, store, 99, () => 0.5).length).toBe(3);
  });
});

describe("filterPlayable", () => {
  it("matches text, reading and meaning, case-insensitively", () => {
    expect(filterPlayable(WORDS, "学校").map((w) => w.id)).toEqual(["w1"]);
    expect(filterPlayable(WORDS, "先生 READING").map((w) => w.id)).toEqual([
      "w2",
    ]);
    expect(filterPlayable(WORDS, "電車 MEANING").map((w) => w.id)).toEqual([
      "w5",
    ]);
    expect(filterPlayable(WORDS, "").length).toBe(5);
    expect(filterPlayable(WORDS, "zzz")).toEqual([]);
  });
});

describe("poolCards / achievementCards / homeSummary", () => {
  it("reflects membership and game history per level", () => {
    const store = emptyStore();
    addToPool(store, ["w1", "w4"], 10);
    markRemembered(store, "w2", 20);
    const token = newSessionToken();
    recordGameStart(store, "w1", 100, token);
    recordGameClear(store, "w1", token, 200);

    const n5Pool = poolCards(WORDS, store, "N5");
    expect(n5Pool.map((c) => c.word.id)).toEqual(["w1"]);
    expect(n5Pool[0]?.gamesPlayed).toBe(1);
    expect(n5Pool[0]?.clears).toBe(1);
    expect(poolCards(WORDS, store, "N4").map((c) => c.word.id)).toEqual(["w4"]);

    const ach = achievementCards(WORDS, store, "N5");
    expect(ach.map((c) => c.word.id)).toEqual(["w2"]);
    expect(ach[0]?.achievedAt).toBe(20);

    const summary = homeSummary(WORDS, store);
    expect(summary.poolCount).toBe(2);
    expect(summary.achievedCount).toBe(1);
    expect(summary.poolByLevel).toMatchObject({ N5: 1, N4: 1, N3: 0 });
  });

  it("pickRandomFromPool only returns pooled words", () => {
    const store = emptyStore();
    addToPool(store, ["w4", "w5"], 1);
    for (const rng of [() => 0, () => 0.99]) {
      const pick = pickRandomFromPool(WORDS, store, rng);
      expect(["w4", "w5"]).toContain(pick?.id);
    }
    expect(pickRandomFromPool(WORDS, store, Math.random, "N5")).toBeNull();
    expect(pickRandomFromPool(WORDS, emptyStore(), Math.random)).toBeNull();
  });
});
