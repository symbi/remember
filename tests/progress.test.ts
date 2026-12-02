import { describe, expect, it } from "vitest";
import {
  PROGRESS_KEY,
  emptyProgress,
  getGameProgress,
  getReviewStatus,
  loadProgress,
  newSessionToken,
  parseProgress,
  recordGameClear,
  recordGameStart,
  saveProgress,
  setReviewStatus,
  type ProgressData,
  type StorageLike,
} from "../src/app/progress";

/**
 * Learning progress store (M4b): per-word game counts, active-session
 * clear counting, game/review separation, and total tolerance of
 * corrupt or unavailable storage.
 *
 * Clear counting is bound to the ACTIVE session: recordGameStart makes
 * its token the word's active session; recordGameClear counts only for
 * that token and only once. Late events from older sessions must never
 * count — the regression tests below pin that down.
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
    data = recordGameStart(data, "n5-0159", 1000, "tok-a1");
    data = recordGameStart(data, "n5-0159", 2000, "tok-a2");
    data = recordGameClear(data, "n5-0159", "tok-a2", 2500);
    data = recordGameStart(data, "n5-0335", 3000, "tok-b1");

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

  it("A clear -> repeated A events still count once", () => {
    let data: ProgressData = emptyProgress();
    data = recordGameStart(data, "n5-0159", 1000, "tok-a");
    data = recordGameClear(data, "n5-0159", "tok-a", 1500);
    data = recordGameClear(data, "n5-0159", "tok-a", 1600);
    data = recordGameClear(data, "n5-0159", "tok-a", 1700);
    expect(getGameProgress(data, "n5-0159").clears).toBe(1);
    expect(getGameProgress(data, "n5-0159").lastClearedAt).toBe(1500);
  });

  it("A clear -> B clear -> late A event still counts only twice", () => {
    let data: ProgressData = emptyProgress();
    data = recordGameStart(data, "n5-0159", 1000, "tok-a");
    data = recordGameClear(data, "n5-0159", "tok-a", 1500);
    expect(getGameProgress(data, "n5-0159").clears).toBe(1);
    data = recordGameStart(data, "n5-0159", 2000, "tok-b");
    data = recordGameClear(data, "n5-0159", "tok-b", 2500);
    expect(getGameProgress(data, "n5-0159").clears).toBe(2);
    // Session A's animation/overlay event arrives late, after B counted.
    data = recordGameClear(data, "n5-0159", "tok-a", 2600);
    expect(getGameProgress(data, "n5-0159").clears).toBe(2);
    expect(getGameProgress(data, "n5-0159").lastClearedAt).toBe(2500);
  });

  it("an old token cannot affect a newer session at all", () => {
    let data: ProgressData = emptyProgress();
    data = recordGameStart(data, "n5-0159", 1000, "tok-a");
    data = recordGameStart(data, "n5-0159", 2000, "tok-b");
    // Old session's clear arrives before the new session clears.
    data = recordGameClear(data, "n5-0159", "tok-a", 2100);
    expect(getGameProgress(data, "n5-0159").clears).toBe(0);
    // The new session's own clear still counts.
    data = recordGameClear(data, "n5-0159", "tok-b", 2200);
    expect(getGameProgress(data, "n5-0159").clears).toBe(1);
    // A clear for a session that never started is ignored too.
    data = recordGameClear(data, "n5-0159", "tok-never", 2300);
    expect(getGameProgress(data, "n5-0159").clears).toBe(1);
  });

  it("clearing a game never changes review status", () => {
    let data: ProgressData = emptyProgress();
    expect(getReviewStatus(data, "n5-0159")).toBe("not_assessed");
    data = recordGameStart(data, "n5-0159", 1000, "tok-a");
    data = recordGameClear(data, "n5-0159", "tok-a", 1500);
    expect(getReviewStatus(data, "n5-0159")).toBe("not_assessed");
    // Review status changes only through its own API, and game activity
    // afterwards does not overwrite it either.
    data = setReviewStatus(data, "n5-0159", "learning", 2000);
    data = recordGameStart(data, "n5-0159", 2100, "tok-b");
    data = recordGameClear(data, "n5-0159", "tok-b", 2500);
    expect(getReviewStatus(data, "n5-0159")).toBe("learning");
    data = setReviewStatus(data, "n5-0159", "mastered", 3000);
    expect(getReviewStatus(data, "n5-0159")).toBe("mastered");
  });

  it("session tokens are unique", () => {
    const tokens = new Set(
      Array.from({ length: 100 }, () => newSessionToken()),
    );
    expect(tokens.size).toBe(100);
    for (const token of tokens) expect(token.length).toBeGreaterThan(0);
  });
});

describe("progress persistence", () => {
  it("round-trips through storage under the versioned key", () => {
    const storage = new FakeStorage();
    let data: ProgressData = emptyProgress();
    data = recordGameStart(data, "n5-0159", 1000, "tok-a");
    data = recordGameClear(data, "n5-0159", "tok-a", 1500);
    data = setReviewStatus(data, "n5-0159", "learning", 1600);
    expect(saveProgress(data, storage)).toBe(true);
    expect(storage.map.has(PROGRESS_KEY)).toBe(true);

    const loaded = loadProgress(storage);
    expect(getGameProgress(loaded, "n5-0159").clears).toBe(1);
    expect(getReviewStatus(loaded, "n5-0159")).toBe("learning");
  });

  it("after a reload, the same session token cannot clear twice", () => {
    const storage = new FakeStorage();
    let data: ProgressData = emptyProgress();
    data = recordGameStart(data, "n5-0159", 1000, "tok-a");
    data = recordGameClear(data, "n5-0159", "tok-a", 1500);
    saveProgress(data, storage);

    // Simulate a page reload: state comes back from storage alone.
    const reloaded = loadProgress(storage);
    const after = recordGameClear(reloaded, "n5-0159", "tok-a", 9999);
    expect(getGameProgress(after, "n5-0159").clears).toBe(1);
    expect(getGameProgress(after, "n5-0159").lastClearedAt).toBe(1500);
  });

  it("after a reload, a late old-session event still cannot count", () => {
    const storage = new FakeStorage();
    let data: ProgressData = emptyProgress();
    data = recordGameStart(data, "n5-0159", 1000, "tok-a");
    data = recordGameClear(data, "n5-0159", "tok-a", 1500);
    data = recordGameStart(data, "n5-0159", 2000, "tok-b");
    data = recordGameClear(data, "n5-0159", "tok-b", 2500);
    saveProgress(data, storage);

    const reloaded = loadProgress(storage);
    const after = recordGameClear(reloaded, "n5-0159", "tok-a", 9999);
    expect(getGameProgress(after, "n5-0159").clears).toBe(2);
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
          session: { token: "tok-x", clearCounted: true },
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
