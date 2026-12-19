import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { clickArrow, createSession } from "../src/core/session";
import type { Level } from "../src/core/types";
import {
  emptyInProgress,
  IN_PROGRESS_CORRUPT_KEY,
  IN_PROGRESS_KEY,
  loadInProgress,
  mostRecentSnapshotWordId,
  parseInProgress,
  parseRunSnapshot,
  removeSnapshot,
  restoreSession,
  saveInProgress,
  snapshotFromSession,
  snapshotHasProgress,
  upsertSnapshot,
  type RunSnapshot,
} from "../src/app/run-snapshot";
import type { StorageLike } from "../src/app/settings";

/**
 * Exact-board snapshots: serialization, validation, restoration.
 * Uses a real generated level so replay semantics are the game's own.
 */

function loadLevel(wordId: string): Level {
  const levels = JSON.parse(
    readFileSync(`public/levels/${wordId}.json`, "utf8"),
  ) as Level[];
  return levels[0] as Level;
}

class FakeStorage implements StorageLike {
  private map = new Map<string, string>();
  failWrites = false;
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error("quota");
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

/** Play `clears` solution arrows (and optionally lose a life). */
function playedSnapshot(clears: number, loseLife = false): RunSnapshot {
  const level = loadLevel("n5-0159");
  const session = createSession(level);
  if (loseLife) {
    const blockedId = level.solution[level.solution.length - 1] as number;
    expect(clickArrow(session, blockedId)).toBe("blocked");
  }
  for (let i = 0; i < clears; i++) {
    expect(clickArrow(session, level.solution[i] as number)).toBe("cleared");
  }
  const snapshot = snapshotFromSession(session, 25, "tok-1", 1234);
  expect(snapshot).not.toBeNull();
  return snapshot as RunSnapshot;
}

describe("run snapshots", () => {
  it("round-trips through JSON and restores the exact board", () => {
    const snapshot = playedSnapshot(7, true);
    const data = emptyInProgress();
    upsertSnapshot(data, snapshot);
    const storage = new FakeStorage();
    expect(saveInProgress(data, storage)).toBe(true);

    const loaded = loadInProgress(storage);
    const restored = loaded.runs["n5-0159"];
    expect(restored).toBeDefined();
    expect(restored?.cleared).toEqual(snapshot.cleared);
    expect(restored?.lives).toBe(2);
    expect(restored?.difficulty).toBe(25);
    expect(restored?.sessionToken).toBe("tok-1");

    const session = restoreSession(restored as RunSnapshot);
    expect(session).not.toBeNull();
    expect(session?.status).toBe("playing");
    expect(session?.lives).toBe(2);
    expect(session?.cleared).toEqual(snapshot.cleared);
    // Exactly the same arrows remain alive; cleared ones stay gone.
    const alive = [...(session?.state.alive ?? [])].sort((a, b) => a - b);
    const expectedAlive = snapshot.level.arrows
      .map((a) => a.id)
      .filter((id) => !snapshot.cleared.includes(id))
      .sort((a, b) => a - b);
    expect(alive).toEqual(expectedAlive);
    // Dots match the cleared arrows' cells, in clear order.
    const byId = new Map(snapshot.level.arrows.map((a) => [a.id, a]));
    const expectedDots = snapshot.cleared.flatMap(
      (id) => byId.get(id)?.cells ?? [],
    );
    expect(session?.dots).toEqual(expectedDots);
    // And the resumed board is finishable in solution order.
    for (const id of snapshot.level.solution.slice(7)) {
      expect(clickArrow(session as NonNullable<typeof session>, id)).toBe(
        "cleared",
      );
    }
    expect(session?.status).toBe("won");
  });

  it("an untouched board snapshots with no progress flag", () => {
    const snapshot = playedSnapshot(0);
    expect(snapshotHasProgress(snapshot)).toBe(false);
    expect(snapshotHasProgress(playedSnapshot(1))).toBe(true);
    expect(snapshotHasProgress(playedSnapshot(0, true))).toBe(true);
  });

  it("won or lost sessions produce no snapshot", () => {
    const level = loadLevel("n5-0159");
    const won = createSession(level);
    for (const id of level.solution) clickArrow(won, id);
    expect(won.status).toBe("won");
    expect(snapshotFromSession(won, 0, "t", 1)).toBeNull();

    const lost = createSession(level);
    const blockedId = level.solution[level.solution.length - 1] as number;
    clickArrow(lost, blockedId);
    clickArrow(lost, blockedId);
    clickArrow(lost, blockedId);
    expect(lost.status).toBe("lost");
    expect(snapshotFromSession(lost, 0, "t", 1)).toBeNull();
  });

  it("inconsistent snapshots are rejected on restore, not crashed on", () => {
    const snapshot = playedSnapshot(0);
    // Claim the most-blocked arrow was cleared first: replay blocks.
    const blockedId = snapshot.level.solution[
      snapshot.level.solution.length - 1
    ] as number;
    const corrupt: RunSnapshot = { ...snapshot, cleared: [blockedId] };
    expect(restoreSession(corrupt)).toBeNull();
  });

  it("validation rejects malformed records one by one", () => {
    const good = playedSnapshot(3);
    const raw = JSON.stringify({
      v: 1,
      runs: {
        "n5-0159": good,
        "wrong-word": { ...good, wordId: "n5-0159" },
        "bad-version": { ...good, v: 2 },
        "bad-lives": { ...good, lives: 0 },
        "won-board": {
          ...good,
          cleared: good.level.arrows.map((a) => a.id),
        },
        "unknown-arrow": { ...good, cleared: [999999] },
        "dup-cleared": { ...good, cleared: [good.cleared[0], good.cleared[0]] },
        garbage: "nope",
      },
    });
    const parsed = parseInProgress(raw);
    expect(Object.keys(parsed?.runs ?? {})).toEqual(["n5-0159"]);
    expect(parseRunSnapshot(null)).toBeNull();
    expect(parseRunSnapshot({ ...good, level: null })).toBeNull();
    expect(
      parseRunSnapshot({
        ...good,
        level: { ...good.level, wordId: "other" },
      }),
    ).toBeNull();
  });

  it("unparseable payload is backed up before replacement", () => {
    const storage = new FakeStorage();
    storage.setItem(IN_PROGRESS_KEY, "{broken");
    const loaded = loadInProgress(storage);
    expect(loaded.runs).toEqual({});
    expect(storage.getItem(IN_PROGRESS_CORRUPT_KEY)).toBe("{broken");
    expect(parseInProgress(storage.getItem(IN_PROGRESS_KEY))).not.toBeNull();

    const failing = new FakeStorage();
    failing.setItem(IN_PROGRESS_KEY, "{broken");
    failing.failWrites = true;
    expect(loadInProgress(failing).runs).toEqual({});
    expect(failing.getItem(IN_PROGRESS_KEY)).toBe("{broken");
    expect(saveInProgress(emptyInProgress(), failing)).toBe(false);
    expect(loadInProgress(null).runs).toEqual({});
    expect(saveInProgress(emptyInProgress(), null)).toBe(false);
  });

  it("removeSnapshot reports whether anything was removed", () => {
    const data = emptyInProgress();
    upsertSnapshot(data, playedSnapshot(2));
    expect(removeSnapshot(data, "n5-0159")).toBe(true);
    expect(removeSnapshot(data, "n5-0159")).toBe(false);
  });

  it("mostRecentSnapshotWordId picks the latest other unfinished word", () => {
    const data = emptyInProgress();
    expect(mostRecentSnapshotWordId(data, "n5-0159")).toBeNull();
    const older = { ...playedSnapshot(2), savedAt: 1000 };
    const newer = {
      ...playedSnapshot(3),
      wordId: "n5-0335",
      savedAt: 2000,
    };
    upsertSnapshot(data, older);
    // Only the current word is unfinished: nowhere to go back to.
    expect(mostRecentSnapshotWordId(data, "n5-0159")).toBeNull();
    upsertSnapshot(data, newer);
    expect(mostRecentSnapshotWordId(data, "n5-0159")).toBe("n5-0335");
    expect(mostRecentSnapshotWordId(data, "n5-0335")).toBe("n5-0159");
    // Re-saving the older word makes it the most recent again, so
    // Last toggles between two half-finished games.
    upsertSnapshot(data, { ...older, savedAt: 3000 });
    expect(mostRecentSnapshotWordId(data, "n5-0335")).toBe("n5-0159");
    expect(mostRecentSnapshotWordId(data, "n5-0159")).toBe("n5-0335");
  });
});
