import { existsSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Audio asset integrity (M3): the manifest must cover exactly the MVP
 * words, every referenced file must exist, and each file must respect
 * the size/duration limits recorded when it was fetched
 * (scripts/fetch-audio.ts measures duration with ffprobe at fetch time;
 * the byte count is re-verified here against the real file).
 */

interface ManifestEntry {
  src: string;
  voice: string;
  source: string;
  license: string;
  durationSec: number;
  bytes: number;
}

const manifest = JSON.parse(
  readFileSync("public/audio/manifest.json", "utf8"),
) as Record<string, ManifestEntry>;
const mvp10 = JSON.parse(
  readFileSync("data/words/mvp10.json", "utf8"),
) as string[];

describe("audio manifest", () => {
  it("covers exactly the MVP words", () => {
    expect(Object.keys(manifest).sort()).toEqual([...mvp10].sort());
    expect(mvp10.length).toBeGreaterThanOrEqual(10);
  });

  it("every entry points at an existing file with matching size", () => {
    for (const [id, entry] of Object.entries(manifest)) {
      const path = `public/audio/${entry.src}`;
      expect(existsSync(path), `${id} -> ${path}`).toBe(true);
      expect(statSync(path).size, `${id} size`).toBe(entry.bytes);
      expect(entry.bytes, `${id} under 200 KB`).toBeLessThan(200 * 1024);
    }
  });

  it("every entry respects the duration limit and carries provenance", () => {
    for (const entry of Object.values(manifest)) {
      expect(entry.durationSec).toBeGreaterThan(0);
      expect(entry.durationSec).toBeLessThanOrEqual(3);
      expect(entry.voice).toBe("male");
      expect(entry.source).toBe("tofugu");
      expect(entry.license).toBe("CC-BY-SA-4.0");
    }
  });
});
