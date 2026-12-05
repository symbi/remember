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
 * Targets: EVERY playable word (data/words/playable-index.json) —
 * the whole catalog gets stroke data; the test suite guards that
 * no playable word is missing a file. Raw SVG byte sizes are
 * pinned in data/components/raw-pins.json (integrity check).
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { buildMask, GLYPH_CONFIG } from "./glyph";

/** Pinned KanjiVG files (integrity: exact byte sizes). */
const PINNED: Record<string, number> = JSON.parse(
  readFileSync("data/components/raw-pins.json", "utf8"),
) as Record<string, number>;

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
  /** KanjiVG kvg:type of the path (e.g. ㇇, ㇁), "" when absent. */
  type: string;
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
      // Groups sharing one element are ONE component: KanjiVG
      // splits a frame radical like 囗 (固) into two groups
      // because its closing stroke is drawn last.
      key = top.element !== null ? `el:${top.element}` : top.id;
      label = top.element ?? top.original ?? rootElement;
    }
    if (!labels.has(key)) labels.set(key, label);
    strokes.push({
      componentKey: key,
      type: attr(attrs, "kvg:type") ?? "",
      points: samplePath(d),
    });
  }
  if (!rootSeen || strokes.length === 0) {
    throw new Error("KanjiVG parse failed: no root group or no strokes");
  }
  // MERGE rule (owner feedback on 陰気, 2026-12-05): KanjiVG
  // sometimes draws ONE connected stroke band as two consecutive
  // paths — the ear radical's 横折 continues into a 弯 at the
  // very same point (院/陰/階/険/隔/隠/降/響 s1->s2). A 弯 (㇁)
  // path is never the start of a stroke in the stroke taxonomy:
  // it is by definition the curved continuation of a fold. So
  // when a ㇁ path starts within 1.0 units (109-space) of the
  // previous path's end, in the same component, the two paths
  // are ONE stroke for colouring — the band lights as a whole,
  // never half-way. Endpoint neighbours that ARE separate
  // strokes stay separate: 永's 撇->捺 share a point too, but
  // both are primary strokes (verified by a full-catalog census:
  // the only <=1.0 continuation pairs are the ㇁ cases plus
  // 延 ㇇->㇇a and 泳 ㇒->㇏, both correctly unmerged).
  const merged: KvgStroke[] = [];
  for (const stroke of strokes) {
    const prev = merged[merged.length - 1];
    const first = stroke.points[0];
    const last = prev?.points[prev.points.length - 1];
    if (
      prev !== undefined &&
      stroke.type === "㇁" &&
      prev.componentKey === stroke.componentKey &&
      first !== undefined &&
      last !== undefined &&
      Math.hypot(first[0] - last[0], first[1] - last[1]) <= 1.0
    ) {
      prev.points = [...prev.points, ...stroke.points];
    } else {
      merged.push({ ...stroke, points: [...stroke.points] });
    }
  }
  return { rootElement, labels, strokes: merged };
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
  /**
   * The stroke's KanjiVG centreline samples, flattened
   * [x0, y0, x1, y1, ...] in board CELL units (floats). The
   * renderer seeds per-pixel ownership from these so a stroke's
   * colour follows its real band — corners and junctions split
   * along the centrelines, not along cell borders (owner report
   * on 器's 口, 2026-12-05: a completed 横折 must close the
   * frame's corner).
   */
  samples: number[];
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
    const toBoardEarly = (p: Pt): Pt => [
      ix0 + ((p[0] - kx0) / (kx1 - kx0)) * (ix1 - ix0),
      iy0 + ((p[1] - ky0) / (ky1 - ky0)) * (iy1 - iy0),
    ];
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
      // Ink islands no stroke sample came near and the BFS cannot
      // reach (separated by an empty cell) go to the component
      // whose samples are nearest — the partition must be exact.
      const compPts = new Map<string, Pt[]>();
      for (const s of kvg.strokes) {
        const list = compPts.get(s.componentKey) ?? [];
        list.push(...s.points.map(toBoardEarly));
        compPts.set(s.componentKey, list);
      }
      for (const f of ink) {
        if (owner.has(f)) continue;
        const cx = (f % cols) * cell + cell / 2;
        const cy = Math.floor(f / cols) * cell + cell / 2;
        let bestKey: string | null = null;
        let bestD = Infinity;
        for (const [key, pts] of compPts) {
          for (const [px, py] of pts) {
            const d = (px - cx) ** 2 + (py - cy) ** 2;
            if (d < bestD) {
              bestD = d;
              bestKey = key;
            }
          }
        }
        if (bestKey === null) throw new Error(`${ch}: no component samples`);
        owner.set(f, bestKey);
      }
    }
    if (owner.size !== ink.size) {
      throw new Error(
        `${ch}: partition incomplete (${owner.size}/${ink.size} cells)`,
      );
    }
    // Junction extension (owner report on 器's 口, 2026-12-05):
    // KanjiVG paths ABUT at junctions — a stroke's centreline
    // stops where the next stroke's band begins — but the font
    // glyph merges the junction into one mass, and the corner
    // square of a frame (口's bottom-right) must belong to the
    // stroke that ENDS there (the 横折), not to the bottom
    // stroke: when the 横折 completes, the frame has to close.
    // So each stroke's samples are extended past its endpoint,
    // straight along its terminal direction, while the corridor
    // stays inside the ink (at most ~4 cells): the extended
    // centreline claims the junction square for its own stroke
    // in both the cell partition below and the renderer's
    // per-pixel ownership.
    const extendSamples = (pts: Pt[]): Pt[] => {
      if (pts.length < 2) return pts;
      const end = pts[pts.length - 1] as Pt;
      let prev: Pt | null = null;
      for (let i = pts.length - 2; i >= 0; i--) {
        const p = pts[i] as Pt;
        if (Math.hypot(p[0] - end[0], p[1] - end[1]) > 0.5) {
          prev = p;
          break;
        }
      }
      if (prev === null) return pts;
      const len = Math.hypot(end[0] - prev[0], end[1] - prev[1]);
      let dir: Pt = [(end[0] - prev[0]) / len, (end[1] - prev[1]) / len];
      // CJK stroke ends are usually axis-aligned in the glyph
      // even when the KanjiVG path slants a little (a 口's right
      // side descends ~15° off vertical in the path but renders
      // straight): snap near-axis directions to the axis so the
      // extension runs down the band, not diagonally across the
      // junction.
      if (Math.abs(dir[0]) < 0.42) dir = [0, Math.sign(dir[1]) || 1];
      else if (Math.abs(dir[1]) < 0.42) dir = [Math.sign(dir[0]) || 1, 0];
      const out = [...pts];
      const step = cell * 0.25;
      const perp: Pt = [-dir[1], dir[0]];
      let misses = 0;
      let sinceAppend = 0;
      for (let t = 1; t <= 16; t++) {
        const px = end[0] + dir[0] * step * t;
        const py = end[1] + dir[1] * step * t;
        const cx = Math.floor(px / cell);
        const cy = Math.floor(py / cell);
        if (!ink.has(cy * cols + cx)) {
          misses++;
          if (misses >= 2) break;
          continue;
        }
        misses = 0;
        sinceAppend += step;
        if (sinceAppend >= cell * 0.5) {
          out.push([px, py]);
          // Fan across the band: the junction square spans the
          // whole band width, not just the centreline — seed
          // points sideways (contiguous ink only, up to a cell
          // each way) so the corner is claimed across its width
          // and the next stroke's band starts at a clean edge.
          for (const sgn of [1, -1]) {
            for (let k = 1; k <= 2; k++) {
              const qx = px + perp[0] * sgn * k * cell * 0.5;
              const qy = py + perp[1] * sgn * k * cell * 0.5;
              const qcx = Math.floor(qx / cell);
              const qcy = Math.floor(qy / cell);
              if (!ink.has(qcy * cols + qcx)) break;
              out.push([qx, qy]);
            }
          }
          sinceAppend = 0;
        }
      }
      return out;
    };

    // STROKE partition: first-come claiming starves late strokes
    // whose cells earlier strokes already swept (e.g. the bottom
    // stroke of 口). Instead, every ink cell belongs to the stroke
    // whose CENTRELINE passes nearest (sample points in board px).
    // Junction truncation: a stroke that starts or ends ON an
    // earlier stroke's band does not claim the junction mass —
    // those pixels belong to the stroke that was already there
    // (the bottom-right corner of a 口 belongs to the 横折 that
    // ends there, not to the bottom 横 whose centreline merely
    // terminates in the same square). So before extending, trim
    // each stroke's samples at any end that lies within ~0.9
    // cell of an earlier stroke's centreline (at most 45% of
    // the stroke from either end, always keeping >= 2 points).
    const distToSamples = (p: Pt, line: Pt[]): number => {
      let best = Infinity;
      for (const q of line) {
        const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
        if (d < best) best = d;
      }
      return best;
    };
    const placedLines: Pt[][] = [];
    const strokePts = kvg.strokes.map((s) => {
      let pts = s.points.map(toBoardEarly);
      const nearEarlier = (p: Pt): boolean =>
        placedLines.some((line) => distToSamples(p, line) < cell * 0.9);
      const maxCut = Math.floor(pts.length * 0.45);
      let cutStart = 0;
      while (
        cutStart < maxCut &&
        pts.length - cutStart > 2 &&
        nearEarlier(pts[cutStart] as Pt)
      ) {
        cutStart++;
      }
      let cutEnd = 0;
      while (
        cutEnd < maxCut &&
        pts.length - cutStart - cutEnd > 2 &&
        nearEarlier(pts[pts.length - 1 - cutEnd] as Pt)
      ) {
        cutEnd++;
      }
      pts = pts.slice(cutStart, pts.length - cutEnd);
      // A truncated end terminates AT a junction — extending it
      // would march straight back into the earlier stroke's
      // square and fight for it. Only free ends extend.
      const ext = cutEnd > 0 ? pts : extendSamples(pts);
      placedLines.push(ext);
      return ext;
    });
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
    // grid cannot separate it from a neighbour. It then steals
    // the ink cell nearest its own centreline from a unit that
    // can spare one (>1 cell), so EVERY stroke keeps an
    // independent region and its own completion state.
    charStrokeCells.forEach((cells, si) => {
      if (cells.length > 0) return;
      let bestF = -1;
      let bestD = Infinity;
      let donor = -1;
      for (const [f, oi] of nearest) {
        if ((charStrokeCells[oi] as number[]).length <= 1) continue;
        const cx = (f % cols) * cell + cell / 2;
        const cy = Math.floor(f / cols) * cell + cell / 2;
        for (const [px, py] of strokePts[si] as Pt[]) {
          const d = (px - cx) ** 2 + (py - cy) ** 2;
          if (d < bestD) {
            bestD = d;
            bestF = f;
            donor = oi;
          }
        }
      }
      if (bestF < 0 || donor < 0) {
        console.warn(
          `  ! ${ch}: stroke ${si + 1} could not claim any cell; left merged`,
        );
        return;
      }
      const donorCells = charStrokeCells[donor] as number[];
      donorCells.splice(donorCells.indexOf(bestF), 1);
      cells.push(bestF);
      nearest.set(bestF, si);
    });
    charStrokeCells.forEach((cells, si) => {
      if (cells.length === 0) return;
      const samples: number[] = [];
      for (const [px, py] of strokePts[si] as Pt[]) {
        samples.push(
          Math.round((px / cell) * 100) / 100,
          Math.round((py / cell) * 100) / 100,
        );
      }
      strokesOut.push({
        char: ch,
        cells: cells.sort((a, b) => a - b),
        samples,
      });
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
    void byComp;
  });
  return { components: out, strokes: strokesOut };
}

/* ---- main ---- */

const index = JSON.parse(
  readFileSync("data/words/playable-index.json", "utf8"),
) as { words: Array<[string, string, string, string, string, string]> };
const TARGETS = index.words.map((w) => ({ wordId: w[0], text: w[2] }));

mkdirSync("data/components", { recursive: true });
mkdirSync("public/components", { recursive: true });

let totalStrokes = 0;
let totalComponents = 0;
const failures: string[] = [];
for (const { wordId, text } of TARGETS) {
  try {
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
    totalStrokes += strokes.length;
    totalComponents += components.length;
  } catch (error) {
    failures.push(`${wordId} ${text}: ${(error as Error).message}`);
  }
}
console.log(
  `built ${TARGETS.length - failures.length}/${TARGETS.length} words: ${totalComponents} components, ${totalStrokes} strokes`,
);
if (failures.length > 0) {
  console.error(`FAILURES (${failures.length}):`);
  for (const f of failures) console.error(`  ${f}`);
  process.exit(1);
}
console.log("done");
