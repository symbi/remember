/**
 * Build per-level board preview sheets (SVG, text-only so they can be
 * committed and reviewed in the PR): for representative playable words,
 * draw the glyph mask cells and the seed-1 level's arrows over them.
 * Output: docs/m5b-previews/<level>.svg
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { Level } from "../src/core/types";

interface PlayableEntry {
  wordId: string;
  level: string;
  text: string;
  reading: string;
  mask: string;
  levelsFile: string;
  params: "default" | "compact";
}

const playable = JSON.parse(
  readFileSync("data/words/playable.json", "utf8"),
) as { words: PlayableEntry[] };

const CELL = 9;
const COLS = 40;
const ROWS = 36;
const W = COLS * CELL;
const H = ROWS * CELL;

function pickRepresentatives(entries: PlayableEntry[]): PlayableEntry[] {
  const picks: PlayableEntry[] = [];
  const add = (entry: PlayableEntry | undefined): void => {
    if (entry !== undefined && !picks.includes(entry)) picks.push(entry);
  };
  add(entries.find((e) => e.params === "compact"));
  add(
    entries.find((e) => {
      const chars = [...e.text];
      return chars.length >= 2 && chars.every((c) => c >= "ぁ" && c <= "ヶ");
    }),
  );
  add(entries.find((e) => [...e.text].length === 1));
  add(entries.find((e) => [...e.text].length >= 4));
  add(entries.find((e) => [...e.text].length === 3));
  for (const entry of entries) {
    if (picks.length >= 6) break;
    add(entry);
  }
  return picks.slice(0, 6);
}

function boardSvg(entry: PlayableEntry, ox: number, oy: number): string {
  const maskFileRaw = JSON.parse(readFileSync(entry.mask, "utf8")) as {
    mask: string[];
  };
  const maskFile = {
    mask: maskFileRaw.mask.map((row) => [...row].map((c) => c === "1")),
  };
  const levels = JSON.parse(
    readFileSync(`public/${entry.levelsFile}`, "utf8"),
  ) as Level[];
  const level = levels[0] as Level;
  const parts: string[] = [];
  parts.push(
    `<rect x="${ox}" y="${oy}" width="${W}" height="${H}" fill="#F5ECDD"/>`,
  );
  maskFile.mask.forEach((row, r) => {
    row.forEach((inside, c) => {
      if (inside) {
        parts.push(
          `<rect x="${ox + c * CELL}" y="${oy + r * CELL}" width="${CELL}" height="${CELL}" fill="#A98BE0" opacity="0.45"/>`,
        );
      }
    });
  });
  for (const arrow of level.arrows) {
    const pts = arrow.cells
      .map(([c, r]) => `${ox + (c + 0.5) * CELL},${oy + (r + 0.5) * CELL}`)
      .join(" ");
    parts.push(
      `<polyline points="${pts}" fill="none" stroke="#5A4632" stroke-width="1.6"/>`,
    );
    const [hc, hr] = arrow.cells[arrow.cells.length - 1] as [number, number];
    const [dx, dy] = arrow.dir as unknown as [number, number];
    const cx = ox + (hc + 0.5) * CELL;
    const cy = oy + (hr + 0.5) * CELL;
    const px = -dy;
    const py = dx;
    const tip: [number, number] = [cx + dx * 4.5, cy + dy * 4.5];
    const b1: [number, number] = [cx - dx * 2 + px * 3, cy - dy * 2 + py * 3];
    const b2: [number, number] = [cx - dx * 2 - px * 3, cy - dy * 2 - py * 3];
    parts.push(
      `<polygon points="${tip[0]},${tip[1]} ${b1[0]},${b1[1]} ${b2[0]},${b2[1]}" fill="#5A4632"/>`,
    );
    parts.push(
      `<circle cx="${ox + ((arrow.cells[0]?.[0] as number) + 0.5) * CELL}" cy="${oy + ((arrow.cells[0]?.[1] as number) + 0.5) * CELL}" r="1.8" fill="#F08A24"/>`,
    );
  }
  parts.push(
    `<text x="${ox}" y="${oy + H + 22}" font-family="sans-serif" font-size="15" fill="#333">${entry.text}（${entry.reading}）· ${entry.wordId} · ${level.arrows.length} arrows · ${entry.params}</text>`,
  );
  return parts.join("\n");
}

mkdirSync("docs/m5b-previews", { recursive: true });
for (const level of ["N1", "N2", "N3", "N4", "N5"]) {
  const entries = playable.words.filter((w) => w.level === level);
  const picks = pickRepresentatives(entries);
  const gap = 26;
  const labelH = 34;
  const sheetW = 2 * W + 3 * gap;
  const sheetH = 3 * (H + labelH) + 4 * gap + 30;
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${sheetW}" height="${sheetH}" viewBox="0 0 ${sheetW} ${sheetH}">`,
    `<rect width="${sheetW}" height="${sheetH}" fill="#FFFFFF"/>`,
    `<text x="${gap}" y="24" font-family="sans-serif" font-size="18" fill="#111">remember M5b preview — JLPT ${level} (mask cells + seed 1 arrows, ${entries.length} playable words)</text>`,
  ];
  picks.forEach((entry, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    parts.push(
      boardSvg(
        entry,
        gap + col * (W + gap),
        40 + gap + row * (H + labelH + gap),
      ),
    );
  });
  parts.push("</svg>");
  writeFileSync(
    `docs/m5b-previews/${level.toLowerCase()}.svg`,
    `${parts.join("\n")}\n`,
  );
  console.log(`${level}: ${picks.map((p) => p.text).join(", ")}`);
}
