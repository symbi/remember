import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Issue #18 flow guards (source-level, same style as the M6
 * ui-language guard): the setup screen must never create a session or
 * record a game start; the single startRun path owns both.
 */

const main = readFileSync("src/app/main.ts", "utf8");

function bodyOf(name: string): string {
  const start = main.indexOf(`function ${name}(`);
  expect(start, name).toBeGreaterThanOrEqual(0);
  const rest = main.slice(start);
  const next = rest.indexOf("\nfunction ", 10);
  return next === -1 ? rest : rest.slice(0, next);
}

describe("setup / start flow guards", () => {
  it("showSetup never creates a session or records a game start", () => {
    const body = bodyOf("showSetup");
    expect(body).not.toContain("createSession");
    expect(body).not.toContain("recordGameStart");
  });

  it("startRun is the only place that creates sessions / records starts", () => {
    const occurrences = (token: string) => main.split(token).length - 1;
    // one call site each (the definitions live in core/game-store)
    expect(occurrences("createSession(")).toBe(1);
    expect(occurrences("recordGameStart(")).toBe(1);
    const body = bodyOf("startRun");
    expect(body).toContain("createSession(");
    expect(body).toContain("recordGameStart(");
  });

  it("retry replays the locked run level instead of re-picking", () => {
    expect(main).toContain("currentRun.level");
    expect(main).not.toContain("startGame(");
  });

  it("setup starts from the saved global default difficulty", () => {
    const body = bodyOf("showSetup");
    expect(body).toContain("displaySettings.defaultDifficulty");
  });

  it("the settings panel writes defaultDifficulty through saveSettings", () => {
    const body = bodyOf("showSettings");
    expect(body).toContain("defaultDifficulty");
    expect(body).toContain("saveSettings");
    // ...and never touches the progress store
    expect(body).not.toContain("gamePool");
    expect(body).not.toContain("recordGameStart");
  });
});
