import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { generateLevel } from "../src/core/generator";
import { replay } from "../src/core/solver";
import type { Level, Word } from "../src/core/types";
import { validateLevel } from "../src/core/validate";

/**
 * M5b playable-manifest integrity: every number in
 * data/words/playable.json must be recomputable from the artifacts on
 * disk (catalog, audio manifest + files, masks, level files).
 */

interface PlayableEntry {
  wordId: string;
  level: string;
  text: string;
  reading: string;
  meaningEn: string;
  audioAssetId: string;
  voice: string;
  mask: string;
  levelsFile: string;
  seeds: Array<{ seed: number; arrows: number }>;
  params: "default" | "compact";
  verified: { audio: boolean; levels: boolean };
}

interface PlayableFile {
  catalogCounts: Record<string, number>;
  counts: Record<string, number>;
  total: number;
  words: PlayableEntry[];
}

interface ManifestEntry {
  src: string;
  voice: string;
  upstreamFile: string;
  durationSec: number;
  bytes: number;
  sha256: string;
}

const playable = JSON.parse(
  readFileSync("data/words/playable.json", "utf8"),
) as PlayableFile;

const manifest = JSON.parse(
  readFileSync("public/audio/manifest.json", "utf8"),
) as {
  version: number;
  assets: Record<string, ManifestEntry>;
  wordAudio: Record<string, string>;
};

const catalog = new Map<string, Word & { level: string; sourceId: string }>();
for (const level of ["n1", "n2", "n3", "n4", "n5"]) {
  const words = JSON.parse(
    readFileSync(`data/words/${level}.json`, "utf8"),
  ) as Array<Word & { level: string; sourceId: string }>;
  for (const w of words) catalog.set(w.id, w);
}

const LEVELS = ["N1", "N2", "N3", "N4", "N5"];

describe("playable manifest counts (M5b hard gate)", () => {
  it("has >= 100 playable words per level and >= 500 total", () => {
    for (const level of LEVELS) {
      const actual = playable.words.filter((w) => w.level === level).length;
      expect(actual, level).toBeGreaterThanOrEqual(100);
      expect(playable.counts[level], level).toBe(actual);
    }
    expect(playable.total).toBe(playable.words.length);
    expect(playable.total).toBeGreaterThanOrEqual(500);
  });

  it("has no duplicate word ids", () => {
    const ids = playable.words.map((w) => w.wordId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every playable word exists in the full catalog with matching fields", () => {
    for (const entry of playable.words) {
      const word = catalog.get(entry.wordId);
      expect(word, entry.wordId).toBeDefined();
      expect(word?.level).toBe(entry.level);
      expect(word?.text).toBe(entry.text);
      expect(word?.reading).toBe(entry.reading);
      expect(word?.meaning_en).toBe(entry.meaningEn);
    }
  });
});

describe("playable audio integrity", () => {
  it("every playable word resolves to a manifest asset", () => {
    for (const entry of playable.words) {
      expect(manifest.wordAudio[entry.wordId], entry.wordId).toBe(
        entry.audioAssetId,
      );
      expect(manifest.assets[entry.audioAssetId], entry.wordId).toBeDefined();
    }
  });

  it("every used audio file matches its manifest bytes and sha256", () => {
    for (const entry of playable.words) {
      const asset = manifest.assets[entry.audioAssetId] as ManifestEntry;
      const path = `public/audio/${asset.src}`;
      const buf = readFileSync(path);
      expect(statSync(path).size, entry.wordId).toBe(asset.bytes);
      expect(createHash("sha256").update(buf).digest("hex"), entry.wordId).toBe(
        asset.sha256,
      );
      const duration = Number.parseFloat(
        execFileSync(
          "ffprobe",
          [
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "csv=p=0",
            path,
          ],
          { encoding: "utf8" },
        ).trim(),
      );
      expect(Math.abs(duration - asset.durationSec), entry.wordId).toBeLessThan(
        0.05,
      );
    }
  }, 300_000);

  it("keeps the historical MVP10 asset ids and voices (M3/M4b compat)", () => {
    const mvp10 = JSON.parse(
      readFileSync("data/words/mvp10.json", "utf8"),
    ) as string[];
    const n5 = JSON.parse(readFileSync("data/words/n5.json", "utf8")) as Word[];
    const byId = new Map(n5.map((w) => [w.id, w]));
    for (const id of mvp10) {
      const word = byId.get(id) as Word;
      const expected = `tofugu-${word.text}-${word.reading}-male`;
      expect(manifest.wordAudio[id], id).toBe(expected);
      expect(manifest.assets[expected]?.voice, id).toBe("male");
      expect(
        playable.words.some((w) => w.wordId === id),
        id,
      ).toBe(true);
    }
  });
});

describe("playable levels integrity", () => {
  for (const level of LEVELS) {
    it(`${level}: every playable level validates, replays and has >= 30 arrows`, () => {
      const entries = playable.words.filter((w) => w.level === level);
      for (const entry of entries) {
        const maskFile = JSON.parse(readFileSync(entry.mask, "utf8")) as {
          wordId: string;
          mask: boolean[][];
        };
        expect(maskFile.wordId).toBe(entry.wordId);
        const levels = JSON.parse(
          readFileSync(`public/${entry.levelsFile}`, "utf8"),
        ) as Level[];
        expect(levels.length, entry.wordId).toBe(entry.seeds.length);
        const seedSet = new Set<number>();
        levels.forEach((lvl, i) => {
          expect(lvl.wordId, entry.wordId).toBe(entry.wordId);
          expect(validateLevel(lvl, maskFile.mask), entry.wordId).toEqual([]);
          expect(replay(lvl, lvl.solution), entry.wordId).toBe(true);
          expect(lvl.arrows.length, entry.wordId).toBeGreaterThanOrEqual(30);
          expect(entry.seeds[i]?.arrows, entry.wordId).toBe(lvl.arrows.length);
          expect(seedSet.has(lvl.seed), entry.wordId).toBe(false);
          seedSet.add(lvl.seed);
        });
      }
    }, 600_000);
  }

  it("regenerating a sample word's levels reproduces the committed file", () => {
    const DEFAULT_PARAMS = {
      targetArrows: 100,
      minLen: 3,
      maxLen: 10,
      maxAttempts: 60000,
    };
    const COMPACT_PARAMS = {
      targetArrows: 100,
      minLen: 2,
      maxLen: 5,
      turnProbability: 0.5,
      maxAttempts: 120000,
    };
    for (const level of LEVELS) {
      const entry = playable.words.find(
        (w) => w.level === level,
      ) as PlayableEntry;
      const maskRaw2 = JSON.parse(readFileSync(entry.mask, "utf8")) as {
        mask: string[];
      };
      const maskFile = {
        mask: maskRaw2.mask.map((row) => [...row].map((c) => c === "1")),
      };
      const params =
        entry.params === "compact" ? COMPACT_PARAMS : DEFAULT_PARAMS;
      const regenerated = entry.seeds.map(({ seed }) => {
        const lvl = generateLevel({ mask: maskFile.mask, seed, params });
        lvl.wordId = entry.wordId;
        return lvl;
      });
      const committed = JSON.parse(
        readFileSync(`public/${entry.levelsFile}`, "utf8"),
      ) as Level[];
      expect(regenerated, entry.wordId).toEqual(committed);
    }
  }, 120_000);
});

describe("lazy loading contract", () => {
  it("data.ts does not eager-import level files", () => {
    const source = readFileSync("src/app/data.ts", "utf8");
    expect(source).not.toContain("eager: true");
    expect(source).not.toContain("import.meta.glob");
    expect(source).not.toContain("data/levels");
  });
});
