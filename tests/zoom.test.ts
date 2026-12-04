import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Mobile zoom guards (feature/stroke-following-arrows, task D).
 *
 * The user's browser pinch zoom must never be disabled: no
 * user-scalable=no, no maximum-scale cap in the viewport meta, and
 * the board canvas must keep pinch-zoom in its touch-action. The
 * behavioural half (a pinch never triggers an arrow) is covered by
 * tests/tap-gesture.test.ts.
 */
describe("browser zoom is never disabled", () => {
  it("viewport meta has no user-scalable=no and no maximum-scale", () => {
    const html = readFileSync("index.html", "utf8");
    const viewport = /<meta[^>]*name="viewport"[^>]*content="([^"]*)"/.exec(
      html,
    )?.[1];
    expect(viewport).toBeDefined();
    expect(viewport).not.toContain("user-scalable=no");
    expect(viewport).not.toContain("user-scalable=0");
    expect(viewport).not.toContain("maximum-scale");
  });

  it("the board canvas keeps pinch-zoom and never sets touch-action: none", () => {
    const css = readFileSync("src/app/style.css", "utf8");
    const block = /canvas#board\s*\{([^}]*)\}/.exec(css)?.[1];
    expect(block).toBeDefined();
    expect(block).toContain("touch-action: pan-y pinch-zoom");
    expect(block).not.toContain("touch-action: none");
  });

  it("no stylesheet rule disables touch actions globally", () => {
    const css = readFileSync("src/app/style.css", "utf8");
    expect(css).not.toMatch(/touch-action:\s*none/);
  });
});
