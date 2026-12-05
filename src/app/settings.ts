/**
 * Display settings persisted in localStorage (M4a).
 *
 * Stored under a versioned key as JSON:
 * { "v": 1, "boardScale": 1.2, "defaultDifficulty": 50 }.
 * `boardScale: null` (or a missing/invalid value) means "auto": the
 * board is sized from the viewport alone. Any corrupt or out-of-shape
 * data falls back to auto instead of breaking the game.
 */

export const SETTINGS_KEY = "remember.settings.v1";
export const MIN_BOARD_SCALE = 0.6;
export const MAX_BOARD_SCALE = 2;

export interface DisplaySettings {
  /** User zoom multiplier over the auto-fit size; null = auto. */
  boardScale: number | null;
  /**
   * Global default arrow difficulty 0-100 for the pre-game setup
   * screen (Issue #18). Per-run setup adjustments never write this;
   * only the Settings panel does.
   */
  defaultDifficulty: number;
}

/**
 * The default difficulty for new players: Easy (owner decision
 * 2026-12-05). Earlier defaults were 50 (pre-retune Medium) and
 * then 25 (retuned Medium); parseSettings migrates a stored
 * value equal to a previous default to the new default, while
 * deliberate non-default choices pass through untouched.
 */
export const DEFAULT_DIFFICULTY = 0;
export const MIN_DIFFICULTY = 0;
export const MAX_DIFFICULTY = 100;

/** Normalize any value into a valid difficulty (invalid -> default). */
export function normalizeDifficulty(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_DIFFICULTY;
  }
  return Math.min(MAX_DIFFICULTY, Math.max(MIN_DIFFICULTY, Math.round(value)));
}

const FALLBACK: DisplaySettings = {
  boardScale: null,
  defaultDifficulty: DEFAULT_DIFFICULTY,
};

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function clampBoardScale(value: number): number {
  return Math.min(MAX_BOARD_SCALE, Math.max(MIN_BOARD_SCALE, value));
}

export function parseSettings(raw: string | null): DisplaySettings {
  if (raw === null) return { ...FALLBACK };
  try {
    const data = JSON.parse(raw) as unknown;
    if (typeof data !== "object" || data === null) return { ...FALLBACK };
    const record = data as Record<string, unknown>;
    if (record.v !== 1 && record.v !== 2 && record.v !== 3) {
      return { ...FALLBACK };
    }
    // defaultDifficulty migrates in automatically: settings written
    // before Issue #18 have no such field and get the default,
    // while their boardScale is preserved exactly.
    let defaultDifficulty = normalizeDifficulty(record.defaultDifficulty);
    // Migrations toward the current default (Easy, v3):
    // - v1 settings carrying 50 hold the pre-retune Medium
    //   anchor (also the original default) -> 25 first.
    // - Any pre-v3 record carrying 25 holds the previous
    //   default (retuned Medium) -> the new default.
    // Deliberate non-default choices (e.g. a v2 50 = Hard)
    // pass through untouched.
    if (record.v !== 3) {
      if (record.v === 1 && defaultDifficulty === 50) {
        defaultDifficulty = 25;
      }
      if (defaultDifficulty === 25) {
        defaultDifficulty = DEFAULT_DIFFICULTY;
      }
    }
    const scale = record.boardScale;
    if (scale === null || scale === undefined) {
      return { boardScale: null, defaultDifficulty };
    }
    if (typeof scale !== "number" || !Number.isFinite(scale)) {
      return { boardScale: null, defaultDifficulty };
    }
    return { boardScale: clampBoardScale(scale), defaultDifficulty };
  } catch {
    return { ...FALLBACK };
  }
}

function defaultStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadSettings(
  storage: StorageLike | null = defaultStorage(),
): DisplaySettings {
  if (storage === null) return { ...FALLBACK };
  try {
    return parseSettings(storage.getItem(SETTINGS_KEY));
  } catch {
    return { ...FALLBACK };
  }
}

export function saveSettings(
  settings: DisplaySettings,
  storage: StorageLike | null = defaultStorage(),
): void {
  if (storage === null) return;
  try {
    const boardScale =
      settings.boardScale === null
        ? null
        : clampBoardScale(settings.boardScale);
    const defaultDifficulty = normalizeDifficulty(settings.defaultDifficulty);
    storage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ v: 3, boardScale, defaultDifficulty }),
    );
  } catch {
    // Storage can be unavailable (private mode, quota); settings are a
    // convenience, never a reason to break the game.
  }
}
