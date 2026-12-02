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
  KNOWN_WORD_IDS,
  PLAYABLE_IDS,
  MVP_WORD_IDS,
  PLAYABLE_COUNTS,
  allPlayableWords,
  loadLevels,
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
  saveSettings,
  type DisplaySettings,
} from "./settings";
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

/** What the current game belongs to; drives "继续练习" behaviour. */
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

  app.append(
    el("h1", "select-title", "remember 🎈"),
    el("p", "select-subtitle", "每天玩几分钟，把日语单词一个个记住！"),
  );

  // --- Daily challenge hero ---
  const hero = el("section", "hero-card");
  hero.append(el("div", "hero-title", "☀️ 今日挑战"));
  if (daily.wordIds.length === 0) {
    hero.append(
      el(
        "p",
        "hero-text",
        "你的游戏库还是空的。先去游戏库添加几个单词，今天的挑战就会出现在这里！",
      ),
    );
    const go = el("button", "primary-btn hero-btn", "去添加单词 →");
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
          ? `🎉 今天的 ${progress.total} 个单词全部完成，太棒了！`
          : `已完成 ${progress.done} / ${progress.total} 个单词`,
      ),
      bar,
    );
    const sizeRow = el("div", "size-row");
    sizeRow.append(el("span", "size-label", "每天词数："));
    for (const size of DAILY_SIZES) {
      const pill = el(
        "button",
        size === daily.size ? "size-pill size-pill-active" : "size-pill",
        `${size}`,
      );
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
        ? "再玩一遍今日单词"
        : progress.done > 0
          ? "继续今日挑战 →"
          : "开始今日挑战 →",
    );
    start.addEventListener("click", () => startDailyGame());
    const redraw = el("button", "ghost-btn", "重新抽取");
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
    el("span", "entry-name", "我的游戏库"),
    el("span", "entry-detail", `待练习 ${summary.poolCount} 词`),
  );
  libraryCard.addEventListener("click", () => showGameLibrary());
  const achCard = el("button", "entry-card entry-achievements");
  achCard.append(
    el("span", "entry-icon", "🏆"),
    el("span", "entry-name", "成就收藏"),
    el("span", "entry-detail", `已记住 ${summary.achievedCount} 词`),
  );
  achCard.addEventListener("click", () => showAchievements());
  entries.append(libraryCard, achCard);
  app.append(entries);

  // --- Adventure levels ---
  app.append(el("h2", "section-title", "冒险等级"));
  const cards = el("div", "level-list");
  for (const level of LEVELS) {
    const btn = el("button", `level-card lv-${level.toLowerCase()}`);
    btn.append(el("span", "level-name", `JLPT ${level}`));
    const playableCount = PLAYABLE_COUNTS[level] ?? 0;
    btn.append(
      el(
        "span",
        "level-detail",
        `收录 ${CATALOG_COUNTS[level] ?? 0} 词 · 可玩 ${playableCount} 词 · 在库 ${summary.poolByLevel[level] ?? 0} 词`,
      ),
      el("span", "level-cta", "随机开始一关 →"),
    );
    btn.addEventListener("click", () => startLevelRandomGame(level));
    cards.append(btn);
  }
  app.append(cards);

  app.append(
    el(
      "p",
      "source-note",
      "进度保存在这台设备的浏览器里，换浏览器或设备不会自动同步。词表来源：OpenJLPT（社区整理，非 JLPT 官方词表）。「可玩」指已生成关卡、现在就能玩的单词。",
    ),
  );
  const aboutLink = el("button", "about-link", "About / 致谢");
  aboutLink.addEventListener("click", () => {
    window.location.hash = "about";
    showAbout();
  });
  app.append(aboutLink);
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
  void startGame(pool, index, "daily", { kind: "daily" });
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
  void startGame(pool, index, "home", { kind: "level", level });
}

/** Random game from the whole game pool. */
function startPoolRandomGame(): void {
  reloadStore();
  const pick = pickRandomFromPool(ALL_PLAYABLE, store, Math.random);
  if (pick === null) return;
  const pool = ALL_PLAYABLE.filter((w) => isInPool(store, w.id));
  const index = pool.findIndex((w) => w.id === pick.id);
  audioPlayer.unlock();
  void startGame(pool, index, "library", { kind: "pool" });
}

/** Play one specific pool word (from the game library page). */
function startPoolWord(wordId: string): void {
  reloadStore();
  const pool = ALL_PLAYABLE.filter((w) => isInPool(store, w.id));
  const index = pool.findIndex((w) => w.id === wordId);
  if (index < 0) return;
  audioPlayer.unlock();
  void startGame(pool, index, "library", { kind: "pool" });
}

/** The follow-up game for "继续练习" / after archiving, per context. */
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
  app.append(pageHeader("🎒 我的游戏库", () => showHome()));
  const summary = homeSummary(ALL_PLAYABLE, store);
  app.append(
    el(
      "p",
      "source-note",
      `游戏库里有 ${summary.poolCount} 个待练习单词。只有真正可玩的单词（共 525 个）可以加入；通关不会自动算学会，记住的词由你在通关后亲手确认。`,
    ),
  );

  const randomBtn = el(
    "button",
    "primary-btn hero-btn",
    "🎲 从游戏库随机开始一关",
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
      el(
        "span",
        "pool-level",
        `${level} · 在库 ${cards.length} / 可玩 ${PLAYABLE_COUNTS[level] ?? 0}`,
      ),
    );
    const addRow = el("div", "add-row");
    const addAll = el("button", "ghost-btn", "加入本级全部");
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
    const add10 = el("button", "ghost-btn", "随机 +10");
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
    const add20 = el("button", "ghost-btn", "随机 +20");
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
      pickerLevel === level ? "收起挑选" : "自己挑选",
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
      section.append(el("p", "empty-note", "这个等级还没有加入单词。"));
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
        ? `玩过 ${gamesPlayed} 次 · 通关 ${clears} 次`
        : "还没玩过",
    ),
  );
  const actions = el("div", "word-actions");
  const play = el("button", "play-btn", "▶ 玩");
  play.addEventListener("click", () => startPoolWord(word.id));
  const remove = el("button", "mini-btn", "移除");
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
  search.placeholder = "搜索：汉字 / 假名 / 英文释义";
  search.setAttribute("aria-label", "搜索可加入的单词");
  search.value = pickerQuery;
  const grid = el("div", "word-grid");
  const more = el("button", "ghost-btn library-more", "显示更多");
  const count = el("div", "library-count");
  wrap.append(search, count, grid, more);

  const render = () => {
    reloadStore();
    const matches = filterPlayable(
      addableWords(playableWordsForLevel(level), store),
      pickerQuery,
    );
    const visible = matches.slice(0, pickerShown);
    count.textContent = `可加入 ${matches.length} 词 · 已显示 ${visible.length} 词`;
    grid.replaceChildren(
      ...visible.map((word) => {
        const card = el("div", "word-card");
        const main = el("div", "word-main");
        main.append(
          el("span", "word-text", word.text),
          el("span", "word-reading", word.reading),
          el("span", "word-meaning", word.meaningEn),
        );
        const add = el("button", "play-btn", "＋ 加入");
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
  app.append(pageHeader("🏆 成就收藏", () => showHome()));
  const summary = homeSummary(ALL_PLAYABLE, store);
  app.append(
    el(
      "p",
      "source-note",
      `你已经亲手确认记住 ${summary.achievedCount} 个单词。收藏不会删除游戏记录；恢复到游戏库后可以继续练习。`,
    ),
  );
  if (summary.achievedCount === 0) {
    app.append(
      el(
        "p",
        "empty-note",
        "还没有收藏。通关后点「我已经记住了」，单词就会来到这里。",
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
      el("span", "pool-level", `${level} · 已记住 ${cards.length} 词`),
    );
    const restoreAll = el("button", "ghost-btn", "全部恢复到游戏库");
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
          `获得日期 ${card.achievedAt > 0 ? formatDate(card.achievedAt) : "早期记录"} · 玩过 ${card.gamesPlayed} 次 · 通关 ${card.clears} 次`,
        ),
      );
      const actions = el("div", "word-actions");
      const listen = el("button", "mini-btn", "🔊 读音");
      listen.addEventListener("click", () => {
        audioPlayer.unlock();
        audioPlayer.playWord(card.word.id);
      });
      const restore = el("button", "play-btn", "恢复练习");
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
  const title = el("h1", "select-title", "About / 致谢");
  const body = el("div", "about-body");
  const lines: Array<[string, string, string?]> = [
    [
      "词表",
      "OpenJLPT JLPT N1–N5 词表（CC BY-SA 4.0，社区整理、非 JLPT 官方词表）；五个级别均可游玩",
    ],
    [
      "单词读音",
      "Tofugu / WaniKani 旧词汇发音库（CC BY-SA 4.0），男声 Kenichi 与女声 Kyoko；署名：Tofugu、WaniKani",
      "https://creativecommons.org/licenses/by-sa/4.0/",
    ],
    ["汉字字形", "Noto Sans JP（SIL Open Font License 1.1）"],
    ["游戏音效", "本项目用 Web Audio 现场合成，无第三方素材"],
    [
      "存档",
      "游戏进度、游戏库、成就与每日挑战都保存在这台设备的浏览器本地（localStorage），换浏览器或设备不会自动同步，也没有账号系统。",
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
      "完整来源、版本与许可证核对记录见仓库 LICENSES.md。本项目不收费、不商用。",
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
  context?: GameContext,
): Promise<void> {
  if (origin !== undefined) gameOrigin = origin;
  if (context !== undefined) gameContext = context;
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
  const listen = el("button", "ghost-btn overlay-listen", "🔊 听读音");
  listen.addEventListener("click", () => {
    audioPlayer.unlock();
    audioPlayer.playWord(word.id);
  });
  overlay.append(listen);
  overlay.append(
    el("div", "message", kind === "won" ? "🎉 过关！" : "水滴用完了…"),
  );
  const actions = el("div", "actions");
  if (kind === "won") {
    // The three explicit post-clear choices (D-010/D-015). Clearing
    // alone changes NOTHING about pool/achievement membership.
    const keep = el("button", "primary-btn", "继续练习");
    keep.addEventListener("click", () => startNextGame());
    const remembered = el(
      "button",
      "primary-btn btn-remembered",
      "我已经记住了 🏆",
    );
    remembered.addEventListener("click", () => {
      markRemembered(store, word.id, Date.now());
      persist();
      startNextGame();
    });
    const later = el("button", "ghost-btn", "稍后决定");
    later.addEventListener("click", () => returnToOrigin());
    actions.append(keep, remembered, later);
  } else {
    const retry = el("button", "primary-btn", "重来");
    retry.addEventListener("click", () =>
      startGame(currentPool, currentWordIndex),
    );
    const toList = el("button", "ghost-btn", "返回");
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
