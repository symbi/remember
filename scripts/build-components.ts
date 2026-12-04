/**
 * Build per-word character-component data (component completion
 * feedback). Offline; run with `npx tsx scripts/build-components.ts`.
 *
 * For each target word it:
 *  - reads the pinned KanjiVG SVGs from data/components/raw/
 *    (KanjiVG r20250816, tag commit
 *    bd13ffbcc9d85cb86ae98bbbf001d9069220b901, CC BY-SA 3.0 — see
 *    LICENSES.md; the byte sizes below are the integrity check);
 *  - takes each character's TOP-LEVEL `kvg:element` groups as its
 *    components (strokes that sit directly under the character root
 *    form a "self" component) — grouping comes from KanjiVG's own
 *    structure, never from geometry guesses;
 *  - renders the word's real 40x36 mask with the project's glyph
 *    pipeline (scripts/glyph.ts) and maps each stroke onto the
 *    mask cells of its character's slot (characters are laid out in
 *    equal slots — see renderWordCanvas), claiming ink cells near
 *    the stroke's samples; ink cells no stroke claims are filled
 *    from the nearest claimed cell (BFS over ink), so the
 *    components exactly partition the character's ink;
 *  - writes data/components/<wordId>.json and an identical copy to
 *    public/components/<wordId>.json.
 *
 * Words not in TARGETS have no component file: the game falls back
 * to whole-word completion colouring for them.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { buildMask, GLYPH_CONFIG } from "./glyph";

/** wordId -> expected text (asserted against playable-index). */
const TARGETS: Array<{ wordId: string; text: string }> = [
  { wordId: "n5-0089", text: "英語" },
  { wordId: "n5-0413", text: "電話" },
  { wordId: "n5-0412", text: "電車" },
  { wordId: "n5-0159", text: "学校" },
  { wordId: "n5-0277", text: "時間" },
  { wordId: "n5-0142", text: "会社" },
  { wordId: "n5-0531", text: "病院" },
  { wordId: "n5-0559", text: "勉強" },
];

/** Pinned KanjiVG files (integrity: exact byte sizes). */
const PINNED: Record<string, number> = {
  "082f1": 3404,
  "08a9e": 4875,
  "096fb": 4166,
  "08a71": 4520,
  "05b66": 3225,
  "06821": 3692,
  "06642": 3788,
  "09593": 4098,
  "04f1a": 3043,
  "0793e": 3157,
  "075c5": 3860,
  "09662": 4125,
  "052c9": 4237,
  "05f37": 4307,
  "08eca": 3001,
};

type Pt = [number, number];

/* ---- SVG path sampling (adapted from the stroke prototype) ---- */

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

function samplePath(d: string): Pt[] {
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
        cmd = rel ? "l" : "L";
        prevCubicCtrl = prevQuadCtrl = null;
        continue;
      }
    }
    if (cmd === "") throw new Error(`path must start with a command: "${d}"`);
    const rel = cmd === cmd.toLowerCase();
    switch (cmd.toUpperCase()) {
      case "L":
        cur = pair(rel);
        pts.push([...cur] as Pt);
        prevCubicCtrl = prevQuadCtrl = null;
        break;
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
  return pts;
}

/* ---- KanjiVG group structure ---- */

interface KvgStroke {
  componentKey: string;
  points: Pt[];
}
interface KvgChar {
  rootElement: string;
  /** componentKey -> display label, in first-appearance order */
  labels: Map<string, string>;
  strokes: KvgStroke[];
}

/**
 * Parse one KanjiVG SVG: walk the tag stream with a group stack.
 * The character root group is the first <g> inside StrokePaths;
 * a stroke's component is the root's direct child group that
 * contains it (or the root itself for ungrouped strokes).
 */
function parseKvg(svg: string): KvgChar {
  const tagRe = /<(\/?)(g|path)\b([^>]*)>/g;
  interface Frame {
    id: string;
    element: string | null;
    original: string | null;
  }
  const stack: Frame[] = [];
  let rootSeen = false;
  let rootDepth = -1;
  let rootElement = "";
  const labels = new Map<string, string>();
  const strokes: KvgStroke[] = [];
  let m: RegExpExecArray | null;
  const attr = (attrs: string, name: string): string | null => {
    // Anchor at a word start so e.g. `d=` does not match inside `id=`.
    const mm = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attrs);
    return mm === null ? null : (mm[1] as string);
  };
  while ((m = tagRe.exec(svg)) !== null) {
    const closing = m[1] === "/";
    const tag = m[2] as string;
    const attrs = m[3] as string;
    if (tag === "g") {
      if (closing) {
        stack.pop();
        continue;
      }
      const id = attr(attrs, "id") ?? "";
      if (
        !rootSeen &&
        stack.length > 0 &&
        (stack[stack.length - 1] as Frame).id.includes("StrokePaths")
      ) {
        rootSeen = true;
        rootDepth = stack.length;
        rootElement = attr(attrs, "kvg:element") ?? "";
      }
      stack.push({
        id,
        element: attr(attrs, "kvg:element"),
        original: attr(attrs, "kvg:original"),
      });
      continue;
    }
    // <path .../> (self-closing) inside the root group
    if (closing || !rootSeen) continue;
    const d = attr(attrs, "d");
    if (d === null) continue;
    // Ancestor chain below the root: stack[rootDepth] is the root.
    const below = stack.slice(rootDepth + 1);
    let key: string;
    let label: string;
    if (below.length === 0) {
      key = "__self__";
      label = rootElement;
    } else {
      const top = below[0] as Frame;
      key = top.id;
      label = top.element ?? top.original ?? rootElement;
    }
    if (!labels.has(key)) labels.set(key, label);
    strokes.push({ componentKey: key, points: samplePath(d) });
  }
  if (!rootSeen || strokes.length === 0) {
    throw new Error("KanjiVG parse failed: no root group or no strokes");
  }
  return { rootElement, labels, strokes };
}

/* ---- mapping strokes onto mask cells ---- */

const { cols, rows, cell } = GLYPH_CONFIG;
const flat = (x: number, y: number): number => y * cols + x;

interface WordComponentOut {
  char: string;
  label: string;
  cells: number[];
}

interface WordStrokeOut {
  char: string;
  cells: number[];
}

function buildWordComponents(text: string): {
  components: WordComponentOut[];
  strokes: WordStrokeOut[];
} {
  const mask = buildMask(text);
  const chars = [...text];
  const boardW = cols * cell;
  const out: WordComponentOut[] = [];
  const strokesOut: WordStrokeOut[] = [];

  chars.forEach((ch, charIndex) => {
    const code = (ch.codePointAt(0) ?? 0).toString(16).padStart(5, "0");
    const svg = readFileSync(`data/components/raw/${code}.svg`, "utf8");
    const expected = PINNED[code];
    const actual = Buffer.byteLength(svg, "utf8");
    if (expected === undefined || actual !== expected) {
      throw new Error(
        `${code}.svg: pinned size ${expected ?? "?"} != actual ${actual}`,
      );
    }
    const kvg = parseKvg(svg);

    // This character's ink: mask cells whose centre lies in its slot.
    const slot0 = (charIndex * boardW) / chars.length;
    const slot1 = ((charIndex + 1) * boardW) / chars.length;
    const ink = new Set<number>();
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const cx = x * cell + cell / 2;
        if (mask[y]?.[x] && cx >= slot0 && cx < slot1) ink.add(flat(x, y));
      }
    }
    if (ink.size === 0) throw new Error(`${ch}: no ink in its slot`);

    // Transform: stroke-point union bbox -> ink bbox (board px).
    let kx0 = Infinity,
      ky0 = Infinity,
      kx1 = -Infinity,
      ky1 = -Infinity;
    for (const s of kvg.strokes) {
      for (const [px, py] of s.points) {
        kx0 = Math.min(kx0, px);
        ky0 = Math.min(ky0, py);
        kx1 = Math.max(kx1, px);
        ky1 = Math.max(ky1, py);
      }
    }
    let ix0 = Infinity,
      iy0 = Infinity,
      ix1 = -Infinity,
      iy1 = -Infinity;
    for (const f of ink) {
      const x = f % cols,
        y = Math.floor(f / cols);
      ix0 = Math.min(ix0, x * cell);
      iy0 = Math.min(iy0, y * cell);
      ix1 = Math.max(ix1, (x + 1) * cell);
      iy1 = Math.max(iy1, (y + 1) * cell);
    }
    const toCell = (p: Pt): [number, number] => {
      const bx = ix0 + ((p[0] - kx0) / (kx1 - kx0)) * (ix1 - ix0);
      const by = iy0 + ((p[1] - ky0) / (ky1 - ky0)) * (iy1 - iy0);
      return [Math.floor(bx / cell), Math.floor(by / cell)];
    };

    // Claim ink cells near each stroke's samples, in stroke order
    // (component partition; the stroke partition is computed
    // separately below).
    const owner = new Map<number, string>();
    for (const s of kvg.strokes) {
      for (const p of s.points) {
        const [cx, cy] = toCell(p);
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const f = flat(cx + dx, cy + dy);
            if (ink.has(f) && !owner.has(f)) owner.set(f, s.componentKey);
          }
        }
      }
    }
    // Fill unclaimed ink from the nearest claimed cell (BFS, 8-way).
    const queue = [...owner.keys()];
    for (let qi = 0; qi < queue.length; qi++) {
      const f = queue[qi] as number;
      const comp = owner.get(f) as string;
      const x = f % cols,
        y = Math.floor(f / cols);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nf = flat(x + dx, y + dy);
          if (ink.has(nf) && !owner.has(nf)) {
            owner.set(nf, comp);
            queue.push(nf);
          }
        }
      }
    }
    if (owner.size !== ink.size) {
      throw new Error(
        `${ch}: partition incomplete (${owner.size}/${ink.size} cells)`,
      );
    }
    // STROKE partition: first-come claiming starves late strokes
    // whose cells earlier strokes already swept (e.g. the bottom
    // stroke of 口). Instead, every ink cell belongs to the stroke
    // whose CENTRELINE passes nearest (sample points in board px).
    const toBoard = (p: Pt): Pt => [
      ix0 + ((p[0] - kx0) / (kx1 - kx0)) * (ix1 - ix0),
      iy0 + ((p[1] - ky0) / (ky1 - ky0)) * (iy1 - iy0),
    ];
    const strokePts = kvg.strokes.map((s) => s.points.map(toBoard));
    const nearest = new Map<number, number>();
    for (const f of ink) {
      const cx = (f % cols) * cell + cell / 2;
      const cy = Math.floor(f / cols) * cell + cell / 2;
      let best = -1;
      let bestD = Infinity;
      strokePts.forEach((pts, si) => {
        for (const [px, py] of pts) {
          const d = (px - cx) ** 2 + (py - cy) ** 2;
          if (d < bestD) {
            bestD = d;
            best = si;
          }
        }
      });
      nearest.set(f, best);
    }
    const charStrokeCells: number[][] = kvg.strokes.map(() => []);
    for (const [f, si] of nearest) {
      (charStrokeCells[si] as number[]).push(f);
    }
    // A stroke can still end up with no cells when the coarse
    // grid cannot separate it from a neighbour (its ink is then
    // owned by the nearest stroke's unit, which is exactly the
    // area that will light up with that neighbour). Log it and
    // emit only the non-empty units.
    charStrokeCells.forEach((cells, si) => {
      if (cells.length === 0) {
        console.warn(
          `  ! ${ch}: stroke ${si + 1} inseparable on the grid; its ink joins the nearest stroke unit`,
        );
        return;
      }
      strokesOut.push({ char: ch, cells: cells.sort((a, b) => a - b) });
    });
    const byComp = new Map<string, number[]>();
    for (const [f, key] of owner) {
      const list = byComp.get(key) ?? [];
      list.push(f);
      byComp.set(key, list);
    }
    for (const [key, label] of kvg.labels) {
      const cells = (byComp.get(key) ?? []).sort((a, b) => a - b);
      if (cells.length === 0) {
        console.warn(
          `  ! ${ch}: component ${label} claimed no cells (dropped)`,
        );
        continue;
      }
      out.push({ char: ch, label, cells });
    }
    console.log(
      `  ${ch}: ${byComp.size} component(s): ${[...byComp.entries()]
        .map(([k, v]) => `${kvg.labels.get(k)}=${v.length}`)
        .join(", ")} (ink ${ink.size}); ${kvg.strokes.length} strokes`,
    );
  });
  return { components: out, strokes: strokesOut };
}

/* ---- main ---- */

const index = JSON.parse(
  readFileSync("data/words/playable-index.json", "utf8"),
) as { words: Array<[string, string, string, string, string, string]> };
const textById = new Map(index.words.map((w) => [w[0], w[2]]));

mkdirSync("data/components", { recursive: true });
mkdirSync("public/components", { recursive: true });

for (const { wordId, text } of TARGETS) {
  if (textById.get(wordId) !== text) {
    throw new Error(
      `${wordId}: playable-index text is ${textById.get(wordId)}, expected ${text}`,
    );
  }
  console.log(`${wordId} ${text}:`);
  const { components, strokes } = buildWordComponents(text);
  const payload = {
    wordId,
    text,
    source:
      "KanjiVG r20250816 (CC BY-SA 3.0); components are the top-level kvg:element groups of each character; strokes are the individual KanjiVG stroke paths in order",
    components,
    strokes,
  };
  const json = `${JSON.stringify(payload)}\n`;
  writeFileSync(`data/components/${wordId}.json`, json);
  writeFileSync(`public/components/${wordId}.json`, json);
  console.log(
    `  -> ${components.length} components, ${strokes.length} strokes, ${components.reduce((n, c) => n + c.cells.length, 0)} cells total`,
  );
}
console.log("done");
