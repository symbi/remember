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
import {
  contactTimeFraction,
  kanaHalfWidth,
  kanaLabelSpot,
  sensesOf,
  kanaLabelVisual,
  KANA_FADE_MS,
  KANA_HALF_HEIGHT,
  KANA_HOLD_MS,
  type KanaLabelSpot,
} from "../render/kana-label";
import { computeRayPreview } from "../render/ray-preview";
import {
  assignArrowsToComponents,
  completedUnitIndices,
  unitWatchers,
  unitsOf,
  type WordComponents,
} from "../render/component-map";
import { computeBoardCssWidth } from "./board-size";
import { romajiOf } from "./romaji";
import { PressMachine } from "./press";
import {
  KNOWN_WORD_IDS,
  PLAYABLE_IDS,
  MVP_WORD_IDS,
  PLAYABLE_COUNTS,
  allPlayableWords,
  loadComponents,
  loadLevels,
  loadMask,
  playableWordById,
  playableWordsForLevel,
  toWord,
  type PlayableWord,
} from "./data";
import {
  anchorsFromArrowCounts,
  DIFFICULTY_TIERS,
  nearestDifficultyTier,
} from "./difficulty";
import {
  FallbackTransport,
  InlineTransport,
  PreviewController,
  WorkerTransport,
} from "./gen-service";
import {
  addToPool,
  isAchieved,
  isInPool,
  loadStore,
  markKnownEarly,
  markRemembered,
  newSessionToken,
  rebindSessionToken,
  recordGameClear,
  recordGameStart,
  removeFromPool,
  restoreFromAchievements,
  saveStore,
  type StoreData,
} from "./game-store";
import {
  loadInProgress,
  mostRecentSnapshotWordId,
  removeSnapshot,
  restoreSession,
  saveInProgress,
  snapshotFromSession,
  snapshotHasProgress,
  upsertSnapshot,
  type InProgressData,
  type RunSnapshot,
} from "./run-snapshot";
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
  inProgressCards,
  pickNextWord,
  pickRandomAddable,
  pickRandomFromPool,
  poolCards,
  type AchievementCard,
} from "./library";
import {
  DEFAULT_DIFFICULTY,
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

/**
 * Button feedback + audio warmth (delegated, so every current and
 * future button is covered): any pointerdown re-unlocks the audio
 * context inside a real gesture — mobile browsers suspend contexts
 * aggressively, and a context resumed only at page entry is the
 * classic "sometimes no sound" bug. Button taps also play the
 * short "click" tick; Listen buttons are exempt because their tap
 * already plays the word's pronunciation.
 */
app.addEventListener("pointerdown", () => audioPlayer.unlock(), {
  passive: true,
});
app.addEventListener("click", (event) => {
  const target = event.target as HTMLElement | null;
  const button = target?.closest("button");
  if (button === null || button === undefined) return;
  if (button.textContent?.includes("Listen")) return;
  audioPlayer.playSfx("click");
});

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

/**
 * Unfinished-game snapshots (separate localStorage key; see
 * run-snapshot.ts). Loaded once and kept in memory; every mutation
 * persists immediately so a reload can never lose a board.
 */
let inProgress: InProgressData = loadInProgress();
function persistInProgress(): void {
  saveInProgress(inProgress);
}
function reloadInProgress(): void {
  inProgress = loadInProgress();
}

/** Active session token; clear counting is bound to it (game-store). */
let sessionToken = "";
const previewController = new PreviewController(
  new FallbackTransport(
    new WorkerTransport(
      () =>
        new Worker(new URL("./gen-worker.ts", import.meta.url), {
          type: "module",
        }) as unknown as ReturnType<
          ConstructorParameters<typeof WorkerTransport>[0]
        >,
    ),
    new InlineTransport(),
  ),
);
/**
 * Direct-start game flow state. Entering a game builds the game
 * screen immediately and generates the board in place at the
 * current difficulty tier; there is no setup screen and no Start
 * button. `gameLoadSequence` stale-outs superseded generations
 * (difficulty switches, view changes).
 */
interface GameLoadData {
  wordId: string;
  variants: Level[];
  mask: boolean[][];
  anchors: ReturnType<typeof anchorsFromArrowCounts>;
  /** Component partition for the completion colour, or null (fallback). */
  components: WordComponents | null;
}

let gameLoadSequence = 0;
let gameLoadData: GameLoadData | null = null;
/** The difficulty tier value the open game is currently generating/playing at. */
let gameDifficulty = DEFAULT_DIFFICULTY;
let gameOnStart: (() => void) | null = null;
let gameStartRecorded = false;
/** Snapshot to restore instead of generating a board, when resuming. */
let pendingResume: RunSnapshot | null = null;
/** Components of the current run's word + its arrow assignment. */
let runComponents: WordComponents | null = null;
/** Completion units of the current run (strokes; see unitsOf). */
let runUnits: ReadonlyArray<{
  char: string;
  cells: number[];
  samples?: number[];
}> = [];
let runAssignment: ReadonlyMap<number, number> = new Map();
/** Arrows overlapping each unit (for units owning no arrow). */
let runWatchers: Array<ReadonlySet<number>> = [];
/** Per-component extended board regions for the recolour layer. */
let difficultyButtonEls: HTMLButtonElement[] = [];
let difficultyCountEl: HTMLElement | null = null;
let boardNoteEl: HTMLElement | null = null;
let currentRunLevel: Level | null = null;
let currentRunDifficulty = DEFAULT_DIFFICULTY;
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
/** Board press gesture: quick tap fires, hold inspects (ray preview). */
const press = new PressMachine();
/** Arrow kept selected by a hold-inspect (or a blocked tap), with its ray preview shown. */
let inspectedArrowId: number | null = null;
/** Arrow under the mouse cursor (desktop hover preview). */
let hoverArrowId: number | null = null;

/* ---- Kana fly-through labels (visual prototype; rendering only) ---- */
interface ActiveKanaLabel {
  text: string;
  spot: KanaLabelSpot;
  bornAt: number;
  contactAt: number;
  goneAt: number;
}
let kanaLabels: ActiveKanaLabel[] = [];
/** Rotation cursor for the fly-through label's meaning senses. */
let meaningCursor = 0;
let kanaFrameId: number | null = null;
const MAX_KANA_LABELS = 3;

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
  press.reset();
  inspectedArrowId = null;
  hoverArrowId = null;
  kanaLabels = [];
  if (kanaFrameId !== null) {
    cancelAnimationFrame(kanaFrameId);
    kanaFrameId = null;
  }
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

/* ---------------- in-progress snapshots ---------------- */

/**
 * Persist the current unfinished board. Explicit saves (Next /
 * "I know this already") always snapshot, even an untouched board;
 * passive saves (autosave, leaving, pagehide) only snapshot once the
 * player has actually changed the board, so merely opening a word
 * never floods In Progress. A won/lost run deletes its snapshot.
 */
function saveCurrentRun(explicit: boolean): void {
  const playable = currentPool[currentWordIndex];
  if (playable === undefined || session === null) return;
  if (session.status !== "playing") {
    if (removeSnapshot(inProgress, playable.id)) persistInProgress();
    return;
  }
  const snapshot = snapshotFromSession(
    session,
    currentRunDifficulty,
    sessionToken,
    Date.now(),
  );
  if (snapshot === null) return;
  if (!explicit && !snapshotHasProgress(snapshot)) return;
  upsertSnapshot(inProgress, snapshot);
  persistInProgress();
}

function discardSnapshot(wordId: string): void {
  if (removeSnapshot(inProgress, wordId)) persistInProgress();
}

/* ---------------- navigation ---------------- */

type GameOrigin = "home" | "library" | "achievements" | "daily";
let gameOrigin: GameOrigin = "home";

/** What the current game belongs to; drives the follow-up game. */
type GameContext =
  { kind: "daily" } | { kind: "level"; level: string } | { kind: "pool" };
let gameContext: GameContext = { kind: "pool" };

function returnToOrigin(): void {
  saveCurrentRun(false);
  if (gameOrigin === "library") {
    showGameLibrary();
  } else if (gameOrigin === "achievements") {
    showAchievements();
  } else {
    showHome();
  }
}

function clearView(): void {
  gameLoadSequence++;
  gameLoadData = null;
  gameOnStart = null;
  pendingResume = null;
  runComponents = null;
  runUnits = [];
  runAssignment = new Map();
  runWatchers = [];
  difficultyButtonEls = [];
  difficultyCountEl = null;
  boardNoteEl = null;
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
  const settingsLink = el("button", "about-link", "Settings");
  settingsLink.addEventListener("click", () => showSettings());
  app.append(settingsLink);

  const aboutLink = el("button", "about-link", "About & credits");
  aboutLink.addEventListener("click", () => {
    window.location.hash = "about";
    showAbout();
  });
  app.append(aboutLink);
}

/* ---------------- starting games ---------------- */

/**
 * Enter a game directly: the game screen is built immediately and
 * the board is generated in place at the current difficulty tier —
 * the tier nearest the stored default (Medium for the out-of-box
 * default of 50). There is no setup screen and no Start button.
 * `onStart` fires when the first session actually begins (the old
 * Start button's side effect, e.g. auto-adding a word to the pool).
 */
function openGame(
  pool: PlayableWord[],
  wordIndex: number,
  origin: GameOrigin,
  context: GameContext,
  onStart?: () => void,
): void {
  gameOrigin = origin;
  gameContext = context;
  clearView();
  currentPool = pool;
  currentWordIndex = wordIndex;
  const playable = pool[wordIndex];
  if (playable === undefined) return;
  gameOnStart = onStart ?? null;
  gameStartRecorded = false;
  // An unfinished board for this word resumes exactly where it was
  // left — never a freshly generated board. (Discard in the library
  // or switching difficulty starts over explicitly.)
  reloadInProgress();
  pendingResume = inProgress.runs[playable.id] ?? null;
  gameDifficulty =
    pendingResume !== null
      ? nearestDifficultyTier(pendingResume.difficulty).value
      : nearestDifficultyTier(displaySettings.defaultDifficulty).value;
  currentRunLevel = null;
  audioPlayer.unlock();
  buildGameScreen(playable);
  void loadGameLevel();
}

/** Build the game screen DOM; the board itself arrives asynchronously. */
function buildGameScreen(playable: PlayableWord): void {
  const word = toWord(playable);
  app.replaceChildren();

  const topbar = el("div", "topbar");
  const back = el("button", "icon-btn", "‹");
  back.setAttribute("aria-label", "back");
  back.addEventListener("click", () => returnToOrigin());
  const titles = el("div", "titles");
  // Word identity first: the kanji is the hero, the reading sits
  // right beside it at near-display size, the meaning gets its own
  // full-width line underneath. (The old layout squeezed kanji and
  // reading into one 13px line.)
  const wordMain = el("div", "game-word-main");
  wordMain.append(
    el("span", "game-word-kanji", word.text),
    el("span", "game-word-reading", word.reading),
    el("span", "game-word-romaji", romajiOf(word.reading)),
    el("span", "level-badge", playable.level),
  );
  titles.append(wordMain);
  if (word.meaning_en !== undefined && word.meaning_en !== "") {
    titles.append(el("div", "level-meaning", word.meaning_en));
  }
  difficultyCountEl = el("div", "level-state", "");
  titles.append(difficultyCountEl);
  const palette = el("button", "icon-btn", "🎨");
  palette.setAttribute("aria-label", "colour scheme (coming soon)");
  const settings = el("button", "icon-btn", "⚙");
  settings.setAttribute("aria-label", "settings (open from home)");
  topbar.append(back, titles, palette, settings);

  const divider = el("hr", "divider");

  const statusRow = el("div", "status-row");
  const lives = el("div", "lives");
  lives.id = "lives";
  const seg = el("div", "difficulty-seg");
  seg.setAttribute("role", "group");
  seg.setAttribute("aria-label", "Difficulty");
  difficultyButtonEls = DIFFICULTY_TIERS.map((tier) => {
    const button = el("button", "difficulty-seg-btn", tier.label);
    button.dataset.value = String(tier.value);
    const selected = tier.value === gameDifficulty;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
    button.addEventListener("click", () => switchDifficulty(tier.value));
    seg.append(button);
    return button;
  });
  const hint = el("button", "hint-btn", "💡");
  hint.setAttribute("aria-label", "hint");
  hint.addEventListener("click", onHint);
  statusRow.append(lives, seg, hint);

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
  boardNoteEl = el("div", "board-note", "Preparing board…");
  wrap.append(frame, boardNoteEl);

  const actionRow = el("div", "game-actions");
  const lastBtn = el("button", "ghost-btn", "← Last");
  // Last returns to the most recently saved unfinished word; with no
  // other unfinished game there is nowhere to go back to.
  lastBtn.disabled = mostRecentSnapshotWordId(inProgress, playable.id) === null;
  lastBtn.addEventListener("click", () => onLast());
  const knowBtn = el("button", "ghost-btn", "I know this already");
  knowBtn.addEventListener("click", () => onSkip(true));
  const nextBtn = el("button", "primary-btn", "Next →");
  nextBtn.addEventListener("click", () => onSkip(false));
  actionRow.append(lastBtn, knowBtn, nextBtn);

  app.append(topbar, divider, statusRow, wrap, actionRow);

  renderer = new BoardRenderer(canvas);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("pointerleave", onPointerLeave);
  updateLives();
  void renderer.loadGlyph(word.id).then(() => draw());
}

function showBoardNote(text: string): void {
  if (boardNoteEl !== null) {
    boardNoteEl.textContent = text;
    boardNoteEl.hidden = false;
  }
}

function hideBoardNote(): void {
  if (boardNoteEl !== null) boardNoteEl.hidden = true;
}

/**
 * Generate (or regenerate) the current word's board at the current
 * difficulty tier, through the same verified pipeline the setup
 * preview used: a level reaches the board only as `generated` or as
 * the explicit closest-variant `fallback`. Superseded loads (a
 * newer difficulty switch, a view change) return stale and drop.
 */
async function loadGameLevel(): Promise<void> {
  const seq = ++gameLoadSequence;
  const playable = currentPool[currentWordIndex];
  if (playable === undefined) return;
  showBoardNote("Preparing board…");
  if (pendingResume !== null && pendingResume.wordId === playable.id) {
    const snapshot = pendingResume;
    pendingResume = null;
    try {
      const components = await loadComponents(playable.id);
      if (seq !== gameLoadSequence) return;
      if (beginResumedSession(snapshot, components)) return;
      // Inconsistent snapshot: discard only that record and fall
      // through to a fresh board; other saved data is untouched.
      discardSnapshot(playable.id);
    } catch (error) {
      if (seq !== gameLoadSequence) return;
      console.error("resume load failed", error);
      showBoardNote("Could not resume this board. Try another difficulty.");
      return;
    }
  }
  try {
    if (gameLoadData === null || gameLoadData.wordId !== playable.id) {
      const [variants, mask, components] = await Promise.all([
        loadLevels(playable.id),
        loadMask(playable.id),
        loadComponents(playable.id),
      ]);
      if (seq !== gameLoadSequence) return;
      if (variants.length === 0)
        throw new Error("no pre-generated fallback variants");
      gameLoadData = {
        wordId: playable.id,
        variants,
        mask,
        anchors: anchorsFromArrowCounts(variants.map((v) => v.arrows.length)),
        components,
      };
    }
    const data = gameLoadData;
    const outcome = await previewController.request({
      wordId: playable.id,
      mask: data.mask,
      difficulty: gameDifficulty,
      attempt: 0,
      anchors: data.anchors,
      variants: data.variants,
      units:
        data.components === null
          ? undefined
          : unitsOf(data.components).map((u) => ({
              char: u.char,
              cells: [...u.cells],
            })),
    });
    if (seq !== gameLoadSequence || outcome.status === "stale") return;
    if (outcome.status === "generated") {
      beginSession(outcome.result.level, false);
    } else if (outcome.status === "fallback") {
      beginSession(outcome.level, true);
    } else {
      showBoardNote(
        "No board could be generated for this difficulty. Try another difficulty.",
      );
    }
  } catch (error) {
    if (seq !== gameLoadSequence) return;
    console.error("game level load failed", error);
    showBoardNote("Could not load this word's board. Try another difficulty.");
  }
}

/** Create the session for a verified level and put it on the board. */
function beginSession(level: Level, fallback: boolean): void {
  const playable = currentPool[currentWordIndex];
  if (playable === undefined || renderer === null) return;
  const word = toWord(playable);
  resetTransientState();
  currentRunLevel = level;
  currentRunDifficulty = gameDifficulty;
  runComponents = gameLoadData?.components ?? null;
  runUnits = runComponents === null ? [] : unitsOf(runComponents);
  runAssignment =
    runComponents === null
      ? new Map()
      : assignArrowsToComponents(runUnits, level);
  runWatchers = runComponents === null ? [] : unitWatchers(runUnits, level);
  meaningCursor = 0;
  session = createSession(level);
  sessionToken = newSessionToken();
  if (!gameStartRecorded) {
    gameStartRecorded = true;
    gameOnStart?.();
  }
  store = recordGameStart(store, word.id, Date.now(), sessionToken);
  persist();
  audioPlayer.preload([word.id]);
  hideBoardNote();
  if (difficultyCountEl !== null) {
    difficultyCountEl.textContent =
      `${level.arrows.length} arrows` +
      (fallback ? " · closest available board" : "");
  }
  fitBoard();
  updateLives();
  draw();
  void renderer.loadGlyph(word.id).then(() => draw());
}

/**
 * Restore an unfinished board exactly: same Level, same cleared
 * arrows, same lives, same session identity. A resumed run does NOT
 * count as a new game (no gamesPlayed increment, no pool auto-add);
 * clear counting stays bound to the original session token.
 * Returns false when the snapshot is inconsistent.
 */
function beginResumedSession(
  snapshot: RunSnapshot,
  components: WordComponents | null,
): boolean {
  const playable = currentPool[currentWordIndex];
  if (playable === undefined || renderer === null) return false;
  const restored = restoreSession(snapshot);
  if (restored === null) return false;
  resetTransientState();
  currentRunLevel = snapshot.level;
  currentRunDifficulty = snapshot.difficulty;
  gameDifficulty = nearestDifficultyTier(snapshot.difficulty).value;
  for (const button of difficultyButtonEls) {
    const selected = Number(button.dataset.value) === gameDifficulty;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  }
  runComponents = components;
  runUnits = runComponents === null ? [] : unitsOf(runComponents);
  runAssignment =
    runComponents === null
      ? new Map()
      : assignArrowsToComponents(runUnits, snapshot.level);
  runWatchers =
    runComponents === null ? [] : unitWatchers(runUnits, snapshot.level);
  meaningCursor = 0;
  session = restored;
  sessionToken = snapshot.sessionToken;
  gameStartRecorded = true;
  gameOnStart = null;
  store = rebindSessionToken(store, playable.id, sessionToken);
  persist();
  audioPlayer.preload([playable.id]);
  hideBoardNote();
  if (difficultyCountEl !== null) {
    difficultyCountEl.textContent =
      `${snapshot.level.arrows.length} arrows · resumed ` +
      `(${snapshot.cleared.length} cleared)`;
  }
  fitBoard();
  updateLives();
  draw();
  void renderer.loadGlyph(playable.id).then(() => draw());
  return true;
}

/**
 * Switch difficulty mid-game: the current run is discarded and a
 * new board is generated for the same word at the new tier, ready
 * to play as soon as it lands. Per-run only — the persisted default
 * still belongs to the Settings screen.
 */
function switchDifficulty(value: number): void {
  if (value === gameDifficulty) return;
  // Switching difficulty discards the current board, snapshot included.
  const playable = currentPool[currentWordIndex];
  if (playable !== undefined) discardSnapshot(playable.id);
  pendingResume = null;
  gameDifficulty = value;
  for (const button of difficultyButtonEls) {
    const selected = Number(button.dataset.value) === value;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  }
  audioPlayer.unlock();
  resetTransientState();
  session = null;
  // The old board must not linger: clear its arrows immediately,
  // leaving the bare glyph under the "Preparing board…" note.
  if (renderer !== null && currentRunLevel !== null) {
    renderer.draw(currentRunLevel, new Set(), []);
  }
  if (difficultyCountEl !== null) difficultyCountEl.textContent = "";
  updateLives();
  void loadGameLevel();
}

/** Retry after a loss: replay the locked level (no regeneration). */
function restartCurrentRun(): void {
  const playable = currentPool[currentWordIndex];
  if (playable === undefined || currentRunLevel === null) return;
  discardSnapshot(playable.id);
  gameLoadSequence++;
  resetTransientState();
  gameDifficulty = currentRunDifficulty;
  buildGameScreen(playable);
  beginSession(currentRunLevel, false);
}

/** Start today's challenge at its first uncompleted word (or a given one). */
function startDailyGame(wordId?: string): void {
  reloadStore();
  const daily = ensureDailyChallenge(
    store,
    todayKey(),
    store.dailyChallenge?.size ?? DEFAULT_DAILY_SIZE,
    Math.random,
  );
  const pool = daily.wordIds
    .map((id) => playableWordById(id))
    .filter((w): w is PlayableWord => w !== undefined);
  if (pool.length === 0) return;
  const nextId = wordId ?? nextDailyWordId(daily) ?? daily.wordIds[0];
  const index = Math.max(
    0,
    pool.findIndex((w) => w.id === nextId),
  );
  openGame(pool, index, "daily", { kind: "daily" });
}

/** Random game from one level's playable words (auto-adds to pool). */
function startLevelRandomGame(level: string, excludeWordId?: string): void {
  reloadStore();
  const candidates = playableWordsForLevel(level).filter(
    (w) => !isAchieved(store, w.id) && w.id !== excludeWordId,
  );
  if (candidates.length === 0) {
    if (excludeWordId !== undefined) showHome();
    return;
  }
  const pick = candidates[
    Math.floor(Math.random() * candidates.length)
  ] as PlayableWord;
  const pool = playableWordsForLevel(level);
  const index = pool.findIndex((w) => w.id === pick.id);
  openGame(pool, index, "home", { kind: "level", level }, () => {
    reloadStore();
    if (!isInPool(store, pick.id)) {
      addToPool(store, [pick.id], Date.now());
      persist();
    }
  });
}

/** Random game from the whole game pool. */
function startPoolRandomGame(): void {
  reloadStore();
  const pick = pickRandomFromPool(ALL_PLAYABLE, store, Math.random);
  if (pick === null) return;
  const pool = ALL_PLAYABLE.filter((w) => isInPool(store, w.id));
  const index = pool.findIndex((w) => w.id === pick.id);
  openGame(pool, index, "library", { kind: "pool" });
}

/** Play one specific pool word (from the game library page). */
function startPoolWord(wordId: string): void {
  reloadStore();
  const pool = ALL_PLAYABLE.filter((w) => isInPool(store, w.id));
  const index = pool.findIndex((w) => w.id === wordId);
  if (index < 0) return;
  openGame(pool, index, "library", { kind: "pool" });
}

/**
 * Resume one unfinished word from the library / achievements. Pool
 * words resume inside the pool context; achieved words (Already Knew
 * It) resume standalone and return to achievements.
 */
function startResumeWord(wordId: string, origin: GameOrigin): void {
  reloadStore();
  const word = playableWordById(wordId);
  if (word === undefined) return;
  if (isInPool(store, wordId)) {
    const pool = ALL_PLAYABLE.filter((w) => isInPool(store, w.id));
    openGame(
      pool,
      pool.findIndex((w) => w.id === wordId),
      origin,
      { kind: "pool" },
    );
  } else {
    openGame([word], 0, origin, { kind: "pool" });
  }
}

/**
 * Skip the current word without finishing it.
 * - Next: save the unfinished board, stay in the practice pool, not
 *   remembered, not a clear — simply postponed (In Progress).
 * - "I know this already": save the board, record a separate
 *   self-assessed achievement (Already Knew It), leave the pool.
 * Either way the next word is never the word just left.
 */
function onSkip(knowAlready: boolean): void {
  const playable = currentPool[currentWordIndex];
  if (playable === undefined || session === null) return;
  if (session.status !== "playing") return;
  saveCurrentRun(true);
  if (knowAlready) {
    markKnownEarly(store, playable.id, Date.now());
    persist();
  }
  startNextGame(playable.id);
}

/**
 * Go back to the most recently saved unfinished word, resuming its
 * exact board. The current board is saved first, so bouncing between
 * two half-finished words with Last keeps both games intact.
 */
function onLast(): void {
  const playable = currentPool[currentWordIndex];
  if (playable === undefined || session === null) return;
  if (session.status !== "playing") return;
  saveCurrentRun(true);
  reloadInProgress();
  const targetId = mostRecentSnapshotWordId(inProgress, playable.id);
  if (targetId === null) return;
  const daily = store.dailyChallenge;
  if (
    gameContext.kind === "daily" &&
    daily !== null &&
    daily.wordIds.includes(targetId)
  ) {
    startDailyGame(targetId);
  } else {
    startResumeWord(targetId, gameOrigin);
  }
}

/** The follow-up game for "Keep practicing" / after archiving / skip. */
function startNextGame(excludeWordId?: string): void {
  if (gameContext.kind === "daily") {
    const daily = store.dailyChallenge;
    if (daily !== null) {
      // Next uncompleted daily word, never the one just skipped.
      // Skipping never completes a daily word; it stays resumable.
      const nextId = daily.wordIds.find(
        (id) => id !== excludeWordId && !daily.completedWordIds.includes(id),
      );
      if (nextId !== undefined) {
        startDailyGame(nextId);
        return;
      }
    }
    showHome();
    return;
  }
  if (gameContext.kind === "level") {
    startLevelRandomGame(gameContext.level, excludeWordId);
    return;
  }
  // Pool context: another random pool word, else back to the library.
  const pool = ALL_PLAYABLE.filter((w) => isInPool(store, w.id));
  const pick = pickNextWord(pool, excludeWordId ?? "", Math.random);
  if (pick !== null) {
    openGame(pool, pool.indexOf(pick), gameOrigin, { kind: "pool" });
  } else if (excludeWordId !== undefined) {
    // Skipped the only pool word: show the saved game in the library.
    showGameLibrary();
  } else if (pool.length > 0) {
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

  // Unfinished games first: exact boards waiting to be resumed.
  reloadInProgress();
  const inProgressList = inProgressCards(ALL_PLAYABLE, inProgress);
  if (inProgressList.length > 0) {
    const section = el("section", "pool-section");
    const head = el("div", "pool-head");
    head.append(
      el(
        "span",
        "pool-level",
        `⏸ In Progress · ${inProgressList.length} unfinished`,
      ),
    );
    section.append(head);
    const grid = el("div", "word-grid");
    for (const card of inProgressList) {
      const item = el("div", "word-card");
      const main = el("div", "word-main");
      main.append(
        el("span", "word-text", card.word.text),
        el("span", "word-reading", card.word.reading),
        el("span", "word-romaji", romajiOf(card.word.reading)),
        el("span", "word-meaning", card.word.meaningEn),
        el(
          "span",
          "word-counts",
          `In progress · ${card.clearedArrows} / ${card.totalArrows} arrows cleared`,
        ),
      );
      const actions = el("div", "word-actions");
      const resume = el("button", "play-btn", "▶ Resume");
      resume.addEventListener("click", () =>
        startResumeWord(card.word.id, "library"),
      );
      const discard = el("button", "mini-btn", "Discard");
      discard.addEventListener("click", () => {
        discardSnapshot(card.word.id);
        showGameLibrary();
      });
      actions.append(resume, discard);
      item.append(main, actions);
      grid.append(item);
    }
    section.append(grid);
    app.append(section);
  }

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
    el("span", "word-romaji", romajiOf(word.reading)),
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
  const hasSnapshot = inProgress.runs[word.id] !== undefined;
  const play = el("button", "play-btn", hasSnapshot ? "▶ Resume" : "▶ Play");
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
          el("span", "word-romaji", romajiOf(word.reading)),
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
  reloadInProgress();
  app.append(pageHeader("🏆 Achievements", () => showHome()));
  const summary = homeSummary(ALL_PLAYABLE, store);
  app.append(el("p", "source-note", `${summary.achievedCount} remembered`));
  if (summary.achievedCount === 0) {
    app.append(
      el(
        "p",
        "empty-note",
        "Nothing yet. Clear a word and tap \u201cI remembered it\u201d, or tap \u201cI know this already\u201d during a game.",
      ),
    );
    return;
  }
  // The two kinds of remembered stay in separate sections, plus an
  // honest bucket for historical records whose path is unknown.
  const all: AchievementCard[] = LEVELS.flatMap((level) =>
    achievementCards(ALL_PLAYABLE, store, level),
  ).sort((a, b) => b.achievedAt - a.achievedAt);
  const sections: Array<{
    source: AchievementCard["source"];
    title: string;
    icon: string;
  }> = [
    { source: "completed", title: "Completed & Remembered", icon: "🏅" },
    { source: "self_assessed_early", title: "Already Knew It", icon: "💡" },
    { source: "legacy", title: "Remembered earlier", icon: "🏅" },
  ];
  for (const { source, title, icon } of sections) {
    const cards = all.filter((c) => c.source === source);
    if (cards.length === 0) continue;
    const section = el("section", "pool-section");
    const head = el("div", "pool-head");
    head.append(el("span", "pool-level", `${icon} ${title} · ${cards.length}`));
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
        el("span", "word-text", `${icon} ${card.word.text}`),
        el("span", "word-reading", card.word.reading),
        el("span", "word-romaji", romajiOf(card.word.reading)),
        el("span", "word-meaning", card.word.meaningEn),
        el(
          "span",
          "word-counts",
          `${card.word.level} · Remembered ${card.achievedAt > 0 ? formatDate(card.achievedAt) : "earlier"} · Played ${card.gamesPlayed} · Cleared ${card.clears}`,
        ),
      );
      const actions = el("div", "word-actions");
      const listen = el("button", "mini-btn", "🔊 Listen");
      listen.addEventListener("click", () => {
        audioPlayer.unlock();
        audioPlayer.playWord(card.word.id);
      });
      actions.append(listen);
      // An unfinished board can still be resumed and finished; doing
      // so upgrades Already Knew It to Completed & Remembered.
      const snapshot = inProgress.runs[card.word.id];
      if (snapshot !== undefined) {
        const resume = el("button", "play-btn", "▶ Resume");
        resume.addEventListener("click", () =>
          startResumeWord(card.word.id, "achievements"),
        );
        actions.append(resume);
        main.append(
          el(
            "span",
            "word-counts",
            `Unfinished board · ${snapshot.cleared.length} / ${snapshot.level.arrows.length} arrows cleared`,
          ),
        );
      }
      const restore = el("button", "play-btn", "Practice again");
      restore.addEventListener("click", () => {
        restoreFromAchievements(store, card.word.id, Date.now());
        persist();
        showAchievements();
      });
      actions.append(restore);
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
      "How to play",
      "Tap an arrow to send it flying out of the board. If another arrow blocks its path, the tap costs a drop. Press and hold an arrow (or hover it) to preview its path first: a purple dashed line means the way is clear, a red one shows what blocks it. While previewing, tap the arrow again to launch it.",
    ],
    [
      "Word lists",
      "OpenJLPT JLPT N1-N5 lists (CC BY-SA 4.0). Community-compiled — not an official JLPT list.",
    ],
    [
      "Pronunciation",
      "Tofugu / WaniKani recordings (CC BY-SA 4.0), voices Kenichi and Kyoko. Credit: Tofugu, WaniKani. Words without a recording are spoken by your device's Japanese text-to-speech.",
      "https://creativecommons.org/licenses/by-sa/4.0/",
    ],
    ["Kanji glyphs", "Noto Sans JP (SIL Open Font License 1.1)"],
    [
      "Kanji parts",
      "Stroke data for every word (each stroke lights up green once its arrows are cleared) comes from KanjiVG by Ulrich Apel (CC BY-SA 3.0).",
      "https://creativecommons.org/licenses/by-sa/3.0/",
    ],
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
    userScale: null,
  });
  renderer.resize(cssWidth, session.level);
  // The overlay lives inside the frame, so the frame must track the
  // canvas CSS size exactly (copied from the canvas's own style, which
  // the renderer just set) — then overlay and canvas rects coincide.
  if (boardFrameEl !== null && boardCanvasEl !== null) {
    boardFrameEl.style.width = boardCanvasEl.style.width;
    boardFrameEl.style.height = boardCanvasEl.style.height;
  }
  // A zoomed board is wider than the wrap: the wrap scrolls sideways
  // and the canvas allows pan gestures (a pan cancels any press, so
  // it can never fire an arrow by accident).
  boardWrapEl.classList.toggle(
    "pannable",
    cssWidth > boardWrapEl.clientWidth + 1,
  );
}

function showSettings(): void {
  clearView();
  app.append(pageHeader("Settings", () => showHome()));
  const panel = el("section", "settings-panel");
  panel.append(
    el("h2", "settings-title", "Default arrow difficulty"),
    el(
      "p",
      "settings-description",
      "New levels start with this difficulty. You can still adjust each level before Start.",
    ),
  );
  const value = el(
    "strong",
    "difficulty-value",
    String(displaySettings.defaultDifficulty),
  );
  const slider = document.createElement("input");
  slider.className = "difficulty-slider";
  slider.type = "range";
  slider.min = "0";
  slider.max = "100";
  slider.step = "1";
  slider.value = String(displaySettings.defaultDifficulty);
  slider.setAttribute("aria-label", "Default arrow difficulty");
  slider.setAttribute(
    "aria-valuetext",
    String(displaySettings.defaultDifficulty),
  );
  const labels = el("div", "difficulty-labels");
  labels.append(
    el("span", undefined, "Easy"),
    el("span", undefined, "Default"),
    el("span", undefined, "Hard"),
  );
  slider.addEventListener("input", () => {
    displaySettings = {
      ...displaySettings,
      defaultDifficulty: Number(slider.value),
    };
    value.textContent = String(displaySettings.defaultDifficulty);
    slider.setAttribute(
      "aria-valuetext",
      String(displaySettings.defaultDifficulty),
    );
    saveSettings(displaySettings);
  });
  const valueRow = el("div", "difficulty-heading");
  valueRow.append(el("span", "difficulty-title", "Difficulty"), value);
  panel.append(valueRow, slider, labels);
  app.append(panel);
}

function currentWord(): Word {
  return toWord(currentPool[currentWordIndex] as PlayableWord);
}

/**
 * The ray preview to show right now: the arrow being pressed (unless
 * the press turned into a drag), else the inspected arrow, else the
 * hovered arrow. Computed from the live game state, so it always
 * matches the game's own blocking result.
 */
function currentRayPreview():
  | {
      arrow: Arrow;
      cells: ReadonlyArray<readonly [number, number]>;
      blockedBy: number | null;
    }
  | undefined {
  if (session === null || session.status !== "playing") return undefined;
  const pressId = press.pressing && !press.dragged ? press.arrowId : null;
  const id = pressId ?? inspectedArrowId ?? hoverArrowId;
  if (id === null) return undefined;
  const preview = computeRayPreview(session.state, id);
  if (preview === null) return undefined;
  const arrow = session.level.arrows.find((a) => a.id === id);
  if (arrow === undefined) return undefined;
  return { arrow, cells: preview.cells, blockedBy: preview.blockedBy };
}

/** Draw parameters for the kana labels alive at `now`. */
function currentKanaLabels(now: number): Array<{
  text: string;
  x: number;
  y: number;
  opacity: number;
  scale: number;
  flash: boolean;
}> {
  const out: Array<{
    text: string;
    x: number;
    y: number;
    opacity: number;
    scale: number;
    flash: boolean;
  }> = [];
  for (const label of kanaLabels) {
    const visual = kanaLabelVisual(
      now,
      label.bornAt,
      label.contactAt,
      label.goneAt,
    );
    if (visual !== null) {
      out.push({
        text: label.text,
        x: label.spot.x,
        y: label.spot.y,
        ...visual,
      });
    }
  }
  return out;
}

/**
 * Spawn the fly-through label for a cleared arrow: the word's
 * English meaning, one sense per clear, cycling through all
 * senses in order (owner decision, 2026-12-05 — the label used
 * to show the kana reading). The meaning comes from the word's
 * stored data (the same string the topbar shows); a word with
 * no sense spawns nothing rather than a guessed one. Purely
 * visual: it never touches the session, the rules or the save
 * data.
 */
function spawnMeaningLabel(
  arrow: Arrow,
  path: import("../render/arrow-path").FlyPath,
  durationMs: number,
  meaning: string,
): void {
  if (session === null) return;
  const senses = sensesOf(meaning);
  if (senses.length === 0) return;
  const text = senses[meaningCursor % senses.length] as string;
  const now = performance.now();
  const spot = kanaLabelSpot(
    path,
    session.level.grid,
    kanaHalfWidth(text),
    KANA_HALF_HEIGHT,
  );
  if (spot === null) return; // head too close to the exit edge: no label
  meaningCursor++; // only labels actually shown advance the rotation
  const contactAt =
    now +
    contactTimeFraction(spot.contactAdvance, path.exitDistance) * durationMs;
  kanaLabels.push({
    text,
    spot,
    bornAt: now,
    contactAt,
    goneAt: now + durationMs + KANA_HOLD_MS + KANA_FADE_MS,
  });
  if (kanaLabels.length > MAX_KANA_LABELS) {
    kanaLabels.splice(0, kanaLabels.length - MAX_KANA_LABELS);
  }
  ensureKanaLoop();
}

/**
 * Labels outlive the flight animation, so they get their own light
 * rAF loop (the shared AnimationLifecycle runs only one animation
 * at a time and must stay reserved for flights/shakes). The loop
 * stops by itself once every label has expired or the view changed.
 */
function ensureKanaLoop(): void {
  if (kanaFrameId !== null) return;
  const ownSession = session;
  const step = (): void => {
    kanaFrameId = null;
    if (session !== ownSession) return;
    const now = performance.now();
    kanaLabels = kanaLabels.filter((l) => l.goneAt > now);
    if (kanaLabels.length === 0) {
      draw();
      return;
    }
    draw();
    kanaFrameId = requestAnimationFrame(step);
  };
  kanaFrameId = requestAnimationFrame(step);
}

function draw(): void {
  if (session === null || renderer === null) return;
  renderer.draw(session.level, session.state.alive, session.dots, {
    highlightId,
    rayPreview: currentRayPreview(),
    kanaLabels: currentKanaLabels(performance.now()),
    completedUnits: currentCompletedUnits(),
  });
}

/**
 * Stroke units to recolour as completed right now, with the
 * word's full unit partition so the renderer can assign glyph
 * pixels to units without overflow; for words without stroke
 * data, the whole glyph ("ALL") once the last arrow is gone.
 */
function currentCompletedUnits():
  | {
      signature: string;
      partition: string;
      completed: number[];
      units: number[][];
      samples: (number[] | undefined)[];
    }
  | undefined {
  if (session === null) return undefined;
  if (runComponents !== null) {
    const indices = completedUnitIndices(
      runUnits,
      runAssignment,
      runWatchers,
      session.level.arrows,
      session.state.alive,
    );
    if (indices.length === 0) return undefined;
    // Every unit lit: colour the whole glyph (also bypasses the
    // renderer's per-unit satellite cleanup, so a fully cleared
    // character can never keep a purple speck).
    if (indices.length === runUnits.length) {
      return {
        signature: "ALL",
        partition: "",
        completed: [],
        units: [],
        samples: [],
      };
    }
    return {
      signature: indices.join(","),
      partition: session.level.wordId,
      completed: indices,
      units: runUnits.map((unit) => unit.cells),
      samples: runUnits.map((unit) => unit.samples),
    };
  }
  if (session.state.alive.size === 0) {
    return {
      signature: "ALL",
      partition: "",
      completed: [],
      units: [],
      samples: [],
    };
  }
  return undefined;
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
    el("div", "romaji", romajiOf(word.reading)),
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
    retry.addEventListener("click", () => restartCurrentRun());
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

/** Hit-test a pointer event against the board's arrows. */
function boardHit(event: PointerEvent): Arrow | undefined {
  if (session === null) return undefined;
  const canvas = event.currentTarget as HTMLCanvasElement;
  const rect = canvas.getBoundingClientRect();
  const { cols, rows, cell } = session.level.grid;
  const boardW = cols * cell;
  const boardH = rows * cell;
  const boardX = ((event.clientX - rect.left) / rect.width) * boardW;
  const boardY = ((event.clientY - rect.top) / rect.height) * boardH;
  const tol = (HIT_TOLERANCE_CSS_PX / rect.width) * boardW;
  return hitArrow(boardX, boardY, tol);
}

function onPointerDown(event: PointerEvent): void {
  if (session === null || renderer === null || animating) return;
  if (session.status !== "playing") return;
  press.reset();
  const arrow = boardHit(event);
  if (arrow === undefined) {
    // Tapping empty board puts any inspection away.
    inspectedArrowId = null;
    draw();
    return;
  }
  if (inspectedArrowId === arrow.id) {
    // Second tap on the inspected arrow: fire it when its path is
    // clear. When it is blocked, the tap just puts the inspection
    // away — looking must never cost a life.
    const preview = computeRayPreview(session.state, arrow.id);
    inspectedArrowId = null;
    if (preview !== null && preview.blockedBy === null) {
      handleArrowClick(arrow);
    } else {
      draw();
    }
    return;
  }
  if (
    press.down(
      event.pointerId,
      arrow.id,
      event.clientX,
      event.clientY,
      event.timeStamp,
    )
  ) {
    draw(); // the ray preview shows while the finger is down
  }
}

function onPointerMove(event: PointerEvent): void {
  if (session === null || renderer === null || animating) return;
  if (session.status !== "playing") return;
  if (press.pressing) {
    const wasDragged = press.dragged;
    press.move(event.pointerId, event.clientX, event.clientY);
    if (press.dragged && !wasDragged) draw(); // drag cancels the preview
    return;
  }
  if (event.pointerType === "mouse") {
    const id = boardHit(event)?.id ?? null;
    if (id !== hoverArrowId) {
      hoverArrowId = id;
      draw();
    }
  }
}

function onPointerUp(event: PointerEvent): void {
  const arrowId = press.arrowId;
  const outcome = press.up(event.pointerId, event.timeStamp);
  if (outcome === null || arrowId === null) return;
  if (session === null || renderer === null || animating) return;
  if (session.status !== "playing") return;
  if (outcome === "commit") {
    inspectedArrowId = null;
    const arrow = session.level.arrows.find((a) => a.id === arrowId);
    if (arrow !== undefined) handleArrowClick(arrow);
  } else if (outcome === "inspect") {
    inspectedArrowId = arrowId;
    draw();
  } else {
    draw(); // cancelled drag: fall back to any inspection/hover preview
  }
}

function onPointerCancel(event: PointerEvent): void {
  if (press.cancel(event.pointerId) !== null) draw();
}

function onPointerLeave(event: PointerEvent): void {
  if (event.pointerType === "mouse") {
    if (press.pressing) press.cancel(event.pointerId);
    if (hoverArrowId !== null) {
      hoverArrowId = null;
      draw();
    }
  }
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
  if (result !== "ignored") {
    // Autosave the exact board right away: a reload mid-animation
    // restores this state, so a cleared arrow can never reappear.
    // Won/lost deletes the snapshot instead (saveCurrentRun).
    saveCurrentRun(false);
  }
  if (result === "cleared") {
    audioPlayer.playWord(word.id);
    audioPlayer.playSfx("fly");
    const path = ownRenderer.flyPath(arrow);
    const exit = path?.exitDistance ?? 0;
    const duration = Math.max(
      250,
      Math.min(900, (exit / FLY_SPEED_PX_PER_SEC) * 1000),
    );
    // The meaning label appears ahead of the arrow, in step with
    // the pronunciation audio played above.
    if (path !== undefined)
      spawnMeaningLabel(arrow, path, duration, word.meaning_en ?? "");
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
          {
            flying: { arrow, tailAdvance: exit * eased },
            kanaLabels: currentKanaLabels(performance.now()),
          },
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
    // Show exactly why: the arrow's ray and the arrow blocking it.
    // The inspection stays up after the shake, so the player can
    // study it; tapping the arrow again just puts it away.
    inspectedArrowId = arrow.id;
    animating = true;
    lifecycle.runAnimation(
      SHAKE_MS,
      (t) => {
        if (session !== ownSession || renderer !== ownRenderer) return;
        const offsetX = Math.sin(t * Math.PI * 6) * 3 * (1 - t);
        const preview = computeRayPreview(ownSession.state, arrow.id);
        ownRenderer.draw(
          ownSession.level,
          ownSession.state.alive,
          ownSession.dots,
          {
            shaking: { arrowId: arrow.id, offsetX },
            highlightId,
            rayPreview:
              preview === null
                ? undefined
                : {
                    arrow,
                    cells: preview.cells,
                    blockedBy: preview.blockedBy,
                  },
            kanaLabels: currentKanaLabels(performance.now()),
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
/* Secondary safeguard: persist an unfinished board when the page is
 * hidden or unloaded. Primary saves happen on every interaction. */
window.addEventListener("pagehide", () => saveCurrentRun(false));
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") saveCurrentRun(false);
});
window.addEventListener("resize", onViewportChange);
window.addEventListener("orientationchange", onViewportChange);
window.visualViewport?.addEventListener("resize", onViewportChange);

if (window.location.hash === "#about") {
  showAbout();
} else {
  showHome();
}

/* PWA (P6): register the service worker in production builds only.
 * Failure is non-fatal: the game works as a plain website without it. */
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((error: unknown) => {
      console.warn("[pwa] service worker registration failed", error);
    });
  });
}
