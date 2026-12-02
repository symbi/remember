/**
 * Build levels for the candidate words: seeds 1..3 per word, generated
 * with a large target so the generator fills the glyph as far as it can
 * (the M1a review asked for "fill" behaviour rather than stopping at 30).
 * Every level is validated with core's validateLevel (structure + mask +
 * solution replay) before it is written. Offline.
 * Output: data/levels/<wordId>.json - an array of 3 levels.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { generateLevel } from "../src/core/generator";
import { validateLevel } from "../src/core/validate";
import type { Word } from "../src/core/types";

const PARAMS = {
  /** Aim high; the generator stops at maxAttempts when it cannot fill. */
  targetArrows: 100,
  minLen: 3,
  maxLen: 10,
  maxAttempts: 60000,
};
const SEEDS = [1, 2, 3];
/**
 * Fallback for thin-stroke words (lots of kana) that cannot reach 30
 * arrows with the default lengths: shorter arrows and more turning fit
 * narrow strokes. Used per word only when the default run falls short,
 * and reported in the table below. (M1b data: taberu went 21/21/22 with
 * the default params to 35/31/34 with these.)
 */
const COMPACT_PARAMS = {
  targetArrows: 100,
  minLen: 2,
  maxLen: 5,
  turnProbability: 0.5,
  maxAttempts: 120000,
};
const MIN_ARROWS = 30;

interface MaskFile {
  wordId: string;
  /** Rows as "0"/"1" strings (compact storage format). */
  mask: string[];
}

function decodeMask(file: MaskFile): boolean[][] {
  return file.mask.map((row) => [...row].map((c) => c === "1"));
}

const words = JSON.parse(readFileSync("data/words/n5.json", "utf8")) as Word[];
const candidateIds = JSON.parse(
  readFileSync("data/words/candidates.json", "utf8"),
) as string[];
const byId = new Map(words.map((w) => [w.id, w]));

mkdirSync("data/levels", { recursive: true });

console.log(
  `params: target=${PARAMS.targetArrows} maxAttempts=${PARAMS.maxAttempts} len=${PARAMS.minLen}..${PARAMS.maxLen}`,
);
console.log("| word | reading | seed | arrows | solvable |");
console.log("| --- | --- | --- | --- | --- |");
for (const id of candidateIds) {
  const word = byId.get(id);
  if (word === undefined) throw new Error(`candidate ${id} not in word list`);
  const mask = decodeMask(
    JSON.parse(readFileSync(`data/masks/${id}.json`, "utf8")) as MaskFile,
  );
  const buildWith = (params: typeof PARAMS) =>
    SEEDS.map((seed) => {
      const level = generateLevel({ mask, seed, params });
      level.wordId = id;
      const errors = validateLevel(level, mask);
      if (errors.length > 0) {
        throw new Error(`${id} seed ${seed}: ${errors.join("; ")}`);
      }
      return level;
    });
  let params = PARAMS;
  let levels = buildWith(params);
  if (Math.min(...levels.map((l) => l.arrows.length)) < MIN_ARROWS) {
    params = COMPACT_PARAMS;
    levels = buildWith(params);
    console.log(
      `<!-- ${word.text} (${id}): default params fell short of ${MIN_ARROWS}, compact params used -->`,
    );
    const minArrows = Math.min(...levels.map((l) => l.arrows.length));
    if (minArrows < MIN_ARROWS) {
      throw new Error(
        `${id} (${word.text}): only ${minArrows} arrows after compact params, need >= ${MIN_ARROWS}`,
      );
    }
  }
  levels.forEach((level, i) => {
    console.log(
      `| ${word.text} (${id}) | ${word.reading} | ${SEEDS[i]} | ${level.arrows.length} | yes |`,
    );
  });
  writeFileSync(
    `data/levels/${id}.json`,
    `${JSON.stringify(levels, null, 2)}\n`,
  );
}
