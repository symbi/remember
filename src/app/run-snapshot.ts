/**
 * In-progress game snapshots: exact unfinished boards that can be
 * resumed later (skip / "I know this already" / leaving mid-game).
 *
 * Stored under a dedicated versioned key, separate from
 * `remember.progress.v2`, so snapshot churn can never corrupt the
 * game library / achievements / daily store and no progress
 * migration is needed:
 * {
 *   v: 1,
 *   runs: { [wordId]: {
 *     v: 1, wordId, level, difficulty, cleared, lives, maxLives,
 *     sessionToken, savedAt
 *   } }
 * }
 *
 * Resuming must restore the EXACT board, never generate a new one:
 * the snapshot carries the original generated Level plus the cleared
 * arrow ids in order. Restoration replays those clears through the
 * pure core session machine, which reconstructs alive arrows, dots
 * and stroke-completion state deterministically — and proves the
 * snapshot is consistent (a clear that would be blocked on replay
 * rejects the snapshot instead of resurrecting a corrupt board).
 *
 * One corrupt record must not destroy the rest: entries are
 * validated one by one and dropped individually. An unparseable
 * payload is preserved under a corrupt-backup key before replacement
 * (same pattern as the game store). Local browser only; no sync.
 */

import { clickArrow, createSession, type Session } from "../core/session";
import type { Arrow, Dir, Level } from "../core/types";
import type { StorageLike } from "./settings";

export const IN_PROGRESS_KEY = "remember.in-progress.v1";
export const IN_PROGRESS_CORRUPT_KEY = "remember.in-progress.v1.corrupt";

/** Sanity caps so a corrupt/huge payload cannot wedge the game. */
export const MAX_SNAPSHOTS = 500;
const MAX_ARROWS = 2000;
const MAX_CELLS_PER_ARROW = 2000;

export interface RunSnapshot {
  v: 1;
  wordId: string;
  /** The exact generated board the player left. */
  level: Level;
  /** Difficulty tier value the board was generated at. */
  difficulty: number;
  /** Cleared arrow ids, in the order they were cleared. */
  cleared: number[];
  lives: number;
  maxLives: number;
  /** Original session identity; clear counting stays bound to it. */
  sessionToken: string;
  savedAt: number;
}

export interface InProgressData {
  v: 1;
  runs: Record<string, RunSnapshot>;
}

export function emptyInProgress(): InProgressData {
  return { v: 1, runs: {} };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

const DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function parseArrow(value: unknown, cols: number, rows: number): Arrow | null {
  if (!isRecord(value)) return null;
  const { id, cells, dir } = value;
  if (!isInt(id) || id < 0) return null;
  if (!Array.isArray(cells) || cells.length === 0) return null;
  if (cells.length > MAX_CELLS_PER_ARROW) return null;
  const parsedCells: Array<[number, number]> = [];
  for (const cell of cells) {
    if (!Array.isArray(cell) || cell.length !== 2) return null;
    const [x, y] = cell as unknown[];
    if (!isInt(x) || !isInt(y)) return null;
    if (x < 0 || y < 0 || x >= cols || y >= rows) return null;
    parsedCells.push([x, y]);
  }
  if (!Array.isArray(dir) || dir.length !== 2) return null;
  const match = DIRS.find((d) => d[0] === dir[0] && d[1] === dir[1]);
  if (match === undefined) return null;
  return { id, cells: parsedCells, dir: match as Dir };
}

function parseLevel(value: unknown, wordId: string): Level | null {
  if (!isRecord(value)) return null;
  const { grid, seed, arrows, solution } = value;
  if (value.wordId !== wordId) return null;
  if (!isRecord(grid)) return null;
  const { cols, rows, cell } = grid;
  if (!isInt(cols) || !isInt(rows) || cols <= 0 || rows <= 0) return null;
  if (cols > 500 || rows > 500) return null;
  if (typeof cell !== "number" || !Number.isFinite(cell) || cell <= 0) {
    return null;
  }
  if (!isInt(seed)) return null;
  if (!Array.isArray(arrows) || arrows.length === 0) return null;
  if (arrows.length > MAX_ARROWS) return null;
  const parsedArrows: Arrow[] = [];
  const ids = new Set<number>();
  for (const raw of arrows) {
    const arrow = parseArrow(raw, cols, rows);
    if (arrow === null || ids.has(arrow.id)) return null;
    ids.add(arrow.id);
    parsedArrows.push(arrow);
  }
  if (!Array.isArray(solution)) return null;
  const parsedSolution: number[] = [];
  for (const id of solution) {
    if (!isInt(id) || !ids.has(id)) return null;
    parsedSolution.push(id);
  }
  return {
    wordId,
    grid: { cols, rows, cell },
    seed,
    arrows: parsedArrows,
    solution: parsedSolution,
  };
}

/** Validate one snapshot record; null when it cannot be trusted. */
export function parseRunSnapshot(
  value: unknown,
  expectedWordId?: string,
): RunSnapshot | null {
  if (!isRecord(value) || value.v !== 1) return null;
  const {
    wordId,
    level,
    difficulty,
    cleared,
    lives,
    maxLives,
    sessionToken,
    savedAt,
  } = value;
  if (typeof wordId !== "string" || wordId === "") return null;
  if (expectedWordId !== undefined && wordId !== expectedWordId) return null;
  const parsedLevel = parseLevel(level, wordId);
  if (parsedLevel === null) return null;
  if (typeof difficulty !== "number" || !Number.isFinite(difficulty)) {
    return null;
  }
  if (!isInt(maxLives) || maxLives <= 0 || maxLives > 99) return null;
  // A resumable run is still playing: at least one life left, and not
  // already won (a won board has no snapshot — it is deleted on clear).
  if (!isInt(lives) || lives <= 0 || lives > maxLives) return null;
  if (typeof sessionToken !== "string" || sessionToken === "") return null;
  if (typeof savedAt !== "number" || !Number.isFinite(savedAt)) return null;
  if (!Array.isArray(cleared)) return null;
  const arrowIds = new Set(parsedLevel.arrows.map((a) => a.id));
  const seen = new Set<number>();
  const parsedCleared: number[] = [];
  for (const id of cleared) {
    if (!isInt(id) || !arrowIds.has(id) || seen.has(id)) return null;
    seen.add(id);
    parsedCleared.push(id);
  }
  if (parsedCleared.length >= parsedLevel.arrows.length) return null;
  return {
    v: 1,
    wordId,
    level: parsedLevel,
    difficulty,
    cleared: parsedCleared,
    lives,
    maxLives,
    sessionToken,
    savedAt,
  };
}

/** Parse stored JSON; invalid runs are dropped, valid ones survive. */
export function parseInProgress(raw: string | null): InProgressData | null {
  if (raw === null) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data) || data.v !== 1) return null;
    const result = emptyInProgress();
    if (isRecord(data.runs)) {
      for (const [wordId, entry] of Object.entries(data.runs)) {
        const parsed = parseRunSnapshot(entry, wordId);
        if (parsed !== null) result.runs[wordId] = parsed;
        if (Object.keys(result.runs).length >= MAX_SNAPSHOTS) break;
      }
    }
    return result;
  } catch {
    return null;
  }
}

function defaultStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Load snapshots. An existing but unparseable payload is backed up
 * under the corrupt key before an empty store may replace it; if the
 * backup write fails, the payload is left untouched.
 */
export function loadInProgress(
  storage: StorageLike | null = defaultStorage(),
): InProgressData {
  if (storage === null) return emptyInProgress();
  let raw: string | null = null;
  try {
    raw = storage.getItem(IN_PROGRESS_KEY);
  } catch {
    return emptyInProgress();
  }
  const parsed = parseInProgress(raw);
  if (parsed !== null) return parsed;
  if (raw !== null) {
    let backedUp = false;
    try {
      storage.setItem(IN_PROGRESS_CORRUPT_KEY, raw);
      backedUp = true;
    } catch {
      backedUp = false;
    }
    const fresh = emptyInProgress();
    if (backedUp) saveInProgress(fresh, storage);
    return fresh;
  }
  return emptyInProgress();
}

/** Persist; returns false (never throws) when storage is unavailable. */
export function saveInProgress(
  data: InProgressData,
  storage: StorageLike | null = defaultStorage(),
): boolean {
  if (storage === null) return false;
  try {
    storage.setItem(IN_PROGRESS_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

/**
 * Build a snapshot from a live session. Returns null when the run is
 * not resumable (already won/lost) — callers delete any stored
 * snapshot in that case instead of saving a dead board.
 */
export function snapshotFromSession(
  session: Session,
  difficulty: number,
  sessionToken: string,
  savedAt: number,
): RunSnapshot | null {
  if (session.status !== "playing") return null;
  if (session.lives <= 0) return null;
  return {
    v: 1,
    wordId: session.level.wordId,
    level: session.level,
    difficulty,
    cleared: [...session.cleared],
    lives: session.lives,
    maxLives: session.maxLives,
    sessionToken,
    savedAt,
  };
}

/** True when the player has actually changed the board. */
export function snapshotHasProgress(snapshot: RunSnapshot): boolean {
  return snapshot.cleared.length > 0 || snapshot.lives < snapshot.maxLives;
}

export function upsertSnapshot(
  data: InProgressData,
  snapshot: RunSnapshot,
): InProgressData {
  data.runs[snapshot.wordId] = snapshot;
  return data;
}

export function removeSnapshot(data: InProgressData, wordId: string): boolean {
  if (data.runs[wordId] === undefined) return false;
  delete data.runs[wordId];
  return true;
}

/**
 * The most recently saved unfinished word other than `excludeWordId`
 * — the target of the game screen's "← Last" button. Because every
 * save refreshes `savedAt`, bouncing between two half-finished words
 * toggles naturally, and the target survives reloads.
 */
export function mostRecentSnapshotWordId(
  data: InProgressData,
  excludeWordId: string,
): string | null {
  let best: RunSnapshot | null = null;
  for (const snapshot of Object.values(data.runs)) {
    if (snapshot.wordId === excludeWordId) continue;
    if (best === null || snapshot.savedAt > best.savedAt) best = snapshot;
  }
  return best?.wordId ?? null;
}

/**
 * Reconstruct the exact session from a snapshot by replaying the
 * cleared arrows through the core machine. Returns null when the
 * snapshot is inconsistent (a recorded clear is blocked on replay,
 * or the replay does not land in a playing state) — the caller then
 * discards that one snapshot and starts fresh, never crashing and
 * never touching other saved data.
 */
export function restoreSession(snapshot: RunSnapshot): Session | null {
  const session = createSession(snapshot.level, snapshot.maxLives);
  for (const arrowId of snapshot.cleared) {
    if (clickArrow(session, arrowId) !== "cleared") return null;
  }
  if (session.status !== "playing") return null;
  session.lives = snapshot.lives;
  return session;
}
