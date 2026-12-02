/**
 * Full-catalog import (M5a): OpenJLPT N1-N5 vocabulary -> project data.
 *
 * Pinned source (verified at the original repository):
 * - repo:    https://github.com/evanclan/OpenJLPT
 * - commit:  0d1d3410bec90bd4098a7c72de820543cb4f707c
 * - files:   data/json/vocab/n1.json .. n5.json, data/json/meta.json
 * - license: CC BY-SA 4.0 (see LICENSES.md and data/raw/openjlpt-NOTICE.md)
 *
 * Raw snapshots are committed under data/raw/openjlpt-n{1..5}.json, so the
 * normal run is fully offline. Pass --download to re-fetch the pinned
 * commit (the ONLY network path; build/test/runtime never download).
 *
 * ID rules (DECISIONS D-017):
 * - N5 keeps its historical ids (n5-0001 ... in pinned-file order). They
 *   are referenced by levels, masks, the audio manifest and saved user
 *   progress, so they are NEVER renumbered. This script verifies the
 *   existing data/words/n5.json against the raw snapshot position by
 *   position (word + reading + meaning) and fails loudly on any drift.
 * - N1-N4 ids are deterministic: `<level lowercase>-<OpenJLPT source id>`
 *   (the upstream `id` field). Re-running on the same pinned data always
 *   produces the same ids.
 *
 * Outputs:
 * - data/words/n1.json .. n4.json   normalized records (N5 file untouched)
 * - data/words/source-ids.json      word id -> OpenJLPT source id, all levels
 * - data/words/catalog-provenance.json  source, commit, sha256, counts
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const COMMIT = "0d1d3410bec90bd4098a7c72de820543cb4f707c";
const LEVELS = ["N1", "N2", "N3", "N4", "N5"] as const;
type Level = (typeof LEVELS)[number];

const EXPECTED_COUNTS: Record<Level, number> = {
  N1: 3070,
  N2: 1778,
  N3: 1659,
  N4: 630,
  N5: 674,
};

interface RawWord {
  id: string;
  word: string;
  reading: string;
  meanings: string[];
  level: string;
}

export interface CatalogWord {
  id: string;
  sourceId: string;
  level: Level;
  text: string;
  reading: string;
  meaning_en: string;
}

/** Deterministic project id for N1-N4: level + OpenJLPT source id. */
export function catalogIdFor(level: Level, sourceId: string): string {
  return `${level.toLowerCase()}-${sourceId}`;
}

const rawPath = (level: Level): string =>
  `data/raw/openjlpt-${level.toLowerCase()}.json`;
const outPath = (level: Level): string =>
  `data/words/${level.toLowerCase()}.json`;

async function loadRaw(level: Level, download: boolean): Promise<string> {
  if (download) {
    const url = `https://raw.githubusercontent.com/evanclan/OpenJLPT/${COMMIT}/data/json/vocab/${level.toLowerCase()}.json`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`download ${level} failed: ${res.status}`);
    const text = await res.text();
    writeFileSync(rawPath(level), text);
    console.log(`downloaded pinned ${level} -> ${rawPath(level)}`);
    return text;
  }
  return readFileSync(rawPath(level), "utf8");
}

async function main(): Promise<void> {
  const download = process.argv.includes("--download");
  const sourceIds: Record<string, string> = {};
  const allIds = new Set<string>();
  const fileHashes: Record<string, string> = {};
  const counts: Record<string, number> = {};
  let total = 0;

  for (const level of LEVELS) {
    const rawText = await loadRaw(level, download);
    fileHashes[level] = createHash("sha256").update(rawText).digest("hex");
    const raw = JSON.parse(rawText) as RawWord[];

    if (raw.length !== EXPECTED_COUNTS[level]) {
      throw new Error(
        `${level}: expected ${EXPECTED_COUNTS[level]} entries, got ${raw.length}`,
      );
    }
    const seenSource = new Set<string>();
    for (const entry of raw) {
      if (entry.level !== level) {
        throw new Error(`${level}: entry ${entry.id} has level ${entry.level}`);
      }
      if (!entry.id || !entry.word || !entry.reading) {
        throw new Error(`${level}: entry with missing id/word/reading`);
      }
      if (!entry.meanings || entry.meanings.length === 0) {
        throw new Error(`${level}: entry ${entry.id} has no meanings`);
      }
      if (seenSource.has(entry.id)) {
        throw new Error(`${level}: duplicate source id ${entry.id}`);
      }
      seenSource.add(entry.id);
    }

    if (level === "N5") {
      // Verify the historical N5 file position by position; never rewrite it.
      const existing = JSON.parse(readFileSync(outPath("N5"), "utf8")) as {
        id: string;
        text: string;
        reading: string;
        meaning_en: string;
      }[];
      if (existing.length !== raw.length) {
        throw new Error("n5.json length differs from the raw snapshot");
      }
      raw.forEach((entry, i) => {
        const word = existing[i];
        const expectedId = `n5-${String(i + 1).padStart(4, "0")}`;
        if (word === undefined || word.id !== expectedId) {
          throw new Error(`n5.json order/id drift at index ${i}`);
        }
        if (
          word.text !== entry.word ||
          word.reading !== entry.reading ||
          word.meaning_en !== entry.meanings.join("; ")
        ) {
          throw new Error(
            `n5 mapping mismatch at ${word.id}: "${word.text}/${word.reading}" vs source "${entry.word}/${entry.reading}"`,
          );
        }
        sourceIds[word.id] = entry.id;
        if (allIds.has(word.id)) throw new Error(`duplicate id ${word.id}`);
        allIds.add(word.id);
      });
      console.log(
        `N5: ${raw.length} entries verified against n5.json (ids preserved)`,
      );
    } else {
      const words: CatalogWord[] = raw.map((entry) => ({
        id: catalogIdFor(level, entry.id),
        sourceId: entry.id,
        level,
        text: entry.word,
        reading: entry.reading,
        meaning_en: entry.meanings.join("; "),
      }));
      for (const word of words) {
        if (allIds.has(word.id)) throw new Error(`duplicate id ${word.id}`);
        allIds.add(word.id);
        sourceIds[word.id] = word.sourceId;
      }
      writeFileSync(outPath(level), `${JSON.stringify(words, null, 2)}\n`);
      console.log(`${level}: ${words.length} entries -> ${outPath(level)}`);
    }
    counts[level] = raw.length;
    total += raw.length;
  }

  if (total !== 7811 || allIds.size !== 7811) {
    throw new Error(
      `catalog total drift: ${total} entries, ${allIds.size} unique ids`,
    );
  }

  const sortedSourceIds: Record<string, string> = {};
  for (const id of Object.keys(sourceIds).sort()) {
    const sid = sourceIds[id];
    if (sid !== undefined) sortedSourceIds[id] = sid;
  }
  writeFileSync(
    "data/words/source-ids.json",
    `${JSON.stringify(sortedSourceIds, null, 2)}\n`,
  );
  writeFileSync(
    "data/words/catalog-provenance.json",
    `${JSON.stringify(
      {
        source:
          "OpenJLPT (evanclan/OpenJLPT) — community list, not an official JLPT list",
        commit: COMMIT,
        license: "CC BY-SA 4.0",
        rawFiles: Object.fromEntries(
          LEVELS.map((level) => [
            rawPath(level),
            { sha256: fileHashes[level], entries: counts[level] },
          ]),
        ),
        counts: { ...counts, total },
        generatedBy: "scripts/import-catalog.ts",
        idRules:
          "N5: historical ids preserved (n5-0001.. by pinned-file order). N1-N4: <level>-<OpenJLPT source id>.",
      },
      null,
      2,
    )}\n`,
  );
  console.log(`total: ${total} words, ${allIds.size} unique project ids`);
  console.log("wrote data/words/source-ids.json and catalog-provenance.json");
}

await main();
