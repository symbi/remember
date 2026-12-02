import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { WORDS, PLAYABLE_IDS } from "../src/app/data";

/** Levels live in public/levels since M5b (lazy-loaded at runtime). */
function levelCount(wordId: string): number {
  return (
    JSON.parse(
      readFileSync(`public/levels/${wordId}.json`, "utf8"),
    ) as unknown[]
  ).length;
}

/** PLAYABLE_IDS spans all levels since M5b; the library is N5-only. */
const N5_PLAYABLE_IDS = new Set(
  [...PLAYABLE_IDS].filter((id) => id.startsWith("n5-")),
);
import {
  buildRows,
  computeHomeStats,
  filterRows,
  levelCards,
  pickRandomPlayableId,
  sortRows,
  DEFAULT_FILTERS,
  type LibraryFilters,
} from "../src/app/library";
import {
  emptyProgress,
  recordGameClear,
  recordGameStart,
  setReviewStatus,
  type ProgressData,
} from "../src/app/progress";
import type { Word } from "../src/core/types";

/**
 * Home & library logic (M4c): stats are computed from real data, search
 * and filters behave, random play only ever picks playable words, and
 * unplayable words are a distinct concept from the 674-word library.
 */

const filters = (patch: Partial<LibraryFilters>): LibraryFilters => ({
  ...DEFAULT_FILTERS,
  ...patch,
});

function sampleProgress(): ProgressData {
  let data = emptyProgress();
  // 学校: played twice, cleared once. 先生: played, not cleared.
  data = recordGameStart(data, "n5-0159", 1000, "t1");
  data = recordGameClear(data, "n5-0159", "t1", 1500);
  data = recordGameStart(data, "n5-0159", 2000, "t2");
  data = recordGameStart(data, "n5-0335", 3000, "t3");
  // A non-playable word manually marked mastered by the user.
  data = setReviewStatus(data, "n5-0001", "mastered", 4000);
  data = setReviewStatus(data, "n5-0159", "learning", 4100);
  return data;
}

describe("library rows and home stats", () => {
  it("builds one row per library word (674), playable is a small subset", () => {
    const rows = buildRows(WORDS, emptyProgress(), PLAYABLE_IDS);
    expect(rows.length).toBe(674);
    expect(rows.filter((r) => r.playable).length).toBe(N5_PLAYABLE_IDS.size);
    // Playable is grounded in real level data, not in audio presence.
    for (const id of N5_PLAYABLE_IDS) {
      expect(levelCount(id), id).toBeGreaterThan(0);
    }
  });

  it("computes home stats from progress, dynamically", () => {
    const rows = buildRows(WORDS, sampleProgress(), PLAYABLE_IDS);
    const stats = computeHomeStats(rows);
    expect(stats.totalWords).toBe(674);
    expect(stats.playableCount).toBe(N5_PLAYABLE_IDS.size);
    expect(stats.playedPlayable).toBe(2);
    expect(stats.clearedPlayable).toBe(1);
    // mastered counts the user's manual marks across the whole library.
    expect(stats.masteredTotal).toBe(1);
  });

  it("row counts match the progress store exactly", () => {
    const rows = buildRows(WORDS, sampleProgress(), PLAYABLE_IDS);
    const gakkou = rows.find((r) => r.wordId === "n5-0159");
    expect(gakkou).toMatchObject({
      gamesPlayed: 2,
      clears: 1,
      reviewStatus: "learning",
      playable: true,
    });
    const sensei = rows.find((r) => r.wordId === "n5-0335");
    expect(sensei).toMatchObject({ gamesPlayed: 1, clears: 0 });
  });

  it("level cards enable only levels with imported words", () => {
    const cards = levelCards({ N5: 674 });
    expect(cards.map((c) => c.level)).toEqual(["N1", "N2", "N3", "N4", "N5"]);
    for (const card of cards) {
      expect(card.enabled, card.level).toBe(card.level === "N5");
      if (card.level !== "N5") expect(card.totalWords).toBe(0);
    }
  });
});

describe("search and filters", () => {
  const rows = buildRows(WORDS, sampleProgress(), PLAYABLE_IDS);

  it("searches Japanese text, reading and English meaning", () => {
    expect(
      filterRows(rows, filters({ query: "学校" })).map((r) => r.wordId),
    ).toEqual(["n5-0159"]);
    expect(
      filterRows(rows, filters({ query: "がっこう" })).map((r) => r.wordId),
    ).toEqual(["n5-0159"]);
    const byMeaning = filterRows(rows, filters({ query: "school" }));
    expect(byMeaning.map((r) => r.wordId)).toContain("n5-0159");
    expect(byMeaning.length).toBeGreaterThan(0);
    expect(filterRows(rows, filters({ query: "zzzz-not-a-word" }))).toEqual([]);
  });

  it("filters by playability", () => {
    const playable = filterRows(rows, filters({ playable: "playable" }));
    expect(playable.length).toBe(N5_PLAYABLE_IDS.size);
    expect(playable.every((r) => r.playable)).toBe(true);
    const unplayable = filterRows(rows, filters({ playable: "unplayable" }));
    expect(unplayable.length).toBe(674 - N5_PLAYABLE_IDS.size);
    expect(unplayable.every((r) => !r.playable)).toBe(true);
  });

  it("filters by game state", () => {
    const played = filterRows(rows, filters({ playState: "played" }));
    expect(played.map((r) => r.wordId).sort()).toEqual(["n5-0159", "n5-0335"]);
    const cleared = filterRows(rows, filters({ playState: "cleared" }));
    expect(cleared.map((r) => r.wordId)).toEqual(["n5-0159"]);
    const unplayed = filterRows(rows, filters({ playState: "unplayed" }));
    expect(unplayed.length).toBe(674 - 2);
  });

  it("filters by scene and priority from the metadata overlay", () => {
    const school = filterRows(rows, filters({ scene: "学校" }));
    expect(school.map((r) => r.wordId).sort()).toEqual([
      "n5-0089",
      "n5-0159",
      "n5-0335",
      "n5-0559",
    ]);
    const withPriority = filterRows(rows, filters({ priority: "with" }));
    expect(withPriority.length).toBe(12);
    expect(withPriority.every((r) => r.priority !== null)).toBe(true);
    const without = filterRows(rows, filters({ priority: "without" }));
    expect(without.length).toBe(674 - 12);
  });

  it("filters by manual review status", () => {
    const mastered = filterRows(rows, filters({ review: "mastered" }));
    expect(mastered.map((r) => r.wordId)).toEqual(["n5-0001"]);
    const learning = filterRows(rows, filters({ review: "learning" }));
    expect(learning.map((r) => r.wordId)).toEqual(["n5-0159"]);
    const notAssessed = filterRows(rows, filters({ review: "not_assessed" }));
    expect(notAssessed.length).toBe(674 - 2);
  });

  it("sorts curated priority first, then list order", () => {
    const sorted = sortRows(rows);
    expect(sorted[0]?.wordId).toBe("n5-0159"); // priority 1
    expect(sorted[11]?.priority).toBe(12);
    expect(sorted[12]?.priority).toBeNull();
  });
});

describe("random playable pick", () => {
  const rows = buildRows(WORDS, emptyProgress(), PLAYABLE_IDS);

  it("only ever returns playable word ids", () => {
    for (const probe of [0, 0.1, 0.5, 0.9, 0.999999]) {
      const id = pickRandomPlayableId(rows, () => probe);
      expect(id, `rng ${probe}`).not.toBeNull();
      expect(PLAYABLE_IDS.has(id as string)).toBe(true);
      expect(levelCount(id as string)).toBeGreaterThan(0);
    }
  });

  it("returns null when nothing is playable", () => {
    const none = buildRows(
      WORDS.slice(0, 5) as Word[],
      emptyProgress(),
      new Set(),
    );
    expect(pickRandomPlayableId(none, () => 0)).toBeNull();
  });
});

describe("source data integrity", () => {
  it("the library reads the real 674-word list", () => {
    const raw = JSON.parse(
      readFileSync("data/words/n5.json", "utf8"),
    ) as Word[];
    expect(raw.length).toBe(674);
    expect(WORDS.length).toBe(674);
  });
});
