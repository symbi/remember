/**
 * Generate the glyph background PNGs (public/glyphs/<wordId>.png) for
 * every playable word from data/words/playable.json, using the bundled
 * Noto Sans JP font. The PNGs are build artifacts (binary files are not
 * carried through the project's git workflow), so this runs in the
 * prebuild hook alongside the audio download; output is deterministic
 * for a pinned font + library version. Existing files whose bytes
 * already match are left untouched.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { GLYPH_CONFIG, renderWordCanvas } from "./glyph";

interface PlayableFile {
  words: Array<{ wordId: string; text: string }>;
}

const playable = JSON.parse(
  readFileSync("data/words/playable.json", "utf8"),
) as PlayableFile;
mkdirSync("public/glyphs", { recursive: true });
let written = 0;
for (const word of playable.words) {
  const png = renderWordCanvas(
    word.text,
    2,
    GLYPH_CONFIG.glyphColor,
  ).encodeSync("png");
  const dest = `public/glyphs/${word.wordId}.png`;
  if (existsSync(dest) && readFileSync(dest).equals(png)) continue;
  writeFileSync(dest, png);
  written += 1;
}
console.log(
  `glyphs ready: ${playable.words.length} playable words, ${written} (re)written`,
);
