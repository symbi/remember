import { existsSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { resolveAudioAsset } from "../src/audio/audio-web";

/**
 * Audio asset integrity (M3) + identity decoupling (M4b): the manifest
 * is v2 — `assets` keyed by audioAssetId, `wordAudio` mapping word ids
 * to asset ids. Asset ids must never be word ids: the player resolves
 * word -> asset -> file, so assets can be shared, replaced or added
 * (e.g. sentence audio) without touching word data. Every referenced
 * file must exist with the recorded byte size and respect the
 * size/duration limits from fetch time.
 */

interface ManifestEntry {
  src: string;
  voice: string;
  source: string;
  license: string;
  upstreamFile: string;
  durationSec: number;
  bytes: number;
}

interface Manifest {
  version: number;
  assets: Record<string, ManifestEntry>;
  wordAudio: Record<string, string>;
}

const manifest = JSON.parse(
  readFileSync("public/audio/manifest.json", "utf8"),
) as Manifest;
const mvp10 = JSON.parse(
  readFileSync("data/words/mvp10.json", "utf8"),
) as string[];

describe("audio manifest v2", () => {
  it("is version 2 with assets and wordAudio sections", () => {
    expect(manifest.version).toBe(2);
    expect(Object.keys(manifest.assets).length).toBe(mvp10.length);
    expect(Object.keys(manifest.wordAudio).sort()).toEqual([...mvp10].sort());
  });

  it("audio asset ids are decoupled from word ids", () => {
    const wordIds = new Set(mvp10);
    for (const audioAssetId of Object.keys(manifest.assets)) {
      expect(wordIds.has(audioAssetId), audioAssetId).toBe(false);
    }
    for (const [wordId, audioAssetId] of Object.entries(manifest.wordAudio)) {
      expect(audioAssetId, wordId).not.toBe(wordId);
      expect(manifest.assets[audioAssetId], wordId).toBeDefined();
    }
  });

  it("every MVP word resolves through wordAudio to a playable asset", () => {
    for (const wordId of mvp10) {
      const resolved = resolveAudioAsset(manifest, wordId);
      expect(resolved, wordId).not.toBeNull();
      expect(resolved?.entry.src).toMatch(/\.mp3$/);
    }
    expect(resolveAudioAsset(manifest, "n5-9999")).toBeNull();
  });

  it("every asset points at an existing file with matching size", () => {
    for (const [audioAssetId, entry] of Object.entries(manifest.assets)) {
      const path = `public/audio/${entry.src}`;
      expect(existsSync(path), `${audioAssetId} -> ${path}`).toBe(true);
      expect(statSync(path).size, `${audioAssetId} size`).toBe(entry.bytes);
      expect(entry.bytes, `${audioAssetId} under 200 KB`).toBeLessThan(
        200 * 1024,
      );
    }
  });

  it("every asset respects the duration limit and carries provenance", () => {
    for (const entry of Object.values(manifest.assets)) {
      expect(entry.durationSec).toBeGreaterThan(0);
      expect(entry.durationSec).toBeLessThanOrEqual(3);
      expect(entry.voice).toBe("male");
      expect(entry.source).toBe("tofugu");
      expect(entry.license).toBe("CC-BY-SA-4.0");
      expect(entry.upstreamFile).toMatch(/^lib\/mp3\/.+\.mp3$/);
    }
  });
});
