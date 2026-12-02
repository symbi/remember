import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mulberry32 } from "../src/core/rng";
import {
  clearableArrows,
  clickArrow,
  createSession,
  pickHint,
} from "../src/core/session";
import type { Level } from "../src/core/types";

function loadLevel(wordId: string, index = 0): Level {
  const levels = JSON.parse(
    readFileSync(`public/levels/${wordId}.json`, "utf8"),
  ) as Level[];
  return levels[index] as Level;
}

describe("game session", () => {
  it("playing a level in solution order clears it and wins", () => {
    const level = loadLevel("n5-0159");
    const session = createSession(level);
    for (const id of level.solution) {
      expect(clickArrow(session, id)).toBe("cleared");
    }
    expect(session.status).toBe("won");
    expect(session.cleared.length).toBe(level.arrows.length);
    expect(session.dots.length).toBe(
      level.arrows.reduce((n, a) => n + a.cells.length, 0),
    );
    expect(session.lives).toBe(3);
  });

  it("blocked clicks cost lives and lose the game at zero", () => {
    const level = loadLevel("n5-0159");
    const session = createSession(level);
    // The last arrow of the solution is blocked at the start (its blockers
    // are exactly the arrows that must clear first).
    const blockedId = level.solution[level.solution.length - 1] as number;
    const clearable = new Set(clearableArrows(session));
    expect(clearable.has(blockedId)).toBe(false);
    expect(clickArrow(session, blockedId)).toBe("blocked");
    expect(session.lives).toBe(2);
    expect(clickArrow(session, blockedId)).toBe("blocked");
    expect(clickArrow(session, blockedId)).toBe("blocked");
    expect(session.status).toBe("lost");
    // Further clicks are ignored once the game is over.
    expect(clickArrow(session, blockedId)).toBe("ignored");
  });

  it("hint always names a currently clearable arrow", () => {
    const level = loadLevel("n5-0413");
    const session = createSession(level);
    const rng = mulberry32(99);
    for (let i = 0; i < 10; i++) {
      const hint = pickHint(session, rng);
      expect(hint).toBeDefined();
      expect(clearableArrows(session)).toContain(hint);
      // Play a few correct moves between hints.
      const next = level.solution[session.cleared.length] as number;
      expect(clickArrow(session, next)).toBe("cleared");
    }
  });
});
