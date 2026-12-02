import { describe, expect, it } from "vitest";
import {
  PROGRESS_KEY,
  emptyProgress,
  getGameProgress,
  getReviewStatus,
  loadProgress,
  parseProgress,
  recordGameClear,
  recordGameStart,
  saveProgress,
  setReviewStatus,
  type ProgressData,
  type StorageLike,
} from "../src/app/progress";

/**
 * Learning progress store (M4b): per-word game counts, idempotent clear
 * counting, game/review separation, and total tolerance of corrupt or
 * unavailable storage.
 */

class FakeStorage implements StorageLike {
  readonly map = new Map<string, string>();
  failGet = false;
  failSet = false;
  getItem(key: string): string | null {
    if (this.failGet) throw new Error("storage unavailable");
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    if (this.failSet) throw new Error("quota exceeded");
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

describe("progress recording", () => {
  it("records starts and clears per word, independently", () => {
    let data: ProgressData = emptyProgress();
    data = recordGameStart(data, "n5-0159", 1000);
    data = recordGameStart(data, "n5-0159", 2000);
    data = recordGameClear(data, "n5-0159", "tok-2", 2500);
    data = recordGameStart(data, "n5-0335", 3000);

    expect(getGameProgress(data, "n5-0159")).toEqual({
      gamesPlayed: 2,
      clears: 1,
      lastPlayedAt: 2000,
      lastClearedAt: 2500,
    });
    // The other word is untouched by the first word's activity.
    expect(getGameProgress(data, "n5-0335")).toEqual({
      gamesPlayed: 1,
      clears: 0,
      lastPlayedAt: 3000,
      lastClearedAt: null,
    });
    expect(getGameProgress(data, "n5-9999")).toEqual({
      gamesPlayed: 0,
      clears: 0,
      lastPlayedAt: null,
      lastClearedAt: null,
    });
  });

  it("counts a clear only once per session token", () => {
    let data: ProgressData = emptyProgress();
    data = recordGameStart(data, "n5-0159", 1000);
    data = recordGameClear(data, "n5-0159", "tok-1", 1500);
    // Re-render / repeated overlay events with the same token: no-ops.
    data = recordGameClear(data, "n5-0159", "tok-1", 1600);
    data = recordGameClear(data, "n5-0159", "tok-1", 1700);
    expect(getGameProgress(data, "n5-0159").clears).toBe(1);
    expect(getGameProgress(data, "n5-0159").lastClearedAt).toBe(1500);
    // A genuinely new session counts again.
    data = recordGameClear(data, "n5-0159", "tok-2", 2000);
    expect(getGameProgress(data, "n5-0159").clears).toBe(2);
  });

  it("clearing a game never changes review status", () => {
    let data: ProgressData = emptyProgress();
    expect(getReviewStatus(data, "n5-0159")).toBe("not_assessed");
    data = recordGameStart(data, "n5-0159", 1000);
    data = recordGameClear(data, "n5-0159", "tok-1", 1500);
    expect(getReviewStatus(data, "n5-0159")).toBe("not_assessed");
    // Review status changes only through its own API, and game activity
    // afterwards does not overwrite it either.
    data = setReviewStatus(data, "n5-0159", "learning", 2000);
    data = recordGameClear(data, "n5-0159", "tok-2", 2500);
    expect(getReviewStatus(data, "n5-0159")).toBe("learning");
    data = setReviewStatus(data, "n5-0159", "mastered", 3000);
    expect(getReviewStatus(data, "n5-0159")).toBe("mastered");
  });
});

describe("progress persistence", () => {
  it("round-trips through storage under the versioned key", () => {
    const storage = new FakeStorage();
    let data: ProgressData = emptyProgress();
    data = recordGameStart(data, "n5-0159", 1000);
    data = recordGameClear(data, "n5-0159", "tok-1", 1500);
    data = setReviewStatus(data, "n5-0159", "learning", 1600);
    expect(saveProgress(data, storage)).toBe(true);
    expect(storage.map.has(PROGRESS_KEY)).toBe(true);

    const loaded = loadProgress(storage);
    expect(getGameProgress(loaded, "n5-0159").clears).toBe(1);
    expect(getReviewStatus(loaded, "n5-0159")).toBe("learning");
    // The dedupe token survives the round-trip: a stale repeated clear
    // event after a reload still cannot double-count.
    const after = recordGameClear(loaded, "n5-0159", "tok-1", 9999);
    expect(getGameProgress(after, "n5-0159").clears).toBe(1);
  });

  it("corrupt JSON falls back to empty progress", () => {
    expect(parseProgress("{not json")).toEqual(emptyProgress());
    expect(parseProgress("[]")).toEqual(emptyProgress());
    expect(parseProgress("null")).toEqual(emptyProgress());
    expect(parseProgress(null)).toEqual(emptyProgress());
  });

  it("a different data version falls back safely", () => {
    const raw = JSON.stringify({
      v: 99,
      gameProgress: { "n5-0159": { gamesPlayed: 5 } },
      reviewStatus: {},
    });
    expect(parseProgress(raw)).toEqual(emptyProgress());
  });

  it("malformed entries are dropped, valid ones kept", () => {
    const raw = JSON.stringify({
      v: 1,
      gameProgress: {
        "n5-0159": {
          gamesPlayed: 2,
          clears: 1,
          lastPlayedAt: 100,
          lastClearedAt: 200,
        },
        "n5-0335": { gamesPlayed: "many", clears: -1 },
        "n5-0412": "garbage",
      },
      reviewStatus: {
        "n5-0159": { status: "mastered", updatedAt: 300 },
        "n5-0335": { status: "expert", updatedAt: 300 },
      },
    });
    const data = parseProgress(raw);
    expect(getGameProgress(data, "n5-0159").gamesPlayed).toBe(2);
    expect(getGameProgress(data, "n5-0335").gamesPlayed).toBe(0);
    expect(getGameProgress(data, "n5-0412").gamesPlayed).toBe(0);
    expect(getReviewStatus(data, "n5-0159")).toBe("mastered");
    expect(getReviewStatus(data, "n5-0335")).toBe("not_assessed");
  });

  it("unavailable or failing storage never throws", () => {
    const storage = new FakeStorage();
    storage.failGet = true;
    expect(loadProgress(storage)).toEqual(emptyProgress());
    storage.failGet = false;
    storage.failSet = true;
    expect(saveProgress(emptyProgress(), storage)).toBe(false);
    expect(loadProgress(null)).toEqual(emptyProgress());
    expect(saveProgress(emptyProgress(), null)).toBe(false);
  });
});
