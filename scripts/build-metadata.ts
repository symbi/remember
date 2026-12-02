/**
 * Build data/words/metadata.json (M4b) — the curated metadata overlay.
 *
 * The overlay lives apart from data/words/n5.json on purpose: n5.json is
 * the OpenJLPT source data (CC BY-SA 4.0) and must never be overwritten
 * by our own curation. This script (re)generates the overlay skeleton:
 *
 * - jlptLevel: the OpenJLPT list the word came from ("N5" for every word
 *   in n5.json). This is community-list membership, NOT an official JLPT
 *   classification — JLPT publishes no official vocabulary lists.
 * - priority: OUR study order (1 = learn first), assigned only where a
 *   curated order exists — the candidate list order. Never a frequency
 *   ranking; null everywhere else.
 * - scenes: usage scenes from the controlled vocabulary in
 *   src/app/word-metadata.ts, hand-assigned for the candidates only;
 *   empty everywhere else (no basis, no guessing).
 *
 * Existing hand edits beyond these generated fields are not preserved:
 * edit the curation tables below, then re-run. See docs/word-metadata.md.
 */
import { readFileSync, writeFileSync } from "node:fs";

interface Word {
  id: string;
  text: string;
}

// M5a: the overlay covers the full N1-N5 catalog. jlptLevel comes from
// each word's own list; priority/scenes stay curated (candidates only).
const words: (Word & { level: string })[] = (
  ["n1", "n2", "n3", "n4", "n5"] as const
).flatMap((lv) =>
  JSON.parse(readFileSync(`data/words/${lv}.json`, "utf8")),
) as (Word & { level: string })[];
const candidates = JSON.parse(
  readFileSync("data/words/candidates.json", "utf8"),
) as string[];

/** Hand-curated scenes for the candidate words (controlled vocabulary). */
const CANDIDATE_SCENES: Record<string, string[]> = {
  "n5-0159": ["学校"], // 学校
  "n5-0335": ["学校"], // 先生
  "n5-0439": ["日常生活"], // 友達
  "n5-0559": ["学校"], // 勉強
  "n5-0413": ["通讯"], // 電話
  "n5-0142": ["工作"], // 会社
  "n5-0089": ["学校"], // 英語
  "n5-0531": ["健康"], // 病院
  "n5-0277": ["时间"], // 時間
  "n5-0192": ["时间"], // 今日
  "n5-0369": ["饮食"], // 食べる
  "n5-0412": ["交通"], // 電車
};

const entries: Record<
  string,
  { jlptLevel: string; priority: number | null; scenes: string[] }
> = {};
for (const word of words) {
  const candidateIndex = candidates.indexOf(word.id);
  entries[word.id] = {
    jlptLevel: word.level,
    priority: candidateIndex >= 0 ? candidateIndex + 1 : null,
    scenes: CANDIDATE_SCENES[word.id] ?? [],
  };
}

writeFileSync(
  "data/words/metadata.json",
  JSON.stringify({ version: 1, entries }, null, 2) + "\n",
);
console.log(
  `metadata.json: ${words.length} entries (full catalog), ${candidates.length} with priority/scenes`,
);
