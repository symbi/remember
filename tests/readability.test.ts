import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Readability floor for English text (UX pass): explanation text was
 * rendered at 11.5-13px in low-contrast colours, which English-reading
 * players reported as hard to read on phones. These guards pin the
 * tier minimums in style.css so a later restyle cannot silently
 * shrink them again. Tier 1: in-game meaning >= 15px. Tier 2: body
 * explanations >= 14px. Tier 3: metadata >= 12.5px.
 */

const css = readFileSync("src/app/style.css", "utf8");

function fontSizeOf(selector: string): number {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const block = css.match(new RegExp(`${escaped} \\{([^}]*)\\}`));
  expect(block, `selector ${selector} exists`).not.toBeNull();
  const size = (block?.[1] ?? "").match(/font-size:\s*([\d.]+)px/);
  expect(size, `${selector} declares a px font-size`).not.toBeNull();
  return Number(size?.[1]);
}

describe("English text readability floors", () => {
  it("tier 1: the in-game word meaning is at least 15px", () => {
    expect(fontSizeOf(".topbar .level-meaning")).toBeGreaterThanOrEqual(15);
    expect(fontSizeOf(".overlay .meaning")).toBeGreaterThanOrEqual(16);
  });

  it("tier 2: body explanations are at least 14px", () => {
    expect(fontSizeOf(".source-note")).toBeGreaterThanOrEqual(14);
    expect(fontSizeOf(".settings-description")).toBeGreaterThanOrEqual(14);
    expect(fontSizeOf(".setup-status")).toBeGreaterThanOrEqual(14);
    expect(
      fontSizeOf(".setup-word-meaning,\n.setup-word-level"),
    ).toBeGreaterThanOrEqual(14);
    expect(fontSizeOf(".empty-note")).toBeGreaterThanOrEqual(14);
  });

  it("tier 3: secondary metadata is at least 12.5px", () => {
    expect(fontSizeOf(".word-meaning")).toBeGreaterThanOrEqual(12.5);
    expect(fontSizeOf(".word-counts")).toBeGreaterThanOrEqual(12.5);
    expect(fontSizeOf(".library-meaning")).toBeGreaterThanOrEqual(12.5);
    expect(fontSizeOf(".library-counts")).toBeGreaterThanOrEqual(12.5);
    expect(fontSizeOf(".difficulty-labels")).toBeGreaterThanOrEqual(12.5);
  });

  it("the low-contrast explanation colour is gone from body text", () => {
    // #8a7a5c on the page background is ~3.2:1 — below WCAG AA for
    // small text. It may survive nowhere in explanation-sized rules.
    const offenders = [
      ".source-note",
      ".settings-description",
      ".setup-status",
      ".library-count",
    ];
    for (const selector of offenders) {
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const block = css.match(new RegExp(`${escaped} \\{([^}]*)\\}`));
      expect(block?.[1]).not.toContain("#8a7a5c");
    }
  });
});
