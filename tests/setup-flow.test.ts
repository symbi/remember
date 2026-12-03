import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const mainSource = readFileSync(
  new URL("../src/app/main.ts", import.meta.url),
  "utf8",
);
const setupSource = mainSource.slice(
  mainSource.indexOf("async function openSetup("),
  mainSource.indexOf("/** Start today's challenge"),
);

describe("Issue #18 setup flow", () => {
  it("does not create a session or record a game start before Start", () => {
    expect(setupSource).not.toContain("createSession(");
    expect(setupSource).not.toContain("recordGameStart(");
  });

  it("uses a continuous 0-100 slider and gates Start on a verified preview", () => {
    expect(setupSource).toContain('slider.min = "0"');
    expect(setupSource).toContain('slider.max = "100"');
    expect(setupSource).toContain("start.disabled = true");
    expect(setupSource).toContain("generateSetupPreview(setup)");
  });

  it("locks the selected level and difficulty for Retry", () => {
    expect(mainSource).toContain("currentRunLevel = lockedLevel");
    expect(mainSource).toContain("currentRunDifficulty = setup.difficulty");
    expect(mainSource).toContain("currentRunLevel ?? undefined");
  });

  it("keeps global default difficulty separate from a per-run slider", () => {
    expect(mainSource).toContain("defaultDifficulty: Number(slider.value)");
    expect(mainSource).toContain(
      "difficulty: displaySettings.defaultDifficulty",
    );
  });
});
