/**
 * Build the M5b playable catalog: per level, select words that pass ALL
 * gates and generate their artifacts. A word counts as playable only
 * when every gate passes (task tasks/M5b-500-playable.md):
 *
 * 1. the word is in the M5a full catalog (valid entry, correct level);
 * 2. a real Tofugu/WaniKani recording exists at the pinned commit,
 *    downloads, fully decodes (ffmpeg), and has sane bytes/duration;
 *    voice is "unknown" unless historically confirmed (D-020: median
 *    F0 cannot reliably identify the speaker, so it is kept only as
 *    measurement data in the manifest, never as a label);
 * 3. its glyph mask has enough cells, and 3 seeded levels (offline
 *    generator, unchanged core rules) all validate via validateLevel
 *    (structure + mask + solution replay) with >= 30 arrows each.
 *
 * Outputs (all derived from verified results, never hand-written):
 * - data/masks/<wordId>.json, public/levels/<wordId>.json,
 *   public/glyphs/<wordId>.png, public/audio/words/<wordId>.mp3
 * - public/audio/manifest.json (v2, extended: sha256 per asset; the 10
 *   historical MVP assets keep their ids/src/voice verbatim)
 * - data/words/playable.json (the machine-auditable playable manifest)
 * - docs/m5b-report.md (per-level funnels + exclusion reasons)
 *
 * Resumable: per-word results are checkpointed to m5b-state.local.json;
 * re-running skips finished words and continues. Audio downloads are
 * cached under ~/workspace/audio-cache (outside the repo).
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { generateLevel } from "../src/core/generator";
import type { Level } from "../src/core/types";
import { validateLevel } from "../src/core/validate";
import { buildMask, GLYPH_CONFIG, renderWordCanvas } from "./glyph";

const OPEN = "\u3010";
const CLOSE = "\u3011";
const UPSTREAM = "tofugu/japanese-vocabulary-pronunciation-audio";
const PINNED_COMMIT = "9725e0e7d628ab616e8b14e126d3daa33eba8d36";
const OPENJLPT_COMMIT = "0d1d3410bec90bd4098a7c72de820543cb4f707c";
const LICENSE = "CC-BY-SA-4.0";
const TARGET_PER_LEVEL = Number(process.env.PLAYABLE_TARGET ?? 105);
/**
 * TTS fill mode (PLAYABLE_TTS=1, owner decision 2026-12-06): a word
 * that fails ONLY the audio gate (no recording in the library, or the
 * recording is unusable) still runs the mask/level gates; passing
 * words become playable with audioSource "tts" — at runtime the
 * device's speech synthesis speaks the stored kana reading. Words
 * already checkpointed as playable (recording) are never reprocessed;
 * words checkpointed with an audio-gate failure are retried.
 */
const TTS_MODE = process.env.PLAYABLE_TTS === "1";
const AUDIO_REASONS: FailReason[] = [
  "no_audio_match",
  "audio_download_failed",
  "audio_decode_failed",
  "audio_invalid",
];
const SEEDS = [1, 2, 3];
const MIN_ARROWS = 30;
const MAX_AUDIO_BYTES = 500 * 1024;
const MIN_DURATION_SEC = 0.2;
const MAX_DURATION_SEC = 5;
const CACHE_DIR = join(homedir(), "workspace/audio-cache");
const STATE_PATH = "m5b-state.local.json";
const TREE_CACHE = "data/raw/tofugu-tree.json";

const LEVELS = ["N1", "N2", "N3", "N4", "N5"] as const;
type LevelName = (typeof LEVELS)[number];
type Voice = "male" | "female" | "unknown";
type FailReason =
  | "no_audio_match"
  | "audio_download_failed"
  | "audio_decode_failed"
  | "audio_invalid"
  | "mask_too_small"
  | "arrows_insufficient"
  | "validation_failed";

interface CatalogWord {
  id: string;
  level: string;
  text: string;
  reading: string;
  meaning_en: string;
}

interface WordResult {
  wordId: string;
  level: string;
  status: "playable" | "failed";
  reason?: FailReason;
  /** True when the word is playable via TTS (no recording exists). */
  tts?: boolean;
  audioAssetId?: string;
  voice?: Voice;
  seeds?: { seed: number; arrows: number }[];
  params?: "default" | "compact";
}

interface ManifestEntry {
  src: string;
  voice: Voice;
  source: "tofugu";
  license: string;
  upstreamFile: string;
  f0Hz?: number;
  durationSec: number;
  bytes: number;
  sha256: string;
}

const DEFAULT_PARAMS = {
  targetArrows: 100,
  minLen: 3,
  maxLen: 10,
  maxAttempts: 60000,
};
const COMPACT_PARAMS = {
  targetArrows: 100,
  minLen: 2,
  maxLen: 5,
  turnProbability: 0.5,
  maxAttempts: 120000,
};

function sha256(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

function probeDurationSec(path: string): number {
  const out = execFileSync(
    "ffprobe",
    ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
    { encoding: "utf8" },
  );
  return Number.parseFloat(out.trim());
}

function decodesFully(path: string): boolean {
  try {
    // -xerror: any decode error fails the file (brain review) — a
    // recoverable error must not count as a fully-decoded recording.
    execFileSync(
      "ffmpeg",
      ["-v", "error", "-xerror", "-i", path, "-f", "null", "-"],
      { maxBuffer: 1 << 24 },
    );
    return true;
  } catch {
    return false;
  }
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

/**
 * Voice labelling policy (brain review, D-020): a single recording's
 * fundamental frequency cannot reliably identify the speaker, so F0 is
 * recorded as measurement data only and NEVER used to label a voice.
 * Only the historically confirmed MVP assets keep their male label;
 * every other asset is "unknown".
 */

async function loadUpstreamIndex(): Promise<Map<string, string>> {
  let paths: string[];
  if (existsSync(TREE_CACHE)) {
    paths = JSON.parse(readFileSync(TREE_CACHE, "utf8")) as string[];
  } else {
    const res = await fetch(
      `https://api.github.com/repos/${UPSTREAM}/git/trees/${PINNED_COMMIT}?recursive=1`,
    );
    if (!res.ok) throw new Error(`tree fetch failed: ${res.status}`);
    const tree = (await res.json()) as {
      tree: Array<{ path: string; type: string }>;
    };
    paths = tree.tree.filter((e) => e.type === "blob").map((e) => e.path);
    writeFileSync(TREE_CACHE, `${JSON.stringify(paths, null, 1)}\n`);
  }
  const byKey = new Map<string, string>();
  for (const path of paths) {
    const m = /^lib\/mp3\/(.+)\.mp3$/.exec(path);
    if (!m) continue;
    const name = m[1] as string;
    const open = name.indexOf(OPEN);
    const close = name.lastIndexOf(CLOSE);
    if (open < 0 || close < open) continue;
    byKey.set(`${name.slice(0, open)}\t${name.slice(open + 1, close)}`, path);
  }
  return byKey;
}

async function downloadCached(upstreamFile: string): Promise<string> {
  const key = createHash("sha1").update(upstreamFile).digest("hex");
  const local = join(CACHE_DIR, `${key}.mp3`);
  if (existsSync(local)) return local;
  mkdirSync(CACHE_DIR, { recursive: true });
  const url = `https://raw.githubusercontent.com/${UPSTREAM}/${PINNED_COMMIT}/${encodeURI(upstreamFile)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  writeFileSync(local, Buffer.from(await res.arrayBuffer()));
  return local;
}

async function main(): Promise<void> {
  const byKey = await loadUpstreamIndex();
  console.log(`upstream mp3 files: ${byKey.size}`);

  const catalog = new Map<string, CatalogWord>();
  const catalogByLevel = new Map<LevelName, CatalogWord[]>();
  for (const level of LEVELS) {
    const words = JSON.parse(
      readFileSync(`data/words/${level.toLowerCase()}.json`, "utf8"),
    ) as CatalogWord[];
    catalogByLevel.set(level, words);
    for (const w of words) catalog.set(w.id, w);
  }
  const candidates = JSON.parse(
    readFileSync("data/words/candidates.json", "utf8"),
  ) as string[];

  // Existing manifest: the historical MVP assets are preserved verbatim.
  const manifest = JSON.parse(
    readFileSync("public/audio/manifest.json", "utf8"),
  ) as {
    version: number;
    assets: Record<string, ManifestEntry>;
    wordAudio: Record<string, string>;
  };
  const historicalWordAudio = { ...manifest.wordAudio };

  const state: Record<string, WordResult> = existsSync(STATE_PATH)
    ? (JSON.parse(readFileSync(STATE_PATH, "utf8")) as Record<
        string,
        WordResult
      >)
    : {};
  const saveState = (): void =>
    writeFileSync(STATE_PATH, `${JSON.stringify(state, null, 1)}\n`);
  // Checkpoint by PROCESSED count, not by state size: expansion runs
  // overwrite existing entries, so the size stays constant and a
  // size-based trigger would never fire mid-level.
  let processedSinceSave = 0;

  mkdirSync("data/masks", { recursive: true });
  mkdirSync("public/levels", { recursive: true });
  mkdirSync("public/glyphs", { recursive: true });
  mkdirSync("public/audio/words", { recursive: true });

  const processWord = async (word: CatalogWord): Promise<WordResult> => {
    const base: WordResult = {
      wordId: word.id,
      level: word.level,
      status: "failed",
    };

    // --- audio gate (in TTS mode a failure here does not end the word) ---
    interface AudioOk {
      audioAssetId: string;
      voice: Voice;
      buf: Buffer;
      durationSec: number;
      bytes: number;
      upstreamFile: string;
      f0Hz: number | null;
    }
    let audioReason: FailReason | null = null;
    let audio: AudioOk | null = null;
    const upstreamFile = byKey.get(`${word.text}\t${word.reading}`);
    if (upstreamFile === undefined) {
      audioReason = "no_audio_match";
    } else {
      let local: string | null = null;
      try {
        local = await downloadCached(upstreamFile);
      } catch {
        audioReason = "audio_download_failed";
      }
      if (local !== null) {
        const buf = readFileSync(local);
        const bytes = buf.length;
        if (bytes === 0 || bytes > MAX_AUDIO_BYTES) {
          audioReason = "audio_invalid";
        } else if (!decodesFully(local)) {
          audioReason = "audio_decode_failed";
        } else {
          let durationSec = Number.NaN;
          try {
            durationSec = probeDurationSec(local);
          } catch {
            audioReason = "audio_decode_failed";
          }
          if (audioReason === null) {
            if (
              !Number.isFinite(durationSec) ||
              durationSec < MIN_DURATION_SEC ||
              durationSec > MAX_DURATION_SEC
            ) {
              audioReason = "audio_invalid";
            } else {
              const historicalAsset = historicalWordAudio[word.id];
              let voice: Voice;
              let f0Hz: number | null = null;
              let audioAssetId: string;
              if (historicalAsset !== undefined) {
                // Preserve the historical asset identity exactly.
                audioAssetId = historicalAsset;
                voice = manifest.assets[historicalAsset]?.voice ?? "male";
              } else {
                f0Hz = medianF0Hz(local);
                voice = "unknown";
                audioAssetId = `tofugu-${word.text}-${word.reading}-${voice}`;
              }
              audio = {
                audioAssetId,
                voice,
                buf,
                durationSec,
                bytes,
                upstreamFile,
                f0Hz,
              };
            }
          }
        }
      }
    }
    if (audioReason !== null && !TTS_MODE)
      return { ...base, reason: audioReason };

    // --- mask gate ---
    const mask = buildMask(word.text);
    const cells = mask.flat().filter(Boolean).length;
    if (cells < MIN_ARROWS) return { ...base, reason: "mask_too_small" };

    // --- level gate ---
    const buildWith = (params: typeof DEFAULT_PARAMS): Level[] =>
      SEEDS.map((seed) => {
        const level = generateLevel({ mask, seed, params });
        level.wordId = word.id;
        return level;
      });
    let paramsKind: "default" | "compact" = "default";
    let levels = buildWith(DEFAULT_PARAMS);
    const minArrows = (): number =>
      Math.min(...levels.map((l) => l.arrows.length));
    if (minArrows() < MIN_ARROWS) {
      paramsKind = "compact";
      levels = buildWith(COMPACT_PARAMS);
    }
    if (minArrows() < MIN_ARROWS) {
      return { ...base, reason: "arrows_insufficient" };
    }
    for (const level of levels) {
      const errors = validateLevel(level, mask);
      if (errors.length > 0) return { ...base, reason: "validation_failed" };
    }

    // --- all gates passed: write artifacts ---
    // Mask rows are stored as "0"/"1" strings and level files as
    // compact JSON: pretty-printed JSON would be tens of MB.
    writeFileSync(
      `data/masks/${word.id}.json`,
      `${JSON.stringify({
        wordId: word.id,
        cols: GLYPH_CONFIG.cols,
        rows: GLYPH_CONFIG.rows,
        cell: GLYPH_CONFIG.cell,
        mask: mask.map((row) => row.map((c) => (c ? "1" : "0")).join("")),
      })}\n`,
    );
    writeFileSync(
      `public/levels/${word.id}.json`,
      `${JSON.stringify(levels)}\n`,
    );
    const glyph = renderWordCanvas(word.text, 2, GLYPH_CONFIG.glyphColor);
    writeFileSync(`public/glyphs/${word.id}.png`, glyph.encodeSync("png"));
    if (audio !== null) {
      writeFileSync(`public/audio/words/${word.id}.mp3`, audio.buf);
      const existing = manifest.assets[audio.audioAssetId];
      manifest.assets[audio.audioAssetId] = {
        src: existing?.src ?? `words/${word.id}.mp3`,
        voice: audio.voice,
        source: "tofugu",
        license: LICENSE,
        upstreamFile: audio.upstreamFile,
        ...(audio.f0Hz !== null
          ? { f0Hz: Math.round(audio.f0Hz) }
          : existing?.f0Hz !== undefined
            ? { f0Hz: existing.f0Hz }
            : {}),
        durationSec: Math.round(audio.durationSec * 1000) / 1000,
        bytes: audio.bytes,
        sha256: sha256(audio.buf),
      };
      manifest.wordAudio[word.id] = audio.audioAssetId;
    }
    return {
      wordId: word.id,
      level: word.level,
      status: "playable",
      ...(audio !== null
        ? { audioAssetId: audio.audioAssetId, voice: audio.voice }
        : { tts: true }),
      seeds: levels.map((l, i) => ({
        seed: SEEDS[i] as number,
        arrows: l.arrows.length,
      })),
      params: paramsKind,
    };
  };

  for (const level of LEVELS) {
    const words = catalogByLevel.get(level) as CatalogWord[];
    // N5: the historical candidates go first so the MVP words are kept.
    const ordered =
      level === "N5"
        ? [
            ...candidates
              .map((id) => catalog.get(id))
              .filter((w): w is CatalogWord => w !== undefined),
            ...words.filter((w) => !candidates.includes(w.id)),
          ]
        : words;
    let playable = Object.values(state).filter(
      (r) => r.level === level && r.status === "playable",
    ).length;
    console.log(
      `\n== ${level}: ${words.length} words, target ${TARGET_PER_LEVEL}, already done ${playable}`,
    );
    for (const word of ordered) {
      if (playable >= TARGET_PER_LEVEL) break;
      const prior = state[word.id];
      if (prior !== undefined) {
        const retryable =
          TTS_MODE &&
          prior.status === "failed" &&
          prior.reason !== undefined &&
          AUDIO_REASONS.includes(prior.reason);
        if (!retryable) continue;
      }
      const result = await processWord(word);
      state[word.id] = result;
      if (result.status === "playable") {
        playable += 1;
        console.log(
          `  ✓ ${word.id} ${word.text} (${playable}/${TARGET_PER_LEVEL}) voice=${result.voice} arrows=${result.seeds?.map((s) => s.arrows).join("/")}`,
        );
      }
      processedSinceSave += 1;
      if (processedSinceSave >= 20) {
        processedSinceSave = 0;
        saveState();
      }
    }
    saveState();
    console.log(`== ${level}: playable ${playable}`);
  }

  // --- manifest self-repair ---
  // The manifest is accumulated in memory and written only here, so
  // a run that was interrupted before this point (and whose words
  // were checkpointed by an earlier partial run) can leave playable
  // recording words without a manifest entry. Rebuild any missing
  // entry from the cached upstream file before writing, using the
  // same construction as processWord.
  {
    let repaired = 0;
    for (const r of Object.values(state)) {
      if (r.status !== "playable" || r.tts) continue;
      if (
        manifest.wordAudio[r.wordId] !== undefined &&
        manifest.assets[manifest.wordAudio[r.wordId] as string] !== undefined
      ) {
        continue;
      }
      const word = catalog.get(r.wordId) as CatalogWord;
      const upstreamFile = byKey.get(`${word.text}\t${word.reading}`);
      if (upstreamFile === undefined) continue;
      const local = await downloadCached(upstreamFile);
      const buf = readFileSync(local);
      const historicalAsset = historicalWordAudio[word.id];
      let voice: Voice;
      let f0Hz: number | null = null;
      let audioAssetId: string;
      if (historicalAsset !== undefined) {
        audioAssetId = historicalAsset;
        voice = manifest.assets[historicalAsset]?.voice ?? "male";
      } else {
        f0Hz = medianF0Hz(local);
        voice = "unknown";
        audioAssetId = `tofugu-${word.text}-${word.reading}-${voice}`;
      }
      const existing = manifest.assets[audioAssetId];
      manifest.assets[audioAssetId] = {
        src: existing?.src ?? `words/${word.id}.mp3`,
        voice,
        source: "tofugu",
        license: LICENSE,
        upstreamFile,
        ...(f0Hz !== null
          ? { f0Hz: Math.round(f0Hz) }
          : existing?.f0Hz !== undefined
            ? { f0Hz: existing.f0Hz }
            : {}),
        durationSec: Math.round(probeDurationSec(local) * 1000) / 1000,
        bytes: buf.length,
        sha256: sha256(buf),
      };
      manifest.wordAudio[word.id] = audioAssetId;
      if (!existsSync(`public/audio/words/${word.id}.mp3`)) {
        writeFileSync(`public/audio/words/${word.id}.mp3`, buf);
      }
      repaired += 1;
    }
    if (repaired > 0)
      console.log(`manifest repair: rebuilt ${repaired} entries`);
  }

  writeFileSync(
    "public/audio/manifest.json",
    `${JSON.stringify(manifest, null, 2)}\n`,
  );

  // --- playable manifest + report, recomputed from the results ---
  const playableWords = Object.values(state)
    .filter((r) => r.status === "playable")
    .sort((a, b) =>
      a.level === b.level
        ? a.wordId.localeCompare(b.wordId)
        : a.level.localeCompare(b.level),
    );
  const counts: Record<string, number> = {};
  for (const level of LEVELS) {
    counts[level] = playableWords.filter((r) => r.level === level).length;
  }
  const playableJson = {
    version: 1,
    generatedBy: "scripts/build-playable.ts",
    catalogCommit: OPENJLPT_COMMIT,
    audioCommit: PINNED_COMMIT,
    catalogCounts: Object.fromEntries(
      LEVELS.map((l) => [l, (catalogByLevel.get(l) as CatalogWord[]).length]),
    ),
    counts,
    total: playableWords.length,
    words: playableWords.map((r) => {
      const word = catalog.get(r.wordId) as CatalogWord;
      return {
        wordId: r.wordId,
        level: r.level,
        text: word.text,
        reading: word.reading,
        meaningEn: word.meaning_en,
        audioAssetId: r.audioAssetId ?? null,
        audioSource: r.tts ? "tts" : "recording",
        voice: r.voice ?? null,
        mask: `data/masks/${r.wordId}.json`,
        levelsFile: `levels/${r.wordId}.json`,
        seeds: r.seeds,
        params: r.params,
        verified: { audio: r.tts ? "tts" : true, levels: true },
      };
    }),
  };
  writeFileSync(
    "data/words/playable.json",
    `${JSON.stringify(playableJson, null, 2)}\n`,
  );
  // Compact runtime index (the only playable data the app bundles):
  // [wordId, level, text, reading, meaningEn, audioAssetId] per word.
  const indexJson = {
    catalogCounts: playableJson.catalogCounts,
    counts: playableJson.counts,
    words: playableJson.words.map((w) => [
      w.wordId,
      w.level,
      w.text,
      w.reading,
      w.meaningEn,
      w.audioAssetId,
    ]),
  };
  writeFileSync(
    "data/words/playable-index.json",
    `${JSON.stringify(indexJson)}\n`,
  );

  // Per-level funnel for the report.
  const lines: string[] = [
    "# M5b 报告 — 五级可玩词构建结果",
    "",
    `生成：\`scripts/build-playable.ts\`。词表 OpenJLPT \`${OPENJLPT_COMMIT}\`；音频 tofugu/japanese-vocabulary-pronunciation-audio \`${PINNED_COMMIT}\`（CC BY-SA 4.0）。`,
    "可玩 = 词条有效 + 音频下载/解码/时长/大小合格 + mask 合格 + 3 个 seed 关卡全部 validateLevel（含 replay）且每关 ≥ 30 箭头。声线标注遵循 D-020：单条录音的基频不能可靠确认说话人身份，故除历史已确认的 10 个 MVP 男声外，其余一律标 unknown（基频只作为测量数据保存在 manifest，不作标注依据）。",
    "",
    "| 级别 | 词库 | MP3 候选 | 已处理 | 音频合格 | mask 合格 | 关卡合格 | 最终 playable |",
    "|---|---:|---:|---:|---:|---:|---:|---:|",
  ];
  for (const level of LEVELS) {
    const words = catalogByLevel.get(level) as CatalogWord[];
    const results = Object.values(state).filter((r) => r.level === level);
    const cand = words.filter((w) =>
      byKey.has(`${w.text}\t${w.reading}`),
    ).length;
    const audioOk = results.filter(
      (r) =>
        r.reason !== "no_audio_match" &&
        r.reason !== "audio_download_failed" &&
        r.reason !== "audio_decode_failed" &&
        r.reason !== "audio_invalid",
    ).length;
    const maskOk = results.filter(
      (r) =>
        r.status === "playable" ||
        r.reason === "arrows_insufficient" ||
        r.reason === "validation_failed",
    ).length;
    const levelOk = results.filter((r) => r.status === "playable").length;
    lines.push(
      `| ${level} | ${words.length} | ${cand} | ${results.length} | ${audioOk} | ${maskOk} | ${levelOk} | ${counts[level]} |`,
    );
  }
  const ttsTotal = playableWords.filter((r) => r.tts).length;
  lines.push(
    "",
    "## 音频来源",
    "",
    `- 真人录音（Tofugu/WaniKani，CC BY-SA 4.0）：${playableWords.length - ttsTotal} 词`,
    `- TTS 合成（无录音词，运行时由设备语音合成朗读存储的假名读音）：${ttsTotal} 词`,
    "",
    "## 排除原因（已处理词条内统计）",
    "",
  );
  const reasons: FailReason[] = [
    "no_audio_match",
    "audio_download_failed",
    "audio_decode_failed",
    "audio_invalid",
    "mask_too_small",
    "arrows_insufficient",
    "validation_failed",
  ];
  const reasonLabel: Record<FailReason, string> = {
    no_audio_match: "没有匹配音频",
    audio_download_failed: "音频下载失败",
    audio_decode_failed: "音频解码失败",
    audio_invalid: "音频信息不完整/不合理（大小或时长）",
    mask_too_small: "mask 太薄/太小（格子数 < 30）",
    arrows_insufficient: "箭头数量不足（默认+compact 均 < 30）",
    validation_failed: "solver/replay 验证失败",
  };
  for (const level of LEVELS) {
    const results = Object.values(state).filter((r) => r.level === level);
    lines.push(`### ${level}`, "");
    for (const reason of reasons) {
      const n = results.filter((r) => r.reason === reason).length;
      if (n > 0) lines.push(`- ${reasonLabel[reason]}：${n}`);
    }
    lines.push("");
  }
  lines.push(
    "注：处理顺序为词表顺序（N5 先处理历史候选词），达到每级目标后停止；「已处理」之外的词条未逐个判定，不计入排除统计。最终清单见 `data/words/playable.json`（可从该文件自动重算五级数量）。",
    "",
  );
  writeFileSync("docs/m5b-report.md", lines.join("\n"));
  console.log(`\nplayable total: ${playableWords.length}`, counts);
}

await main();
