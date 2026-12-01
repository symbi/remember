/**
 * Download the word-audio assets listed in public/audio/manifest.json
 * from the pinned upstream commit (M3 delivery: the mp3 files are NOT
 * committed to git; they are fetched automatically before tests and
 * before builds via the npm `pretest` / `prebuild` hooks, so GitHub CI
 * and Cloudflare Workers Builds both obtain them from the same fixed
 * upstream version).
 *
 * For each manifest entry:
 * - destination: public/audio/<entry.src>
 * - source: raw.githubusercontent.com/tofugu/
 *   japanese-vocabulary-pronunciation-audio/<PINNED_COMMIT>/<upstreamFile>
 * - an existing file whose byte size matches the manifest is skipped
 * - a downloaded file whose byte size differs from the manifest fails
 *   the run with a clear error
 *
 * No ffmpeg/ffprobe and no pitch analysis here — provenance, licensing
 * and voice selection were settled by scripts/fetch-audio.ts.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname } from "node:path";

const UPSTREAM = "tofugu/japanese-vocabulary-pronunciation-audio";
const PINNED_COMMIT = "9725e0e7d628ab616e8b14e126d3daa33eba8d36";

interface ManifestEntry {
  src: string;
  upstreamFile: string;
  bytes: number;
}

async function main(): Promise<void> {
  const manifest = JSON.parse(
    readFileSync("public/audio/manifest.json", "utf8"),
  ) as Record<string, ManifestEntry>;
  const entries = Object.entries(manifest);
  let downloaded = 0;
  let skipped = 0;
  for (const [wordId, entry] of entries) {
    const dest = `public/audio/${entry.src}`;
    if (existsSync(dest) && statSync(dest).size === entry.bytes) {
      skipped += 1;
      continue;
    }
    const url = `https://raw.githubusercontent.com/${UPSTREAM}/${PINNED_COMMIT}/${encodeURI(entry.upstreamFile)}`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(
        `download failed for ${wordId}: HTTP ${res.status} ${url}`,
      );
    }
    const data = Buffer.from(await res.arrayBuffer());
    if (data.length !== entry.bytes) {
      throw new Error(
        `size mismatch for ${wordId}: got ${data.length} bytes, manifest expects ${entry.bytes}`,
      );
    }
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, data);
    downloaded += 1;
    console.log(`downloaded ${wordId} (${data.length} B)`);
  }
  console.log(
    `audio assets ready: ${entries.length} total, ${downloaded} downloaded, ${skipped} already present`,
  );
}

await main();
