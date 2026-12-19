import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { clickArrow, createSession } from "../src/core/session";
import type { Level } from "../src/core/types";
import {
  achievementSource,
  addToPool,
  emptyStore,
  getGameProgress,
  isAchieved,
  isInPool,
  markKnownEarly,
  markRemembered,
  parseStore,
  rebindSessionToken,
  recordGameClear,
  recordGameStart,
  restoreFromAchievements,
} from "../src/app/game-store";
import {
  dailyProgress,
  ensureDailyChallenge,
  recordDailyClear,
} from "../src/app/daily";
import {
  achievementCards,
  inProgressCards,
  pickNextWord,
} from "../src/app/library";
import type { PlayableWord } from "../src/app/data";
import {
  emptyInProgress,
  removeSnapshot,
  restoreSession,
  snapshotFromSession,
  upsertSnapshot,
} from "../src/app/run-snapshot";

/**
 * The three distinct states — In Progress, Already Knew It,
 * Completed & Remembered — and the flows between them (task book
 * flows A–E), at the pure-logic level the UI wires together.
 */

function loadLevel(wordId: string): Level {
  const levels = JSON.parse(
    readFileSync(`public/levels/${wordId}.json`, "utf8"),
  ) as Level[];
  return levels[0] as Level;
}

const WORD: PlayableWord = {
  id: "n5-0159",
  level: "N5",
  text: "学校",
  reading: "がっこう",
  meaningEn: "school",
  audioAssetId: "asset",
};
const OTHER: PlayableWord = { ...WORD, id: "n5-0335", text: "先生" };

/** Start a game, clear `clears` arrows, snapshot it (the skip save). */
function startAndSnapshot(clears: number) {
  const level = loadLevel(WORD.id);
  const session = createSession(level);
  for (let i = 0; i < clears; i++) {
    clickArrow(session, level.solution[i] as number);
  }
  const snapshot = snapshotFromSession(session, 0, "tok-1", 5000);
  if (snapshot === null) throw new Error("snapshot expected");
  return { level, session, snapshot };
}

describe("flow A: skip without self-assessment", () => {
  it("snapshot saved, word stays in pool, not remembered, not a clear", () => {
    const store = emptyStore();
    addToPool(store, [WORD.id], 1);
    recordGameStart(store, WORD.id, 2, "tok-1");
    const { snapshot } = startAndSnapshot(5);
    const inProgress = emptyInProgress();
    upsertSnapshot(inProgress, snapshot);
    // Next: no markRemembered / markKnownEarly / recordGameClear.
    expect(isInPool(store, WORD.id)).toBe(true);
    expect(isAchieved(store, WORD.id)).toBe(false);
    expect(getGameProgress(store, WORD.id).clears).toBe(0);
    const cards = inProgressCards([WORD, OTHER], inProgress);
    expect(cards).toHaveLength(1);
    expect(cards[0]?.clearedArrows).toBe(5);
    expect(cards[0]?.totalArrows).toBe(snapshot.level.arrows.length);
    // Resume restores the exact board.
    const resumed = restoreSession(snapshot);
    expect(resumed?.cleared).toEqual(snapshot.cleared);
  });
});

describe("flow B: self-assess early", () => {
  it("Already Knew It, snapshot kept, never counted as a clear", () => {
    const store = emptyStore();
    addToPool(store, [WORD.id], 1);
    recordGameStart(store, WORD.id, 2, "tok-1");
    const { snapshot } = startAndSnapshot(5);
    const inProgress = emptyInProgress();
    upsertSnapshot(inProgress, snapshot);
    markKnownEarly(store, WORD.id, 6000);
    expect(isInPool(store, WORD.id)).toBe(false);
    expect(store.achievements[WORD.id]).toEqual({
      achievedAt: 6000,
      source: "self_assessed_early",
    });
    expect(getGameProgress(store, WORD.id).clears).toBe(0);
    // Snapshot remains for resumption from Achievements.
    expect(inProgress.runs[WORD.id]).toBeDefined();
    const cards = achievementCards([WORD], store, "N5");
    expect(cards[0]?.source).toBe("self_assessed_early");
  });

  it("early self-assessment never downgrades an existing achievement", () => {
    const store = emptyStore();
    markRemembered(store, WORD.id, 100);
    markKnownEarly(store, WORD.id, 200);
    expect(store.achievements[WORD.id]).toEqual({
      achievedAt: 100,
      source: "completed",
    });
  });
});

describe("flow C: finish after resuming", () => {
  it("upgrades to Completed & Remembered, snapshot removed, clear once", () => {
    const store = emptyStore();
    addToPool(store, [WORD.id], 1);
    recordGameStart(store, WORD.id, 2, "tok-1");
    const { level, snapshot } = startAndSnapshot(5);
    const inProgress = emptyInProgress();
    upsertSnapshot(inProgress, snapshot);
    markKnownEarly(store, WORD.id, 6000);

    // Resume: same token rebound, gamesPlayed does NOT increase.
    const resumed = restoreSession(snapshot);
    expect(resumed).not.toBeNull();
    rebindSessionToken(store, WORD.id, snapshot.sessionToken);
    expect(getGameProgress(store, WORD.id).gamesPlayed).toBe(1);

    for (const id of level.solution.slice(5)) {
      clickArrow(resumed as NonNullable<typeof resumed>, id);
    }
    expect(resumed?.status).toBe("won");
    recordGameClear(store, WORD.id, snapshot.sessionToken, 7000);
    recordGameClear(store, WORD.id, snapshot.sessionToken, 7001);
    expect(getGameProgress(store, WORD.id).clears).toBe(1);
    removeSnapshot(inProgress, WORD.id);
    markRemembered(store, WORD.id, 7000);
    expect(store.achievements[WORD.id]).toEqual({
      achievedAt: 7000,
      source: "completed",
    });
    expect(inProgress.runs[WORD.id]).toBeUndefined();
  });

  it("completed requires the explicit mark: clearing alone changes nothing", () => {
    const store = emptyStore();
    addToPool(store, [WORD.id], 1);
    recordGameStart(store, WORD.id, 2, "tok-1");
    recordGameClear(store, WORD.id, "tok-1", 3);
    expect(isAchieved(store, WORD.id)).toBe(false);
    expect(isInPool(store, WORD.id)).toBe(true);
  });
});

describe("flow D: restore an early self-assessed word", () => {
  it("back in pool, snapshot preserved, resume still exact", () => {
    const store = emptyStore();
    addToPool(store, [WORD.id], 1);
    const { snapshot } = startAndSnapshot(4);
    const inProgress = emptyInProgress();
    upsertSnapshot(inProgress, snapshot);
    markKnownEarly(store, WORD.id, 6000);
    restoreFromAchievements(store, WORD.id, 8000);
    expect(isInPool(store, WORD.id)).toBe(true);
    expect(isAchieved(store, WORD.id)).toBe(false);
    expect(inProgress.runs[WORD.id]?.cleared).toEqual(snapshot.cleared);
    expect(restoreSession(snapshot)?.cleared).toEqual(snapshot.cleared);
  });
});

describe("flow E: decide later after clearing", () => {
  it("not remembered, history kept, no snapshot resurrects", () => {
    const store = emptyStore();
    addToPool(store, [WORD.id], 1);
    recordGameStart(store, WORD.id, 2, "tok-1");
    const level = loadLevel(WORD.id);
    const session = createSession(level);
    for (const id of level.solution) clickArrow(session, id);
    expect(session.status).toBe("won");
    recordGameClear(store, WORD.id, "tok-1", 9000);
    // Decide later: no markRemembered call.
    expect(isAchieved(store, WORD.id)).toBe(false);
    expect(isInPool(store, WORD.id)).toBe(true);
    expect(getGameProgress(store, WORD.id).clears).toBe(1);
    expect(snapshotFromSession(session, 0, "tok-1", 9000)).toBeNull();
  });
});

describe("legacy achievements and migration safety", () => {
  it("historical entries without source read as legacy, dates preserved", () => {
    const raw = JSON.stringify({
      v: 2,
      gameProgress: {
        [WORD.id]: {
          gamesPlayed: 3,
          clears: 2,
          lastPlayedAt: 10,
          lastClearedAt: 11,
        },
      },
      gamePool: { [OTHER.id]: { addedAt: 5 } },
      achievements: { [WORD.id]: { achievedAt: 42 } },
      dailyChallenge: {
        v: 1,
        dateKey: "2026-12-19",
        size: 5,
        wordIds: [OTHER.id],
        completedWordIds: [],
      },
      orphans: { gameProgress: {}, reviewStatus: {} },
    });
    const parsed = parseStore(raw);
    expect(parsed?.achievements[WORD.id]).toEqual({
      achievedAt: 42,
      source: "legacy",
    });
    expect(achievementSource(parsed?.achievements[WORD.id])).toBe("legacy");
    // Everything else preserved.
    expect(parsed?.gameProgress[WORD.id]?.clears).toBe(2);
    expect(parsed?.gamePool[OTHER.id]?.addedAt).toBe(5);
    expect(parsed?.dailyChallenge?.wordIds).toEqual([OTHER.id]);
    // Unknown source values also read as legacy, never as completed.
    const weird = parseStore(
      JSON.stringify({
        v: 2,
        achievements: { [WORD.id]: { achievedAt: 1, source: "banana" } },
      }),
    );
    expect(weird?.achievements[WORD.id]?.source).toBe("legacy");
    // markRemembered does not rewrite a legacy record's date/source.
    if (parsed !== null) {
      markRemembered(parsed, WORD.id, 9999);
      expect(parsed.achievements[WORD.id]).toEqual({
        achievedAt: 42,
        source: "legacy",
      });
    }
  });
});

describe("next-word picking and daily honesty", () => {
  it("pickNextWord never returns the skipped word", () => {
    for (let i = 0; i < 50; i++) {
      const pick = pickNextWord([WORD, OTHER], WORD.id, () => i / 50);
      expect(pick?.id).toBe(OTHER.id);
    }
    expect(pickNextWord([WORD], WORD.id, () => 0)).toBeNull();
    expect(pickNextWord([], WORD.id, () => 0)).toBeNull();
  });

  it("skipping a daily word never completes it; clearing does, once", () => {
    const store = emptyStore();
    addToPool(store, [WORD.id, OTHER.id], 1);
    const daily = ensureDailyChallenge(store, "2026-12-19", 5, () => 0.5);
    expect(daily.wordIds).toContain(WORD.id);
    // Skip = snapshot only; daily progress unchanged.
    const { snapshot } = startAndSnapshot(3);
    const inProgress = emptyInProgress();
    upsertSnapshot(inProgress, snapshot);
    expect(dailyProgress(daily).done).toBe(0);
    expect(recordDailyClear(store, WORD.id, "2026-12-19")).toBe(true);
    expect(recordDailyClear(store, WORD.id, "2026-12-19")).toBe(false);
    expect(dailyProgress(daily).done).toBe(1);
  });
});
