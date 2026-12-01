/**
 * Display settings persisted in localStorage (M4a).
 *
 * Stored under a versioned key as JSON: { "v": 1, "boardScale": 1.2 }.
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
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function clampBoardScale(value: number): number {
  return Math.min(MAX_BOARD_SCALE, Math.max(MIN_BOARD_SCALE, value));
}

export function parseSettings(raw: string | null): DisplaySettings {
  if (raw === null) return { boardScale: null };
  try {
    const data = JSON.parse(raw) as unknown;
    if (typeof data !== "object" || data === null) return { boardScale: null };
    const record = data as Record<string, unknown>;
    if (record.v !== 1) return { boardScale: null };
    const scale = record.boardScale;
    if (scale === null || scale === undefined) return { boardScale: null };
    if (typeof scale !== "number" || !Number.isFinite(scale)) {
      return { boardScale: null };
    }
    return { boardScale: clampBoardScale(scale) };
  } catch {
    return { boardScale: null };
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
  if (storage === null) return { boardScale: null };
  try {
    return parseSettings(storage.getItem(SETTINGS_KEY));
  } catch {
    return { boardScale: null };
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
    storage.setItem(SETTINGS_KEY, JSON.stringify({ v: 1, boardScale }));
  } catch {
    // Storage can be unavailable (private mode, quota); settings are a
    // convenience, never a reason to break the game.
  }
}
