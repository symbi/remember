import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Entry-point and settings guards for the direct-start flow:
 * every word entry point opens the game directly, difficulty
 * switching regenerates through the shared verified pipeline, and
 * the persisted default difficulty still belongs to Settings alone
 * (the in-game tier buttons are per-run, like the old setup slider).
 */

const main = readFileSync("src/app/main.ts", "utf8");

describe("direct-start entry points and settings separation", () => {
  it("word entry points open the game directly", () => {
    expect(main).not.toContain("openSetup(");
    for (const entry of [
      "startDailyGame",
      "startLevelRandomGame",
      "startPoolRandomGame",
      "startPoolWord",
    ]) {
      const at = main.indexOf(`function ${entry}(`);
      const body = main.slice(at, at + 900);
      expect(body, entry).toContain("openGame(");
      expect(body, entry).not.toContain("createSession(");
    }
  });

  it("difficulty switching regenerates and discards the old board", () => {
    const switcher = main.slice(
      main.indexOf("function switchDifficulty("),
      main.indexOf("/** Retry after a loss"),
    );
    expect(switcher).toContain("loadGameLevel()");
    expect(switcher).toContain("session = null");
    expect(switcher).toContain("new Set()");
    // Per-run only: switching never writes the persisted settings.
    expect(switcher).not.toContain("saveSettings");
    expect(switcher).not.toContain("displaySettings =");
  });

  it("the settings screen is the only writer of defaultDifficulty", () => {
    const writers = main.split("defaultDifficulty:").length - 1;
    expect(writers).toBe(1);
    const settings = main.slice(main.indexOf("function showSettings("));
    expect(settings.slice(0, 3000)).toContain("saveSettings(displaySettings)");
  });

  it("generation requests always carry the current tier difficulty", () => {
    const loader = main.slice(
      main.indexOf("async function loadGameLevel("),
      main.indexOf("/** Create the session for a verified level"),
    );
    expect(loader).toContain("difficulty: gameDifficulty");
    expect(loader).toContain("previewController.request");
  });
});
