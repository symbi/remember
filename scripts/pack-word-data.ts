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
 * { words: { [wordId]: { mask, levels, components } } }.
 *
 * Deployment-only transforms: each stroke's centreline samples
 * are decimated (every second point kept, endpoints always kept)
 * in the shard copy. The canonical data/components files keep the
 * full-resolution samples; the renderer's ownership field only
 * needs ~1-cell sample spacing, and the full set at full density
 * made the deployment payload too large for the build pipeline.
 * Levels are stored in a compact tuple form
 * [wordId, seed, "cols,rows,cell", arrows, solution] where arrows
 * is "x,y,x,y:dx,dy;..." (arrow ids are their positions, verified
 * here) and solution is "0,1,2,...". src/app/data.ts exports the
 * decoder (decodeShardLevels); the canonical level JSON files are
 * not modified.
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

interface ComponentsPayload {
  strokes: Array<{ samples?: number[] }>;
  [key: string]: unknown;
}

/** Keep points 0, 2, 4, ... and always the final point. */
function decimateSamples(samples: number[]): number[] {
  const points = samples.length / 2;
  if (points <= 2) return samples;
  const out: number[] = [];
  for (let p = 0; p < points; p += 2) {
    out.push(samples[p * 2] as number, samples[p * 2 + 1] as number);
  }
  if ((points - 1) % 2 !== 0) {
    out.push(
      samples[samples.length - 2] as number,
      samples[samples.length - 1] as number,
    );
  }
  return out;
}

interface LevelPayload {
  wordId: string;
  grid: { cols: number; rows: number; cell: number };
  seed: number;
  arrows: Array<{
    id: number;
    cells: Array<[number, number]>;
    dir: [number, number];
  }>;
  solution: number[];
}

function encodeLevels(raw: unknown, wordId: string): unknown {
  const levels = raw as LevelPayload[];
  return levels.map((lvl) => {
    const arrows = lvl.arrows.map((a, i) => {
      if (a.id !== i) {
        throw new Error(
          `${wordId}: level seed ${lvl.seed} arrow id ${a.id} != position ${i}`,
        );
      }
      const flat = a.cells.map((c) => `${c[0]},${c[1]}`).join(",");
      return `${flat}:${a.dir[0]},${a.dir[1]}`;
    });
    return [
      lvl.wordId,
      lvl.seed,
      `${lvl.grid.cols},${lvl.grid.rows},${lvl.grid.cell}`,
      arrows.join(";"),
      lvl.solution.join(","),
    ];
  });
}

function decimateComponents(raw: unknown): unknown {
  const parsed = raw as ComponentsPayload;
  for (const stroke of parsed.strokes) {
    if (stroke.samples !== undefined) {
      stroke.samples = decimateSamples(stroke.samples);
    }
  }
  return parsed;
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
        levels: encodeLevels(readJson(`public/levels/${id}.json`), id),
        components: decimateComponents(readJson(`data/components/${id}.json`)),
      };
    }
    const name = `shard-${String(shards).padStart(4, "0")}.json`;
    writeFileSync(`${OUT_DIR}/${name}`, `${JSON.stringify({ words })}\n`);
    shards += 1;
  }
  console.log(`packed ${ids.length} words into ${shards} shards`);
}

main();
