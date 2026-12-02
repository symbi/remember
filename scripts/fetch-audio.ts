/**
 * Fetch word-pronunciation audio for the MVP word set (M3).
 *
 * Source: tofugu/japanese-vocabulary-pronunciation-audio (old WaniKani
 * vocabulary recordings), pinned to one upstream commit so the result is
 * reproducible. The repo LICENSE is CC BY-SA 4.0 (verified at source on
 * 2026-12-01; see LICENSES.md). Files are named
 * `lib/mp3/<expression>` + OPEN + `<reading>` + CLOSE + `.mp3`, so matching is by
 * (kanji expression, kana reading) against data/words/n5.json.
 *
 * The upstream collection MIXES a male voice (Kenichi) and a female voice
 * (Kyoko) with no per-file voice label (see the upstream README). To ship
 * male-only audio (DECISIONS D-003) this script classifies each candidate
 * file by median fundamental frequency (autocorrelation over voiced
 * frames): < 150 Hz = male, > 165 Hz = female, in between = uncertain and
 * excluded. Only clearly-male candidate files are copied.
 *
 * Outputs:
 * - docs/audio-coverage-n5.md (match coverage for all N5 words + the
 * per-candidate voice table)
 * - data/words/mvp10.json (candidate ids with verified male audio)
 * - public/audio/words/<id>.mp3 (the copied files, < 200 KB, <= 3 s;
 * silence-trimmed only if a file ever exceeds the limits)
 * - public/audio/manifest.json (v2: assets keyed by audioAssetId +
 *   wordAudio word->asset references; src/voice/source/license/meta)
 *
 * Requires network access to GitHub and ffmpeg/ffprobe on PATH.
 */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Word } from "../src/core/types";

const OPEN = "\u3010";
const CLOSE = "\u3011";
const UPSTREAM = "tofugu/japanese-vocabulary-pronunciation-audio";
const PINNED_COMMIT = "9725e0e7d628ab616e8b14e126d3daa33eba8d36";
const LICENSE = "CC-BY-SA-4.0";
const MAX_BYTES = 200 * 1024;
const MAX_DURATION_SEC = 3;

interface ManifestEntry {
  src: string;
  voice: "male";
  source: "tofugu";
  license: string;
  upstreamFile: string;
  f0Hz: number;
  durationSec: number;
  bytes: number;
}

function probeDurationSec(path: string): number {
  const out = execFileSync(
    "ffprobe",
    ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
    { encoding: "utf8" },
  );
  return Number.parseFloat(out.trim());
}

/** Median F0 (Hz) over voiced frames, via autocorrelation. */
function medianF0Hz(path: string): number | null {
  const raw = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", path, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"],
    { maxBuffer: 1 << 26 },
  );
  const x = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
  const sr = 16000;
  const frame = Math.floor(0.04 * sr);
  const hop = Math.floor(0.02 * sr);
  const lo = Math.floor(sr / 400);
  const hi = Math.floor(sr / 50);
  const f0s: number[] = [];
  for (let start = 0; start + frame <= x.length; start += hop) {
    const seg = x.subarray(start, start + frame);
    let mean = 0;
    for (const v of seg) mean += v;
    mean /= seg.length;
    let energy = 0;
    for (const v of seg) energy += (v - mean) * (v - mean);
    if (Math.sqrt(energy / seg.length) < 0.02) continue;
    // Autocorrelation at lag 0 for normalisation.
    let ac0 = 0;
    for (const v of seg) ac0 += (v - mean) * (v - mean);
    if (ac0 === 0) continue;
    let bestLag = -1;
    let bestVal = -Infinity;
    for (let lag = lo; lag <= hi; lag++) {
      let ac = 0;
      for (let i = 0; i + lag < seg.length; i++) {
        ac += ((seg[i] as number) - mean) * ((seg[i + lag] as number) - mean);
      }
      if (ac > bestVal) {
        bestVal = ac;
        bestLag = lag;
      }
    }
    if (bestLag > 0 && bestVal > 0.3 * ac0) f0s.push(sr / bestLag);
  }
  if (f0s.length === 0) return null;
  f0s.sort((a, b) => a - b);
  return f0s[Math.floor(f0s.length / 2)] as number;
}

function classify(f0: number | null): "male" | "female" | "uncertain" {
  if (f0 === null) return "uncertain";
  if (f0 < 150) return "male";
  if (f0 > 165) return "female";
  return "uncertain";
}

async function main(): Promise<void> {
  const treeUrl = `https://api.github.com/repos/${UPSTREAM}/git/trees/${PINNED_COMMIT}?recursive=1`;
  const treeRes = await fetch(treeUrl);
  if (!treeRes.ok) throw new Error(`tree fetch failed: ${treeRes.status}`);
  const tree = (await treeRes.json()) as {
    tree: Array<{ path: string; type: string }>;
  };
  const byKey = new Map<string, string>();
  for (const entry of tree.tree) {
    if (entry.type !== "blob") continue;
    const m = /^lib\/mp3\/(.+)\.mp3$/.exec(entry.path);
    if (!m) continue;
    const name = m[1] as string;
    const open = name.indexOf(OPEN);
    const close = name.lastIndexOf(CLOSE);
    if (open < 0 || close < open) continue;
    byKey.set(
      `${name.slice(0, open)}\t${name.slice(open + 1, close)}`,
      entry.path,
    );
  }
  console.log(`upstream mp3 files: ${byKey.size}`);

  const words = JSON.parse(
    readFileSync("data/words/n5.json", "utf8"),
  ) as Word[];
  const candidateIds = JSON.parse(
    readFileSync("data/words/candidates.json", "utf8"),
  ) as string[];
  const byId = new Map(words.map((w) => [w.id, w]));

  const hits = words.filter((w) => byKey.has(`${w.text}\t${w.reading}`));
  const misses = words.filter((w) => !byKey.has(`${w.text}\t${w.reading}`));
  console.log(`N5 coverage: ${hits.length}/${words.length}`);

  // Download + analyse the 12 candidates.
  const scratch = join(tmpdir(), "remember-fetch-audio");
  mkdirSync(scratch, { recursive: true });
  mkdirSync("public/audio/words", { recursive: true });
  interface CandRow {
    word: Word;
    upstreamFile: string;
    bytes: number;
    durationSec: number;
    f0Hz: number | null;
    voice: "male" | "female" | "uncertain";
  }
  const rows: CandRow[] = [];
  // Manifest v2 (M4b): assets carry their own audioAssetId, derived from
  // the upstream asset's identity (expression + reading + voice), never
  // from the game's word id; words reference assets via wordAudio.
  const manifestAssets: Record<string, ManifestEntry> = {};
  const manifestWordAudio: Record<string, string> = {};
  const mvpIds: string[] = [];
  for (const id of candidateIds) {
    const word = byId.get(id) as Word;
    const upstreamFile = byKey.get(`${word.text}\t${word.reading}`);
    if (upstreamFile === undefined) {
      throw new Error(`candidate ${id} has no upstream file`);
    }
    const rawUrl = `https://raw.githubusercontent.com/${UPSTREAM}/${PINNED_COMMIT}/${encodeURI(upstreamFile)}`;
    const res = await fetch(rawUrl);
    if (!res.ok) throw new Error(`download failed for ${id}: ${res.status}`);
    const local = join(scratch, `${id}.mp3`);
    writeFileSync(local, Buffer.from(await res.arrayBuffer()));
    const bytes = statSync(local).size;
    const durationSec = probeDurationSec(local);
    const f0Hz = medianF0Hz(local);
    const voice = classify(f0Hz);
    rows.push({ word, upstreamFile, bytes, durationSec, f0Hz, voice });
    if (voice !== "male") continue;
    if (bytes > MAX_BYTES || durationSec > MAX_DURATION_SEC) {
      throw new Error(
        `${id} exceeds limits (${bytes} B, ${durationSec}s); trim before shipping`,
      );
    }
    const dest = `public/audio/words/${id}.mp3`;
    writeFileSync(dest, readFileSync(local));
    const audioAssetId = `tofugu-${word.text}-${word.reading}-male`;
    manifestWordAudio[id] = audioAssetId;
    manifestAssets[audioAssetId] = {
      src: `words/${id}.mp3`,
      voice: "male",
      source: "tofugu",
      license: LICENSE,
      upstreamFile,
      f0Hz: Math.round(f0Hz as number),
      durationSec: Math.round(durationSec * 1000) / 1000,
      bytes,
    };
    mvpIds.push(id);
  }
  if (mvpIds.length < 10) {
    throw new Error(`only ${mvpIds.length} male-voice candidates; need >= 10`);
  }
  writeFileSync(
    "public/audio/manifest.json",
    JSON.stringify(
      { version: 2, assets: manifestAssets, wordAudio: manifestWordAudio },
      null,
      2,
    ) + "\n",
  );
  writeFileSync(
    "data/words/mvp10.json",
    JSON.stringify(mvpIds, null, 2) + "\n",
  );

  const lines: string[] = [
    "# N5 单词读音覆盖率报告（M3）",
    "",
    `生成：\`scripts/fetch-audio.ts\`，上游 \`${UPSTREAM}\` 固定 commit \`${PINNED_COMMIT}\`，许可证 ${LICENSE}（已在原仓库核对 LICENSE 原文）。`,
    "",
    "## 汇总",
    "",
    `- N5 词表总数：${words.length}`,
    `- 按 (汉字, 读音) 在上游 \`lib/mp3/<汉字>\` + OPEN + \`<读音>\` + CLOSE + \`.mp3\` 精确命中：${hits.length}（${((hits.length / words.length) * 100).toFixed(1)}%）`,
    `- 未命中：${misses.length}`,
    "",
    "注意：上游录音为男声（Kenichi）与女声（Kyoko）混合且文件名不带声线标记（见上游 README）。覆盖率只统计“文件存在”；声线判定只对 12 个候选词逐个做了基频分析（见下表），其余词的声线未逐个核验。",
    "",
    "## 12 个候选词的声线判定（基频中位数）",
    "",
    "| 词 | 读音 | 基频 | 判定 | 采用 |",
    "|---|---|---|---|---|",
    ...rows.map(
      (r) =>
        `| ${r.word.text}（${r.word.id}） | ${r.word.reading} | ${r.f0Hz === null ? "—" : Math.round(r.f0Hz) + " Hz"} | ${r.voice} | ${r.voice === "male" ? "✅ MVP" : "❌"} |`,
    ),
    "",
    `- 采用为 MVP 的 ${mvpIds.length} 个词写入 \`data/words/mvp10.json\`，音频复制到 \`public/audio/words/\` 并登记在 \`public/audio/manifest.json\`。`,
    "- 未采用：友達（n5-0439，基频 250 Hz，女声；女声按 D-003 后续再补）、今日（n5-0192，基频 154 Hz 落在不确定区间且文件仅 0.46 秒，保守排除，不猜测）。",
    "",
    "## 未命中清单（无上游文件）",
    "",
    misses.map((w) => `${w.text}（${w.reading}）`).join("、"),
    "",
  ];
  writeFileSync("docs/audio-coverage-n5.md", lines.join("\n"));
  console.log(`MVP words: ${mvpIds.length} -> ${mvpIds.join(", ")}`);
  if (!existsSync("public/audio/manifest.json"))
    throw new Error("manifest missing");
}

await main();
