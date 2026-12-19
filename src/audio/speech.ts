/**
 * Sentence reading with the browser's Web Speech API (SpeechSynthesis).
 *
 * This is a separate capability from word pronunciation: pre-recorded
 * word MP3s (and the no-recording word fallback in audio-web.ts) are
 * untouched. Sentences have no recordings, so they are spoken by the
 * device's Japanese text-to-speech voice.
 *
 * Honest limits: voice availability and quality depend on the device
 * and browser; the same sentence may sound different (or be silent)
 * on different devices, and it will not match the recorded word
 * voice. Nothing here makes a network request of its own, and no
 * sentence audio is a pre-recorded MP3.
 *
 * The synthesis object and utterance factory are injectable so the
 * behaviour is unit-testable without a browser.
 */

export type SpeechRate = "slow" | "normal" | "fast";

/** Utterance rate multipliers for the three reading speeds. */
export const SPEECH_RATES: Record<SpeechRate, number> = {
  slow: 0.75,
  normal: 1,
  fast: 1.25,
};

export interface SpeechVoiceLike {
  lang: string;
  name?: string;
  default?: boolean;
}

export interface SpeechUtteranceLike {
  text: string;
  lang: string;
  rate: number;
  voice: SpeechVoiceLike | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
}

export interface SpeechSynthesisLike {
  speak(utterance: SpeechUtteranceLike): void;
  cancel(): void;
  getVoices(): SpeechVoiceLike[];
  addEventListener?: (type: "voiceschanged", listener: () => void) => void;
  removeEventListener?: (type: "voiceschanged", listener: () => void) => void;
}

export interface SpeechReaderDeps {
  /** The synthesis engine, or null when the browser has none. */
  synth?: SpeechSynthesisLike | null;
  createUtterance?: (text: string) => SpeechUtteranceLike;
  warn?: (message: string) => void;
}

export interface SpeakOptions {
  rate?: SpeechRate;
  /** Called when playback ends, is stopped, replaced, or errors. */
  onDone?: () => void;
}

function defaultSynth(): SpeechSynthesisLike | null {
  try {
    const synth = (globalThis as { speechSynthesis?: SpeechSynthesis })
      .speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") {
      return null;
    }
    return synth as unknown as SpeechSynthesisLike;
  } catch {
    return null;
  }
}

function defaultUtterance(text: string): SpeechUtteranceLike {
  return new SpeechSynthesisUtterance(text) as unknown as SpeechUtteranceLike;
}

/** Prefer a ja-JP voice, then any Japanese voice, else the default. */
export function pickJapaneseVoice(
  voices: readonly SpeechVoiceLike[],
): SpeechVoiceLike | null {
  const normalize = (lang: string) => lang.toLowerCase().replace("_", "-");
  return (
    voices.find((v) => v.lang === "ja-JP") ??
    voices.find((v) => normalize(v.lang) === "ja-jp") ??
    voices.find((v) => normalize(v.lang).startsWith("ja")) ??
    null
  );
}

export class SpeechReader {
  private readonly synth: SpeechSynthesisLike | null;
  private readonly createUtteranceFn: (text: string) => SpeechUtteranceLike;
  private readonly warnFn: (message: string) => void;
  private voice: SpeechVoiceLike | null = null;
  /** Monotonic token so a replaced utterance cannot report twice. */
  private token = 0;
  private currentOnDone: (() => void) | null = null;

  constructor(deps: SpeechReaderDeps = {}) {
    this.synth = deps.synth === undefined ? defaultSynth() : deps.synth;
    this.createUtteranceFn = deps.createUtterance ?? defaultUtterance;
    this.warnFn = deps.warn ?? ((m) => console.warn(m));
    if (this.synth !== null) {
      this.refreshVoice();
      // Voices often load asynchronously; refresh when they arrive so
      // later sentences use the Japanese voice once it exists.
      try {
        this.synth.addEventListener?.("voiceschanged", () =>
          this.refreshVoice(),
        );
      } catch {
        // A synth without event support still works with lang="ja-JP".
      }
    }
  }

  /** True when this browser can speak at all. */
  get supported(): boolean {
    return this.synth !== null;
  }

  /** True while a sentence started through speak() is playing. */
  get speaking(): boolean {
    return this.currentOnDone !== null;
  }

  /**
   * Speak `text` in Japanese. Starting a new sentence cancels the
   * previous one. Returns false (never throws) when speech is
   * unsupported, the text is empty, or the engine errors; onDone is
   * still called so the UI can reset its play/stop state.
   */
  speak(text: string, options: SpeakOptions = {}): boolean {
    const trimmed = text.trim();
    this.finishCurrent();
    if (this.synth === null || trimmed === "") {
      try {
        this.synth?.cancel();
      } catch {
        // Best effort only.
      }
      options.onDone?.();
      return false;
    }
    const token = ++this.token;
    try {
      const utterance = this.createUtteranceFn(trimmed);
      utterance.lang = "ja-JP";
      utterance.rate = SPEECH_RATES[options.rate ?? "normal"];
      if (this.voice !== null) utterance.voice = this.voice;
      let fired = false;
      const done = () => {
        if (fired || token !== this.token) return; // replaced or stopped
        fired = true;
        this.currentOnDone = null;
        options.onDone?.();
      };
      utterance.onend = done;
      utterance.onerror = done;
      this.currentOnDone = options.onDone ?? (() => undefined);
      // Cancel first: a new sentence replaces whatever is playing,
      // including speech started outside this reader.
      this.synth.cancel();
      this.synth.speak(utterance);
      return true;
    } catch {
      this.currentOnDone = null;
      this.warnFn("[speech] sentence playback failed");
      options.onDone?.();
      return false;
    }
  }

  /** Stop the current sentence, if any. Safe to call when idle. */
  stop(): void {
    this.token += 1;
    this.finishCurrent();
    try {
      this.synth?.cancel();
    } catch {
      // Stopping must never break the game.
    }
  }

  private refreshVoice(): void {
    try {
      this.voice = pickJapaneseVoice(this.synth?.getVoices() ?? []);
    } catch {
      this.voice = null;
    }
  }

  /** Report the previous sentence as done exactly once. */
  private finishCurrent(): void {
    const onDone = this.currentOnDone;
    this.currentOnDone = null;
    onDone?.();
  }
}

/** Shared instance used by the app for sentence reading. */
export const speechReader = new SpeechReader();
