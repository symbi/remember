import { describe, expect, it } from "vitest";
import {
  CORRUPT_BACKUP_KEY,
  STORE_KEY,
  addToPool,
  emptyStore,
  isAchieved,
  isInPool,
  loadStore,
  markRemembered,
  migrateFromV1,
  newSessionToken,
  parseStore,
  recordGameClear,
  recordGameStart,
  removeFromPool,
  restoreFromAchievements,
  saveStore,
  type MigrationContext,
} from "../src/app/game-store";
import { PROGRESS_KEY } from "../src/app/progress";
import type { StorageLike } from "../src/app/settings";

class MemoryStorage implements StorageLike {
  map = new Map<string, string>();
  failWrites = false;
  failKeys = new Set<string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    if (this.failWrites || this.failKeys.has(key)) throw new Error("quota");
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

const MVP = ["n5-0159", "n5-0335", "n5-0559"];
const KNOWN = new Set([
  ...MVP,
  "n5-0001",
  "n5-0002",
  "n5-0003",
  "n5-0004",
  "n5-0005",
  "n1-x",
]);
/** Playable subset: n5-0004 / n5-0005 are known catalog words that
 * are NOT playable (the review-fix scenario). */
const PLAYABLE = new Set([...MVP, "n5-0001", "n5-0002", "n1-x"]);
const ctx = (now = 1000): MigrationContext => ({
  knownWordIds: KNOWN,
  playableWordIds: PLAYABLE,
  mvpWordIds: MVP,
  now,
});

function v1Payload(): string {
  return JSON.stringify({
    v: 1,
    gameProgress: {
      "n5-0159": {
        gamesPlayed: 3,
        clears: 2,
        lastPlayedAt: 500,
        lastClearedAt: 600,
        session: { token: "tok-a", clearCounted: true },
      },
      "n5-0001": {
        gamesPlayed: 1,
        clears: 0,
        lastPlayedAt: 700,
        lastClearedAt: null,
      },
      "ghost-999": {
        gamesPlayed: 9,
        clears: 9,
        lastPlayedAt: 1,
        lastClearedAt: 2,
      },
    },
    reviewStatus: {
      "n5-0001": { status: "mastered", updatedAt: 800 },
      "n5-0002": { status: "learning", updatedAt: 900 },
      "n5-0003": { status: "not_assessed", updatedAt: 950 },
      "n5-0004": { status: "learning", updatedAt: 960 },
      "n5-0005": { status: "mastered", updatedAt: 970 },
      "ghost-998": { status: "mastered", updatedAt: 100 },
    },
  });
}

describe("v1 -> v2 migration", () => {
  it("preserves gameProgress verbatim, including the session state", () => {
    const store = migrateFromV1(v1Payload(), ctx());
    expect(store.gameProgress["n5-0159"]).toEqual({
      gamesPlayed: 3,
      clears: 2,
      lastPlayedAt: 500,
      lastClearedAt: 600,
      session: { token: "tok-a", clearCounted: true },
    });
    expect(store.gameProgress["n5-0001"]?.gamesPlayed).toBe(1);
  });

  it("maps mastered to achievements (never the pool) and learning to the pool", () => {
    const store = migrateFromV1(v1Payload(), ctx());
    expect(store.achievements["n5-0001"]).toEqual({
      achievedAt: 800,
      source: "legacy",
    });
    expect(isInPool(store, "n5-0001")).toBe(false);
    expect(store.gamePool["n5-0002"]).toEqual({ addedAt: 900 });
    // not_assessed carries no state.
    expect(isInPool(store, "n5-0003")).toBe(false);
    expect(isAchieved(store, "n5-0003")).toBe(false);
  });

  it("seeds unclassified MVP words into the first pool, skipping classified ones", () => {
    const store = migrateFromV1(v1Payload(), ctx());
    // n5-0159 was played but never classified -> seeded.
    expect(isInPool(store, "n5-0159")).toBe(true);
    expect(isInPool(store, "n5-0335")).toBe(true);
    expect(isInPool(store, "n5-0559")).toBe(true);
  });

  it("unplayable words never enter pool/achievements; their marks are preserved as orphans", () => {
    const store = migrateFromV1(v1Payload(), ctx());
    // n5-0004 was "learning" and n5-0005 "mastered" in v1, but neither
    // is playable: no pool/achievement membership may be created.
    expect(isInPool(store, "n5-0004")).toBe(false);
    expect(isAchieved(store, "n5-0005")).toBe(false);
    // The historical marks survive verbatim for the record.
    expect(store.orphans.reviewStatus["n5-0004"]).toEqual({
      status: "learning",
      updatedAt: 960,
    });
    expect(store.orphans.reviewStatus["n5-0005"]).toEqual({
      status: "mastered",
      updatedAt: 970,
    });
  });

  it("keeps unknown-id records as orphans instead of dropping them", () => {
    const store = migrateFromV1(v1Payload(), ctx());
    expect(store.orphans.gameProgress["ghost-999"]?.gamesPlayed).toBe(9);
    expect(store.orphans.reviewStatus["ghost-998"]?.status).toBe("mastered");
    expect(store.gameProgress["ghost-999"]).toBeUndefined();
    expect(store.achievements["ghost-998"]).toBeUndefined();
  });

  it("is idempotent through loadStore: v1 untouched, second load reads v2", () => {
    const storage = new MemoryStorage();
    storage.setItem(PROGRESS_KEY, v1Payload());
    const first = loadStore(ctx(), storage);
    const v2Raw = storage.getItem(STORE_KEY);
    expect(v2Raw).not.toBeNull();
    // v1 backup preserved byte-for-byte.
    expect(storage.getItem(PROGRESS_KEY)).toBe(v1Payload());
    // Mutate, save, reload: migration must not run again or clobber.
    addToPool(first, ["n1-x"], 2000);
    saveStore(first, storage);
    const second = loadStore(ctx(3000), storage);
    expect(isInPool(second, "n1-x")).toBe(true);
    expect(second.achievements["n5-0001"]).toEqual({
      achievedAt: 800,
      source: "legacy",
    });
    expect(storage.getItem(PROGRESS_KEY)).toBe(v1Payload());
  });

  it("a failing v2 write leaves v1 intact and returns usable data", () => {
    const storage = new MemoryStorage();
    storage.setItem(PROGRESS_KEY, v1Payload());
    storage.failWrites = true;
    const store = loadStore(ctx(), storage);
    expect(isAchieved(store, "n5-0001")).toBe(true);
    expect(storage.getItem(PROGRESS_KEY)).toBe(v1Payload());
    expect(storage.getItem(STORE_KEY)).toBeNull();
  });

  it("corrupt v1 and corrupt v2 degrade to a playable store", () => {
    const storage = new MemoryStorage();
    storage.setItem(PROGRESS_KEY, "{not json");
    const store = loadStore(ctx(), storage);
    expect(store.v).toBe(2);
    // Fresh-install seeding still applies.
    expect(isInPool(store, "n5-0159")).toBe(true);
    expect(parseStore("{broken")).toBeNull();
    expect(parseStore(JSON.stringify({ v: 3 }))).toBeNull();
  });

  it("fresh install (no v1) seeds the MVP pool and no achievements", () => {
    const store = migrateFromV1(null, ctx());
    expect(Object.keys(store.gamePool).sort()).toEqual([...MVP].sort());
    expect(Object.keys(store.achievements)).toEqual([]);
  });
});

describe("corrupt v2 protection", () => {
  it("preserves the raw corrupt payload before recovering from v1", () => {
    const storage = new MemoryStorage();
    storage.setItem(PROGRESS_KEY, v1Payload());
    const corrupt = '{"v":2,"gamePool":{"n5-0001":';
    storage.setItem(STORE_KEY, corrupt);
    const store = loadStore(ctx(), storage);
    // The corrupt bytes are preserved verbatim for recovery.
    expect(storage.getItem(CORRUPT_BACKUP_KEY)).toBe(corrupt);
    // Recovery fell back to the v1 state, and only then replaced v2.
    expect(isAchieved(store, "n5-0001")).toBe(true);
    const rewritten = storage.getItem(STORE_KEY);
    expect(rewritten).not.toBe(corrupt);
    expect(JSON.parse(rewritten as string).v).toBe(2);
  });

  it("never overwrites a corrupt v2 when the backup write fails", () => {
    const storage = new MemoryStorage();
    storage.setItem(PROGRESS_KEY, v1Payload());
    const corrupt = "not json at all";
    storage.setItem(STORE_KEY, corrupt);
    storage.failKeys.add(CORRUPT_BACKUP_KEY);
    storage.failKeys.add(STORE_KEY);
    const store = loadStore(ctx(), storage);
    // In-memory recovery still works...
    expect(isAchieved(store, "n5-0001")).toBe(true);
    // ...but the corrupt payload on disk is untouched.
    expect(storage.getItem(STORE_KEY)).toBe(corrupt);
    expect(storage.getItem(CORRUPT_BACKUP_KEY)).toBeNull();
  });

  it("a healthy v2 is loaded as-is and triggers no backup or migration", () => {
    const storage = new MemoryStorage();
    storage.setItem(PROGRESS_KEY, v1Payload());
    const healthy = JSON.stringify({
      v: 2,
      gameProgress: {},
      gamePool: { "n1-x": { addedAt: 42 } },
      achievements: {},
      dailyChallenge: null,
      orphans: { gameProgress: {}, reviewStatus: {} },
    });
    storage.setItem(STORE_KEY, healthy);
    const store = loadStore(ctx(), storage);
    expect(store.gamePool["n1-x"]).toEqual({ addedAt: 42 });
    expect(storage.getItem(CORRUPT_BACKUP_KEY)).toBeNull();
    expect(storage.getItem(STORE_KEY)).toBe(healthy);
  });
});

describe("pool and achievements", () => {
  it("addToPool dedupes and never adds achieved words", () => {
    const store = emptyStore();
    markRemembered(store, "n5-0001", 5);
    addToPool(store, ["n5-0001", "n5-0002", "n5-0002"], 10);
    expect(isInPool(store, "n5-0001")).toBe(false);
    expect(store.gamePool["n5-0002"]).toEqual({ addedAt: 10 });
    addToPool(store, ["n5-0002"], 99);
    expect(store.gamePool["n5-0002"]).toEqual({ addedAt: 10 });
  });

  it("markRemembered moves pool -> achievements exactly once", () => {
    const store = emptyStore();
    addToPool(store, ["n5-0001"], 1);
    markRemembered(store, "n5-0001", 50);
    expect(isInPool(store, "n5-0001")).toBe(false);
    expect(store.achievements["n5-0001"]).toEqual({
      achievedAt: 50,
      source: "completed",
    });
    markRemembered(store, "n5-0001", 60);
    expect(store.achievements["n5-0001"]).toEqual({
      achievedAt: 50,
      source: "completed",
    });
  });

  it("restore returns the word to the pool without touching game history", () => {
    const store = emptyStore();
    const token = newSessionToken();
    recordGameStart(store, "n5-0001", 100, token);
    recordGameClear(store, "n5-0001", token, 200);
    markRemembered(store, "n5-0001", 300);
    restoreFromAchievements(store, "n5-0001", 400);
    expect(isAchieved(store, "n5-0001")).toBe(false);
    expect(store.gamePool["n5-0001"]).toEqual({ addedAt: 400 });
    expect(store.gameProgress["n5-0001"]?.clears).toBe(1);
    // Restoring twice cannot duplicate.
    restoreFromAchievements(store, "n5-0001", 500);
    expect(store.gamePool["n5-0001"]).toEqual({ addedAt: 400 });
  });

  it("removeFromPool only affects the pool", () => {
    const store = emptyStore();
    addToPool(store, ["n5-0001"], 1);
    removeFromPool(store, "n5-0001");
    expect(isInPool(store, "n5-0001")).toBe(false);
  });

  it("clearing a game never changes pool or achievements (D-010)", () => {
    const store = emptyStore();
    addToPool(store, ["n5-0001"], 1);
    const token = newSessionToken();
    recordGameStart(store, "n5-0001", 10, token);
    recordGameClear(store, "n5-0001", token, 20);
    expect(isInPool(store, "n5-0001")).toBe(true);
    expect(isAchieved(store, "n5-0001")).toBe(false);
    // The M4b late-duplicate-session protection still holds in v2.
    const late = newSessionToken();
    recordGameStart(store, "n5-0001", 30, late);
    recordGameClear(store, "n5-0001", token, 40);
    expect(store.gameProgress["n5-0001"]?.clears).toBe(1);
  });
});

describe("parseStore salvage", () => {
  it("keeps valid sections and drops malformed entries", () => {
    const raw = JSON.stringify({
      v: 2,
      gameProgress: {
        ok: { gamesPlayed: 1, clears: 1, lastPlayedAt: 1, lastClearedAt: 1 },
        bad: { gamesPlayed: -1 },
      },
      gamePool: { ok: { addedAt: 5 }, bad: { addedAt: "x" } },
      achievements: { ok: { achievedAt: 7 } },
      dailyChallenge: {
        v: 1,
        dateKey: "2026-12-02",
        size: 10,
        wordIds: ["a", "a", "b"],
        completedWordIds: ["a", "zzz"],
      },
      orphans: { gameProgress: {}, reviewStatus: {} },
    });
    const store = parseStore(raw);
    expect(store?.gameProgress["ok"]?.clears).toBe(1);
    expect(store?.gameProgress["bad"]).toBeUndefined();
    expect(store?.gamePool["ok"]).toEqual({ addedAt: 5 });
    expect(store?.gamePool["bad"]).toBeUndefined();
    expect(store?.dailyChallenge?.wordIds).toEqual(["a", "b"]);
    expect(store?.dailyChallenge?.completedWordIds).toEqual(["a"]);
  });
});
