import type { AudioPlayer, SfxName, SpeakOptions } from "./audio-types";
import { SpeechReader } from "./speech";
import playableIndexData from "../../data/words/playable-index.json";

/**
 * Real AudioPlayer for the web (M3).
 *
 * Word readings are pre-recorded mp3 files listed in
 * `public/audio/manifest.json` (built by scripts/fetch-audio.ts). Words
 * and audio assets have separate identities (M4b): the manifest's
 * `wordAudio` map points a word id at an `audioAssetId`, and `assets`
 * holds the file for each asset id — a word never assumes its audio is
 * named after it, and one asset could serve several words (or a future
 * sentence). A new playWord() interrupts the word that is
 * currently playing — readings never overlap. Missing files or load
 * failures are silent (console.warn only). Words without a recording
 * (the playable index carries a null audioAssetId for them) are spoken
 * with speechSynthesis as a first-class source: the stored kana reading
 * is spoken verbatim, so the pronunciation is exactly the reading the
 * game teaches. speechSynthesis also remains the last-resort fallback
 * if a recording fails to load.
 *
 * Sound effects are synthesized with Web Audio (no files): a short sine
 * sweep for "fly", a low buzz for "wrong", a small arpeggio for "win",
 * and a brief triangle tick for UI button "click"s.
 * Word audio and SFX are independent: SFX never stop a reading.
 *
 * The DOM factories are injectable so the behaviour is unit-testable
 * without a browser.
 */

export interface ManifestEntryLike {
  src: string;
  voice: string;
  source: string;
  license: string;
}

/** Manifest v2: assets keyed by their own audioAssetId, words referencing them. */
export interface AudioManifestLike {
  assets: Record<string, ManifestEntryLike>;
  wordAudio: Record<string, string>;
}

/** Resolve a word to its audio asset, or null when it has no recording. */
export function resolveAudioAsset(
  manifest: AudioManifestLike,
  wordId: string,
): { audioAssetId: string; entry: ManifestEntryLike } | null {
  const audioAssetId = manifest.wordAudio[wordId];
  if (audioAssetId === undefined) return null;
  const entry = manifest.assets[audioAssetId];
  if (entry === undefined) return null;
  return { audioAssetId, entry };
}

export interface AudioElementLike {
  src: string;
  preload: string;
  currentTime: number;
  play(): Promise<void> | void;
  pause(): void;
  load(): void;
}

export interface OscillatorLike {
  type: string;
  frequency: {
    setValueAtTime(value: number, time: number): void;
    linearRampToValueAtTime(value: number, time: number): void;
  };
  connect(node: unknown): void;
  start(time?: number): void;
  stop(time?: number): void;
}

export interface GainLike {
  gain: {
    setValueAtTime(value: number, time: number): void;
    linearRampToValueAtTime(value: number, time: number): void;
  };
  connect(node: unknown): void;
}

export interface AudioContextLike {
  currentTime: number;
  destination: unknown;
  state: string;
  resume(): Promise<void> | void;
  createOscillator(): OscillatorLike;
  createGain(): GainLike;
}

export interface WebAudioPlayerDeps {
  /** Base URL the app is served from ("" or "/" style), for audio paths. */
  baseUrl?: string;
  /** Pre-parsed manifest (tests); default: fetched at runtime. */
  manifest?: AudioManifestLike;
  fetchManifest?: () => Promise<AudioManifestLike>;
  createAudioElement?: () => AudioElementLike;
  createAudioContext?: () => AudioContextLike | null;
  speechFallback?: (text: string) => void;
  /** Sentence reader (tests); default: a real SpeechReader. */
  speechReader?: SpeechReader;
  warn?: (message: string) => void;
}

interface WordInfo {
  text: string;
  reading: string;
  /** True when the word has no recording and is spoken via TTS by design. */
  tts: boolean;
}
const WORD_INFO = new Map<string, WordInfo>(
  (
    playableIndexData as unknown as {
      words: Array<[string, string, string, string, string, string | null]>;
    }
  ).words.map(([id, , text, reading, , audioAssetId]) => [
    id,
    { text, reading, tts: audioAssetId === null },
  ]),
);

function defaultSpeechFallback(text: string): void {
  try {
    const synth = (globalThis as { speechSynthesis?: SpeechSynthesis })
      .speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "ja-JP";
    synth.cancel();
    synth.speak(utterance);
  } catch {
    // Fallback is best-effort only; silence is acceptable.
  }
}

export class WebAudioPlayer implements AudioPlayer {
  private readonly baseUrl: string;
  private readonly fetchManifestFn: () => Promise<AudioManifestLike>;
  private readonly createAudioElementFn: () => AudioElementLike;
  private readonly createAudioContextFn: () => AudioContextLike | null;
  private readonly speechFallbackFn: (text: string) => void;
  private readonly speechReader: SpeechReader;
  private readonly warnFn: (message: string) => void;

  private manifest: AudioManifestLike | null;
  private manifestPromise: Promise<void> | null = null;
  private readonly elements = new Map<string, AudioElementLike>();
  private current: AudioElementLike | null = null;
  private context: AudioContextLike | null = null;
  /** Monotonic token so a stale async play cannot resurrect old audio. */
  private playToken = 0;

  constructor(deps: WebAudioPlayerDeps = {}) {
    this.baseUrl = deps.baseUrl ?? "/";
    this.manifest = deps.manifest ?? null;
    this.fetchManifestFn =
      deps.fetchManifest ??
      (async () => {
        const res = await fetch(`${this.baseUrl}audio/manifest.json`);
        if (!res.ok) throw new Error(`manifest fetch ${res.status}`);
        return (await res.json()) as AudioManifestLike;
      });
    this.createAudioElementFn =
      deps.createAudioElement ??
      (() => new Audio() as unknown as AudioElementLike);
    this.createAudioContextFn =
      deps.createAudioContext ??
      (() => {
        const Ctor =
          (
            globalThis as {
              AudioContext?: new () => AudioContextLike;
              webkitAudioContext?: new () => AudioContextLike;
            }
          ).AudioContext ??
          (globalThis as { webkitAudioContext?: new () => AudioContextLike })
            .webkitAudioContext;
        return Ctor ? new Ctor() : null;
      });
    this.speechFallbackFn = deps.speechFallback ?? defaultSpeechFallback;
    this.speechReader = deps.speechReader ?? new SpeechReader();
    this.warnFn = deps.warn ?? ((m) => console.warn(m));
  }

  unlock(): void {
    // Create/resume the SFX context inside the user gesture, and start
    // loading the manifest so playWord() can be synchronous later.
    const ctx = this.ensureContext();
    if (ctx && ctx.state === "suspended") {
      void Promise.resolve(ctx.resume()).catch(() => undefined);
    }
    void this.ensureManifest();
  }

  preload(wordIds: string[]): void {
    void this.ensureManifest().then(() => {
      for (const id of wordIds) this.elementFor(id);
    });
  }

  playWord(wordId: string): void {
    const token = ++this.playToken;
    this.stopCurrent();
    void this.ensureManifest().then(() => {
      if (token !== this.playToken) return; // superseded by a newer call
      const element = this.elementFor(wordId);
      if (!element) {
        const info = WORD_INFO.get(wordId);
        if (info?.tts) {
          // No recording by design: speak the stored kana reading.
          this.speechFallbackFn(info.reading);
          return;
        }
        this.warnFn(`[audio] no recording for word ${wordId}`);
        if (info) this.speechFallbackFn(info.reading);
        return;
      }
      this.current = element;
      try {
        element.currentTime = 0;
        const played = element.play();
        if (played && typeof played.catch === "function") {
          played.catch(() => {
            this.warnFn(`[audio] playback failed for word ${wordId}`);
          });
        }
      } catch {
        this.warnFn(`[audio] playback failed for word ${wordId}`);
      }
    });
  }

  /**
   * Read a sentence with device TTS. Deliberately separate from
   * playWord(): the recorded word audio path above is unchanged, and
   * a sentence is never claimed to be a recording.
   */
  speakText(text: string, options?: SpeakOptions): boolean {
    return this.speechReader.speak(text, options);
  }

  stopSpeaking(): void {
    this.speechReader.stop();
  }

  playSfx(name: SfxName): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      void Promise.resolve(ctx.resume()).catch(() => undefined);
    }
    const t0 = ctx.currentTime;
    if (name === "click") {
      // Short, crisp button tick: quieter and briefer than the game
      // sounds so it can fire on every tap without grating.
      this.tone(ctx, 1250, 700, t0, 0.05, 0.07, "triangle");
    } else if (name === "fly") {
      this.tone(ctx, 520, 880, t0, 0.14, 0.12);
    } else if (name === "wrong") {
      this.tone(ctx, 220, 150, t0, 0.18, 0.1, "square");
    } else {
      this.tone(ctx, 523, 523, t0, 0.12, 0.12);
      this.tone(ctx, 659, 659, t0 + 0.1, 0.12, 0.12);
      this.tone(ctx, 784, 784, t0 + 0.2, 0.22, 0.12);
    }
  }

  private tone(
    ctx: AudioContextLike,
    fromHz: number,
    toHz: number,
    startAt: number,
    durationSec: number,
    peakGain: number,
    type = "sine",
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(fromHz, startAt);
    if (toHz !== fromHz) {
      osc.frequency.linearRampToValueAtTime(toHz, startAt + durationSec);
    }
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.linearRampToValueAtTime(peakGain, startAt + 0.015);
    gain.gain.linearRampToValueAtTime(0.0001, startAt + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startAt);
    osc.stop(startAt + durationSec + 0.05);
  }

  private ensureContext(): AudioContextLike | null {
    if (!this.context) {
      try {
        this.context = this.createAudioContextFn();
      } catch {
        this.context = null;
      }
    }
    return this.context;
  }

  private ensureManifest(): Promise<void> {
    if (this.manifest) return Promise.resolve();
    if (!this.manifestPromise) {
      this.manifestPromise = this.fetchManifestFn()
        .then((m) => {
          this.manifest = m;
        })
        .catch(() => {
          this.manifest = { assets: {}, wordAudio: {} };
          this.warnFn("[audio] manifest could not be loaded");
        });
    }
    return this.manifestPromise;
  }

  private elementFor(wordId: string): AudioElementLike | null {
    if (!this.manifest) return null;
    const resolved = resolveAudioAsset(this.manifest, wordId);
    if (!resolved) return null;
    // Elements are cached per asset, not per word: two words sharing
    // one asset share one element.
    let element = this.elements.get(resolved.audioAssetId);
    if (!element) {
      element = this.createAudioElementFn();
      element.src = `${this.baseUrl}audio/${resolved.entry.src}`;
      element.preload = "auto";
      element.load();
      this.elements.set(resolved.audioAssetId, element);
    }
    return element;
  }

  private stopCurrent(): void {
    if (this.current) {
      try {
        this.current.pause();
        this.current.currentTime = 0;
      } catch {
        // Pausing a broken element must never break the game.
      }
      this.current = null;
    }
  }
}

/** Shared instance used by the app (replaces the M2 null player). */
export const audioPlayer: AudioPlayer = new WebAudioPlayer();
