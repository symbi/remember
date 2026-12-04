import protoData from "../../data/strokes/proto.json";
import { generateLevel } from "../core/generator";
import { createSession, clickArrow, type Session } from "../core/session";
import { strokeTransform, strokeVisualPath } from "../core/stroke";
import {
  assignStrokeDirections,
  type StrokeDirResult,
} from "../core/stroke-dirs";
import type { Arrow, Level } from "../core/types";
import { bodyPolyline, type FlyPath } from "../render/arrow-path";
import { THEME } from "../render/theme";
import { TapTracker } from "../app/tap-gesture";

/**
 * Stroke-direction demo (/?proto=dirs).
 *
 * The ORIGINAL game, unchanged — same generator, same small
 * independent arrows on the same dot board, same tap / blocked /
 * lives rules — with ONE difference in "Stroke directions" mode:
 * each arrow's direction comes from the local tangent of the real
 * KanjiVG stroke it sits on (8 directions), instead of the random
 * walk's last step. "Original" mode shows the untouched generator
 * output for the same character, so the two can be compared directly.
 *
 * Isolated from the game: no saves are read or written. Levels are
 * generated deterministically in-page from the committed prototype
 * data (data/strokes/proto.json) with fixed seeds.
 */

interface ProtoChar {
  char: string;
  codepoint: string;
  strokes: Array<{ id: string; type: string; points: Array<[number, number]> }>;
  mask: string[];
}

const CHARS = protoData.chars as unknown as ProtoChar[];
/** Fixed generator seeds per character (chosen for stroke coverage). */
const SEEDS: Record<string, number> = { 永: 7, 日: 42, 山: 42 };
const HIT_TOLERANCE_CSS_PX = 12;

function maskOf(c: ProtoChar): boolean[][] {
  return c.mask.map((row) => [...row].map((ch) => ch === "1"));
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

interface Anim {
  kind: "fly" | "shake";
  arrow: Arrow;
  startedAt: number;
  duration: number;
  dotsBefore: Array<readonly [number, number]>;
}

type Mode = "original" | "stroked";

interface CharBoards {
  original: Level;
  stroked: StrokeDirResult;
}

/** Fly path for any of the 8 directions (the shipped buildFlyPath
 * only extends along cardinal dirs). */
function buildFlyPath8(arrow: Arrow, grid: Level["grid"]): FlyPath {
  const cell = grid.cell;
  const points: Array<[number, number]> = arrow.cells.map((c) => [
    (c[0] + 0.5) * cell,
    (c[1] + 0.5) * cell,
  ]);
  const head = arrow.cells[arrow.cells.length - 1] as [number, number];
  const [dx, dy] = arrow.dir;
  const steps = grid.cols + grid.rows + arrow.cells.length;
  for (let k = 1; k <= steps; k++) {
    points.push([
      (head[0] + dx * k + 0.5) * cell,
      (head[1] + dy * k + 0.5) * cell,
    ]);
  }
  const cumulative: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1] as [number, number];
    const q = points[i] as [number, number];
    cumulative.push(
      (cumulative[i - 1] as number) + Math.hypot(q[0] - p[0], q[1] - p[1]),
    );
  }
  const bodyLength = (arrow.cells.length - 1) * cell;
  const total = cumulative[cumulative.length - 1] as number;
  return { points, cumulative, bodyLength, exitDistance: total - bodyLength };
}

export function startDirsDemo(app: HTMLElement): void {
  const style = document.createElement("style");
  style.textContent = `
    .dirs-wrap { max-width: 460px; margin: 0 auto; }
    .dirs-title { font-size: 22px; font-weight: 800; color: ${THEME.title}; margin: 6px 0 2px; }
    .dirs-sub { font-size: 13px; color: #806f5d; margin-bottom: 10px; line-height: 1.5; }
    .dirs-row { display: flex; gap: 8px; flex-wrap: wrap; margin: 8px 0; align-items: center; }
    .dirs-btn { border: 2px solid #d8c9ae; background: #fffaf0; border-radius: 999px;
      padding: 6px 14px; font: inherit; font-weight: 700; cursor: pointer; touch-action: manipulation; }
    .dirs-btn[aria-pressed="true"] { background: ${THEME.subtitle}; color: #fff; border-color: ${THEME.subtitle}; }
    .dirs-char { font-size: 20px; min-width: 52px; }
    .dirs-stats { font-size: 13px; color: #5d4c38; min-height: 20px; line-height: 1.5; }
    .dirs-status { font-size: 15px; font-weight: 700; min-height: 24px; color: ${THEME.subtitle}; }
    .dirs-canvas { display: block; border-radius: 8px; touch-action: pan-y pinch-zoom;
      background: transparent; margin: 6px auto; }
    .dirs-note { font-size: 12px; color: #96836c; line-height: 1.6; margin-top: 10px; }
  `;
  document.head.append(style);

  const wrap = el("div", "dirs-wrap");
  const back = el("a", "dirs-sub", "← Back to the game");
  back.setAttribute("href", "/");
  const title = el("div", "dirs-title", "Stroke-direction arrows — demo");
  const sub = el(
    "div",
    "dirs-sub",
    "The original game, untouched — same arrows, same board, same rules. In “Stroke directions” mode only the arrows' directions change: each arrow points along the real stroke it sits on （撇 ↙, 捺 ↘, a 横折 turns from → to ↓), using KanjiVG stroke tangents (CC BY-SA 3.0) quantized to 8 directions. Switch modes to compare; switching resets the board.",
  );
  const charRow = el("div", "dirs-row");
  const modeRow = el("div", "dirs-row");
  const stats = el("div", "dirs-stats");
  const canvas = el("canvas", "dirs-canvas");
  canvas.id = "board";
  const status = el("div", "dirs-status");
  const note = el(
    "div",
    "dirs-note",
    "Demo only: nothing here is saved. Both boards for a character share the exact same arrows and cells — only directions differ. Directions that would make the puzzle unsolvable or cross the arrow's own body keep the original direction (counted in the stats line).",
  );
  wrap.append(back, title, sub, charRow, modeRow, stats, canvas, status, note);
  app.replaceChildren(wrap);

  let charIndex = 0;
  let mode: Mode = "stroked";
  let boards: CharBoards | null = null;
  let session: Session | null = null;
  let anim: Anim | null = null;
  let flyPaths = new Map<number, FlyPath>();
  const tap = new TapTracker();

  const ctxOrNull = canvas.getContext("2d");
  if (ctxOrNull === null) throw new Error("Canvas 2D is not available");
  const ctx: CanvasRenderingContext2D = ctxOrNull;

  function currentChar(): ProtoChar {
    return CHARS[charIndex] as ProtoChar;
  }

  function buildBoards(c: ProtoChar): CharBoards {
    const mask = maskOf(c);
    const original = generateLevel({ mask, seed: SEEDS[c.char] ?? 7 });
    original.wordId = `dirs-demo-${c.codepoint.slice(2).toLowerCase()}`;
    const transform = strokeTransform(c.strokes, mask);
    if (transform === null)
      return {
        original,
        stroked: {
          level: original,
          stats: {
            total: original.arrows.length,
            changed: 0,
            diagonal: 0,
            alongStroke: 0,
            revertedForCycle: 0,
            keptForSelfCross: 0,
          },
        },
      };
    const visualPaths = c.strokes.map((s) =>
      strokeVisualPath(s.points, transform),
    );
    return { original, stroked: assignStrokeDirections(original, visualPaths) };
  }

  function currentLevel(): Level {
    if (boards === null) throw new Error("boards not built");
    return mode === "original" ? boards.original : boards.stroked.level;
  }

  function newGame(): void {
    const c = currentChar();
    boards = buildBoards(c);
    const level = currentLevel();
    session = createSession(level);
    flyPaths = new Map(
      level.arrows.map((a) => [a.id, buildFlyPath8(a, level.grid)]),
    );
    anim = null;
    if (mode === "original") {
      stats.textContent = `${c.char} (${c.codepoint}) — Original: ${level.arrows.length} arrows, directions from the generator (each arrow's last step, 4 directions).`;
    } else {
      const s = boards.stroked.stats;
      stats.textContent =
        `${c.char} (${c.codepoint}) — Stroke directions: ${s.alongStroke}/${s.total} arrows point along their stroke · ` +
        `${s.diagonal} diagonal · ${s.changed} changed vs original` +
        (s.revertedForCycle + s.keptForSelfCross > 0
          ? ` · ${s.revertedForCycle + s.keptForSelfCross} kept original (solvability / own-body)`
          : "");
    }
    status.textContent = `Lives: ${session.lives}`;
    draw();
  }

  function draw(): void {
    if (boards === null || session === null) return;
    const level = currentLevel();
    const { cols, rows, cell } = level.grid;
    const boardW = cols * cell;
    const boardH = rows * cell;
    const cssWidth = Math.min(wrap.clientWidth || 360, 460);
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(cssWidth * dpr)) {
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${(cssWidth * boardH) / boardW}px`;
      canvas.width = Math.round(cssWidth * dpr);
      canvas.height = Math.round(((cssWidth * boardH) / boardW) * dpr);
    }
    const k = canvas.width / boardW;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, boardW, boardH);
    ctx.fillStyle = THEME.glyph;
    ctx.font = `800 ${300}px "Noto Sans JP", "Hiragino Sans", "Yu Gothic", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(currentChar().char, boardW / 2, boardH / 2);

    const dots = anim?.kind === "fly" ? anim.dotsBefore : session.dots;
    ctx.fillStyle = THEME.dot;
    for (const [x, y] of dots) {
      ctx.beginPath();
      ctx.arc(
        (x + 0.5) * cell,
        (y + 0.5) * cell,
        THEME.dotRadius,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    for (const arrow of level.arrows) {
      if (anim?.kind === "fly" && anim.arrow.id === arrow.id) {
        const path = flyPaths.get(arrow.id);
        if (path !== undefined) {
          const t = Math.min(
            1,
            (performance.now() - anim.startedAt) / anim.duration,
          );
          const eased = 1 - (1 - t) * (1 - t);
          drawArrow(
            bodyPolyline(path, eased * path.exitDistance),
            arrow,
            THEME.arrow,
          );
        }
        continue;
      }
      if (!session.state.alive.has(arrow.id)) continue;
      let offsetX = 0;
      let color: string = THEME.arrow;
      if (anim?.kind === "shake" && anim.arrow.id === arrow.id) {
        const t = Math.min(
          1,
          (performance.now() - anim.startedAt) / anim.duration,
        );
        offsetX = Math.sin(t * Math.PI * 4) * 3 * (1 - t);
        color = THEME.alert;
      }
      const pts = arrow.cells.map(
        (c) =>
          [(c[0] + 0.5) * cell + offsetX, (c[1] + 0.5) * cell] as [
            number,
            number,
          ],
      );
      drawArrow(pts, arrow, color);
    }
  }

  /** Original-game arrow drawing: thin polyline through cell centres,
   * head triangle along the (normalized) direction — any of 8. */
  function drawArrow(
    pts: Array<[number, number]>,
    arrow: Arrow,
    color: string,
  ): void {
    if (pts.length === 0) return;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = THEME.arrowLineWidth;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    const first = pts[0] as [number, number];
    ctx.moveTo(first[0], first[1]);
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i] as [number, number];
      ctx.lineTo(p[0], p[1]);
    }
    ctx.stroke();
    const head = pts[pts.length - 1] as [number, number];
    const len = Math.hypot(arrow.dir[0], arrow.dir[1]) || 1;
    const dx = arrow.dir[0] / len;
    const dy = arrow.dir[1] / len;
    const headLen = THEME.arrowHeadLength;
    const tip: [number, number] = [
      head[0] + dx * headLen * 0.35,
      head[1] + dy * headLen * 0.35,
    ];
    const base: [number, number] = [
      head[0] - dx * headLen * 0.75,
      head[1] - dy * headLen * 0.75,
    ];
    const perp: [number, number] = [-dy, dx];
    const half = headLen * 0.5;
    ctx.beginPath();
    ctx.moveTo(tip[0], tip[1]);
    ctx.lineTo(base[0] + perp[0] * half, base[1] + perp[1] * half);
    ctx.lineTo(base[0] - perp[0] * half, base[1] - perp[1] * half);
    ctx.closePath();
    ctx.fill();
  }

  function runAnim(next: Anim): void {
    anim = next;
    const step = () => {
      if (anim !== next) return;
      if (performance.now() - next.startedAt >= next.duration) {
        anim = null;
        draw();
        refreshStatus();
        return;
      }
      draw();
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function refreshStatus(): void {
    if (session === null) return;
    if (session.status === "won") {
      status.textContent = "Cleared!";
    } else if (session.status === "lost") {
      status.textContent = "Out of lives. Switch mode or character to retry.";
    } else {
      status.textContent = `Lives: ${session.lives}`;
    }
  }

  function hitArrow(
    boardX: number,
    boardY: number,
    tol: number,
  ): Arrow | undefined {
    if (session === null || boards === null) return undefined;
    const level = currentLevel();
    const { cell } = level.grid;
    let best: Arrow | undefined;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const arrow of level.arrows) {
      if (!session.state.alive.has(arrow.id)) continue;
      for (let i = 0; i < arrow.cells.length; i++) {
        const c = arrow.cells[i] as [number, number];
        const cx = (c[0] + 0.5) * cell;
        const cy = (c[1] + 0.5) * cell;
        const next = arrow.cells[i + 1];
        let d: number;
        if (next === undefined) {
          d = Math.hypot(boardX - cx, boardY - cy);
        } else {
          const nx = (next[0] + 0.5) * cell;
          const ny = (next[1] + 0.5) * cell;
          const vx = nx - cx;
          const vy = ny - cy;
          const lenSq = vx * vx + vy * vy;
          const t =
            lenSq === 0
              ? 0
              : Math.max(
                  0,
                  Math.min(
                    1,
                    ((boardX - cx) * vx + (boardY - cy) * vy) / lenSq,
                  ),
                );
          d = Math.hypot(boardX - (cx + t * vx), boardY - (cy + t * vy));
        }
        if (d < bestDist) {
          bestDist = d;
          best = arrow;
        }
      }
    }
    return bestDist <= tol ? best : undefined;
  }

  function onTap(clientX: number, clientY: number): void {
    if (session === null || boards === null || anim !== null) return;
    if (session.status !== "playing") return;
    const rect = canvas.getBoundingClientRect();
    const level = currentLevel();
    const { cols, rows } = level.grid;
    const boardW = cols * level.grid.cell;
    const boardH = rows * level.grid.cell;
    const boardX = ((clientX - rect.left) / rect.width) * boardW;
    const boardY = ((clientY - rect.top) / rect.height) * boardH;
    const tol = (HIT_TOLERANCE_CSS_PX / rect.width) * boardW;
    const arrow = hitArrow(boardX, boardY, tol);
    if (arrow === undefined) return;
    const dotsBefore = [...session.dots];
    const outcome = clickArrow(session, arrow.id);
    if (outcome === "cleared") {
      const path = flyPaths.get(arrow.id);
      const exit = path?.exitDistance ?? 0;
      const duration = Math.max(250, Math.min(900, (exit / 900) * 1000));
      runAnim({
        kind: "fly",
        arrow,
        startedAt: performance.now(),
        duration,
        dotsBefore,
      });
    } else if (outcome === "blocked") {
      runAnim({
        kind: "shake",
        arrow,
        startedAt: performance.now(),
        duration: 320,
        dotsBefore,
      });
    }
    refreshStatus();
  }

  canvas.addEventListener("pointerdown", (e) => {
    tap.pointerDown(e.pointerId, e.clientX, e.clientY, e.timeStamp);
  });
  canvas.addEventListener("pointerup", (e) => {
    const p = tap.pointerUp(e.pointerId, e.clientX, e.clientY, e.timeStamp);
    if (p !== null) onTap(p.x, p.y);
  });
  canvas.addEventListener("pointercancel", (e) => {
    tap.pointerCancel(e.pointerId);
  });

  CHARS.forEach((c, i) => {
    const b = el("button", "dirs-btn dirs-char", c.char);
    b.setAttribute("aria-pressed", String(i === charIndex));
    b.addEventListener("click", () => {
      charIndex = i;
      charRow.querySelectorAll("button").forEach((n, j) => {
        n.setAttribute("aria-pressed", String(j === i));
      });
      newGame();
    });
    charRow.append(b);
  });

  const modeLabels: Array<[Mode, string]> = [
    ["original", "Original"],
    ["stroked", "Stroke directions"],
  ];
  modeLabels.forEach(([m, label]) => {
    const b = el("button", "dirs-btn", label);
    b.setAttribute("aria-pressed", String(m === mode));
    b.addEventListener("click", () => {
      if (mode === m) return;
      mode = m;
      modeRow.querySelectorAll("button").forEach((n, j) => {
        n.setAttribute("aria-pressed", String(modeLabels[j]?.[0] === m));
      });
      newGame();
    });
    modeRow.append(b);
  });

  window.addEventListener("resize", () => draw());
  void document.fonts?.ready.then(() => draw());
  (window as unknown as { __dirsDemo?: unknown }).__dirsDemo = {
    getSession: () => session,
    getBoards: () => boards,
    getMode: () => mode,
  };
  newGame();
}
