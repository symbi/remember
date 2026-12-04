import protoData from "../../data/strokes/proto.json";
import { createSession, clickArrow, type Session } from "../core/session";
import { generateStrokeLevel, type StrokeLevelResult } from "../core/stroke";
import type { Arrow, Level } from "../core/types";
import { bodyPolyline, buildFlyPath, type FlyPath } from "../render/arrow-path";
import { THEME } from "../render/theme";
import { TapTracker } from "../app/tap-gesture";

/**
 * Stroke-following arrows prototype page (/?proto=strokes).
 *
 * Playable demo of levels built from real KanjiVG stroke paths
 * (CC BY-SA 3.0): ONE standard stroke = ONE continuous arrow, in
 * standard stroke order. Composite strokes （横折 / 竖折 / 横折钩 …)
 * stay single arrows that turn with the fold. See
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

export function startStrokePrototype(app: HTMLElement): void {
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
    "One standard stroke = one continuous arrow, in standard stroke order (KanjiVG, CC BY-SA 3.0). Composite strokes stay whole: a 横折 turns inside a single arrow. Same rules as the game: tap an unblocked arrow to clear it; a blocked tap costs a life. Tap a stroke in the list to highlight its arrow.",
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
  let flyPaths = new Map<number, FlyPath>();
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
    flyPaths = new Map(
      level.arrows.map((a) => [a.id, buildFlyPath(a, level.grid)]),
    );
    const m = result.metrics;
    stats.textContent =
      `${c.char} (${c.codepoint}) — ${m.arrows} strokes = ${m.arrows} arrows · ` +
      `${m.turns} folds total · dependency depth ${m.dependencyDepth}` +
      (m.detourCells > 0 ? ` · ${m.detourCells} crossing detour cells` : "");
    status.textContent = `Lives: ${session.lives}`;
    result.strokeArrows.forEach((info) => {
      const arrow = level.arrows[info.strokeIndex] as Arrow;
      const b = el(
        "button",
        "proto-stroke",
        `Stroke ${info.strokeIndex + 1} · ${typeName(info.type)} · ${arrow.cells.length} cells · ${info.turns} fold${info.turns === 1 ? "" : "s"}`,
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
      if (anim?.kind === "fly" && anim.arrow.id === arrow.id) {
        const path = flyPaths.get(arrow.id);
        if (path !== undefined) {
          const t = Math.min(
            1,
            (performance.now() - anim.startedAt) / anim.duration,
          );
          const eased = 1 - (1 - t) * (1 - t);
          strokePolyline(
            bodyPolyline(path, eased * path.exitDistance),
            arrow,
            THEME.arrow,
          );
        }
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
      const pts = arrow.cells.map(
        (c) =>
          [(c[0] + 0.5) * cell + offsetX, (c[1] + 0.5) * cell] as [
            number,
            number,
          ],
      );
      strokePolyline(pts, arrow, color);
    }
  }

  function strokePolyline(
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
    const [dx, dy] = arrow.dir;
    const len = THEME.arrowHeadLength;
    const backPt: [number, number] = [head[0] - dx * len, head[1] - dy * len];
    const perp: [number, number] = [-dy, dx];
    const half = len * 0.45;
    ctx.beginPath();
    ctx.moveTo(head[0] + dx * 2, head[1] + dy * 2);
    ctx.lineTo(backPt[0] + perp[0] * half, backPt[1] + perp[1] * half);
    ctx.lineTo(backPt[0] - perp[0] * half, backPt[1] - perp[1] * half);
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

  function hitArrow(
    boardX: number,
    boardY: number,
    tol: number,
  ): Arrow | undefined {
    if (session === null || result === null) return undefined;
    const { cell } = result.level.grid;
    let best: Arrow | undefined;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const arrow of result.level.arrows) {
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
