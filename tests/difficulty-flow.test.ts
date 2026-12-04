import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Issue #18 flow guards, complementary to setup-flow.test.ts:
 * entry points route through setup, the game start path is the only
 * session creator, and per-run slider changes never write settings.
 */

const main = readFileSync("src/app/main.ts", "utf8");

describe("Issue #18 entry points and settings separation", () => {
  it("word entry points open setup instead of starting a game directly", () => {
    expect(main).toContain("openSetup(");
    // startGame( appears only as: doc comment, definition, the setup
    // Start handler call, and the Retry call — never in an entry point
    expect(main.split("startGame(").length - 1).toBe(4);
    for (const entry of [
      "startDailyGame",
      "startLevelRandomGame",
      "startPoolRandomGame",
      "startPoolWord",
    ]) {
      const at = main.indexOf(`function ${entry}(`);
      const body = main.slice(at, at + 900);
      expect(body, entry).not.toContain("startGame(");
      expect(body, entry).toContain("openSetup(");
    }
  });

  it("the setup slider never writes the persisted settings", () => {
    const setup = main.slice(
      main.indexOf("async function openSetup("),
      main.indexOf("async function generateSetupPreview("),
    );
    expect(setup).not.toContain("saveSettings");
    expect(setup).not.toContain("displaySettings =");
  });

  it("the settings screen is the only writer of defaultDifficulty", () => {
    const writers = main.split("defaultDifficulty:").length - 1;
    // settings.ts default + the Settings slider handler in main.ts
    expect(writers).toBe(1);
    const settings = main.slice(main.indexOf("function showSettings("));
    expect(settings.slice(0, 3000)).toContain("saveSettings(displaySettings)");
  });

  it("retry replays the locked level (no regeneration, no re-pick)", () => {
    expect(main).toContain("currentRunLevel ?? undefined");
    const retryAt = main.indexOf('"Try again"');
    const retryBlock = main.slice(retryAt, retryAt + 800);
    expect(retryBlock).toContain("currentRunLevel");
    expect(retryBlock).not.toContain("loadLevels");
    expect(retryBlock).not.toContain("previewController");
  });
});
