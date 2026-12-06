/**
 * Pack per-word data into deployment shards (catalog expansion).
 *
 * The app loads each word's levels, glyph mask and stroke-component
 * data on demand. At catalog scale (thousands of playable words),
 * shipping those as per-word files would exceed the deployment file
 * budget, so they are packed into shard files:
 *
 *   public/word-data/shard-0000.json, shard-0001.json, ...
 *
 * Each shard holds WORDS_PER_SHARD consecutive words in
 * playable-manifest order (the same order as the runtime index), as
 * { words: { [wordId]: { mask, levels, components } } } with the
 * per-word payloads embedded verbatim.
 *
 * Inputs are the per-word artifacts produced by build-playable.ts
 * (data/masks/<id>.json, public/levels/<id>.json — build staging,
 * not committed individually any more) and build-components.ts
 * (data/components/<id>.json). The shards are the committed,
 * deployed form. Run after both builders; fails loudly if any
 * playable word is missing an artifact.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";

const WORDS_PER_SHARD = 8;
const OUT_DIR = "public/word-data";

interface PlayableFile {
  words: Array<{ wordId: string }>;
}

function readJson(path: string): unknown {
  if (!existsSync(path)) throw new Error(`missing artifact: ${path}`);
  return JSON.parse(readFileSync(path, "utf8"));
}

function main(): void {
  const playable = JSON.parse(
    readFileSync("data/words/playable.json", "utf8"),
  ) as PlayableFile;
  const ids = playable.words.map((w) => w.wordId);
  mkdirSync(OUT_DIR, { recursive: true });

  // Remove stale shards from earlier, smaller catalogs.
  for (const name of readdirSync(OUT_DIR)) {
    if (/^shard-\d+\.json$/.test(name)) rmSync(`${OUT_DIR}/${name}`);
  }

  let shards = 0;
  for (let i = 0; i < ids.length; i += WORDS_PER_SHARD) {
    const group = ids.slice(i, i + WORDS_PER_SHARD);
    const words: Record<string, unknown> = {};
    for (const id of group) {
      words[id] = {
        mask: readJson(`data/masks/${id}.json`),
        levels: readJson(`public/levels/${id}.json`),
        components: readJson(`data/components/${id}.json`),
      };
    }
    const name = `shard-${String(shards).padStart(4, "0")}.json`;
    writeFileSync(`${OUT_DIR}/${name}`, `${JSON.stringify({ words })}\n`);
    shards += 1;
  }
  console.log(`packed ${ids.length} words into ${shards} shards`);
}

main();
