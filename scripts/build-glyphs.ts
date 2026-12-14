/**
 * Generate the glyph background PNGs (public/glyphs/<wordId>.png) for
 * every playable word from data/words/playable.json, using the bundled
 * Noto Sans JP font. The PNGs are build artifacts (binary files are not
 * carried through the project's git workflow), so this runs in the
 * prebuild hook alongside the audio download; output is deterministic
 * for a pinned font + library version.
 *
 * Memory: rendering reuses a single canvas (see createGlyphRenderer).
 * A fresh canvas per word leaks ~1.2 MB of native RSS per word, which
 * OOM-killed the Cloudflare build at 6,411 words with no error output.
 * Progress + memory usage are logged every 100 words so a killed or
 * failing run always shows where it stopped and how much memory it held.
 *
 * Cache: a signature over the playable catalog, the font file, the
 * render config and the generator version is stored in
 * .cache/glyphs-signature.json after a complete generation. A later
 * run skips rendering only when the signature still matches AND every
 * expected PNG exists; anything else regenerates (existing files whose
 * bytes already match are left untouched, stale PNGs are removed).
 */
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createGlyphRenderer, GLYPH_CONFIG } from "./glyph";

/** Bump when the rendering code changes in a way config cannot capture. */
const GENERATOR_VERSION = 2;
const GLYPH_SCALE = 2;
const SIGNATURE_PATH = ".cache/glyphs-signature.json";
const PROGRESS_EVERY = 100;

interface PlayableFile {
  words: Array<{ wordId: string; text: string }>;
}

interface SignatureFile {
  signature: string;
  wordCount: number;
  generatorVersion: number;
}

const sha256 = (data: Buffer | string): string =>
  createHash("sha256").update(data).digest("hex");

const mb = (bytes: number): string => (bytes / 1048576).toFixed(1);

function computeSignature(playableBytes: Buffer): string {
  const renderConfig = {
    cols: GLYPH_CONFIG.cols,
    rows: GLYPH_CONFIG.rows,
    cell: GLYPH_CONFIG.cell,
    weight: GLYPH_CONFIG.weight,
    fontFamily: GLYPH_CONFIG.fontFamily,
    glyphColor: GLYPH_CONFIG.glyphColor,
    fontSizes: GLYPH_CONFIG.fontSizes,
    scale: GLYPH_SCALE,
  };
  return sha256(
    [
      `generator:${GENERATOR_VERSION}`,
      `playable:${sha256(playableBytes)}`,
      `font:${sha256(readFileSync(GLYPH_CONFIG.fontPath))}`,
      `config:${sha256(JSON.stringify(renderConfig))}`,
    ].join("\n"),
  );
}

function readSignature(): SignatureFile | null {
  try {
    return JSON.parse(readFileSync(SIGNATURE_PATH, "utf8")) as SignatureFile;
  } catch {
    return null;
  }
}

const startedAt = Date.now();
const playableBytes = readFileSync("data/words/playable.json");
const playable = JSON.parse(playableBytes.toString("utf8")) as PlayableFile;
const words = playable.words;
mkdirSync("public/glyphs", { recursive: true });

const signature = computeSignature(playableBytes);
const cached = readSignature();
const missing = words.filter(
  (word) => !existsSync(`public/glyphs/${word.wordId}.png`),
);
const expected = new Set(words.map((word) => `${word.wordId}.png`));
const stale = readdirSync("public/glyphs").filter(
  (file) => file.endsWith(".png") && !expected.has(file),
);
if (
  cached?.signature === signature &&
  missing.length === 0 &&
  stale.length === 0
) {
  console.log(
    `glyphs ready: ${words.length} playable words, 0 (re)written ` +
      `(cache hit, signature ${signature.slice(0, 12)})`,
  );
  process.exit(0);
}
// Signature match proves existing files are current, so only the
// missing ones need rendering; anything else regenerates everything
// (byte-compare keeps untouched files untouched).
const signatureMatches = cached?.signature === signature;
const toRender = signatureMatches ? missing : words;
console.log(
  `glyphs: generating ${toRender.length} of ${words.length} words ` +
    `(cache ${cached ? (signatureMatches ? "signature match" : "signature mismatch") : "absent"}, ` +
    `${missing.length} missing)`,
);

const renderer = createGlyphRenderer(GLYPH_SCALE, GLYPH_CONFIG.glyphColor);
let written = 0;
let batchStartedAt = Date.now();
toRender.forEach((word, index) => {
  try {
    const png = renderer.renderPng(word.text);
    const dest = `public/glyphs/${word.wordId}.png`;
    if (!(existsSync(dest) && readFileSync(dest).equals(png))) {
      writeFileSync(dest, png);
      written += 1;
    }
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    console.error(
      `glyphs: FAILED at ${index + 1}/${toRender.length} ` +
        `wordId=${word.wordId} text=${word.text} ` +
        `error=${err.name}: ${err.message}`,
    );
    if (err.stack) console.error(err.stack);
    throw err;
  }
  if ((index + 1) % PROGRESS_EVERY === 0 || index + 1 === toRender.length) {
    const mem = process.memoryUsage();
    const now = Date.now();
    console.log(
      `glyphs: ${index + 1}/${toRender.length} ${word.wordId} ${word.text} ` +
        `written=${written} rss=${mb(mem.rss)}MB ` +
        `heapUsed=${mb(mem.heapUsed)}MB external=${mb(mem.external)}MB ` +
        `arrayBuffers=${mb(mem.arrayBuffers)}MB ` +
        `batch=${((now - batchStartedAt) / 1000).toFixed(1)}s ` +
        `elapsed=${((now - startedAt) / 1000).toFixed(1)}s`,
    );
    batchStartedAt = now;
  }
});

// Remove stale PNGs so glyphs from an older catalog never deploy.
let removed = 0;
for (const file of stale) {
  rmSync(`public/glyphs/${file}`);
  removed += 1;
}

// Verify completeness before recording the cache signature.
const stillMissing = words.filter(
  (word) => !existsSync(`public/glyphs/${word.wordId}.png`),
);
if (stillMissing.length > 0) {
  throw new Error(
    `glyphs: ${stillMissing.length} outputs missing after generation, ` +
      `first: ${stillMissing[0]?.wordId}`,
  );
}
mkdirSync(".cache", { recursive: true });
writeFileSync(
  SIGNATURE_PATH,
  JSON.stringify(
    {
      signature,
      wordCount: words.length,
      generatorVersion: GENERATOR_VERSION,
    } satisfies SignatureFile,
    null,
    2,
  ) + "\n",
);
console.log(
  `glyphs ready: ${words.length} playable words, ${written} (re)written` +
    (removed > 0 ? `, ${removed} stale removed` : "") +
    ` in ${((Date.now() - startedAt) / 1000).toFixed(1)}s`,
);
