import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseMaskFile } from "../src/app/data";
import { shardEntry } from "./word-data";

/**
 * Masks ship inside the word-data shards (D-024): the runtime
 * generator (Issue #18) and the renderer load each word's mask from
 * its shard. Every playable word's shard mask must parse to the
 * full board grid with enough ink to play on.
 */

interface PlayableFile {
  words: { wordId: string }[];
  total: number;
}

const playable = JSON.parse(
  readFileSync("data/words/playable.json", "utf8"),
) as PlayableFile;

describe("word-data shard masks", () => {
  it("every playable word has a shard mask that parses to a 36x40 grid", () => {
    expect(playable.words.length).toBe(playable.total);
    for (const word of playable.words) {
      const mask = parseMaskFile(shardEntry(word.wordId).mask);
      expect(mask.length, word.wordId).toBe(36);
      expect(mask[0]?.length, word.wordId).toBe(40);
      const fill = mask.flat().filter(Boolean).length;
      expect(fill, word.wordId).toBeGreaterThanOrEqual(30);
    }
  });
});
