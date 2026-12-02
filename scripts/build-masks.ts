/**
 * Build glyph masks, background PNGs and review previews for the
 * candidate words. Offline: reads data/words/*.json and the bundled font.
 * Outputs:
 * - data/masks/<id>.json          mask on the 40x36 board ("0"/"1" rows)
 * - public/glyphs/<id>.png        2x background art (720x648, #A98BE0)
 * - data/masks/preview/<id>.png   glyph + mask overlay for PR review
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createCanvas } from "@napi-rs/canvas";
import type { Word } from "../src/core/types";
import {
  boardHeight,
  boardWidth,
  buildMask,
  GLYPH_CONFIG,
  renderWordCanvas,
} from "./glyph";

const words = JSON.parse(readFileSync("data/words/n5.json", "utf8")) as Word[];
const candidateIds = JSON.parse(
  readFileSync("data/words/candidates.json", "utf8"),
) as string[];
const byId = new Map(words.map((w) => [w.id, w]));

mkdirSync("data/masks/preview", { recursive: true });
mkdirSync("public/glyphs", { recursive: true });

for (const id of candidateIds) {
  const word = byId.get(id);
  if (word === undefined) throw new Error(`candidate ${id} not in word list`);
  const mask = buildMask(word.text);
  writeFileSync(
    `data/masks/${id}.json`,
    `${JSON.stringify({
      wordId: id,
      cols: GLYPH_CONFIG.cols,
      rows: GLYPH_CONFIG.rows,
      cell: GLYPH_CONFIG.cell,
      mask: mask.map((row) => row.map((c) => (c ? "1" : "0")).join("")),
    })}\n`,
  );

  const glyph = renderWordCanvas(word.text, 2, GLYPH_CONFIG.glyphColor);
  writeFileSync(`public/glyphs/${id}.png`, glyph.encodeSync("png"));

  // Preview: paper background, the glyph, then mask cells tinted on top.
  const scale = 2;
  const preview = createCanvas(boardWidth(scale), boardHeight(scale));
  const ctx = preview.getContext("2d");
  ctx.fillStyle = "#F5ECDD";
  ctx.fillRect(0, 0, preview.width, preview.height);
  ctx.drawImage(glyph, 0, 0);
  ctx.fillStyle = "rgba(240, 138, 36, 0.38)";
  let cells = 0;
  mask.forEach((line, row) => {
    line.forEach((inside, col) => {
      if (!inside) return;
      cells++;
      ctx.fillRect(
        col * GLYPH_CONFIG.cell * scale,
        row * GLYPH_CONFIG.cell * scale,
        GLYPH_CONFIG.cell * scale,
        GLYPH_CONFIG.cell * scale,
      );
    });
  });
  ctx.strokeStyle = "rgba(90, 70, 50, 0.25)";
  ctx.lineWidth = 1;
  for (let col = 0; col <= GLYPH_CONFIG.cols; col++) {
    ctx.beginPath();
    ctx.moveTo(col * GLYPH_CONFIG.cell * scale, 0);
    ctx.lineTo(col * GLYPH_CONFIG.cell * scale, preview.height);
    ctx.stroke();
  }
  for (let row = 0; row <= GLYPH_CONFIG.rows; row++) {
    ctx.beginPath();
    ctx.moveTo(0, row * GLYPH_CONFIG.cell * scale);
    ctx.lineTo(preview.width, row * GLYPH_CONFIG.cell * scale);
    ctx.stroke();
  }
  writeFileSync(`data/masks/preview/${id}.png`, preview.encodeSync("png"));
  console.log(`${id} ${word.text}: mask cells ${cells}`);
}
