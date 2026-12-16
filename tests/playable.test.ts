import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { generateLevel } from "../src/core/generator";
import { replay } from "../src/core/solver";
import type { Word } from "../src/core/types";
import { validateLevel } from "../src/core/validate";
import { decodeShardLevels } from "../src/app/data";
import { shardEntry } from "./word-data";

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
  audioAssetId: string | null;
  audioSource: "recording" | "tts";
  voice: string | null;
  mask: string;
  levelsFile: string;
  seeds: Array<{ seed: number; arrows: number }>;
  params: "default" | "compact";
  verified: { audio: boolean | "tts"; levels: boolean };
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

/**
 * Pure-JS MP3 (MPEG-1 Layer III) frame walker: returns the duration
 * implied by the frame headers and the fraction of the file consumed
 * by valid frames. Used instead of ffprobe so the suite does not
 * depend on a binary the CI runner does not provide; the pipeline
 * itself verified full decodability with ffmpeg at build time.
 */
const BITRATES_KBPS = [
  0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0,
];
const SAMPLE_RATES = [44100, 48000, 32000, 0];

function mp3DurationSec(buf: Buffer): { duration: number; coverage: number } {
  let offset = 0;
  if (buf.subarray(0, 3).toString("latin1") === "ID3") {
    const size =
      ((buf[6] as number) & 0x7f) * 2 ** 21 +
      ((buf[7] as number) & 0x7f) * 2 ** 14 +
      ((buf[8] as number) & 0x7f) * 2 ** 7 +
      ((buf[9] as number) & 0x7f);
    offset = 10 + size;
  }
  const audioStart = offset;
  let frames = 0;
  let sampleRate = 0;
  while (offset + 4 <= buf.length) {
    const b1 = buf[offset + 1] as number;
    if (buf[offset] !== 0xff || (b1 & 0xe0) !== 0xe0) break;
    const header = buf.readUInt32BE(offset);
    const version = (header >>> 19) & 3;
    const layer = (header >>> 17) & 3;
    const bitrateKbps = BITRATES_KBPS[(header >>> 12) & 0xf] as number;
    const sr = SAMPLE_RATES[(header >>> 10) & 3] as number;
    const padding = (header >>> 9) & 1;
    if (version !== 3 || layer !== 1 || bitrateKbps === 0 || sr === 0) break;
    const frameLength = Math.floor((144 * bitrateKbps * 1000) / sr) + padding;
    if (frameLength < 4) break;
    sampleRate = sr;
    frames += 1;
    offset += frameLength;
  }
  return {
    duration: sampleRate === 0 ? 0 : (frames * 1152) / sampleRate,
    coverage:
      offset <= audioStart
        ? 0
        : (offset - audioStart) / (buf.length - audioStart),
  };
}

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
  it("every recording word resolves to a manifest asset", () => {
    for (const entry of playable.words) {
      if (entry.audioSource !== "recording") continue;
      expect(entry.audioAssetId, entry.wordId).not.toBeNull();
      expect(manifest.wordAudio[entry.wordId], entry.wordId).toBe(
        entry.audioAssetId,
      );
      expect(
        manifest.assets[entry.audioAssetId as string],
        entry.wordId,
      ).toBeDefined();
      expect(entry.verified.audio, entry.wordId).toBe(true);
    }
  });

  it("every TTS word is honestly marked and has no manifest entry", () => {
    let tts = 0;
    for (const entry of playable.words) {
      if (entry.audioSource !== "tts") continue;
      tts += 1;
      expect(entry.audioAssetId, entry.wordId).toBeNull();
      expect(entry.voice, entry.wordId).toBeNull();
      expect(entry.verified.audio, entry.wordId).toBe("tts");
      expect(manifest.wordAudio[entry.wordId], entry.wordId).toBeUndefined();
    }
    expect(tts).toBeGreaterThan(0);
  });

  it("every used audio file matches its manifest bytes and sha256", () => {
    for (const entry of playable.words) {
      if (entry.audioSource !== "recording") continue;
      const asset = manifest.assets[
        entry.audioAssetId as string
      ] as ManifestEntry;
      const path = `public/audio/${asset.src}`;
      const buf = readFileSync(path);
      expect(statSync(path).size, entry.wordId).toBe(asset.bytes);
      expect(createHash("sha256").update(buf).digest("hex"), entry.wordId).toBe(
        asset.sha256,
      );
      const { duration, coverage } = mp3DurationSec(buf);
      // Frame headers must cover essentially the whole file (valid MP3
      // structure) and imply the manifest's recorded duration.
      expect(coverage, entry.wordId).toBeGreaterThan(0.95);
      expect(Math.abs(duration - asset.durationSec), entry.wordId).toBeLessThan(
        0.15,
      );
    }
  }, 120_000);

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
        const maskRaw = shardEntry(entry.wordId).mask as {
          wordId: string;
          cols: number;
          rows: number;
          cell: number;
          // Compact storage: rows of "0"/"1" characters. These MUST be
          // decoded to booleans before validateLevel — a "0" string is
          // truthy and would make the mask check vacuous (brain review).
          mask: string[];
        };
        expect(maskRaw.wordId).toBe(entry.wordId);
        // Strict mask format: board geometry and alphabet are checked
        // exactly, so a malformed mask can never slip through decoding.
        expect(maskRaw.cols, entry.wordId).toBe(40);
        expect(maskRaw.rows, entry.wordId).toBe(36);
        expect(maskRaw.cell, entry.wordId).toBe(9);
        expect(maskRaw.mask.length, entry.wordId).toBe(36);
        for (const row of maskRaw.mask) {
          expect(row.length, entry.wordId).toBe(40);
          expect(/^[01]+$/.test(row), entry.wordId).toBe(true);
        }
        const maskFile = {
          mask: maskRaw.mask.map((row) => [...row].map((c) => c === "1")),
        };
        const levels = decodeShardLevels(shardEntry(entry.wordId).levels);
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
    // Sample per level: the first word plus the first compact-params
    // word. The original sample was default-params in all five levels,
    // which left the compact generator path (94 words) with no
    // regeneration coverage at all (M7 audit finding).
    const sample: PlayableEntry[] = [];
    for (const level of LEVELS) {
      const entries = playable.words.filter((w) => w.level === level);
      const first = entries[0] as PlayableEntry;
      sample.push(first);
      const compact = entries.find((w) => w.params === "compact");
      if (compact && compact.wordId !== first.wordId) {
        sample.push(compact as PlayableEntry);
      }
    }
    for (const entry of sample) {
      const maskRaw2 = shardEntry(entry.wordId).mask as {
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
      const committed = decodeShardLevels(shardEntry(entry.wordId).levels);
      expect(regenerated, entry.wordId).toEqual(committed);
    }
  }, 300_000);
});

describe("lazy loading contract", () => {
  it("data.ts does not eager-import level files", () => {
    const source = readFileSync("src/app/data.ts", "utf8");
    expect(source).not.toContain("eager: true");
    expect(source).not.toContain("import.meta.glob");
    expect(source).not.toContain("data/levels");
  });
});
