import { audioPlayer } from "../audio/audio-web";
import { mulberry32 } from "../core/rng";
import {
  clickArrow,
  createSession,
  pickHint,
  type Session,
} from "../core/session";
import type { Arrow, Level, Word } from "../core/types";
import { BoardRenderer } from "../render/canvas-web";
import { computeBoardCssWidth } from "./board-size";
import {
  CATALOG_COUNTS,
  PLAYABLE_COUNTS,
  PLAYABLE_IDS,
  WORDS,
  loadLevels,
  playableWordsForLevel,
  toWord,
  type PlayableWord,
} from "./data";
import {
  buildRows,
  computeHomeStats,
  filterRows,
  levelCards,
  sortRows,
  DEFAULT_FILTERS,
  type LibraryFilters,
  type LibraryRow,
} from "./library";
import {
  loadProgress,
  newSessionToken,
  recordGameClear,
  recordGameStart,
  saveProgress,
  setReviewStatus,
  type ProgressData,
  type ReviewStatus,
} from "./progress";
import {
  clampBoardScale,
  loadSettings,
  saveSettings,
  type DisplaySettings,
} from "./settings";
import { SCENES } from "./word-metadata";
import { AnimationLifecycle } from "./lifecycle";
import "./style.css";

/**
 * Web shell (M2): a word-select view and a Canvas game view.
 * Rules live in src/core (session/rules); this file only wires DOM,
 * pointer input and animations. Levels are read from data/levels/*.json
 * (generated offline) - nothing is generated at runtime.
 */

const FLY_SPEED_PX_PER_SEC = 340;
const SHAKE_MS = 320;
const HINT_MS = 1500;
/** Pointer hit tolerance in CSS px (DESIGN section 6). */
const HIT_TOLERANCE_CSS_PX = 12;

const appEl = document.querySelector<HTMLDivElement>("#app");
if (appEl === null) throw new Error("#app missing");
const app: HTMLDivElement = appEl;

/** Display settings (M4a): board zoom persisted in localStorage. */
let displaySettings: DisplaySettings = loadSettings();

/** Learning progress (M4b): game counts only; review status untouched. */
let progress: ProgressData = loadProgress();
/** Active session token; clear counting is bound to it (progress.ts). */
let sessionToken = "";
let boardWrapEl: HTMLDivElement | null = null;
let boardFrameEl: HTMLDivElement | null = null;
let boardCanvasEl: HTMLCanvasElement | null = null;

let currentWordIndex = 0;
/** The level pool the current game rotates through (M5b). */
let currentPool: PlayableWord[] = [];
let session: Session | null = null;
let renderer: BoardRenderer | null = null;
let animating = false;
let highlightId: number | undefined;
let dotsBeforeFlight = 0;

/**
 * Guards every animation frame and timer in this file. Leaving the game
 * view or (re)starting a level invalidates it, so callbacks scheduled by a
 * previous level can never touch the new session/renderer.
 */
const lifecycle = new AnimationLifecycle();

/** Cancel all pending animation work and reset per-level transient state. */
function resetTransientState(): void {
  lifecycle.invalidate();
  animating = false;
  highlightId = undefined;
  dotsBeforeFlight = 0;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className !== undefined) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/* ---------------- navigation ---------------- */

/** Where the current game was entered from; the back button returns there. */
type GameOrigin = "home" | "library";
let gameOrigin: GameOrigin = "home";

function returnToOrigin(): void {
  if (gameOrigin === "library") {
    showLibrary();
  } else {
    showHome();
  }
}

function clearView(): void {
  resetTransientState();
  session = null;
  renderer = null;
  boardWrapEl = null;
  boardFrameEl = null;
  boardCanvasEl = null;
  app.replaceChildren();
}

/* ---------------- home view ---------------- */

function showHome(): void {
  clearView();
  progress = loadProgress();
  const rows = buildRows(WORDS, progress, PLAYABLE_IDS);
  const stats = computeHomeStats(rows);

  const title = el("h1", "select-title", "remember");
  const subtitle = el(
    "p",
    "select-subtitle",
    "選んだ言葉の漢字の中で、矢印を全部飛ばそう。",
  );
  app.append(title, subtitle);

  // Learning progress for the one level that has content (N5). All
  // numbers are computed from the data — nothing hard-coded.
  const panel = el("section", "home-progress");
  panel.append(el("div", "home-progress-title", "学习进度 · N5"));
  const bar = el("div", "progress-bar");
  const fill = el("div", "progress-fill");
  fill.style.width =
    stats.playableCount > 0
      ? `${Math.round((stats.clearedPlayable / stats.playableCount) * 100)}%`
      : "0%";
  bar.append(fill);
  panel.append(bar);
  panel.append(
    el(
      "div",
      "home-progress-line",
      `词库收录 ${stats.totalWords} 词 · 目前可玩 ${stats.playableCount} 词`,
    ),
    el(
      "div",
      "home-progress-line",
      `已体验 ${stats.playedPlayable} / ${stats.playableCount} 个可玩词 · 已通关 ${stats.clearedPlayable} / ${stats.playableCount} 个可玩词`,
    ),
    el(
      "div",
      "home-progress-line",
      `已掌握（人工标记）${stats.masteredTotal} / ${stats.totalWords} 词`,
    ),
  );
  app.append(panel);

  const cards = el("div", "level-list");
  for (const card of levelCards(CATALOG_COUNTS)) {
    const btn = el("button", "level-card");
    btn.append(el("span", "level-name", `JLPT ${card.level}`));
    const playableCount = PLAYABLE_COUNTS[card.level] ?? 0;
    if (playableCount === 0) {
      btn.disabled = true;
      btn.append(el("span", "level-state", "准备中"));
    } else {
      btn.append(
        el(
          "span",
          "level-detail",
          `收录 ${card.totalWords} 词 · 可玩 ${playableCount} 词`,
        ),
      );
      if (card.level === "N5") {
        btn.append(
          el(
            "span",
            "level-detail",
            `已体验 ${stats.playedPlayable} 词 · 已通关 ${stats.clearedPlayable} 词 · 已掌握 ${stats.masteredTotal} 词`,
          ),
        );
      }
      btn.append(el("span", "level-cta", "开始随机游戏 →"));
      btn.addEventListener("click", () => startRandomGame(card.level));
    }
    cards.append(btn);
  }
  app.append(cards);

  const libraryBtn = el(
    "button",
    "library-entry",
    "📚 词库 · 浏览与搜索全部单词",
  );
  libraryBtn.addEventListener("click", () => showLibrary());
  app.append(libraryBtn);

  app.append(
    el(
      "p",
      "source-note",
      "词表来源：OpenJLPT（社区整理，非 JLPT 官方词表）。「可玩」指已生成关卡、现在就能玩的单词。",
    ),
  );

  const aboutLink = el("button", "about-link", "About / 致谢");
  aboutLink.addEventListener("click", () => {
    window.location.hash = "about";
    showAbout();
  });
  app.append(aboutLink);
}

/** Start a game with a random word from one level's playable pool. */
function startRandomGame(level: string): void {
  progress = loadProgress();
  const pool = playableWordsForLevel(level);
  if (pool.length === 0) return;
  const index = Math.min(
    pool.length - 1,
    Math.floor(Math.random() * pool.length),
  );
  audioPlayer.unlock();
  void startGame(pool, index, "home");
}

/* ---------------- library view ---------------- */

const LIB_PAGE_SIZE = 50;
let libraryFilters: LibraryFilters = { ...DEFAULT_FILTERS };
let libraryShown = LIB_PAGE_SIZE;

function makeSelect(
  className: string,
  ariaLabel: string,
  options: Array<[string, string]>,
  value: string,
  onChange: (value: string) => void,
): HTMLSelectElement {
  const select = document.createElement("select");
  select.className = className;
  select.setAttribute("aria-label", ariaLabel);
  for (const [optionValue, label] of options) {
    const option = document.createElement("option");
    option.value = optionValue;
    option.textContent = label;
    select.append(option);
  }
  select.value = value;
  select.addEventListener("change", () => onChange(select.value));
  return select;
}

function showLibrary(): void {
  clearView();
  progress = loadProgress();

  const header = el("div", "library-header");
  const back = el("button", "icon-btn", "‹");
  back.setAttribute("aria-label", "back to home");
  back.addEventListener("click", () => showHome());
  header.append(back, el("h1", "library-title", "词库 · JLPT N5"));
  app.append(header);
  app.append(
    el(
      "p",
      "source-note",
      "全部收录单词（OpenJLPT 社区词表，非官方词表）。只有标记「可玩」的单词有关卡；掌握状态只能由你手动设置，玩游戏不会自动改变。",
    ),
  );

  const controls = el("div", "library-controls");
  const search = document.createElement("input");
  search.className = "library-search";
  search.type = "search";
  search.placeholder = "搜索：汉字 / 假名 / 英文释义";
  search.setAttribute("aria-label", "搜索单词");
  search.value = libraryFilters.query;
  controls.append(search);

  const rerun = (patch: Partial<LibraryFilters>) => {
    libraryFilters = { ...libraryFilters, ...patch };
    libraryShown = LIB_PAGE_SIZE;
    renderList();
  };
  controls.append(
    makeSelect(
      "library-filter",
      "按可玩性筛选",
      [
        ["all", "全部单词"],
        ["playable", "当前可玩"],
        ["unplayable", "暂不可玩"],
      ],
      libraryFilters.playable,
      (v) => rerun({ playable: v as LibraryFilters["playable"] }),
    ),
    makeSelect(
      "library-filter",
      "按游戏状态筛选",
      [
        ["all", "游戏状态：全部"],
        ["unplayed", "尚未游玩"],
        ["played", "已经游玩"],
        ["cleared", "已经通关"],
      ],
      libraryFilters.playState,
      (v) => rerun({ playState: v as LibraryFilters["playState"] }),
    ),
    makeSelect(
      "library-filter",
      "按学习场景筛选",
      [
        ["all", "场景：全部"],
        ...SCENES.map((scene): [string, string] => [scene, `场景：${scene}`]),
      ],
      libraryFilters.scene,
      (v) => rerun({ scene: v as LibraryFilters["scene"] }),
    ),
    makeSelect(
      "library-filter",
      "按学习优先级筛选",
      [
        ["all", "学习优先级：全部"],
        ["with", "有学习优先级"],
        ["without", "无学习优先级"],
      ],
      libraryFilters.priority,
      (v) => rerun({ priority: v as LibraryFilters["priority"] }),
    ),
    makeSelect(
      "library-filter",
      "按掌握状态筛选",
      [
        ["all", "掌握状态：全部"],
        ["not_assessed", "未评估"],
        ["learning", "学习中"],
        ["mastered", "已掌握"],
      ],
      libraryFilters.review,
      (v) => rerun({ review: v as LibraryFilters["review"] }),
    ),
  );
  app.append(controls);

  const count = el("div", "library-count");
  const list = el("div", "library-list");
  const more = el("button", "ghost-btn library-more", "显示更多");
  app.append(count, list, more);

  search.addEventListener("input", () => {
    libraryFilters = { ...libraryFilters, query: search.value };
    libraryShown = LIB_PAGE_SIZE;
    renderList();
  });
  more.addEventListener("click", () => {
    libraryShown += LIB_PAGE_SIZE;
    renderList();
  });

  function renderList(): void {
    progress = loadProgress();
    const all = sortRows(
      filterRows(buildRows(WORDS, progress, PLAYABLE_IDS), libraryFilters),
    );
    const visible = all.slice(0, libraryShown);
    count.textContent = `共 ${all.length} 条 · 已显示 ${visible.length} 条（默认按学习优先级排序）`;
    list.replaceChildren(...visible.map((row) => libraryRowEl(row)));
    more.hidden = visible.length >= all.length;
  }

  function libraryRowEl(row: LibraryRow): HTMLElement {
    const item = el("div", "library-row");
    const main = el("div", "library-main");
    main.append(
      el("span", "library-text", row.text),
      el("span", "library-reading", row.reading),
      el("span", "library-meaning", row.meaningEn),
    );
    const badges = el("div", "library-badges");
    if (row.priority !== null) {
      badges.append(
        el("span", "badge badge-priority", `学习优先级 ${row.priority}`),
      );
    }
    for (const scene of row.scenes) {
      badges.append(el("span", "badge badge-scene", scene));
    }
    badges.append(
      el(
        "span",
        row.playable ? "badge badge-playable" : "badge badge-unplayable",
        row.playable ? "可玩" : "暂不可玩",
      ),
    );
    main.append(badges);
    main.append(
      el(
        "div",
        "library-counts",
        `游戏 ${row.gamesPlayed} 次 · 通关 ${row.clears} 次`,
      ),
    );
    item.append(main);

    const side = el("div", "library-side");
    const review = makeSelect(
      "review-select",
      `设置「${row.text}」的掌握状态`,
      [
        ["not_assessed", "未评估"],
        ["learning", "学习中"],
        ["mastered", "已掌握"],
      ],
      row.reviewStatus,
      (value) => {
        progress = setReviewStatus(
          progress,
          row.wordId,
          value as ReviewStatus,
          Date.now(),
        );
        saveProgress(progress);
        // Keep an active review filter honest: the row may no longer match.
        if (libraryFilters.review !== "all") renderList();
      },
    );
    side.append(review);
    if (row.playable) {
      const play = el("button", "play-btn", "▶ 游戏");
      play.addEventListener("click", () => {
        audioPlayer.unlock();
        const pool = playableWordsForLevel("N5");
        const index = pool.findIndex((w) => w.id === row.wordId);
        if (index >= 0) void startGame(pool, index, "library");
      });
      side.append(play);
    }
    item.append(side);
    return item;
  }

  renderList();
}

/* ---------------- about view ---------------- */

function showAbout(): void {
  resetTransientState();
  session = null;
  renderer = null;
  boardWrapEl = null;
  boardFrameEl = null;
  boardCanvasEl = null;
  app.replaceChildren();
  const back = el("button", "icon-btn", "‹");
  back.setAttribute("aria-label", "back to word list");
  back.addEventListener("click", () => {
    window.location.hash = "";
    if (window.location.hash === "#about") {
      showAbout();
    } else {
      showHome();
    }
  });
  const title = el("h1", "select-title", "About / 致谢");
  const body = el("div", "about-body");
  const lines: Array<[string, string, string?]> = [
    [
      "词表",
      "OpenJLPT JLPT N1–N5 词表（CC BY-SA 4.0，社区整理、非 JLPT 官方词表）；词库浏览展示 N5，五个级别均可游玩",
    ],
    [
      "单词读音",
      "Tofugu / WaniKani 旧词汇发音库（CC BY-SA 4.0），男声 Kenichi 与女声 Kyoko；署名：Tofugu、WaniKani",
      "https://creativecommons.org/licenses/by-sa/4.0/",
    ],
    ["汉字字形", "Noto Sans JP（SIL Open Font License 1.1）"],
    ["游戏音效", "本项目用 Web Audio 现场合成，无第三方素材"],
  ];
  for (const [head, text, href] of lines) {
    const item = el("p", "about-item");
    item.append(el("strong", undefined, `${head}：`));
    if (href !== undefined) {
      const link = document.createElement("a");
      link.href = href;
      link.textContent = text;
      link.target = "_blank";
      link.rel = "noopener";
      item.append(link);
    } else {
      item.append(document.createTextNode(text));
    }
    body.append(item);
  }
  const note = el(
    "p",
    "about-item",
    "完整来源、版本与许可证核对记录见仓库 LICENSES.md。本项目不收费、不商用。",
  );
  body.append(note);
  app.append(back, title, body);
}

/* ---------------- game view ---------------- */

/**
 * Size the canvas for the current viewport/container and the saved zoom
 * setting (M4a). Rendering only: level coordinates never change, and
 * pointer hit-testing maps through the canvas bounding rect, so clicks
 * stay exact at any size.
 */
function fitBoard(): void {
  if (session === null || renderer === null || boardWrapEl === null) return;
  const { cols, rows } = session.level.grid;
  const cssWidth = computeBoardCssWidth({
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    containerWidth: boardWrapEl.clientWidth,
    cols,
    rows,
    userScale: displaySettings.boardScale,
  });
  renderer.resize(cssWidth, session.level);
  // The overlay lives inside the frame, so the frame must track the
  // canvas CSS size exactly (copied from the canvas's own style, which
  // the renderer just set) — then overlay and canvas rects coincide.
  if (boardFrameEl !== null && boardCanvasEl !== null) {
    boardFrameEl.style.width = boardCanvasEl.style.width;
    boardFrameEl.style.height = boardCanvasEl.style.height;
  }
}

function setBoardScale(scale: number | null): void {
  displaySettings = {
    boardScale: scale === null ? null : clampBoardScale(scale),
  };
  saveSettings(displaySettings);
  updateZoomLabel();
  fitBoard();
  draw();
}

function updateZoomLabel(): void {
  const label = document.querySelector<HTMLSpanElement>("#zoom-label");
  if (label === null) return;
  label.textContent =
    displaySettings.boardScale === null
      ? "自动"
      : `${Math.round(displaySettings.boardScale * 100)}%`;
}

async function startGame(
  pool: PlayableWord[],
  wordIndex: number,
  origin?: GameOrigin,
): Promise<void> {
  if (origin !== undefined) gameOrigin = origin;
  // Kill any animation/timer still pending from the previous level first,
  // so its callbacks cannot fire against the new session.
  resetTransientState();
  currentPool = pool;
  currentWordIndex = wordIndex;
  const playable = pool[wordIndex] as PlayableWord;
  const word = toWord(playable);
  // Levels are fetched on demand for this word only (M5b lazy loading).
  const variants = await loadLevels(playable.id);
  if (variants.length === 0) throw new Error(`no levels for ${playable.id}`);
  const level = variants[Math.floor(Math.random() * variants.length)] as Level;
  session = createSession(level);
  sessionToken = newSessionToken();
  progress = recordGameStart(progress, word.id, Date.now(), sessionToken);
  saveProgress(progress);
  audioPlayer.preload([word.id]);

  app.replaceChildren();

  const topbar = el("div", "topbar");
  const back = el("button", "icon-btn", "‹");
  back.setAttribute("aria-label", "back to word list");
  back.addEventListener("click", () => returnToOrigin());
  const titles = el("div", "titles");
  titles.append(
    el("div", "level-name", `Level ${wordIndex + 1}`),
    el("div", "level-reading", `${word.text} · ${word.reading}`),
  );
  if (word.meaning_en !== undefined && word.meaning_en !== "") {
    titles.append(el("div", "level-meaning", word.meaning_en));
  }
  // Palette and settings are placeholders in M2 (no behaviour yet).
  const palette = el("button", "icon-btn", "🎨");
  palette.setAttribute("aria-label", "colour scheme (coming soon)");
  const settings = el("button", "icon-btn", "⚙");
  settings.setAttribute("aria-label", "settings (coming soon)");
  topbar.append(back, titles, palette, settings);

  const divider = el("hr", "divider");

  const statusRow = el("div", "status-row");
  const lives = el("div", "lives");
  lives.id = "lives";
  const hint = el("button", "hint-btn", "💡");
  hint.setAttribute("aria-label", "hint");
  hint.addEventListener("click", onHint);
  statusRow.append(lives, hint);

  const zoomRow = el("div", "zoom-row");
  const zoomOut = el("button", "zoom-btn", "−");
  zoomOut.setAttribute("aria-label", "zoom out board");
  zoomOut.addEventListener("click", () =>
    setBoardScale((displaySettings.boardScale ?? 1) - 0.1),
  );
  const zoomLabel = el("span", "zoom-label");
  zoomLabel.id = "zoom-label";
  const zoomIn = el("button", "zoom-btn", "+");
  zoomIn.setAttribute("aria-label", "zoom in board");
  zoomIn.addEventListener("click", () =>
    setBoardScale((displaySettings.boardScale ?? 1) + 0.1),
  );
  const zoomReset = el("button", "zoom-btn zoom-reset", "恢复默认");
  zoomReset.setAttribute("aria-label", "reset board size to auto");
  zoomReset.addEventListener("click", () => setBoardScale(null));
  zoomRow.append(zoomOut, zoomLabel, zoomIn, zoomReset);

  const wrap = el("div", "board-wrap");
  boardWrapEl = wrap;
  const frame = el("div", "board-frame");
  boardFrameEl = frame;
  const canvas = el("canvas");
  canvas.id = "board";
  boardCanvasEl = canvas;
  const overlay = el("div", "overlay");
  overlay.id = "overlay";
  overlay.hidden = true;
  frame.append(canvas, overlay);
  wrap.append(frame);

  app.append(topbar, divider, statusRow, zoomRow, wrap);

  renderer = new BoardRenderer(canvas);
  updateZoomLabel();
  fitBoard();
  canvas.addEventListener("pointerdown", onPointerDown);
  updateLives();
  void renderer.loadGlyph(word.id).then(() => draw());
  draw();
}

function currentWord(): Word {
  return toWord(currentPool[currentWordIndex] as PlayableWord);
}

function draw(): void {
  if (session === null || renderer === null) return;
  renderer.draw(session.level, session.state.alive, session.dots, {
    highlightId,
  });
}

function updateLives(): void {
  const lives = document.querySelector<HTMLDivElement>("#lives");
  if (lives === null || session === null) return;
  lives.replaceChildren();
  for (let i = 0; i < session.maxLives; i++) {
    const drop = el("span", i < session.lives ? "" : "spent", "💧");
    lives.append(drop);
  }
}

function showOverlay(kind: "won" | "lost"): void {
  const overlay = document.querySelector<HTMLDivElement>("#overlay");
  if (overlay === null || session === null) return;
  const word = currentWord();
  overlay.replaceChildren();
  overlay.append(
    el("div", "big", word.text),
    el("div", "reading", word.reading),
  );
  if (word.meaning_en !== undefined && word.meaning_en !== "") {
    overlay.append(el("div", "meaning", word.meaning_en));
  }
  overlay.append(
    el("div", "message", kind === "won" ? "🎉 过关！" : "水滴用完了…"),
  );
  const actions = el("div", "actions");
  if (kind === "won") {
    const next = el("button", "primary-btn", "下一关");
    next.addEventListener("click", () =>
      startGame(currentPool, (currentWordIndex + 1) % currentPool.length),
    );
    actions.append(next);
  } else {
    const retry = el("button", "primary-btn", "重来");
    retry.addEventListener("click", () =>
      startGame(currentPool, currentWordIndex),
    );
    actions.append(retry);
  }
  const toList = el(
    "button",
    "ghost-btn",
    gameOrigin === "library" ? "返回词库" : "返回首页",
  );
  toList.addEventListener("click", () => returnToOrigin());
  actions.append(toList);
  overlay.append(actions);
  overlay.hidden = false;
}

/* ---------------- input ---------------- */

function distanceToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  const t =
    lenSq === 0
      ? 0
      : Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}

function hitArrow(
  boardX: number,
  boardY: number,
  tol: number,
): Arrow | undefined {
  if (session === null) return undefined;
  const { cell } = session.level.grid;
  let best: Arrow | undefined;
  let bestDist = tol;
  for (const arrow of session.level.arrows) {
    if (!session.state.alive.has(arrow.id)) continue;
    for (let i = 0; i < arrow.cells.length; i++) {
      const c = arrow.cells[i] as [number, number];
      const cx = (c[0] + 0.5) * cell;
      const cy = (c[1] + 0.5) * cell;
      const next = arrow.cells[i + 1];
      const d =
        next === undefined
          ? Math.hypot(boardX - cx, boardY - cy)
          : distanceToSegment(
              boardX,
              boardY,
              cx,
              cy,
              (next[0] + 0.5) * cell,
              (next[1] + 0.5) * cell,
            );
      if (d < bestDist) {
        bestDist = d;
        best = arrow;
      }
    }
  }
  return best;
}

function onPointerDown(event: PointerEvent): void {
  if (session === null || renderer === null || animating) return;
  if (session.status !== "playing") return;
  const canvas = event.currentTarget as HTMLCanvasElement;
  const rect = canvas.getBoundingClientRect();
  const { cols, rows, cell } = session.level.grid;
  const boardW = cols * cell;
  const boardH = rows * cell;
  const boardX = ((event.clientX - rect.left) / rect.width) * boardW;
  const boardY = ((event.clientY - rect.top) / rect.height) * boardH;
  const tol = (HIT_TOLERANCE_CSS_PX / rect.width) * boardW;
  const arrow = hitArrow(boardX, boardY, tol);
  if (arrow === undefined) return;
  handleArrowClick(arrow);
}

function handleArrowClick(arrow: Arrow): void {
  if (session === null || renderer === null) return;
  // Capture the identities this animation belongs to: even if a callback
  // somehow runs late, it must not draw into a newer session/renderer.
  const ownSession = session;
  const ownRenderer = renderer;
  const word = currentWord();
  dotsBeforeFlight = session.dots.length;
  const result = clickArrow(session, arrow.id);
  if (result === "cleared") {
    audioPlayer.playWord(word.id);
    audioPlayer.playSfx("fly");
    const path = ownRenderer.flyPath(arrow);
    const exit = path?.exitDistance ?? 0;
    const duration = Math.max(
      250,
      Math.min(900, (exit / FLY_SPEED_PX_PER_SEC) * 1000),
    );
    animating = true;
    lifecycle.runAnimation(
      duration,
      (t) => {
        if (session !== ownSession || renderer !== ownRenderer) return;
        // Ease-out: fast start, gentle arrival.
        const eased = 1 - (1 - t) * (1 - t);
        ownRenderer.draw(
          ownSession.level,
          ownSession.state.alive,
          ownSession.dots.slice(0, dotsBeforeFlight),
          { flying: { arrow, tailAdvance: exit * eased } },
        );
      },
      () => {
        if (session !== ownSession || renderer !== ownRenderer) return;
        animating = false;
        draw();
        if (ownSession.status === "won") {
          progress = recordGameClear(
            progress,
            currentWord().id,
            sessionToken,
            Date.now(),
          );
          saveProgress(progress);
          audioPlayer.playSfx("win");
          showOverlay("won");
        }
      },
    );
  } else if (result === "blocked") {
    audioPlayer.playSfx("wrong");
    updateLives();
    animating = true;
    lifecycle.runAnimation(
      SHAKE_MS,
      (t) => {
        if (session !== ownSession || renderer !== ownRenderer) return;
        const offsetX = Math.sin(t * Math.PI * 6) * 3 * (1 - t);
        ownRenderer.draw(
          ownSession.level,
          ownSession.state.alive,
          ownSession.dots,
          {
            shaking: { arrowId: arrow.id, offsetX },
            highlightId,
          },
        );
      },
      () => {
        if (session !== ownSession || renderer !== ownRenderer) return;
        animating = false;
        draw();
        if (ownSession.status === "lost") showOverlay("lost");
      },
    );
  }
}

function onHint(): void {
  if (session === null || session.status !== "playing" || animating) return;
  const rng = mulberry32(Date.now() % 2147483647);
  const id = pickHint(session, rng);
  if (id === undefined) return;
  highlightId = id;
  draw();
  // Generation-guarded: leaving or restarting the level clears this timer,
  // so it can never erase a newer level's highlight.
  lifecycle.delay(HINT_MS, () => {
    highlightId = undefined;
    draw();
  });
}

/* Keep the canvas sized to the window (rotation, resize, URL bar show/hide). */
function onViewportChange(): void {
  if (session === null || renderer === null) return;
  fitBoard();
  draw();
}
window.addEventListener("resize", onViewportChange);
window.addEventListener("orientationchange", onViewportChange);
window.visualViewport?.addEventListener("resize", onViewportChange);

if (window.location.hash === "#about") {
  showAbout();
} else {
  showHome();
}
