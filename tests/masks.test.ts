import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseMaskFile } from "../src/app/data";

/**
 * Issue #18: the runtime generator loads masks from public/masks/;
 * those files must be exact copies of the canonical data/masks/ set
 * (built by the M5b pipeline), for every playable word.
 */

interface PlayableFile {
  words: { wordId: string; mask: string }[];
}

const playable = JSON.parse(
  readFileSync("data/words/playable.json", "utf8"),
) as PlayableFile;

describe("public mask copies", () => {
  it("has an identical public copy for every playable word", () => {
    expect(playable.words.length).toBe(525);
    for (const word of playable.words) {
      const canonical = readFileSync(word.mask, "utf8");
      const served = readFileSync(`public/masks/${word.wordId}.json`, "utf8");
      expect(served, word.wordId).toBe(canonical);
    }
  });

  it("every public mask parses to a 36x40 boolean grid", () => {
    for (const word of playable.words) {
      const mask = parseMaskFile(
        JSON.parse(readFileSync(`public/masks/${word.wordId}.json`, "utf8")),
      );
      expect(mask.length, word.wordId).toBe(36);
      expect(mask[0]?.length, word.wordId).toBe(40);
      const fill = mask.flat().filter(Boolean).length;
      expect(fill, word.wordId).toBeGreaterThanOrEqual(30);
    }
  });
});
