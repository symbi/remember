/**
 * Word-list import: OpenJLPT (evanclan/OpenJLPT) N5 vocabulary.
 *
 * Pinned source (verified 2026-11-29 at the original repository):
 * - repo:    https://github.com/evanclan/OpenJLPT
 * - commit:  0d1d3410bec90bd4098a7c72de820543cb4f707c
 * - file:    data/json/vocab/n5.json
 * - license: CC BY-SA 4.0 (LICENSE file in that repo; see LICENSES.md)
 *
 * The raw file is committed at data/raw/openjlpt-n5.json, so the normal
 * run works offline. Pass --download to re-fetch from the pinned commit.
 */
import { readFileSync, writeFileSync } from "node:fs";
import type { Word } from "../src/core/types";

const PINNED_URL =
  "https://raw.githubusercontent.com/evanclan/OpenJLPT/0d1d3410bec90bd4098a7c72de820543cb4f707c/data/json/vocab/n5.json";
const RAW_PATH = "data/raw/openjlpt-n5.json";
const OUT_PATH = "data/words/n5.json";
const CANDIDATES_PATH = "data/words/candidates.json";

/** Preferred candidates from the M1b task, in order. */
const PREFERRED = [
  "学校",
  "先生",
  "友達",
  "勉強",
  "電話",
  "会社",
  "英語",
  "病院",
  "時間",
  "今日",
  "食べる",
  "日本",
];
/** Replacements, in order, for preferred words missing from the list. */
const FALLBACK = ["電車", "家族", "新聞", "学生"];

interface RawWord {
  word: string;
  reading: string;
  meanings: string[];
}

const KANJI = /[一-鿿]/g;

async function loadRaw(): Promise<RawWord[]> {
  if (process.argv.includes("--download")) {
    const res = await fetch(PINNED_URL);
    if (!res.ok) throw new Error(`download failed: ${res.status}`);
    const text = await res.text();
    writeFileSync(RAW_PATH, text);
    console.log(`downloaded pinned raw file -> ${RAW_PATH}`);
    return JSON.parse(text) as RawWord[];
  }
  return JSON.parse(readFileSync(RAW_PATH, "utf8")) as RawWord[];
}

async function main(): Promise<void> {
  const raw = await loadRaw();

  // Stable ids in the original file order; never re-number later, audio
  // file names are based on these ids.
  const words: Word[] = raw.map((item, i) => {
    const id = `n5-${String(i + 1).padStart(4, "0")}`;
    return {
      id,
      level: "N5",
      text: item.word,
      reading: item.reading,
      meaning_en: item.meanings.join("; "),
      audio: id,
    };
  });
  writeFileSync(OUT_PATH, `${JSON.stringify(words, null, 2)}\n`);

  const kanjiCount = (text: string): number => (text.match(KANJI) ?? []).length;
  const pureKana = words.filter((w) => kanjiCount(w.text) === 0).length;
  const withKanji = words.length - pureKana;
  const dist = new Map<number, number>();
  for (const w of words) {
    const n = kanjiCount(w.text);
    if (n > 0) dist.set(Math.min(n, 3), (dist.get(Math.min(n, 3)) ?? 0) + 1);
  }
  console.log(`total words: ${words.length}`);
  console.log(`pure-kana words: ${pureKana}`);
  console.log(`words with kanji: ${withKanji}`);
  console.log(
    `kanji-count distribution: 1=${dist.get(1) ?? 0}, 2=${dist.get(2) ?? 0}, 3+=${dist.get(3) ?? 0}`,
  );

  const byText = new Map(words.map((w) => [w.text, w]));
  const chosen: Word[] = [];
  const notes: string[] = [];
  for (const text of PREFERRED) {
    const word = byText.get(text);
    if (word !== undefined) {
      chosen.push(word);
    } else {
      notes.push(`${text}: not in the N5 list at the pinned commit`);
    }
  }
  for (const text of FALLBACK) {
    if (chosen.length >= 12) break;
    const word = byText.get(text);
    if (word !== undefined && !chosen.includes(word)) {
      chosen.push(word);
      notes.push(`${text}: added as replacement`);
    }
  }
  writeFileSync(
    CANDIDATES_PATH,
    `${JSON.stringify(
      chosen.map((w) => w.id),
      null,
      2,
    )}\n`,
  );
  console.log(`candidates (${chosen.length}):`);
  for (const w of chosen) console.log(`  ${w.id}  ${w.text}  ${w.reading}`);
  for (const note of notes) console.log(`note: ${note}`);
}

await main();
