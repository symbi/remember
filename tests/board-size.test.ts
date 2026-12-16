import { describe, expect, it } from "vitest";
import { computeBoardCssWidth } from "../src/app/board-size";

/**
 * Board sizing, including the zoom regression: on a portrait phone
 * the auto-fit board already fills the container width, so capping
 * the zoomed width at the container made Zoom In a dead button (the
 * label and the saved setting changed; the board did not). Zoomed
 * boards must be allowed to exceed the container (the wrap scrolls).
 */

const PHONE = {
  viewportWidth: 390,
  viewportHeight: 844,
  containerWidth: 362,
  cols: 40,
  rows: 36,
};

describe("computeBoardCssWidth", () => {
  it("auto-fit on a phone fills the container width", () => {
    expect(computeBoardCssWidth({ ...PHONE, userScale: null })).toBe(362);
  });

  it("zoom IN actually enlarges the board on a phone (regression)", () => {
    expect(computeBoardCssWidth({ ...PHONE, userScale: 1.1 })).toBe(398);
    expect(computeBoardCssWidth({ ...PHONE, userScale: 1.5 })).toBe(543);
    expect(computeBoardCssWidth({ ...PHONE, userScale: 2 })).toBe(724);
  });

  it("zoom OUT shrinks the board", () => {
    expect(computeBoardCssWidth({ ...PHONE, userScale: 0.9 })).toBe(326);
    expect(computeBoardCssWidth({ ...PHONE, userScale: 0.6 })).toBe(217);
  });

  it("auto-fit on a desktop is height-driven", () => {
    const width = computeBoardCssWidth({
      viewportWidth: 1280,
      viewportHeight: 800,
      containerWidth: 1000,
      cols: 40,
      rows: 36,
      userScale: null,
    });
    // min(1000, 800 * 0.5 * 40/36 = 444.4, 880) = 444
    expect(width).toBe(444);
    expect(
      computeBoardCssWidth({
        viewportWidth: 1280,
        viewportHeight: 800,
        containerWidth: 1000,
        cols: 40,
        rows: 36,
        userScale: 1.5,
      }),
    ).toBe(667);
  });

  it("zoomed width is capped at the absolute ceiling", () => {
    const width = computeBoardCssWidth({
      viewportWidth: 4000,
      viewportHeight: 2000,
      containerWidth: 3000,
      cols: 40,
      rows: 36,
      userScale: 2,
    });
    // base = min(3000, 2000 * 0.5 * 40/36 = 1111, 880) = 880; 880 * 2 = 1760
    expect(width).toBe(1760);
    const over = computeBoardCssWidth({
      viewportWidth: 4000,
      viewportHeight: 2000,
      containerWidth: 3000,
      cols: 40,
      rows: 36,
      userScale: 2,
    });
    expect(over).toBeLessThanOrEqual(1760);
  });
});
