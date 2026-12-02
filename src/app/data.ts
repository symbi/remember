import type { Level, Word } from "../core/types";
import candidatesJson from "../../data/words/candidates.json";
import mvp10Json from "../../data/words/mvp10.json";
import wordsJson from "../../data/words/n5.json";

/**
 * Static game data. Levels are generated offline by scripts/build-levels
 * and only READ here - the game never generates levels at runtime.
 */
export const WORDS = wordsJson as unknown as Word[];

const WORD_BY_ID = new Map(WORDS.map((w) => [w.id, w]));

export const CANDIDATE_IDS = candidatesJson as unknown as string[];

export const CANDIDATES: Word[] = CANDIDATE_IDS.map((id) => {
  const word = WORD_BY_ID.get(id);
  if (word === undefined) throw new Error(`candidate ${id} missing from words`);
  return word;
});

/**
 * Playable words (M3): the candidates that have a verified male-voice
 * recording (data/words/mvp10.json, built by scripts/fetch-audio.ts).
 * The select page lists these; the two candidates without a verified
 * male recording stay out until their voice set is added.
 */
export const MVP10_IDS = mvp10Json as unknown as string[];

export const PLAYABLE: Word[] = MVP10_IDS.map((id) => {
  const word = WORD_BY_ID.get(id);
  if (word === undefined) throw new Error(`mvp10 ${id} missing from words`);
  return word;
});

/** Playable word ids as a set (M4c library/home lookups). */
export const PLAYABLE_IDS: ReadonlySet<string> = new Set(MVP10_IDS);

/** Index of a playable word in PLAYABLE, or -1 when not playable. */
export function playableIndex(wordId: string): number {
  return MVP10_IDS.indexOf(wordId);
}

const levelModules = import.meta.glob<{ default: Level[] }>(
  "../../data/levels/*.json",
  { eager: true },
);

const LEVELS_BY_WORD = new Map<string, Level[]>();
for (const [path, mod] of Object.entries(levelModules)) {
  const file = path.split("/").pop() ?? "";
  LEVELS_BY_WORD.set(file.replace(/\.json$/, ""), mod.default);
}

/** All pre-generated variants (seeds) for a word. */
export function levelsFor(wordId: string): Level[] {
  return LEVELS_BY_WORD.get(wordId) ?? [];
}
