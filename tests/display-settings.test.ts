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
  it("defaults to auto + Easy when nothing is stored", () => {
    expect(loadSettings(new FakeStorage())).toEqual({
      boardScale: null,
      defaultDifficulty: 0,
    });
  });

  it("migrates pre-I18 settings: defaultDifficulty 0 (Easy), boardScale kept", () => {
    const storage = new FakeStorage();
    storage.setItem(SETTINGS_KEY, JSON.stringify({ v: 1, boardScale: 1.4 }));
    expect(loadSettings(storage)).toEqual({
      boardScale: 1.4,
      defaultDifficulty: 0,
    });
    // and the migrated value persists on the next save
    saveSettings(loadSettings(storage), storage);
    expect(JSON.parse(storage.getItem(SETTINGS_KEY) ?? "{}")).toEqual({
      v: 3,
      boardScale: 1.4,
      defaultDifficulty: 0,
    });
  });

  it("migrates previous defaults to Easy, keeps deliberate choices", () => {
    const storage = new FakeStorage();
    // v1 50 = the pre-retune default -> Easy.
    storage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ v: 1, boardScale: null, defaultDifficulty: 50 }),
    );
    expect(loadSettings(storage).defaultDifficulty).toBe(0);
    // v1/v2 25 = the retuned-Medium default -> Easy.
    storage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ v: 1, boardScale: null, defaultDifficulty: 25 }),
    );
    expect(loadSettings(storage).defaultDifficulty).toBe(0);
    storage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ v: 2, boardScale: null, defaultDifficulty: 25 }),
    );
    expect(loadSettings(storage).defaultDifficulty).toBe(0);
    // v2 50 = a deliberate Hard choice post-retune -> kept.
    storage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ v: 2, boardScale: null, defaultDifficulty: 50 }),
    );
    expect(loadSettings(storage).defaultDifficulty).toBe(50);
    // v3 values pass through untouched.
    storage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ v: 3, boardScale: null, defaultDifficulty: 25 }),
    );
    expect(loadSettings(storage).defaultDifficulty).toBe(25);
  });

  it("normalizes invalid or out-of-range difficulty values", () => {
    const storage = new FakeStorage();
    for (const [raw, expected] of [
      [150, 100],
      [-20, 0],
      [62.6, 63],
      ["hard", 0],
      [Number.NaN, 0],
      [null, 0],
    ] as const) {
      storage.setItem(
        SETTINGS_KEY,
        JSON.stringify({ v: 1, boardScale: null, defaultDifficulty: raw }),
      );
      expect(loadSettings(storage).defaultDifficulty, String(raw)).toBe(
        expected,
      );
    }
  });

  it("round-trips a saved scale", () => {
    const storage = new FakeStorage();
    saveSettings({ boardScale: 1.4, defaultDifficulty: 50 }, storage);
    expect(storage.getItem(SETTINGS_KEY)).toContain('"v":3');
    expect(loadSettings(storage)).toEqual({
      boardScale: 1.4,
      defaultDifficulty: 50,
    });
  });

  it("round-trips auto (null)", () => {
    const storage = new FakeStorage();
    saveSettings({ boardScale: null, defaultDifficulty: 80 }, storage);
    expect(loadSettings(storage)).toEqual({
      boardScale: null,
      defaultDifficulty: 80,
    });
  });

  it("clamps out-of-range scales on save and on load", () => {
    expect(clampBoardScale(99)).toBe(MAX_BOARD_SCALE);
    expect(clampBoardScale(0.01)).toBe(MIN_BOARD_SCALE);
    const storage = new FakeStorage();
    storage.setItem(SETTINGS_KEY, JSON.stringify({ v: 1, boardScale: 99 }));
    expect(loadSettings(storage)).toEqual({
      boardScale: MAX_BOARD_SCALE,
      defaultDifficulty: 0,
    });
  });

  it("invalid stored data falls back to auto", () => {
    for (const raw of [
      "not json",
      "{}",
      JSON.stringify({ v: 99, boardScale: 1.2 }),
      JSON.stringify({ v: 1, boardScale: "big" }),
      JSON.stringify({ v: 1, boardScale: Number.NaN }),
      JSON.stringify(["array"]),
    ]) {
      expect(parseSettings(raw), raw).toEqual({
        boardScale: null,
        defaultDifficulty: 0,
      });
    }
    expect(parseSettings(null)).toEqual({
      boardScale: null,
      defaultDifficulty: 0,
    });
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
    expect(loadSettings(broken)).toEqual({
      boardScale: null,
      defaultDifficulty: 0,
    });
    expect(() =>
      saveSettings({ boardScale: 1.2, defaultDifficulty: 50 }, broken),
    ).not.toThrow();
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

  it("user zoom scales the auto size; zoom-in may exceed the container", () => {
    // UX fix: the old contract capped the zoomed width at the
    // container width, which made Zoom In a dead button wherever
    // auto-fit already filled the container (all portrait phones).
    // Zoomed boards now grow past the container and the wrap scrolls.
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
    expect(phone).toBe(724);
    expect(phone).toBeGreaterThan(362);
  });

  it("zoom-in is capped only by the absolute ceiling", () => {
    const w = computeBoardCssWidth({
      viewportWidth: 4000,
      viewportHeight: 2000,
      containerWidth: 3000,
      ...grid,
      userScale: 2,
    });
    // base = min(3000, 2000 * 0.5 * 40/36, 880) = 880; 880 * 2 = 1760
    expect(w).toBe(1760);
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
