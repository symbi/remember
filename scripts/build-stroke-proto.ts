/**
 * Build the stroke-following prototype data (feature/stroke-following-arrows).
 *
 * Offline, one-off for the prototype's three sample characters. For each
 * character it:
 *  - reads the pinned KanjiVG SVG from data/strokes/raw/ (KanjiVG
 *    r20250816, tag commit bd13ffbcc9d85cb86ae98bbbf001d9069220b901,
 *    CC BY-SA 3.0 — see LICENSES.md), extracts the stroke paths in
 *    document order (s1..sN) and samples the Bezier curves into
 *    polylines in KanjiVG's 109x109 design space;
 *  - renders the character's 40x36 glyph mask with the project's real
 *    glyph pipeline (scripts/glyph.ts, Noto Sans JP), exactly like the
 *    production masks;
 *  - writes data/strokes/proto.json.
 *
 * The raw SVGs are committed so this script runs offline; re-fetch them
 * from the pinned tag if they are ever replaced, and keep the byte
 * sizes below in sync (they are the integrity check).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { buildMask } from "./glyph";

const PINNED_FILES: Array<{
  char: string;
  file: string;
  bytes: number;
}> = [
  { char: "永", file: "06c38.svg", bytes: 2822 },
  { char: "日", file: "065e5.svg", bytes: 2366 },
  { char: "山", file: "05c71.svg", bytes: 2259 },
];

/** KanjiVG design space is a 109x109 square. */
export const KVG_SIZE = 109;

type Pt = [number, number];

/** Tokenize an SVG path `d` attribute into commands and numbers. */
function tokenize(d: string): Array<string | number> {
  const tokens: Array<string | number> = [];
  const re = /([MLCSQTHVZmlcsqthvz])|(-?\d*\.?\d+(?:e[-+]?\d+)?)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d)) !== null) {
    if (m[1] !== undefined) tokens.push(m[1]);
    else if (m[2] !== undefined) tokens.push(Number(m[2]));
  }
  return tokens;
}

function cubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, out: Pt[]): void {
  const approxLen =
    Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) +
    Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) +
    Math.hypot(p3[0] - p2[0], p3[1] - p2[1]);
  const steps = Math.max(2, Math.ceil(approxLen / 1.2));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push([
      u * u * u * p0[0] +
        3 * u * u * t * p1[0] +
        3 * u * t * t * p2[0] +
        t * t * t * p3[0],
      u * u * u * p0[1] +
        3 * u * u * t * p1[1] +
        3 * u * t * t * p2[1] +
        t * t * t * p3[1],
    ]);
  }
}

function quad(p0: Pt, p1: Pt, p2: Pt, out: Pt[]): void {
  const approxLen =
    Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) +
    Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
  const steps = Math.max(2, Math.ceil(approxLen / 1.2));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push([
      u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
      u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
    ]);
  }
}

/** Sample one SVG path into a polyline (absolute coordinates). */
export function samplePath(d: string): Pt[] {
  const tokens = tokenize(d);
  const pts: Pt[] = [];
  let i = 0;
  let cmd = "";
  let cur: Pt = [0, 0];
  let start: Pt = [0, 0];
  let prevCubicCtrl: Pt | null = null;
  let prevQuadCtrl: Pt | null = null;

  const num = (): number => {
    const v = tokens[i++];
    if (typeof v !== "number") throw new Error(`expected number in "${d}"`);
    return v;
  };
  const pair = (rel: boolean): Pt => {
    const x = num();
    const y = num();
    return rel ? [cur[0] + x, cur[1] + y] : [x, y];
  };

  while (i < tokens.length) {
    const t = tokens[i];
    if (typeof t === "string") {
      cmd = t;
      i++;
      if (cmd === "Z" || cmd === "z") {
        cur = [...start] as Pt;
        pts.push([...cur] as Pt);
        prevCubicCtrl = prevQuadCtrl = null;
        continue;
      }
      if (cmd === "M" || cmd === "m") {
        const rel = cmd === "m";
        cur = pair(rel && pts.length > 0);
        start = [...cur] as Pt;
        pts.push([...cur] as Pt);
        // Subsequent coordinate pairs after M are implicit linetos.
        cmd = rel ? "l" : "L";
        prevCubicCtrl = prevQuadCtrl = null;
        continue;
      }
    }
    if (cmd === "") throw new Error(`path must start with a command: "${d}"`);
    const rel = cmd === cmd.toLowerCase();
    switch (cmd.toUpperCase()) {
      case "L": {
        cur = pair(rel);
        pts.push([...cur] as Pt);
        prevCubicCtrl = prevQuadCtrl = null;
        break;
      }
      case "H": {
        const x = num();
        cur = [rel ? cur[0] + x : x, cur[1]];
        pts.push([...cur] as Pt);
        prevCubicCtrl = prevQuadCtrl = null;
        break;
      }
      case "V": {
        const y = num();
        cur = [cur[0], rel ? cur[1] + y : y];
        pts.push([...cur] as Pt);
        prevCubicCtrl = prevQuadCtrl = null;
        break;
      }
      case "C": {
        const p1 = pair(rel);
        const p2 = pair(rel);
        const p3 = pair(rel);
        cubic(cur, p1, p2, p3, pts);
        prevCubicCtrl = p2;
        prevQuadCtrl = null;
        cur = p3;
        break;
      }
      case "S": {
        const p1: Pt =
          prevCubicCtrl === null
            ? [...cur]
            : [2 * cur[0] - prevCubicCtrl[0], 2 * cur[1] - prevCubicCtrl[1]];
        const p2 = pair(rel);
        const p3 = pair(rel);
        cubic(cur, p1, p2, p3, pts);
        prevCubicCtrl = p2;
        prevQuadCtrl = null;
        cur = p3;
        break;
      }
      case "Q": {
        const p1 = pair(rel);
        const p2 = pair(rel);
        quad(cur, p1, p2, pts);
        prevQuadCtrl = p1;
        prevCubicCtrl = null;
        cur = p2;
        break;
      }
      case "T": {
        const p1: Pt =
          prevQuadCtrl === null
            ? [...cur]
            : [2 * cur[0] - prevQuadCtrl[0], 2 * cur[1] - prevQuadCtrl[1]];
        const p2 = pair(rel);
        quad(cur, p1, p2, pts);
        prevQuadCtrl = p1;
        prevCubicCtrl = null;
        cur = p2;
        break;
      }
      default:
        throw new Error(`unsupported path command "${cmd}" in "${d}"`);
    }
  }
  return pts.map(([x, y]) => [
    Math.round(x * 100) / 100,
    Math.round(y * 100) / 100,
  ]);
}

/** Extract the stroke paths (document order = stroke order) from a KanjiVG SVG. */
export function extractStrokes(
  svg: string,
): Array<{ id: string; type: string; points: Pt[] }> {
  const strokes: Array<{ id: string; type: string; points: Pt[] }> = [];
  const re =
    /<path[^>]*\bid="kvg:[0-9a-f]+-s(\d+)"[^>]*\bkvg:type="([^"]*)"[^>]*\bd="([^"]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(svg)) !== null) {
    strokes.push({
      id: `s${m[1]}`,
      type: m[2] as string,
      points: samplePath(m[3] as string),
    });
  }
  strokes.sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
  return strokes;
}

interface ProtoChar {
  char: string;
  codepoint: string;
  svgFile: string;
  strokes: Array<{ id: string; type: string; points: Pt[] }>;
  /** 40x36 mask rows as "0"/"1" strings, from the real glyph pipeline. */
  mask: string[];
}

const chars: ProtoChar[] = [];
for (const { char, file, bytes } of PINNED_FILES) {
  const svg = readFileSync(`data/strokes/raw/${file}`, "utf8");
  const actualBytes = Buffer.byteLength(svg, "utf8");
  if (actualBytes !== bytes) {
    throw new Error(
      `${file}: expected ${bytes} bytes (pinned), got ${actualBytes} — refusing to build from an unverified file`,
    );
  }
  const strokes = extractStrokes(svg);
  if (strokes.length === 0) throw new Error(`${file}: no strokes extracted`);
  const mask = buildMask(char).map((row) =>
    row.map((c) => (c ? "1" : "0")).join(""),
  );
  chars.push({
    char,
    codepoint: `U+${(char.codePointAt(0) ?? 0).toString(16).toUpperCase()}`,
    svgFile: file,
    strokes,
    mask,
  });
  console.log(
    `${char}: ${strokes.length} strokes, mask cells ${mask.join("").split("1").length - 1}`,
  );
}

writeFileSync(
  "data/strokes/proto.json",
  `${JSON.stringify(
    {
      source: {
        project: "KanjiVG",
        release: "r20250816",
        tagCommit: "bd13ffbcc9d85cb86ae98bbbf001d9069220b901",
        license: "CC BY-SA 3.0",
        url: "https://kanjivg.tagaini.net/",
      },
      designSpace: KVG_SIZE,
      chars,
    },
    null,
    1,
  )}\n`,
);
console.log("wrote data/strokes/proto.json");
