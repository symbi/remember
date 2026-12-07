import { readFileSync } from "node:fs";
import { WORDS_PER_SHARD } from "../src/app/data";

/**
 * Test-side access to the deployed word-data shards
 * (public/word-data/shard-*.json): the same files the app fetches,
 * addressed by each word's position in the playable index — the
 * addressing rule src/app/data.ts uses at runtime.
 */
export interface ShardEntry {
  mask: unknown;
  levels: unknown;
  components: unknown;
}

interface ShardFile {
  words: Record<string, ShardEntry>;
}

const index = JSON.parse(
  readFileSync("data/words/playable-index.json", "utf8"),
) as { words: Array<[string, ...unknown[]]> };

const POSITION = new Map<string, number>(
  index.words.map((w, i) => [w[0] as string, i]),
);

const shardCache = new Map<number, ShardFile>();

export function shardEntry(wordId: string): ShardEntry {
  const position = POSITION.get(wordId);
  if (position === undefined) throw new Error(`not playable: ${wordId}`);
  const shardIndex = Math.floor(position / WORDS_PER_SHARD);
  let shard = shardCache.get(shardIndex);
  if (shard === undefined) {
    shard = JSON.parse(
      readFileSync(
        `public/word-data/shard-${String(shardIndex).padStart(4, "0")}.json`,
        "utf8",
      ),
    ) as ShardFile;
    shardCache.set(shardIndex, shard);
  }
  const entry = shard.words[wordId];
  if (entry === undefined) throw new Error(`missing from shard: ${wordId}`);
  return entry;
}

export function shardPosition(wordId: string): number {
  const position = POSITION.get(wordId);
  if (position === undefined) throw new Error(`not playable: ${wordId}`);
  return position;
}
