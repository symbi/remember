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
 * - an existing file is skipped only when its byte size AND its
 *   SHA-256 (when the manifest carries one) both match the manifest
 * - a downloaded file whose byte size or SHA-256 differs from the
 *   manifest fails the run with a clear error
 *
 * No ffmpeg/ffprobe and no pitch analysis here — provenance, licensing
 * and voice selection were settled by scripts/fetch-audio.ts.
 */
import { createHash } from "node:crypto";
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
  sha256?: string;
}

function sha256(data: Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

function matchesManifest(path: string, entry: ManifestEntry): boolean {
  if (statSync(path).size !== entry.bytes) return false;
  if (entry.sha256 === undefined) return true;
  return sha256(readFileSync(path)) === entry.sha256;
}

async function main(): Promise<void> {
  const manifest = JSON.parse(
    readFileSync("public/audio/manifest.json", "utf8"),
  ) as { version: number; assets: Record<string, ManifestEntry> };
  if (manifest.version !== 2 || typeof manifest.assets !== "object") {
    throw new Error("audio manifest is not the expected v2 shape");
  }
  const entries = Object.entries(manifest.assets);
  let downloaded = 0;
  let skipped = 0;
  for (const [audioAssetId, entry] of entries) {
    const dest = `public/audio/${entry.src}`;
    if (existsSync(dest) && matchesManifest(dest, entry)) {
      skipped += 1;
      continue;
    }
    const url = `https://raw.githubusercontent.com/${UPSTREAM}/${PINNED_COMMIT}/${encodeURI(entry.upstreamFile)}`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(
        `download failed for ${audioAssetId}: HTTP ${res.status} ${url}`,
      );
    }
    const data = Buffer.from(await res.arrayBuffer());
    if (data.length !== entry.bytes) {
      throw new Error(
        `size mismatch for ${audioAssetId}: got ${data.length} bytes, manifest expects ${entry.bytes}`,
      );
    }
    if (entry.sha256 !== undefined && sha256(data) !== entry.sha256) {
      throw new Error(`sha256 mismatch for ${audioAssetId}`);
    }
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, data);
    downloaded += 1;
    console.log(`downloaded ${audioAssetId} (${data.length} B)`);
  }
  console.log(
    `audio assets ready: ${entries.length} total, ${downloaded} downloaded, ${skipped} already present`,
  );
}

await main();
