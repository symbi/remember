import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Full catalog (M5a): OpenJLPT N1-N5 import integrity.
 *
 * Pins the exact per-level counts, global id uniqueness, the preserved
 * historical N5 ids, the verifiable N5 -> OpenJLPT source-id mapping
 * (checked against the committed raw snapshots, entry by entry), the
 * deterministic N1-N4 id rule (regenerated here independently), and
 * referential integrity for audio / levels / metadata.
 */

const LEVELS = ["N1", "N2", "N3", "N4", "N5"] as const;
type Level = (typeof LEVELS)[number];
const EXPECTED: Record<Level, number> = {
  N1: 3070,
  N2: 1778,
  N3: 1659,
  N4: 630,
  N5: 674,
};

interface CatalogWord {
  id: string;
  sourceId?: string;
  level: string;
  text: string;
  reading: string;
  meaning_en: string;
}
interface RawWord {
  id: string;
  word: string;
  reading: string;
  meanings: string[];
  level: string;
}

const load = <T>(path: string): T =>
  JSON.parse(readFileSync(path, "utf8")) as T;
const wordsOf = (level: Level): CatalogWord[] =>
  load(`data/words/${level.toLowerCase()}.json`);
const rawOf = (level: Level): RawWord[] =>
  load(`data/raw/openjlpt-${level.toLowerCase()}.json`);
const sourceIds = load<Record<string, string>>("data/words/source-ids.json");
const allWords = LEVELS.flatMap(wordsOf);

describe("catalog counts", () => {
  it("matches the pinned OpenJLPT counts per level, 7,811 total", () => {
    for (const level of LEVELS) {
      expect(wordsOf(level).length, level).toBe(EXPECTED[level]);
      expect(rawOf(level).length, `raw ${level}`).toBe(EXPECTED[level]);
    }
    expect(allWords.length).toBe(7811);
  });

  it("has globally unique project ids and unique source ids", () => {
    expect(new Set(allWords.map((w) => w.id)).size).toBe(7811);
    expect(new Set(Object.values(sourceIds)).size).toBe(7811);
    expect(Object.keys(sourceIds).length).toBe(7811);
  });

  it("every record carries its level, text, reading and meaning", () => {
    for (const word of allWords) {
      expect(word.level).toBe(word.id.slice(0, 2).toUpperCase());
      expect(word.text.length).toBeGreaterThan(0);
      expect(word.reading.length).toBeGreaterThan(0);
      expect(word.meaning_en.length).toBeGreaterThan(0);
    }
  });
});

describe("N5 compatibility", () => {
  it("preserves all 674 historical ids in order", () => {
    wordsOf("N5").forEach((word, i) => {
      expect(word.id).toBe(`n5-${String(i + 1).padStart(4, "0")}`);
    });
  });

  it("maps every N5 id to the source entry with identical word/reading/meaning", () => {
    const rawBySourceId = new Map(rawOf("N5").map((e) => [e.id, e]));
    for (const word of wordsOf("N5")) {
      const sourceId = sourceIds[word.id];
      expect(sourceId, word.id).toBeDefined();
      const entry = rawBySourceId.get(sourceId as string);
      expect(entry, word.id).toBeDefined();
      expect(entry?.word).toBe(word.text);
      expect(entry?.reading).toBe(word.reading);
      expect(entry?.meanings.join("; ")).toBe(word.meaning_en);
    }
  });
});

describe("N1-N4 deterministic ids", () => {
  it("regenerating from the raw snapshots reproduces the committed files exactly", () => {
    for (const level of ["N1", "N2", "N3", "N4"] as const) {
      const regenerated = rawOf(level).map((entry) => ({
        id: `${level.toLowerCase()}-${entry.id}`,
        sourceId: entry.id,
        level,
        text: entry.word,
        reading: entry.reading,
        meaning_en: entry.meanings.join("; "),
      }));
      expect(wordsOf(level)).toEqual(regenerated);
      for (const word of wordsOf(level)) {
        expect(sourceIds[word.id]).toBe(word.sourceId);
      }
    }
  });
});

describe("reference integrity", () => {
  it("audio manifest, playable list, levels and metadata point at real words", () => {
    const ids = new Set(allWords.map((w) => w.id));
    const manifest = load<{
      wordAudio: Record<string, string>;
    }>("public/audio/manifest.json");
    for (const wordId of Object.keys(manifest.wordAudio)) {
      expect(ids.has(wordId), wordId).toBe(true);
    }
    const mvp10 = load<string[]>("data/words/mvp10.json");
    for (const id of mvp10) expect(ids.has(id), id).toBe(true);

    // Sparse overlay: only curated entries are stored, and every stored
    // key must resolve to a real catalog word.
    const metadata = load<{
      version: number;
      entries: Record<string, { priority: number | null; scenes: string[] }>;
    }>("data/words/metadata.json");
    expect(metadata.version).toBe(2);
    expect(Object.keys(metadata.entries).length).toBe(12);
    for (const [id, entry] of Object.entries(metadata.entries)) {
      expect(ids.has(id), id).toBe(true);
      expect(entry.priority !== null || entry.scenes.length > 0, id).toBe(true);
    }
  });

  it("provenance records the pinned commit and per-file counts", () => {
    const prov = load<{
      commit: string;
      license: string;
      counts: Record<string, number>;
    }>("data/words/catalog-provenance.json");
    expect(prov.commit).toBe("0d1d3410bec90bd4098a7c72de820543cb4f707c");
    expect(prov.license).toBe("CC BY-SA 4.0");
    expect(prov.counts.total).toBe(7811);
  });
});
