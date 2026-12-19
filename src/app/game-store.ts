/**
 * Game store v2 (M5c): the single local save for the game library,
 * achievements and daily challenge, alongside the M4b game history.
 *
 * Stored under `remember.progress.v2` as JSON:
 * {
 *   v: 2,
 *   gameProgress: { [wordId]: { gamesPlayed, clears, lastPlayedAt,
 *                               lastClearedAt, session? } },
 *   gamePool:     { [wordId]: { addedAt } },
 *   achievements: { [wordId]: { achievedAt, source } },
 *   dailyChallenge: { v, dateKey, size, wordIds, completedWordIds } | null,
 *   orphans: { gameProgress: {...}, reviewStatus: {...} }
 * }
 *
 * Migration from `remember.progress.v1` (M4b) runs once, the first
 * time v2 is loaded and no v2 data exists:
 * - every v1 gameProgress entry is preserved verbatim (including the
 *   internal active-session state) — entries whose word id is not in
 *   the known catalog go to `orphans` instead of being dropped;
 * - v1 reviewStatus "mastered" becomes an achievement (achievedAt =
 *   the review's updatedAt, the moment the user marked it) and
 *   "learning" joins the game pool — but ONLY for playable words:
 *   the v1 library let users mark any of the 674 N5 words while only
 *   105 are playable, so marks on unplayable words are preserved
 *   verbatim in `orphans.reviewStatus` instead (they must never make
 *   the daily challenge draw an unplayable word);
 * - an unparseable v2 payload is never silently overwritten: its raw
 *   bytes are first preserved under `remember.progress.v2.corrupt`,
 *   and only then may a v1-based recovery store replace it;
 * - the 10 historical MVP playable words that were neither mastered
 *   nor learning seed the first game pool, so returning players (and
 *   fresh installs) always have something to play;
 * - the v1 key is NEVER modified or deleted: it stays as the backup.
 *   Migration is idempotent — once v2 exists it is loaded as-is, and
 *   if writing v2 fails the v1 data is still intact for a retry.
 *
 * D-010 still holds: clearing a game never changes achievements or
 * review state. A word enters achievements ONLY through the explicit
 * markRemembered() call behind the "I remembered it" button.
 *
 * Corrupt or malformed stored data degrades section by section; the
 * game must always stay playable.
 */

import {
  parseProgress,
  PROGRESS_KEY,
  type WordGameProgress,
  type WordReview,
} from "./progress";
import type { StorageLike } from "./settings";

export { type StorageLike };

export const STORE_KEY = "remember.progress.v2";

/**
 * Where the raw payload of an unparseable v2 store is preserved
 * before anything is allowed to replace it (brain review, PR #14).
 */
export const CORRUPT_BACKUP_KEY = "remember.progress.v2.corrupt";

export interface PoolEntry {
  addedAt: number;
}

/**
 * How an achievement was earned. The two kinds of "remembered" are
 * deliberately distinct and must never be merged into one boolean:
 * - "completed": cleared the whole puzzle, then explicitly tapped
 *   "I remembered it" on the win screen;
 * - "self_assessed_early": tapped "I know this already" before
 *   finishing the puzzle (the unfinished board stays resumable);
 * - "legacy": historical record whose path cannot be determined
 *   (pre-source achievements, v1 mastered migrations). Never inferred
 *   to be a completed game.
 */
export type AchievementSource = "completed" | "self_assessed_early" | "legacy";

export interface AchievementEntry {
  /** Epoch ms when the user confirmed "I remembered it" (or, for v1
   * migrations, when they marked the word mastered). */
  achievedAt: number;
  source: AchievementSource;
}

/** Source of an achievement; missing/unknown values read as legacy. */
export function achievementSource(
  entry: AchievementEntry | undefined,
): AchievementSource {
  if (
    entry?.source === "completed" ||
    entry?.source === "self_assessed_early"
  ) {
    return entry.source;
  }
  return "legacy";
}

export interface DailyChallenge {
  v: 1;
  /** Local calendar date the snapshot belongs to, "YYYY-MM-DD". */
  dateKey: string;
  /** Requested size (5 / 10 / 20); wordIds may be shorter when the
   * game pool is smaller. */
  size: number;
  wordIds: string[];
  completedWordIds: string[];
}

export interface OrphanRecords {
  gameProgress: Record<string, WordGameProgress>;
  reviewStatus: Record<string, WordReview>;
}

export interface StoreData {
  v: 2;
  gameProgress: Record<string, WordGameProgress>;
  gamePool: Record<string, PoolEntry>;
  achievements: Record<string, AchievementEntry>;
  dailyChallenge: DailyChallenge | null;
  orphans: OrphanRecords;
}

interface StoredWordGameProgress extends WordGameProgress {
  session?: { token: string; clearCounted: boolean };
}

export function emptyStore(): StoreData {
  return {
    v: 2,
    gameProgress: {},
    gamePool: {},
    achievements: {},
    dailyChallenge: null,
    orphans: { gameProgress: {}, reviewStatus: {} },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTimestamp(value: unknown): value is number | null {
  return (
    value === null || (typeof value === "number" && Number.isFinite(value))
  );
}

function parseStoredGameProgress(
  value: unknown,
): StoredWordGameProgress | null {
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

function parseDaily(value: unknown): DailyChallenge | null {
  if (!isRecord(value) || value.v !== 1) return null;
  const { dateKey, size, wordIds, completedWordIds } = value;
  if (
    typeof dateKey !== "string" ||
    typeof size !== "number" ||
    !Number.isInteger(size) ||
    size <= 0 ||
    !Array.isArray(wordIds) ||
    !Array.isArray(completedWordIds) ||
    !wordIds.every((id) => typeof id === "string") ||
    !completedWordIds.every((id) => typeof id === "string")
  ) {
    return null;
  }
  const ids = [...new Set(wordIds as string[])];
  return {
    v: 1,
    dateKey,
    size,
    wordIds: ids,
    completedWordIds: [
      ...new Set(
        (completedWordIds as string[]).filter((id) => ids.includes(id)),
      ),
    ],
  };
}

/** Parse stored v2 JSON; unusable sections degrade to empty. */
export function parseStore(raw: string | null): StoreData | null {
  if (raw === null) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data) || data.v !== 2) return null;
    const result = emptyStore();
    if (isRecord(data.gameProgress)) {
      for (const [wordId, entry] of Object.entries(data.gameProgress)) {
        const parsed = parseStoredGameProgress(entry);
        if (parsed !== null) result.gameProgress[wordId] = parsed;
      }
    }
    if (isRecord(data.gamePool)) {
      for (const [wordId, entry] of Object.entries(data.gamePool)) {
        if (isRecord(entry) && typeof entry.addedAt === "number") {
          result.gamePool[wordId] = { addedAt: entry.addedAt };
        }
      }
    }
    if (isRecord(data.achievements)) {
      for (const [wordId, entry] of Object.entries(data.achievements)) {
        if (isRecord(entry) && typeof entry.achievedAt === "number") {
          // Historical entries have no source: normalize to "legacy"
          // (honest unknown), preserving the original timestamp.
          result.achievements[wordId] = {
            achievedAt: entry.achievedAt,
            source: achievementSource(entry as unknown as AchievementEntry),
          };
        }
      }
    }
    result.dailyChallenge = parseDaily(data.dailyChallenge);
    if (isRecord(data.orphans)) {
      if (isRecord(data.orphans.gameProgress)) {
        for (const [wordId, entry] of Object.entries(
          data.orphans.gameProgress,
        )) {
          const parsed = parseStoredGameProgress(entry);
          if (parsed !== null) result.orphans.gameProgress[wordId] = parsed;
        }
      }
      if (isRecord(data.orphans.reviewStatus)) {
        for (const [wordId, entry] of Object.entries(
          data.orphans.reviewStatus,
        )) {
          if (
            isRecord(entry) &&
            typeof entry.status === "string" &&
            typeof entry.updatedAt === "number"
          ) {
            result.orphans.reviewStatus[wordId] = {
              status: entry.status as WordReview["status"],
              updatedAt: entry.updatedAt,
            };
          }
        }
      }
    }
    return result;
  } catch {
    return null;
  }
}

/* ---------------- migration ---------------- */

export interface MigrationContext {
  /** Word ids that exist in the current catalog (any level). */
  knownWordIds: ReadonlySet<string>;
  /** Word ids that are actually playable (M5b-verified). Only these
   * may enter the game pool or achievements — the v1 library allowed
   * marking ANY catalog word, most of which have no levels. */
  playableWordIds: ReadonlySet<string>;
  /** The 10 historical MVP playable word ids. */
  mvpWordIds: readonly string[];
  now: number;
}

/**
 * Build a v2 store from a raw v1 payload. Pure and idempotent in
 * effect: the same v1 input always produces the same v2 output, and
 * the caller writes v2 only when no v2 exists yet.
 */
export function migrateFromV1(
  rawV1: string | null,
  ctx: MigrationContext,
): StoreData {
  const store = emptyStore();
  const v1 = parseProgress(rawV1);
  for (const [wordId, entry] of Object.entries(v1.gameProgress)) {
    if (ctx.knownWordIds.has(wordId)) {
      store.gameProgress[wordId] = entry;
    } else {
      store.orphans.gameProgress[wordId] = entry;
    }
  }
  for (const [wordId, review] of Object.entries(v1.reviewStatus)) {
    if (!ctx.knownWordIds.has(wordId) || !ctx.playableWordIds.has(wordId)) {
      // Unknown ids, and known-but-unplayable words (the v1 library
      // let users mark all 674 N5 words; only 105 are playable): the
      // historical record is preserved verbatim as an orphan, but the
      // word must NOT enter the pool or achievements — the daily
      // challenge could otherwise draw a word that cannot be played.
      store.orphans.reviewStatus[wordId] = review;
      continue;
    }
    if (review.status === "mastered") {
      store.achievements[wordId] = {
        achievedAt: review.updatedAt,
        source: "legacy",
      };
    } else if (review.status === "learning") {
      store.gamePool[wordId] = { addedAt: review.updatedAt };
    }
  }
  // Seed the first game pool with the MVP words the user has not
  // already classified, so there is always something to play.
  for (const wordId of ctx.mvpWordIds) {
    if (
      ctx.knownWordIds.has(wordId) &&
      store.achievements[wordId] === undefined &&
      store.gamePool[wordId] === undefined
    ) {
      store.gamePool[wordId] = { addedAt: ctx.now };
    }
  }
  return store;
}

/* ---------------- load / save ---------------- */

function defaultStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Load the v2 store, migrating from v1 on first use. The v1 key is
 * left untouched as the backup. When storage is unavailable or the
 * migration write fails, an in-memory store is returned and nothing
 * is overwritten.
 */
export function loadStore(
  ctx: MigrationContext,
  storage: StorageLike | null = defaultStorage(),
): StoreData {
  if (storage === null) return migrateFromV1(null, ctx);
  let rawV2: string | null = null;
  try {
    rawV2 = storage.getItem(STORE_KEY);
  } catch {
    return migrateFromV1(null, ctx);
  }
  const existing = parseStore(rawV2);
  if (existing !== null) return existing;
  if (rawV2 !== null) {
    // A v2 payload EXISTS but cannot be parsed. It may hold newer
    // game-library / achievement / daily data than v1, so it must
    // never be silently overwritten: preserve the raw payload under
    // the corrupt-backup key first. Only when that backup is safely
    // stored may migration replace v2; if the backup write fails,
    // work in memory and leave the corrupt payload untouched.
    let backedUp = false;
    try {
      storage.setItem(CORRUPT_BACKUP_KEY, rawV2);
      backedUp = true;
    } catch {
      backedUp = false;
    }
    let rawV1: string | null = null;
    try {
      rawV1 = storage.getItem(PROGRESS_KEY);
    } catch {
      rawV1 = null;
    }
    const recovered = migrateFromV1(rawV1, ctx);
    if (backedUp) saveStore(recovered, storage);
    return recovered;
  }
  let rawV1: string | null = null;
  try {
    rawV1 = storage.getItem(PROGRESS_KEY);
  } catch {
    rawV1 = null;
  }
  const migrated = migrateFromV1(rawV1, ctx);
  saveStore(migrated, storage);
  return migrated;
}

/** Persist; returns false (never throws) when storage is unavailable. */
export function saveStore(
  data: StoreData,
  storage: StorageLike | null = defaultStorage(),
): boolean {
  if (storage === null) return false;
  try {
    storage.setItem(STORE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

/* ---------------- game history (same rules as M4b) ---------------- */

export function getGameProgress(
  data: StoreData,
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

let tokenCounter = 0;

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

/** Same active-session mechanism as M4b progress.ts — see its header. */
export function recordGameStart(
  data: StoreData,
  wordId: string,
  now: number,
  sessionToken: string,
): StoreData {
  const stored = data.gameProgress as Record<string, StoredWordGameProgress>;
  const prev = stored[wordId];
  stored[wordId] = {
    gamesPlayed: (prev?.gamesPlayed ?? 0) + 1,
    clears: prev?.clears ?? 0,
    lastPlayedAt: now,
    lastClearedAt: prev?.lastClearedAt ?? null,
    session: { token: sessionToken, clearCounted: false },
  };
  return data;
}

/** Counts a clear only for the active, not-yet-counted session. */
export function recordGameClear(
  data: StoreData,
  wordId: string,
  sessionToken: string,
  now: number,
): StoreData {
  const stored = data.gameProgress as Record<string, StoredWordGameProgress>;
  const prev = stored[wordId];
  if (
    prev?.session === undefined ||
    prev.session.token !== sessionToken ||
    prev.session.clearCounted
  ) {
    return data;
  }
  stored[wordId] = {
    gamesPlayed: prev.gamesPlayed,
    clears: prev.clears + 1,
    lastPlayedAt: prev.lastPlayedAt,
    lastClearedAt: now,
    session: { token: sessionToken, clearCounted: true },
  };
  return data;
}

/**
 * Rebind the active-session token for a resumed run WITHOUT counting
 * a new game: the snapshot preserves the original session identity,
 * so gamesPlayed must not increase and clear counting stays
 * idempotent for that token. If the stored session already is this
 * token, its clearCounted flag is preserved.
 */
export function rebindSessionToken(
  data: StoreData,
  wordId: string,
  sessionToken: string,
): StoreData {
  const stored = data.gameProgress as Record<string, StoredWordGameProgress>;
  const prev = stored[wordId];
  stored[wordId] = {
    gamesPlayed: prev?.gamesPlayed ?? 0,
    clears: prev?.clears ?? 0,
    lastPlayedAt: prev?.lastPlayedAt ?? null,
    lastClearedAt: prev?.lastClearedAt ?? null,
    session: {
      token: sessionToken,
      clearCounted:
        prev?.session?.token === sessionToken
          ? prev.session.clearCounted
          : false,
    },
  };
  return data;
}

/* ---------------- game pool ---------------- */

export function isInPool(data: StoreData, wordId: string): boolean {
  return data.gamePool[wordId] !== undefined;
}

export function isAchieved(data: StoreData, wordId: string): boolean {
  return data.achievements[wordId] !== undefined;
}

/** Add words to the pool. Achieved words and duplicates are skipped. */
export function addToPool(
  data: StoreData,
  wordIds: readonly string[],
  now: number,
): StoreData {
  for (const wordId of wordIds) {
    if (isAchieved(data, wordId)) continue;
    if (data.gamePool[wordId] === undefined) {
      data.gamePool[wordId] = { addedAt: now };
    }
  }
  return data;
}

export function removeFromPool(data: StoreData, wordId: string): StoreData {
  delete data.gamePool[wordId];
  return data;
}

/* ---------------- achievements ---------------- */

/**
 * Completed & Remembered: the player cleared the whole puzzle and
 * explicitly tapped "I remembered it". Removes the word from the
 * game pool; game history is never touched. Clearing alone never
 * calls this (D-010).
 *
 * Upgrades an earlier self-assessment to "completed" (finishing the
 * resumed board is the stronger claim). An existing completed or
 * legacy record is kept as-is — never downgraded, never re-dated.
 */
export function markRemembered(
  data: StoreData,
  wordId: string,
  now: number,
): StoreData {
  delete data.gamePool[wordId];
  const existing = data.achievements[wordId];
  if (
    existing === undefined ||
    achievementSource(existing) === "self_assessed_early"
  ) {
    data.achievements[wordId] = { achievedAt: now, source: "completed" };
  }
  return data;
}

/**
 * Already Knew It: the player self-assessed before finishing the
 * puzzle ("I know this already"). Removes the word from the normal
 * practice pool like any achievement, but is recorded separately —
 * it is NOT a game clear and must never be presented as one. The
 * unfinished board snapshot is kept by the caller for resumption.
 * An existing achievement of any kind is kept (no downgrade).
 */
export function markKnownEarly(
  data: StoreData,
  wordId: string,
  now: number,
): StoreData {
  delete data.gamePool[wordId];
  if (data.achievements[wordId] === undefined) {
    data.achievements[wordId] = {
      achievedAt: now,
      source: "self_assessed_early",
    };
  }
  return data;
}

/**
 * Move an achieved word back to the game pool. The achievement entry
 * is removed (the word is being practised again); game history and
 * clear counts are preserved.
 */
export function restoreFromAchievements(
  data: StoreData,
  wordId: string,
  now: number,
): StoreData {
  if (data.achievements[wordId] === undefined) return data;
  delete data.achievements[wordId];
  if (data.gamePool[wordId] === undefined) {
    data.gamePool[wordId] = { addedAt: now };
  }
  return data;
}
