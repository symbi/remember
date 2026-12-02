/**
 * Learning progress persisted in localStorage (M4b).
 *
 * Two deliberately separate kinds of data:
 *
 * - `gameProgress`: what happened in the game — games played, clears,
 *   last played / last cleared timestamps. Written by the game only.
 * - `reviewStatus`: whether the learner actually knows the word
 *   (`not_assessed` / `learning` / `mastered`). Written ONLY through
 *   `setReviewStatus` — finishing a game never changes it. Clearing a
 *   level shows the arrows were solvable, not that the word is memorised.
 *
 * Stored under a versioned key as JSON:
 * `{ "v": 1, "gameProgress": {...}, "reviewStatus": {...} }`.
 * Corrupt JSON, a wrong version, malformed entries, unavailable storage
 * or a failing write all degrade to "no progress recorded" — the game
 * must always stay playable.
 *
 * Clear counting follows an explicit active-session mechanism:
 * `recordGameStart` persists the session token as the word's active
 * session; `recordGameClear` counts only when its token matches the
 * active session AND that session has not counted a clear yet. Repeated
 * events from the same session are no-ops, and once a new session
 * starts, late events from any older session are ignored — a single
 * "last token" field would not be enough, because an old session's
 * late event could arrive after a newer session already counted.
 */

import type { StorageLike } from "./settings";

export { type StorageLike };

export const PROGRESS_KEY = "remember.progress.v1";

export type ReviewStatus = "not_assessed" | "learning" | "mastered";
export const REVIEW_STATUSES: readonly ReviewStatus[] = [
  "not_assessed",
  "learning",
  "mastered",
];

export interface WordGameProgress {
  gamesPlayed: number;
  clears: number;
  /** Epoch ms of the most recent game start; null if never played. */
  lastPlayedAt: number | null;
  /** Epoch ms of the most recent clear; null if never cleared. */
  lastClearedAt: number | null;
}

export interface WordReview {
  status: ReviewStatus;
  /** Epoch ms of the most recent assessment change. */
  updatedAt: number;
}

export interface ProgressData {
  v: 1;
  gameProgress: Record<string, WordGameProgress>;
  reviewStatus: Record<string, WordReview>;
}

interface StoredWordGameProgress extends WordGameProgress {
  /** The word's active game session and whether its clear counted. */
  session?: { token: string; clearCounted: boolean };
}

interface StoredProgressData {
  v: 1;
  gameProgress: Record<string, StoredWordGameProgress>;
  reviewStatus: Record<string, WordReview>;
}

export function emptyProgress(): ProgressData {
  return { v: 1, gameProgress: {}, reviewStatus: {} };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTimestamp(value: unknown): value is number | null {
  return (
    value === null || (typeof value === "number" && Number.isFinite(value))
  );
}

function parseGameProgress(value: unknown): StoredWordGameProgress | null {
  if (!isRecord(value)) return null;
  const { gamesPlayed, clears, lastPlayedAt, lastClearedAt, session } = value;
  if (
    typeof gamesPlayed !== "number" ||
    !Number.isInteger(gamesPlayed) ||
    gamesPlayed < 0 ||
    typeof clears !== "number" ||
    !Number.isInteger(clears) ||
    clears < 0 ||
    !isTimestamp(lastPlayedAt) ||
    !isTimestamp(lastClearedAt)
  ) {
    return null;
  }
  const parsed: StoredWordGameProgress = {
    gamesPlayed,
    clears,
    lastPlayedAt,
    lastClearedAt,
  };
  if (
    isRecord(session) &&
    typeof session.token === "string" &&
    typeof session.clearCounted === "boolean"
  ) {
    parsed.session = {
      token: session.token,
      clearCounted: session.clearCounted,
    };
  }
  return parsed;
}

function parseReview(value: unknown): WordReview | null {
  if (!isRecord(value)) return null;
  const { status, updatedAt } = value;
  if (
    typeof status !== "string" ||
    !(REVIEW_STATUSES as readonly string[]).includes(status) ||
    typeof updatedAt !== "number" ||
    !Number.isFinite(updatedAt)
  ) {
    return null;
  }
  return { status: status as ReviewStatus, updatedAt };
}

/** Parse stored JSON; anything unusable degrades to empty progress. */
export function parseProgress(raw: string | null): ProgressData {
  if (raw === null) return emptyProgress();
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data) || data.v !== 1) return emptyProgress();
    const result = emptyProgress() as StoredProgressData;
    if (isRecord(data.gameProgress)) {
      for (const [wordId, entry] of Object.entries(data.gameProgress)) {
        const parsed = parseGameProgress(entry);
        if (parsed !== null) result.gameProgress[wordId] = parsed;
      }
    }
    if (isRecord(data.reviewStatus)) {
      for (const [wordId, entry] of Object.entries(data.reviewStatus)) {
        const parsed = parseReview(entry);
        if (parsed !== null) result.reviewStatus[wordId] = parsed;
      }
    }
    return result;
  } catch {
    return emptyProgress();
  }
}

function defaultStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadProgress(
  storage: StorageLike | null = defaultStorage(),
): ProgressData {
  if (storage === null) return emptyProgress();
  try {
    return parseProgress(storage.getItem(PROGRESS_KEY));
  } catch {
    return emptyProgress();
  }
}

/** Persist; returns false (never throws) when storage is unavailable. */
export function saveProgress(
  data: ProgressData,
  storage: StorageLike | null = defaultStorage(),
): boolean {
  if (storage === null) return false;
  try {
    storage.setItem(PROGRESS_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function getGameProgress(
  data: ProgressData,
  wordId: string,
): WordGameProgress {
  const entry = data.gameProgress[wordId];
  if (entry === undefined) {
    return {
      gamesPlayed: 0,
      clears: 0,
      lastPlayedAt: null,
      lastClearedAt: null,
    };
  }
  const { gamesPlayed, clears, lastPlayedAt, lastClearedAt } = entry;
  return { gamesPlayed, clears, lastPlayedAt, lastClearedAt };
}

export function getReviewStatus(
  data: ProgressData,
  wordId: string,
): ReviewStatus {
  return data.reviewStatus[wordId]?.status ?? "not_assessed";
}

let tokenCounter = 0;

/**
 * A session token that is unique across tabs and reloads:
 * `crypto.randomUUID()` where available, with a time + counter +
 * random fallback for older engines.
 */
export function newSessionToken(): string {
  const cryptoObj = (globalThis as { crypto?: Crypto }).crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
    return cryptoObj.randomUUID();
  }
  tokenCounter += 1;
  return `s-${Date.now().toString(36)}-${tokenCounter}-${Math.floor(
    Math.random() * 0xffffffff,
  ).toString(36)}`;
}

/**
 * Record that a game for `wordId` started under `sessionToken`. The
 * token becomes the word's active session (replacing any older one, so
 * late events from older sessions can no longer count). Returns
 * updated data.
 */
export function recordGameStart(
  data: ProgressData,
  wordId: string,
  now: number,
  sessionToken: string,
): ProgressData {
  const stored = data as StoredProgressData;
  const prev = stored.gameProgress[wordId];
  stored.gameProgress[wordId] = {
    gamesPlayed: (prev?.gamesPlayed ?? 0) + 1,
    clears: prev?.clears ?? 0,
    lastPlayedAt: now,
    lastClearedAt: prev?.lastClearedAt ?? null,
    session: { token: sessionToken, clearCounted: false },
  };
  return data;
}

/**
 * Record a clear for `wordId`. Counts ONLY when `sessionToken` is the
 * word's active session and that session has not counted a clear yet;
 * every other call (repeat of the same session, late event from an old
 * session, unknown session) is a no-op. Never touches `reviewStatus`.
 */
export function recordGameClear(
  data: ProgressData,
  wordId: string,
  sessionToken: string,
  now: number,
): ProgressData {
  const stored = data as StoredProgressData;
  const prev = stored.gameProgress[wordId];
  if (
    prev?.session === undefined ||
    prev.session.token !== sessionToken ||
    prev.session.clearCounted
  ) {
    return data;
  }
  stored.gameProgress[wordId] = {
    gamesPlayed: prev.gamesPlayed,
    clears: prev.clears + 1,
    lastPlayedAt: prev.lastPlayedAt,
    lastClearedAt: now,
    session: { token: sessionToken, clearCounted: true },
  };
  return data;
}

/**
 * The ONLY way review status changes. The game never calls this —
 * assessment is a separate, deliberate act (future review features).
 */
export function setReviewStatus(
  data: ProgressData,
  wordId: string,
  status: ReviewStatus,
  now: number,
): ProgressData {
  data.reviewStatus[wordId] = { status, updatedAt: now };
  return data;
}
