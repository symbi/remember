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
  KNOWN_WORD_IDS,
  PLAYABLE_IDS,
  MVP_WORD_IDS,
  PLAYABLE_COUNTS,
  allPlayableWords,
  loadLevels,
  loadMask,
  playableWordById,
  playableWordsForLevel,
  toWord,
  type PlayableWord,
} from "./data";
import {
  addToPool,
  isAchieved,
  isInPool,
  loadStore,
  markRemembered,
  newSessionToken,
  recordGameClear,
  recordGameStart,
  removeFromPool,
  restoreFromAchievements,
  saveStore,
  type StoreData,
} from "./game-store";
import {
  DEFAULT_DAILY_SIZE,
  dateKeyLocal,
  dailyProgress,
  ensureDailyChallenge,
  nextDailyWordId,
  recordDailyClear,
  redrawDailyChallenge,
  DAILY_SIZES,
} from "./daily";
import {
  LEVELS,
  achievementCards,
  addableWords,
  filterPlayable,
  homeSummary,
  pickRandomAddable,
  pickRandomFromPool,
  poolCards,
} from "./library";
import {
  clampBoardScale,
  loadSettings,
  normalizeDifficulty,
  saveSettings,
  type DisplaySettings,
} from "./settings";
import { anchorsFromArrowCounts } from "./difficulty";
import {
  FallbackTransport,
  InlineTransport,
  PreviewController,
  WorkerTransport,
  createDebouncer,
  type PreviewOutcome,
} from "./gen-service";
import { AnimationLifecycle } from "./lifecycle";
import "./style.css";

/**
 * Web shell: a playful home (daily challenge, game library,
 * achievements, adventure levels), the personal game library, the
 * achievements collection and the Canvas game view (M5c).
 * Rules live in src/core (session/rules); this file only wires DOM,
 * pointer input and animations. Levels are fetched on demand per
 * word (M5b) — nothing is generated at runtime.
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

const ALL_PLAYABLE: PlayableWord[] = allPlayableWords();

function migrationContext() {
  return {
    knownWordIds: KNOWN_WORD_IDS,
    playableWordIds: PLAYABLE_IDS,
    mvpWordIds: MVP_WORD_IDS.filter((id) => playableWordById(id) !== undefined),
    now: Date.now(),
  };
}

/** The v2 game store (M5c); v1 data migrates on first load. */
let store: StoreData = loadStore(migrationContext());
function persist(): void {
  saveStore(store);
}
function reloadStore(): void {
  store = loadStore(migrationContext());
}

/** Active session token; clear counting is bound to it (game-store). */
let sessionToken = "";
/** The locked run (Issue #18): Retry replays exactly this level. */
let currentRun: {
  level: Level;
  difficulty: number;
  fallback: boolean;
} | null = null;
/** How many runs of word+difficulty already started this page session. */
const startedAttempts = new Map<string, number>();
/** Monotonic id of the visible setup screen; stale loads check it. */
let setupSeq = 0;

let previewController: PreviewController | null = null;
function genPreviewController(): PreviewController {
  if (previewController === null) {
    const worker = new WorkerTransport(
      () =>
        new Worker(new URL("./gen-worker.ts", import.meta.url), {
          type: "module",
        }),
    );
    previewController = new PreviewController(
      new FallbackTransport(worker, new InlineTransport()),
    );
  }
  return previewController;
}
const debouncePreview = createDebouncer(180);
let boardWrapEl: HTMLDivElement | null = null;
let boardFrameEl: HTMLDivElement | null = null;
let boardCanvasEl: HTMLCanvasElement | null = null;

let currentWordIndex = 0;
/** The level pool the current game rotates through. */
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

function todayKey(): string {
  return dateKeyLocal(new Date());
}

function formatDate(epochMs: number): string {
  const d = new Date(epochMs);
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}

/* ---------------- navigation ---------------- */

type GameOrigin = "home" | "library" | "achievements" | "daily";
let gameOrigin: GameOrigin = "home";

/** What the current game belongs to; drives the follow-up game. */
type GameContext =
  { kind: "daily" } | { kind: "level"; level: string } | { kind: "pool" };
let gameContext: GameContext = { kind: "pool" };

function returnToOrigin(): void {
  if (gameOrigin === "library") {
    showGameLibrary();
  } else if (gameOrigin === "achievements") {
    showAchievements();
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

function pageHeader(title: string, onBack: () => void): HTMLElement {
  const header = el("div", "library-header");
  const back = el("button", "icon-btn", "‹");
  back.setAttribute("aria-label", "back");
  back.addEventListener("click", onBack);
  header.append(back, el("h1", "library-title", title));
  return header;
}

/* ---------------- home view ---------------- */

function showHome(): void {
  clearView();
  reloadStore();
  const summary = homeSummary(ALL_PLAYABLE, store);
  const daily = ensureDailyChallenge(
    store,
    todayKey(),
    store.dailyChallenge?.size ?? DEFAULT_DAILY_SIZE,
    Math.random,
  );
  persist();
  const progress = dailyProgress(daily);

  app.append(el("h1", "select-title", "remember 🎈"));

  // --- Daily challenge hero ---
  const hero = el("section", "hero-card");
  hero.append(el("div", "hero-title", "☀️ Daily Challenge"));
  if (daily.wordIds.length === 0) {
    hero.append(el("p", "hero-text", "Your library is empty."));
    const go = el("button", "primary-btn hero-btn", "Add words →");
    go.addEventListener("click", () => showGameLibrary());
    hero.append(go);
  } else {
    const bar = el("div", "progress-bar");
    const fill = el("div", "progress-fill");
    fill.style.width = `${Math.round((progress.done / progress.total) * 100)}%`;
    bar.append(fill);
    hero.append(
      el(
        "div",
        "hero-text",
        progress.complete
          ? `🎉 All ${progress.total} done today!`
          : `${progress.done} / ${progress.total} done`,
      ),
      bar,
    );
    const sizeRow = el("div", "size-row");
    sizeRow.append(el("span", "size-label", "Per day:"));
    for (const size of DAILY_SIZES) {
      const pill = el(
        "button",
        size === daily.size ? "size-pill size-pill-active" : "size-pill",
        `${size}`,
      );
      pill.setAttribute("aria-label", `${size} words per day`);
      pill.addEventListener("click", () => {
        if (size === daily.size) return;
        redrawDailyChallenge(store, todayKey(), size, Math.random);
        persist();
        showHome();
      });
      sizeRow.append(pill);
    }
    hero.append(sizeRow);
    const actions = el("div", "hero-actions");
    const start = el(
      "button",
      "primary-btn hero-btn",
      progress.complete
        ? "Play again"
        : progress.done > 0
          ? "Continue →"
          : "Play →",
    );
    start.addEventListener("click", () => startDailyGame());
    const redraw = el("button", "ghost-btn", "Reroll");
    redraw.addEventListener("click", () => {
      redrawDailyChallenge(store, todayKey(), daily.size, Math.random);
      persist();
      showHome();
    });
    actions.append(start, redraw);
    hero.append(actions);
  }
  app.append(hero);

  // --- Game library & achievements entries ---
  const entries = el("div", "entry-row");
  const libraryCard = el("button", "entry-card entry-library");
  libraryCard.append(
    el("span", "entry-icon", "🎒"),
    el("span", "entry-name", "My Library"),
    el("span", "entry-detail", `${summary.poolCount} to practice`),
  );
  libraryCard.addEventListener("click", () => showGameLibrary());
  const achCard = el("button", "entry-card entry-achievements");
  achCard.append(
    el("span", "entry-icon", "🏆"),
    el("span", "entry-name", "Achievements"),
    el("span", "entry-detail", `${summary.achievedCount} remembered`),
  );
  achCard.addEventListener("click", () => showAchievements());
  entries.append(libraryCard, achCard);
  app.append(entries);

  // --- Adventure levels ---
  const cards = el("div", "level-list");
  for (const level of LEVELS) {
    const btn = el("button", `level-card lv-${level.toLowerCase()}`);
    btn.append(el("span", "level-name", `JLPT ${level}`));
    const playableCount = PLAYABLE_COUNTS[level] ?? 0;
    btn.append(
      el(
        "span",
        "level-detail",
        `${playableCount} playable · ${summary.poolByLevel[level] ?? 0} in library`,
      ),
      el("span", "level-cta", "Play →"),
    );
    btn.addEventListener("click", () => startLevelRandomGame(level));
    cards.append(btn);
  }
  app.append(cards);

  app.append(el("p", "source-note", "Progress is saved only in this browser."));
  const aboutLink = el("button", "about-link", "About & credits");
  aboutLink.addEventListener("click", () => {
    window.location.hash = "about";
    showAbout();
  });
  app.append(aboutLink);
  const settingsLink = el("button", "about-link", "⚙ Settings");
  settingsLink.addEventListener("click", () => showSettings());
  app.append(settingsLink);
}

/* ---------------- starting games ---------------- */

/** Start today's challenge at its first uncompleted word. */
function startDailyGame(): void {
  reloadStore();
  const daily = ensureDailyChallenge(
    store,
    todayKey(),
    store.dailyChallenge?.size ?? DEFAULT_DAILY_SIZE,
    Math.random,
  );
  persist();
  const pool = daily.wordIds
    .map((id) => playableWordById(id))
    .filter((w): w is PlayableWord => w !== undefined);
  if (pool.length === 0) return;
  const nextId = nextDailyWordId(daily) ?? daily.wordIds[0];
  const index = Math.max(
    0,
    pool.findIndex((w) => w.id === nextId),
  );
  audioPlayer.unlock();
  void showSetup(pool, index, "daily", { kind: "daily" });
}

/** Random game from one level's playable words (auto-adds to pool). */
function startLevelRandomGame(level: string): void {
  reloadStore();
  const candidates = playableWordsForLevel(level).filter(
    (w) => !isAchieved(store, w.id),
  );
  if (candidates.length === 0) return;
  const pick = candidates[
    Math.floor(Math.random() * candidates.length)
  ] as PlayableWord;
  if (!isInPool(store, pick.id)) {
    addToPool(store, [pick.id], Date.now());
    persist();
  }
  const pool = playableWordsForLevel(level);
  const index = pool.findIndex((w) => w.id === pick.id);
  audioPlayer.unlock();
  void showSetup(pool, index, "home", { kind: "level", level });
}

/** Random game from the whole game pool. */
function startPoolRandomGame(): void {
  reloadStore();
  const pick = pickRandomFromPool(ALL_PLAYABLE, store, Math.random);
  if (pick === null) return;
  const pool = ALL_PLAYABLE.filter((w) => isInPool(store, w.id));
  const index = pool.findIndex((w) => w.id === pick.id);
  audioPlayer.unlock();
  void showSetup(pool, index, "library", { kind: "pool" });
}

/** Play one specific pool word (from the game library page). */
function startPoolWord(wordId: string): void {
  reloadStore();
  const pool = ALL_PLAYABLE.filter((w) => isInPool(store, w.id));
  const index = pool.findIndex((w) => w.id === wordId);
  if (index < 0) return;
  audioPlayer.unlock();
  void showSetup(pool, index, "library", { kind: "pool" });
}

/** The follow-up game for "Keep practicing" / after archiving. */
function startNextGame(): void {
  if (gameContext.kind === "daily") {
    const daily = store.dailyChallenge;
    if (daily !== null && nextDailyWordId(daily) !== null) {
      startDailyGame();
      return;
    }
    showHome();
    return;
  }
  if (gameContext.kind === "level") {
    startLevelRandomGame(gameContext.level);
    return;
  }
  // Pool context: another random pool word, else back to the library.
  if (Object.keys(store.gamePool).length > 0) {
    startPoolRandomGame();
  } else {
    returnToOrigin();
  }
}

/* ---------------- game library view ---------------- */

const PICKER_PAGE_SIZE = 60;
let pickerLevel: string | null = null;
let pickerQuery = "";
let pickerShown = PICKER_PAGE_SIZE;

function showGameLibrary(): void {
  clearView();
  reloadStore();
  app.append(pageHeader("🎒 My Library", () => showHome()));
  const summary = homeSummary(ALL_PLAYABLE, store);
  const randomBtn = el(
    "button",
    "primary-btn hero-btn",
    "🎲 Play a random word",
  );
  randomBtn.disabled = summary.poolCount === 0;
  randomBtn.addEventListener("click", () => startPoolRandomGame());
  app.append(randomBtn);

  for (const level of LEVELS) {
    const section = el("section", "pool-section");
    const cards = poolCards(ALL_PLAYABLE, store, level);
    const addable = addableWords(playableWordsForLevel(level), store);
    const head = el("div", "pool-head");
    head.append(
      el("span", "pool-level", `${level} · ${cards.length} to practice`),
    );
    const addRow = el("div", "add-row");
    const addAll = el("button", "ghost-btn", "Add all");
    addAll.disabled = addable.length === 0;
    addAll.addEventListener("click", () => {
      addToPool(
        store,
        addable.map((w) => w.id),
        Date.now(),
      );
      persist();
      showGameLibrary();
    });
    const add10 = el("button", "ghost-btn", "Random +10");
    add10.disabled = addable.length === 0;
    add10.addEventListener("click", () => {
      addToPool(
        store,
        pickRandomAddable(
          playableWordsForLevel(level),
          store,
          10,
          Math.random,
        ).map((w) => w.id),
        Date.now(),
      );
      persist();
      showGameLibrary();
    });
    const add20 = el("button", "ghost-btn", "Random +20");
    add20.disabled = addable.length === 0;
    add20.addEventListener("click", () => {
      addToPool(
        store,
        pickRandomAddable(
          playableWordsForLevel(level),
          store,
          20,
          Math.random,
        ).map((w) => w.id),
        Date.now(),
      );
      persist();
      showGameLibrary();
    });
    const pick = el(
      "button",
      "ghost-btn",
      pickerLevel === level ? "Hide" : "Pick words",
    );
    pick.disabled = addable.length === 0 && pickerLevel !== level;
    pick.addEventListener("click", () => {
      pickerLevel = pickerLevel === level ? null : level;
      pickerQuery = "";
      pickerShown = PICKER_PAGE_SIZE;
      showGameLibrary();
    });
    addRow.append(addAll, add10, add20, pick);
    section.append(head, addRow);

    if (pickerLevel === level) {
      section.append(pickerEl(level));
    }

    if (cards.length === 0) {
      section.append(el("p", "empty-note", "No words yet."));
    } else {
      const grid = el("div", "word-grid");
      for (const card of cards) {
        grid.append(poolCardEl(card.word, card.gamesPlayed, card.clears));
      }
      section.append(grid);
    }
    app.append(section);
  }
}

function poolCardEl(
  word: PlayableWord,
  gamesPlayed: number,
  clears: number,
): HTMLElement {
  const card = el("div", "word-card");
  const main = el("div", "word-main");
  main.append(
    el("span", "word-text", word.text),
    el("span", "word-reading", word.reading),
    el("span", "word-meaning", word.meaningEn),
    el(
      "span",
      "word-counts",
      gamesPlayed > 0
        ? `Played ${gamesPlayed} · Cleared ${clears}`
        : "Not played yet",
    ),
  );
  const actions = el("div", "word-actions");
  const play = el("button", "play-btn", "▶ Play");
  play.addEventListener("click", () => startPoolWord(word.id));
  const remove = el("button", "mini-btn", "Remove");
  remove.addEventListener("click", () => {
    removeFromPool(store, word.id);
    persist();
    showGameLibrary();
  });
  actions.append(play, remove);
  card.append(main, actions);
  return card;
}

function pickerEl(level: string): HTMLElement {
  const wrap = el("div", "picker");
  const search = document.createElement("input");
  search.className = "library-search";
  search.type = "search";
  search.placeholder = "Search words…";
  search.setAttribute("aria-label", "Search words to add");
  search.value = pickerQuery;
  const grid = el("div", "word-grid");
  const more = el("button", "ghost-btn library-more", "Show more");
  const count = el("div", "library-count");
  wrap.append(search, count, grid, more);

  const render = () => {
    reloadStore();
    const matches = filterPlayable(
      addableWords(playableWordsForLevel(level), store),
      pickerQuery,
    );
    const visible = matches.slice(0, pickerShown);
    count.textContent = `${matches.length} available`;
    grid.replaceChildren(
      ...visible.map((word) => {
        const card = el("div", "word-card");
        const main = el("div", "word-main");
        main.append(
          el("span", "word-text", word.text),
          el("span", "word-reading", word.reading),
          el("span", "word-meaning", word.meaningEn),
        );
        const add = el("button", "play-btn", "+ Add");
        add.addEventListener("click", () => {
          addToPool(store, [word.id], Date.now());
          persist();
          render();
          // Refresh the section header counts behind the picker.
          showGameLibraryKeepPicker(level);
        });
        card.append(main, add);
        return card;
      }),
    );
    more.hidden = visible.length >= matches.length;
  };
  search.addEventListener("input", () => {
    pickerQuery = search.value;
    pickerShown = PICKER_PAGE_SIZE;
    render();
  });
  more.addEventListener("click", () => {
    pickerShown += PICKER_PAGE_SIZE;
    render();
  });
  render();
  return wrap;
}

/** Re-render the library page while keeping the picker open. */
function showGameLibraryKeepPicker(level: string): void {
  pickerLevel = level;
  showGameLibrary();
}

/* ---------------- achievements view ---------------- */

function showAchievements(): void {
  clearView();
  reloadStore();
  app.append(pageHeader("🏆 Achievements", () => showHome()));
  const summary = homeSummary(ALL_PLAYABLE, store);
  app.append(el("p", "source-note", `${summary.achievedCount} remembered`));
  if (summary.achievedCount === 0) {
    app.append(
      el(
        "p",
        "empty-note",
        "Nothing yet. Clear a word and tap \u201cI remembered it\u201d to start collecting.",
      ),
    );
    return;
  }
  for (const level of LEVELS) {
    const cards = achievementCards(ALL_PLAYABLE, store, level);
    if (cards.length === 0) continue;
    const section = el("section", "pool-section");
    const head = el("div", "pool-head");
    head.append(
      el("span", "pool-level", `${level} · ${cards.length} remembered`),
    );
    const restoreAll = el("button", "ghost-btn", "Restore all");
    restoreAll.addEventListener("click", () => {
      for (const card of cards) {
        restoreFromAchievements(store, card.word.id, Date.now());
      }
      persist();
      showAchievements();
    });
    head.append(restoreAll);
    section.append(head);
    const grid = el("div", "word-grid");
    for (const card of cards) {
      const item = el("div", "word-card ach-card-item");
      const main = el("div", "word-main");
      main.append(
        el("span", "word-text", `🏅 ${card.word.text}`),
        el("span", "word-reading", card.word.reading),
        el("span", "word-meaning", card.word.meaningEn),
        el(
          "span",
          "word-counts",
          `Remembered ${card.achievedAt > 0 ? formatDate(card.achievedAt) : "earlier"} · Played ${card.gamesPlayed} · Cleared ${card.clears}`,
        ),
      );
      const actions = el("div", "word-actions");
      const listen = el("button", "mini-btn", "🔊 Listen");
      listen.addEventListener("click", () => {
        audioPlayer.unlock();
        audioPlayer.playWord(card.word.id);
      });
      const restore = el("button", "play-btn", "Practice again");
      restore.addEventListener("click", () => {
        restoreFromAchievements(store, card.word.id, Date.now());
        persist();
        showAchievements();
      });
      actions.append(listen, restore);
      item.append(main, actions);
      grid.append(item);
    }
    section.append(grid);
    app.append(section);
  }
}

/* ---------------- about view ---------------- */

function showAbout(): void {
  clearView();
  const back = el("button", "icon-btn", "‹");
  back.setAttribute("aria-label", "back to home");
  back.addEventListener("click", () => {
    window.location.hash = "";
    showHome();
  });
  const title = el("h1", "select-title", "About & credits");
  const body = el("div", "about-body");
  const lines: Array<[string, string, string?]> = [
    [
      "Word lists",
      "OpenJLPT JLPT N1-N5 lists (CC BY-SA 4.0). Community-compiled — not an official JLPT list.",
    ],
    [
      "Pronunciation",
      "Tofugu / WaniKani recordings (CC BY-SA 4.0), voices Kenichi and Kyoko. Credit: Tofugu, WaniKani",
      "https://creativecommons.org/licenses/by-sa/4.0/",
    ],
    ["Kanji glyphs", "Noto Sans JP (SIL Open Font License 1.1)"],
    ["Sound effects", "Synthesized in-app with Web Audio."],
    [
      "Your data",
      "Saved only in this browser (localStorage). No account, no sync.",
    ],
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
  body.append(
    el(
      "p",
      "about-item",
      "Full sources and license records: LICENSES.md in the project repository. Free and non-commercial.",
    ),
  );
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
    ...displaySettings,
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
      ? "Auto"
      : `${Math.round(displaySettings.boardScale * 100)}%`;
}

/* ---------------- setup view (Issue #18) ---------------- */

/**
 * Pre-game setup: word preview + continuous difficulty slider.
 * Entering setup creates NO session and records NO game start; only
 * the Start button locks a level and begins a run (startRun).
 */
async function showSetup(
  pool: PlayableWord[],
  wordIndex: number,
  origin?: GameOrigin,
  context?: GameContext,
): Promise<void> {
  if (origin !== undefined) gameOrigin = origin;
  if (context !== undefined) gameContext = context;
  const mySetup = ++setupSeq;
  resetTransientState();
  currentPool = pool;
  currentWordIndex = wordIndex;
  const playable = pool[wordIndex] as PlayableWord;
  const word = toWord(playable);
  const [variants, mask] = await Promise.all([
    loadLevels(playable.id),
    loadMask(playable.id),
  ]);
  if (mySetup !== setupSeq) return; // a newer view took over meanwhile
  if (variants.length === 0) throw new Error(`no levels for ${playable.id}`);
  const anchors = anchorsFromArrowCounts(variants.map((v) => v.arrows.length));
  const attemptKey = (d: number) => `${playable.id}|${d}`;
  let difficulty = displaySettings.defaultDifficulty;
  let outcome: PreviewOutcome | null = null;

  clearView();
  const topbar = el("div", "topbar");
  const back = el("button", "icon-btn", "‹");
  back.setAttribute("aria-label", "back");
  back.addEventListener("click", () => {
    setupSeq++;
    returnToOrigin();
  });
  const titles = el("div", "titles");
  titles.append(
    el("div", "level-name", playable.level),
    el("div", "level-reading", `${word.text} · ${word.reading}`),
  );
  if (word.meaning_en !== undefined && word.meaning_en !== "") {
    titles.append(el("div", "level-meaning", word.meaning_en));
  }
  topbar.append(back, titles);
  app.append(topbar, el("hr", "divider"));

  const wrap = el("div", "board-wrap");
  const frame = el("div", "board-frame");
  const canvas = el("canvas");
  canvas.id = "preview-board";
  frame.append(canvas);
  wrap.append(frame);
  app.append(wrap);
  const previewRenderer = new BoardRenderer(canvas);
  void previewRenderer.loadGlyph(word.id);

  const status = el("p", "setup-status", "Preparing preview…");
  status.id = "setup-status";
  app.append(status);

  const sliderBlock = el("div", "difficulty-block");
  const valueLine = el("div", "difficulty-value");
  const slider = document.createElement("input");
  slider.type = "range";
  slider.min = "0";
  slider.max = "100";
  slider.step = "1";
  slider.value = `${difficulty}`;
  slider.className = "difficulty-slider";
  slider.id = "difficulty-slider";
  slider.setAttribute("aria-label", "arrow difficulty");
  const ticks = el("div", "difficulty-ticks");
  ticks.append(
    el("span", "", "Easy"),
    el("span", "", "Default"),
    el("span", "", "Hard"),
  );
  sliderBlock.append(valueLine, slider, ticks);
  app.append(sliderBlock);

  const startBtn = el("button", "primary-btn hero-btn", "Start →");
  startBtn.id = "setup-start";
  (startBtn as HTMLButtonElement).disabled = true;
  app.append(startBtn);

  const drawPreview = (level: Level): void => {
    const cssWidth = computeBoardCssWidth({
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      containerWidth: wrap.clientWidth || window.innerWidth,
      cols: level.grid.cols,
      rows: level.grid.rows,
      userScale: displaySettings.boardScale,
    });
    previewRenderer.resize(cssWidth, level);
    frame.style.width = canvas.style.width;
    frame.style.height = canvas.style.height;
    const alive = new Set(level.arrows.map((a) => a.id));
    previewRenderer.draw(level, alive, []);
  };

  const renderStatus = (): void => {
    valueLine.textContent = `Difficulty ${difficulty}`;
    if (outcome === null) {
      status.textContent = "Generating preview…";
      return;
    }
    if (outcome.status === "generated") {
      status.textContent = `${outcome.result.arrows} arrows · generated for difficulty ${difficulty}`;
    } else if (outcome.status === "fallback") {
      status.textContent =
        `Couldn't generate difficulty ${difficulty} — showing the closest saved layout ` +
        `(${outcome.arrows} arrows, target was ${outcome.targetArrows}).`;
    }
  };

  const requestPreview = (d: number): void => {
    outcome = null;
    (startBtn as HTMLButtonElement).disabled = true;
    renderStatus();
    void genPreviewController()
      .request({
        wordId: playable.id,
        mask,
        difficulty: d,
        attempt: startedAttempts.get(attemptKey(d)) ?? 0,
        anchors,
        variants,
      })
      .then((result) => {
        if (mySetup !== setupSeq) return;
        if (result.status === "stale") return;
        outcome = result;
        drawPreview(
          result.status === "generated" ? result.result.level : result.level,
        );
        renderStatus();
        (startBtn as HTMLButtonElement).disabled = false;
      });
  };

  slider.addEventListener("input", () => {
    difficulty = normalizeDifficulty(Number(slider.value));
    renderStatus();
    debouncePreview(() => {
      if (mySetup === setupSeq) requestPreview(difficulty);
    });
  });

  startBtn.addEventListener("click", () => {
    if (outcome === null || outcome.status === "stale") return;
    const level =
      outcome.status === "generated" ? outcome.result.level : outcome.level;
    const key = attemptKey(difficulty);
    startedAttempts.set(key, (startedAttempts.get(key) ?? 0) + 1);
    startRun(level, {
      difficulty,
      fallback: outcome.status === "fallback",
    });
  });

  renderStatus();
  requestPreview(difficulty);
}

/* ---------------- settings view (Issue #18) ---------------- */

function showSettings(): void {
  clearView();
  app.append(pageHeader("⚙ Settings", () => showHome()));
  const block = el("div", "difficulty-block");
  block.append(el("div", "pool-level", "Default difficulty"));
  const valueLine = el(
    "div",
    "difficulty-value",
    `Difficulty ${displaySettings.defaultDifficulty}`,
  );
  const slider = document.createElement("input");
  slider.type = "range";
  slider.min = "0";
  slider.max = "100";
  slider.step = "1";
  slider.value = `${displaySettings.defaultDifficulty}`;
  slider.className = "difficulty-slider";
  slider.setAttribute("aria-label", "default arrow difficulty");
  const ticks = el("div", "difficulty-ticks");
  ticks.append(
    el("span", "", "Easy"),
    el("span", "", "Default"),
    el("span", "", "Hard"),
  );
  slider.addEventListener("input", () => {
    const value = normalizeDifficulty(Number(slider.value));
    displaySettings = { ...displaySettings, defaultDifficulty: value };
    saveSettings(displaySettings);
    valueLine.textContent = `Difficulty ${value}`;
  });
  block.append(valueLine, slider, ticks);
  app.append(block);
  app.append(
    el(
      "p",
      "source-note",
      "New games start from this difficulty. Changing it never rewrites a run in progress. Board size is adjusted on the game screen (− / + / Reset).",
    ),
  );
}

/* ---------------- game view ---------------- */

/**
 * Begin a run with an already-chosen level (Issue #18): the ONLY path
 * that creates a session and records a game start. Retry calls this
 * with the locked level, so a run's layout and difficulty never drift.
 */
function startRun(
  level: Level,
  meta: { difficulty: number; fallback: boolean },
): void {
  currentRun = { level, difficulty: meta.difficulty, fallback: meta.fallback };
  const playable = currentPool[currentWordIndex] as PlayableWord;
  const word = toWord(playable);
  // Kill any animation/timer still pending from the previous level first,
  // so its callbacks cannot fire against the new session.
  resetTransientState();
  session = createSession(level);
  sessionToken = newSessionToken();
  store = recordGameStart(store, word.id, Date.now(), sessionToken);
  persist();
  audioPlayer.preload([word.id]);

  app.replaceChildren();

  const topbar = el("div", "topbar");
  const back = el("button", "icon-btn", "‹");
  back.setAttribute("aria-label", "back");
  back.addEventListener("click", () => returnToOrigin());
  const titles = el("div", "titles");
  titles.append(
    el("div", "level-name", playable.level),
    el("div", "level-reading", `${word.text} · ${word.reading}`),
  );
  if (word.meaning_en !== undefined && word.meaning_en !== "") {
    titles.append(el("div", "level-meaning", word.meaning_en));
  }
  titles.append(
    el(
      "div",
      "level-meaning",
      meta.fallback
        ? `Difficulty ${meta.difficulty} · closest saved layout · ${level.arrows.length} arrows`
        : `Difficulty ${meta.difficulty} · ${level.arrows.length} arrows`,
    ),
  );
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
  const zoomReset = el("button", "zoom-btn zoom-reset", "Reset");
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
  if (kind === "won") {
    const confetti = el("div", "confetti");
    for (let i = 0; i < 12; i++) {
      const piece = el("span", "confetti-piece");
      piece.style.setProperty("--x", `${(i % 6) * 18 - 45}%`);
      piece.style.setProperty("--d", `${(i % 5) * 0.12}s`);
      confetti.append(piece);
    }
    overlay.append(confetti);
  }
  overlay.append(
    el("div", "big", word.text),
    el("div", "reading", word.reading),
  );
  if (word.meaning_en !== undefined && word.meaning_en !== "") {
    overlay.append(el("div", "meaning", word.meaning_en));
  }
  const listen = el("button", "ghost-btn overlay-listen", "🔊 Listen");
  listen.addEventListener("click", () => {
    audioPlayer.unlock();
    audioPlayer.playWord(word.id);
  });
  overlay.append(listen);
  overlay.append(
    el("div", "message", kind === "won" ? "🎉 Clear!" : "Out of drops…"),
  );
  const actions = el("div", "actions");
  if (kind === "won") {
    // The three explicit post-clear choices (D-010/D-015). Clearing
    // alone changes NOTHING about pool/achievement membership.
    const keep = el("button", "primary-btn", "Keep practicing");
    keep.addEventListener("click", () => startNextGame());
    const remembered = el(
      "button",
      "primary-btn btn-remembered",
      "I remembered it 🏆",
    );
    remembered.addEventListener("click", () => {
      markRemembered(store, word.id, Date.now());
      persist();
      startNextGame();
    });
    const later = el("button", "ghost-btn", "Decide later");
    later.addEventListener("click", () => returnToOrigin());
    actions.append(keep, remembered, later);
  } else {
    const retry = el("button", "primary-btn", "Try again");
    retry.addEventListener("click", () => {
      if (currentRun === null) return;
      startRun(currentRun.level, {
        difficulty: currentRun.difficulty,
        fallback: currentRun.fallback,
      });
    });
    const toList = el("button", "ghost-btn", "Back");
    toList.addEventListener("click", () => returnToOrigin());
    actions.append(retry, toList);
  }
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
          store = recordGameClear(store, word.id, sessionToken, Date.now());
          // Daily progress counts today's actual clear of a challenge
          // word, once (daily.ts enforces both).
          if (gameContext.kind === "daily") {
            recordDailyClear(store, word.id, todayKey());
          }
          persist();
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
