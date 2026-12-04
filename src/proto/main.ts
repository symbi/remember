import protoData from "../../data/strokes/proto.json";
import { createSession, clickArrow, type Session } from "../core/session";
import {
  generateStrokeLevel,
  pathEndTangent,
  type StrokeLevelResult,
} from "../core/stroke";
import type { Arrow, Level } from "../core/types";
import { THEME } from "../render/theme";
import { TapTracker } from "../app/tap-gesture";

/**
 * Stroke-following arrows prototype page (/?proto=strokes).
 *
 * Playable demo of levels built from real KanjiVG stroke paths
 * (CC BY-SA 3.0): ONE standard stroke = ONE continuous arrow, in
 * standard stroke order. Composite strokes （横折 / 竖折 / 横折钩 …)
 * stay single arrows that turn with the fold. Arrows are RENDERED
 * along the stroke's continuous trajectory (result.visualPaths)
 * with tangent-aligned arrowheads; the grid cells remain the logic
 * layer for blocking and solving. See
 * docs/stroke-following-prototype.md.
 *
 * Fully isolated from the game: no saves are read or written, no game
 * flow is reused. The three sample characters are generated on the
 * fly from the committed prototype data (data/strokes/proto.json).
 * The background glyph is a live render using the mask pipeline's
 * layout (single char, 300px, weight 800, centred) in a device
 * Japanese font; the gameplay mask itself comes from the production
 * Noto Sans JP pipeline.
 */

interface ProtoChar {
  char: string;
  codepoint: string;
  strokes: Array<{ id: string; type: string; points: Array<[number, number]> }>;
  mask: string[];
}

const CHARS = protoData.chars as unknown as ProtoChar[];
const HIT_TOLERANCE_CSS_PX = 12;

/** Human-readable names for the KanjiVG stroke types in the sample data. */
const TYPE_NAMES: Record<string, string> = {
  "㇔": "点 (dot)",
  "㇐": "横 (horizontal)",
  "㇑": "竖 (vertical)",
  "㇒": "撇 (left-fall)",
  "㇏": "捺 (right-fall)",
  "㇀": "提 (rising)",
  "㇇": "横撇 (horizontal + left-fall)",
  "㇆": "横折钩 (horizontal-turn-hook)",
  "㇚": "竖弯钩 (vertical-curve-hook)",
  "㇕": "横折 (horizontal-turn)",
  "㇄": "竖折 (vertical-turn)",
};

function typeName(type: string): string {
  const primary = (type.split("/")[0] ?? "").replace(/[a-z]$/, "");
  return TYPE_NAMES[primary] ?? type;
}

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

/**
 * One arrow's visual layer: the stroke's continuous path in board px
 * (NOT the grid cells — those are the logic layer), the unit tangent
 * at its end (arrowhead + fly-out direction), and how far it must
 * travel along that tangent for the whole body to leave the board.
 */
interface Visual {
  pts: Array<[number, number]>;
  tangent: [number, number];
  exitDistance: number;
}

/** Prototype styling: a touch bolder than the game's arrows so the
 * continuous trajectory reads clearly against the glyph. */
const VISUAL_LINE_WIDTH = 3.2;
const VISUAL_HEAD_LENGTH = 9.5;

/** 8-wind arrow glyph for a tangent (screen coords, y down). */
function dirGlyph([tx, ty]: [number, number]): string {
  const sectors = ["→", "↘", "↓", "↙", "←", "↖", "↑", "↗"];
  const idx = Math.round(Math.atan2(ty, tx) / (Math.PI / 4));
  return sectors[((idx % 8) + 8) % 8] as string;
}

export function startStrokePrototype(app: HTMLElement): void {
  // /?proto=dirs is the stroke-DIRECTION demo (original game, only
  // arrow directions follow the strokes); anything else keeps the
  // stroke-path page below.
  if (new URLSearchParams(window.location.search).get("proto") === "dirs") {
    void import("./dirs")
      .then((m) => m.startDirsDemo(app))
      .catch((error: unknown) => {
        console.error("[proto] dirs demo failed to start", error);
      });
    return;
  }
  const style = document.createElement("style");
  style.textContent = `
    .proto-wrap { max-width: 460px; margin: 0 auto; }
    .proto-title { font-size: 22px; font-weight: 800; color: ${THEME.title}; margin: 6px 0 2px; }
    .proto-sub { font-size: 13px; color: #806f5d; margin-bottom: 10px; line-height: 1.5; }
    .proto-row { display: flex; gap: 8px; flex-wrap: wrap; margin: 8px 0; align-items: center; }
    .proto-btn { border: 2px solid #d8c9ae; background: #fffaf0; border-radius: 999px;
      padding: 6px 14px; font: inherit; font-weight: 700; cursor: pointer; touch-action: manipulation; }
    .proto-btn[aria-pressed="true"] { background: ${THEME.subtitle}; color: #fff; border-color: ${THEME.subtitle}; }
    .proto-char { font-size: 20px; min-width: 52px; }
    .proto-stats { font-size: 13px; color: #5d4c38; min-height: 20px; line-height: 1.5; }
    .proto-status { font-size: 15px; font-weight: 700; min-height: 24px; color: ${THEME.subtitle}; }
    .proto-canvas { display: block; border-radius: 8px; touch-action: pan-y pinch-zoom;
      background: transparent; margin: 6px auto; }
    .proto-strokes { margin: 8px 0; display: flex; flex-direction: column; gap: 4px; }
    .proto-stroke { text-align: left; border: 1.5px solid #e2d5ba; background: #fffdf7; border-radius: 8px;
      padding: 5px 10px; font: inherit; font-size: 13px; cursor: pointer; touch-action: manipulation; }
    .proto-stroke[aria-pressed="true"] { border-color: ${THEME.alert}; background: #fdf0f4; }
    .proto-note { font-size: 12px; color: #96836c; line-height: 1.6; margin-top: 10px; }
  `;
  document.head.append(style);

  const wrap = el("div", "proto-wrap");
  const back = el("a", "proto-sub", "← Back to the game");
  back.setAttribute("href", "/");
  const title = el("div", "proto-title", "Stroke-following arrows — prototype");
  const sub = el(
    "div",
    "proto-sub",
    "One standard stroke = one continuous arrow, in standard stroke order (KanjiVG, CC BY-SA 3.0). Arrows are drawn along each stroke's real trajectory — diagonals, curves and folds included — and every arrowhead follows its stroke's end tangent. Composite strokes stay whole: a 横折钩 turns and hooks inside a single arrow. Same rules as the game: tap an unblocked arrow to clear it; a blocked tap costs a life. Tap a stroke in the list to highlight its arrow.",
  );
  const charRow = el("div", "proto-row");
  const stats = el("div", "proto-stats");
  const canvas = el("canvas", "proto-canvas");
  canvas.id = "board";
  const status = el("div", "proto-status");
  const strokeList = el("div", "proto-strokes");
  const note = el(
    "div",
    "proto-note",
    "Prototype only: nothing here is saved. The glyph behind the arrows is a live font render; the playable mask was built by the production glyph pipeline. Generation is deterministic, and every level shown has passed validateLevel + solver replay.",
  );
  wrap.append(
    back,
    title,
    sub,
    charRow,
    stats,
    canvas,
    status,
    strokeList,
    note,
  );
  app.replaceChildren(wrap);

  let charIndex = 0; // 永 by default: it carries all the basic strokes.
  let result: StrokeLevelResult | null = null;
  let session: Session | null = null;
  let anim: Anim | null = null;
  let highlightId: number | null = null;
  let visuals = new Map<number, Visual>();
  const tap = new TapTracker();

  const ctxOrNull = canvas.getContext("2d");
  if (ctxOrNull === null) throw new Error("Canvas 2D is not available");
  const ctx: CanvasRenderingContext2D = ctxOrNull;

  function currentChar(): ProtoChar {
    return CHARS[charIndex] as ProtoChar;
  }

  function newGame(): void {
    const c = currentChar();
    result = generateStrokeLevel({
      wordId: `stroke-proto-${c.codepoint.slice(2).toLowerCase()}`,
      strokes: c.strokes,
      mask: maskOf(c),
    });
    anim = null;
    highlightId = null;
    strokeList.replaceChildren();
    if (result === null) {
      session = null;
      stats.textContent = `No verified stroke level could be generated for ${c.char}. This character is reported as unmapped rather than substituted with a random level.`;
      status.textContent = "";
      draw();
      return;
    }
    const level = result.level;
    session = createSession(level);
    const { cell } = level.grid;
    const boardW = level.grid.cols * cell;
    const boardH = level.grid.rows * cell;
    visuals = new Map(
      level.arrows.map((a, i) => {
        const pathCells = result?.visualPaths[i] ?? [];
        const pts = pathCells.map(
          ([x, y]) => [x * cell, y * cell] as [number, number],
        );
        const tangent =
          pathEndTangent(pathCells) ??
          ([a.dir[0], a.dir[1]] as [number, number]);
        const head = pts[pts.length - 1] as [number, number];
        // Distance along the tangent until the head leaves the board,
        // plus the body's extent behind the head along the same axis.
        const rayExit = (from: number, dir: number, max: number) =>
          dir > 0.001
            ? (max - from) / dir
            : dir < -0.001
              ? -from / dir
              : Infinity;
        const exit = Math.min(
          rayExit(head[0], tangent[0], boardW),
          rayExit(head[1], tangent[1], boardH),
        );
        const behind = Math.max(
          0,
          ...pts.map(
            (p) =>
              (head[0] - p[0]) * tangent[0] + (head[1] - p[1]) * tangent[1],
          ),
        );
        return [
          a.id,
          { pts, tangent, exitDistance: exit + behind + VISUAL_LINE_WIDTH * 2 },
        ] as [number, Visual];
      }),
    );
    const m = result.metrics;
    stats.textContent =
      `${c.char} (${c.codepoint}) — ${m.arrows} strokes = ${m.arrows} arrows · ` +
      `${m.turns} folds total · dependency depth ${m.dependencyDepth}` +
      (m.detourCells > 0 ? ` · ${m.detourCells} crossing detour cells` : "");
    status.textContent = `Lives: ${session.lives}`;
    result.strokeArrows.forEach((info) => {
      const arrow = level.arrows[info.strokeIndex] as Arrow;
      const visual = visuals.get(arrow.id);
      const ends =
        visual !== undefined ? ` · ends ${dirGlyph(visual.tangent)}` : "";
      const b = el(
        "button",
        "proto-stroke",
        `Stroke ${info.strokeIndex + 1} · ${typeName(info.type)} · ${arrow.cells.length} cells · ${info.turns} fold${info.turns === 1 ? "" : "s"}${ends}`,
      );
      b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", () => {
        highlightId = highlightId === arrow.id ? null : arrow.id;
        strokeList.querySelectorAll("button").forEach((n, j) => {
          n.setAttribute(
            "aria-pressed",
            String(highlightId !== null && j === info.strokeIndex),
          );
        });
        draw();
      });
      strokeList.append(b);
    });
    draw();
  }

  function draw(): void {
    const level: Level | null = result?.level ?? null;
    const { cols, rows, cell } = { cols: 40, rows: 36, cell: 9 };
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
    // Glyph background: same layout as the mask pipeline (1 char,
    // 300px, weight 800, centred) in the theme glyph colour.
    ctx.fillStyle = THEME.glyph;
    ctx.font = `800 ${300}px "Noto Sans JP", "Hiragino Sans", "Yu Gothic", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(currentChar().char, boardW / 2, boardH / 2);
    if (level === null || session === null) return;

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
      const visual = visuals.get(arrow.id);
      if (visual === undefined) continue;
      if (anim?.kind === "fly" && anim.arrow.id === arrow.id) {
        const t = Math.min(
          1,
          (performance.now() - anim.startedAt) / anim.duration,
        );
        const eased = 1 - (1 - t) * (1 - t);
        const shift = eased * visual.exitDistance;
        drawVisual(
          visual,
          THEME.arrow,
          visual.tangent[0] * shift,
          visual.tangent[1] * shift,
          1,
        );
        continue;
      }
      if (!session.state.alive.has(arrow.id)) continue;
      let offsetX = 0;
      let color: string = arrow.id === highlightId ? THEME.alert : THEME.arrow;
      if (anim?.kind === "shake" && anim.arrow.id === arrow.id) {
        const t = Math.min(
          1,
          (performance.now() - anim.startedAt) / anim.duration,
        );
        offsetX = Math.sin(t * Math.PI * 4) * 3 * (1 - t);
        color = THEME.alert;
      }
      const widthScale = arrow.id === highlightId ? 1.5 : 1;
      drawVisual(visual, color, offsetX, 0, widthScale);
    }
  }

  /**
   * Draw one arrow along its CONTINUOUS stroke path: the dense
   * samples are joined with quadratic curves through segment
   * midpoints, which reproduces the Bezier trajectory (diagonals,
   * curves, folds) instead of a grid staircase. The arrowhead is a
   * triangle aligned with the path's end tangent — any angle, never
   * snapped to a cardinal direction.
   */
  function drawVisual(
    visual: Visual,
    color: string,
    shiftX: number,
    shiftY: number,
    widthScale: number,
  ): void {
    const pts = visual.pts;
    if (pts.length < 2) return;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = VISUAL_LINE_WIDTH * widthScale;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    const first = pts[0] as [number, number];
    ctx.moveTo(first[0] + shiftX, first[1] + shiftY);
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i] as [number, number];
      const q = pts[i + 1] as [number, number];
      ctx.quadraticCurveTo(
        p[0] + shiftX,
        p[1] + shiftY,
        (p[0] + q[0]) / 2 + shiftX,
        (p[1] + q[1]) / 2 + shiftY,
      );
    }
    const last = pts[pts.length - 1] as [number, number];
    ctx.lineTo(last[0] + shiftX, last[1] + shiftY);
    ctx.stroke();
    const [tx, ty] = visual.tangent;
    const len = VISUAL_HEAD_LENGTH;
    const tip: [number, number] = [
      last[0] + shiftX + tx * len * 0.35,
      last[1] + shiftY + ty * len * 0.35,
    ];
    const base: [number, number] = [
      last[0] + shiftX - tx * len * 0.75,
      last[1] + shiftY - ty * len * 0.75,
    ];
    const perp: [number, number] = [-ty, tx];
    const half = len * 0.52;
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
      status.textContent = "Cleared! Every stroke flew out along its own path.";
    } else if (session.status === "lost") {
      status.textContent = "Out of lives. Change character to retry.";
    } else {
      status.textContent = `Lives: ${session.lives}`;
    }
  }

  /**
   * Hit testing runs against the same continuous paths that are
   * drawn (what you see is what you tap); the session then applies
   * the grid rules (blocking, lives) to the chosen arrow.
   */
  function hitArrow(
    boardX: number,
    boardY: number,
    tol: number,
  ): Arrow | undefined {
    if (session === null || result === null) return undefined;
    let best: Arrow | undefined;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const arrow of result.level.arrows) {
      if (!session.state.alive.has(arrow.id)) continue;
      const visual = visuals.get(arrow.id);
      if (visual === undefined) continue;
      const pts = visual.pts;
      for (let i = 0; i < pts.length; i++) {
        const [cx, cy] = pts[i] as [number, number];
        const next = pts[i + 1];
        let d: number;
        if (next === undefined) {
          d = Math.hypot(boardX - cx, boardY - cy);
        } else {
          const [nx, ny] = next;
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
    if (session === null || result === null || anim !== null) return;
    if (session.status !== "playing") return;
    const rect = canvas.getBoundingClientRect();
    const { cols, rows, cell } = result.level.grid;
    const boardW = cols * cell;
    const boardH = rows * cell;
    const boardX = ((clientX - rect.left) / rect.width) * boardW;
    const boardY = ((clientY - rect.top) / rect.height) * boardH;
    const tol = (HIT_TOLERANCE_CSS_PX / rect.width) * boardW;
    const arrow = hitArrow(boardX, boardY, tol);
    if (arrow === undefined) return;
    const dotsBefore = [...session.dots];
    const outcome = clickArrow(session, arrow.id);
    if (outcome === "cleared") {
      const exit = visuals.get(arrow.id)?.exitDistance ?? 0;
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
    const b = el("button", "proto-btn proto-char", c.char);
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

  window.addEventListener("resize", () => draw());
  // The glyph background is a live font render: redraw once webfonts
  // settle so the character appears even if it loaded after first paint.
  void document.fonts?.ready.then(() => draw());
  // Test hook (prototype only): lets the screenshot/evidence harness
  // read the current level and session instead of guessing pixels.
  (window as unknown as { __strokeProto?: unknown }).__strokeProto = {
    getSession: () => session,
    getResult: () => result,
  };
  newGame();
}
