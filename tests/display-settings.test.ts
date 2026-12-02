import { describe, expect, it } from "vitest";
import { computeBoardCssWidth } from "../src/app/board-size";
import {
  MAX_BOARD_SCALE,
  MIN_BOARD_SCALE,
  SETTINGS_KEY,
  clampBoardScale,
  loadSettings,
  parseSettings,
  saveSettings,
  type StorageLike,
} from "../src/app/settings";

/**
 * M4a: persisted display settings + board sizing.
 * Grid is 40x36 for all current levels (aspect 10:9).
 */

class FakeStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

describe("display settings", () => {
  it("defaults to auto when nothing is stored", () => {
    expect(loadSettings(new FakeStorage())).toEqual({ boardScale: null });
  });

  it("round-trips a saved scale", () => {
    const storage = new FakeStorage();
    saveSettings({ boardScale: 1.4 }, storage);
    expect(storage.getItem(SETTINGS_KEY)).toContain('"v":1');
    expect(loadSettings(storage)).toEqual({ boardScale: 1.4 });
  });

  it("round-trips auto (null)", () => {
    const storage = new FakeStorage();
    saveSettings({ boardScale: null }, storage);
    expect(loadSettings(storage)).toEqual({ boardScale: null });
  });

  it("clamps out-of-range scales on save and on load", () => {
    expect(clampBoardScale(99)).toBe(MAX_BOARD_SCALE);
    expect(clampBoardScale(0.01)).toBe(MIN_BOARD_SCALE);
    const storage = new FakeStorage();
    storage.setItem(SETTINGS_KEY, JSON.stringify({ v: 1, boardScale: 99 }));
    expect(loadSettings(storage)).toEqual({ boardScale: MAX_BOARD_SCALE });
  });

  it("invalid stored data falls back to auto", () => {
    for (const raw of [
      "not json",
      "{}",
      JSON.stringify({ v: 2, boardScale: 1.2 }),
      JSON.stringify({ v: 1, boardScale: "big" }),
      JSON.stringify({ v: 1, boardScale: Number.NaN }),
      JSON.stringify(["array"]),
    ]) {
      expect(parseSettings(raw), raw).toEqual({ boardScale: null });
    }
    expect(parseSettings(null)).toEqual({ boardScale: null });
  });

  it("a throwing storage never breaks loading or saving", () => {
    const broken: StorageLike = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
      removeItem: () => {},
    };
    expect(loadSettings(broken)).toEqual({ boardScale: null });
    expect(() => saveSettings({ boardScale: 1.2 }, broken)).not.toThrow();
  });
});

describe("computeBoardCssWidth (40x36 grid)", () => {
  const grid = { cols: 40, rows: 36 };

  it("phone 390x844: width-limited by the container, no overflow", () => {
    const w = computeBoardCssWidth({
      viewportWidth: 390,
      viewportHeight: 844,
      containerWidth: 362,
      ...grid,
      userScale: null,
    });
    expect(w).toBe(362);
    // height keeps the grid aspect and stays well inside the viewport
    expect(Math.round((w * 36) / 40)).toBeLessThan(844);
  });

  it("desktop 1440x900: clearly larger than the old 400px cap", () => {
    const w = computeBoardCssWidth({
      viewportWidth: 1440,
      viewportHeight: 900,
      containerWidth: 1092,
      ...grid,
      userScale: null,
    });
    // height target 50% of 900 = 450 -> width 450 * 40/36 = 500
    expect(w).toBe(500);
    expect(w).toBeGreaterThan(400);
  });

  it("landscape 844x390: height-limited, board stays short", () => {
    const w = computeBoardCssWidth({
      viewportWidth: 844,
      viewportHeight: 390,
      containerWidth: 800,
      ...grid,
      userScale: null,
    });
    expect(Math.round((w * 36) / 40)).toBe(195); // 50% of 390
  });

  it("user zoom scales the auto size but never overflows the container", () => {
    const base = {
      viewportWidth: 1440,
      viewportHeight: 900,
      containerWidth: 1092,
      ...grid,
    };
    expect(computeBoardCssWidth({ ...base, userScale: 1.5 })).toBe(750);
    const phone = computeBoardCssWidth({
      viewportWidth: 390,
      viewportHeight: 844,
      containerWidth: 362,
      ...grid,
      userScale: 2,
    });
    expect(phone).toBeLessThanOrEqual(362);
  });

  it("zoom-in is still capped by the hard height limit", () => {
    const w = computeBoardCssWidth({
      viewportWidth: 1440,
      viewportHeight: 900,
      containerWidth: 1092,
      ...grid,
      userScale: 2,
    });
    // 82% of 900 = 738 height -> 820 width
    expect(w).toBe(820);
    expect(Math.round((w * 36) / 40)).toBeLessThanOrEqual(
      Math.round(900 * 0.82),
    );
  });

  it("zoom-out shrinks the board", () => {
    const w = computeBoardCssWidth({
      viewportWidth: 1440,
      viewportHeight: 900,
      containerWidth: 1092,
      ...grid,
      userScale: 0.6,
    });
    expect(w).toBe(300);
  });
});
