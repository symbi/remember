import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const mainSource = readFileSync(
  new URL("../src/app/main.ts", import.meta.url),
  "utf8",
);

/**
 * Direct-start flow (replaces the Issue #18 setup screen): entering
 * a game builds the game screen immediately and generates the board
 * in place. There is no setup view, no slider in the game flow and
 * no Start button anywhere in main.ts.
 */
describe("direct-start game flow", () => {
  it("has no setup screen, no Start gate and no game-flow slider", () => {
    expect(mainSource).not.toContain("openSetup");
    expect(mainSource).not.toContain("setup-start");
    expect(mainSource).not.toContain("generateSetupPreview");
    const gameFlow = mainSource.slice(
      mainSource.indexOf("function openGame("),
      mainSource.indexOf("/** Start today's challenge"),
    );
    expect(gameFlow).not.toContain('type = "range"');
    expect(gameFlow).not.toContain("difficulty-slider");
  });

  it("creates the session only from a verified generation outcome", () => {
    expect(mainSource).toContain("function beginSession(");
    const loader = mainSource.slice(
      mainSource.indexOf("async function loadGameLevel("),
      mainSource.indexOf("/** Create the session for a verified level"),
    );
    expect(loader).toContain('outcome.status === "generated"');
    expect(loader).toContain('outcome.status === "fallback"');
    expect(loader).toContain("beginSession(outcome.result.level, false)");
    expect(loader).toContain("beginSession(outcome.level, true)");
    // openGame itself never creates a session synchronously.
    const entry = mainSource.slice(
      mainSource.indexOf("function openGame("),
      mainSource.indexOf("/** Build the game screen DOM"),
    );
    expect(entry).not.toContain("createSession(");
    expect(entry).not.toContain("recordGameStart(");
    expect(entry).toContain("buildGameScreen(playable)");
    expect(entry).toContain("loadGameLevel()");
  });

  it("builds three tier buttons from DIFFICULTY_TIERS in the game screen", () => {
    const screen = mainSource.slice(
      mainSource.indexOf("function buildGameScreen("),
      mainSource.indexOf("function showBoardNote("),
    );
    expect(screen).toContain("DIFFICULTY_TIERS.map");
    expect(screen).toContain("difficulty-seg-btn");
    expect(screen).toContain("switchDifficulty(tier.value)");
    expect(screen).toContain('setAttribute("aria-pressed"');
  });

  it("initialises difficulty from the stored default's nearest tier", () => {
    const entry = mainSource.slice(
      mainSource.indexOf("function openGame("),
      mainSource.indexOf("/** Build the game screen DOM"),
    );
    // Fresh games use the stored default; a resumed unfinished board
    // keeps the difficulty it was generated at.
    expect(entry).toContain(
      "nearestDifficultyTier(displaySettings.defaultDifficulty).value",
    );
    expect(entry).toContain(
      "nearestDifficultyTier(pendingResume.difficulty).value",
    );
  });

  it("locks the run's level and difficulty for Retry", () => {
    expect(mainSource).toContain("currentRunLevel = level");
    expect(mainSource).toContain("currentRunDifficulty = gameDifficulty");
    expect(mainSource).toContain("restartCurrentRun()");
    const retry = mainSource.slice(
      mainSource.indexOf("function restartCurrentRun("),
      mainSource.indexOf("/* ---------------- game library view"),
    );
    expect(retry).toContain("beginSession(currentRunLevel, false)");
    expect(retry).not.toContain("previewController");
  });
});
