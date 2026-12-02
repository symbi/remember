import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * M6 regression guard: the player-facing shell (src/app/main.ts) must
 * contain no CJK characters at all — UI strings, accessibility labels
 * and comments alike — so a future Chinese string cannot slip back
 * into the UI unnoticed. Japanese learning content lives in data
 * files and word rendering, not in this file.
 */
const mainSource = readFileSync(
  new URL("../src/app/main.ts", import.meta.url),
  "utf8",
);

describe("M6 English UI", () => {
  it("main.ts contains no CJK characters", () => {
    const cjk = mainSource.match(/[一-鿿぀-ヿ]/g);
    expect(cjk).toBeNull();
  });

  it("key screens use the agreed concise English labels", () => {
    for (const label of [
      "Daily Challenge",
      "My Library",
      "Achievements",
      "Play →",
      "Continue →",
      "Reroll",
      "Add all",
      "Pick words",
      "Keep practicing",
      "I remembered it 🏆",
      "Decide later",
      "About & credits",
    ]) {
      expect(mainSource, label).toContain(label);
    }
  });

  it("index.html is English", () => {
    const html = readFileSync(
      new URL("../index.html", import.meta.url),
      "utf8",
    );
    expect(html).toContain('lang="en"');
  });
});
