/**
 * Build data/words/metadata.json — the SPARSE curated metadata overlay.
 *
 * The overlay lives apart from the OpenJLPT source data on purpose: the
 * word files are source data (CC BY-SA 4.0) and must never be overwritten
 * by our own curation. The overlay is sparse (v2, M5a review): it stores
 * an entry ONLY for words that carry hand-curated values. Words without
 * an entry resolve to defaults at runtime (priority null, scenes []),
 * and jlptLevel always comes from the word's own `level` field — it is
 * never duplicated into the overlay. Community-list membership is NOT an
 * official JLPT classification (JLPT publishes no official word lists).
 *
 * - priority: OUR study order (1 = learn first), assigned only where a
 *   curated order exists — the candidate list order. Never a frequency
 *   ranking.
 * - scenes: usage scenes from the controlled vocabulary in
 *   src/app/word-metadata.ts, hand-assigned for the candidates only
 *   (no basis, no guessing).
 *
 * Existing hand edits beyond these generated fields are not preserved:
 * edit the curation tables below, then re-run. See docs/word-metadata.md.
 */
import { readFileSync, writeFileSync } from "node:fs";

interface Word {
  id: string;
  text: string;
}

// The full catalog is read only to validate that curated ids exist;
// entries are emitted for curated words only (sparse overlay).
const words: Word[] = (["n1", "n2", "n3", "n4", "n5"] as const).flatMap((lv) =>
  JSON.parse(readFileSync(`data/words/${lv}.json`, "utf8")),
) as Word[];
const wordIds = new Set(words.map((w) => w.id));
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

const entries: Record<string, { priority: number | null; scenes: string[] }> =
  {};
for (const [index, id] of candidates.entries()) {
  if (!wordIds.has(id)) throw new Error(`curated word ${id} not in catalog`);
  entries[id] = {
    priority: index + 1,
    scenes: CANDIDATE_SCENES[id] ?? [],
  };
}

writeFileSync(
  "data/words/metadata.json",
  JSON.stringify({ version: 2, entries }, null, 2) + "\n",
);
console.log(
  `metadata.json: sparse overlay, ${Object.keys(entries).length} curated entries (catalog: ${words.length} words)`,
);
