/**
 * Audio abstraction (DESIGN 7.3). The game depends only on this
 * interface; M2 ships a null implementation, M3 adds real audio.
 */
export type SfxName = "fly" | "wrong" | "win" | "click";

import type { SpeakOptions } from "./speech";

export type { SpeakOptions, SpeechRate } from "./speech";

export interface AudioPlayer {
  /** Call inside the first user gesture so later playback is allowed. */
  unlock(): void;
  /** Preload word audio before entering a level. */
  preload(wordIds: string[]): void;
  /** Play a word's reading; a new call interrupts the previous word. */
  playWord(wordId: string): void;
  /** Short UI sound effects. */
  playSfx(name: SfxName): void;
  /**
   * Read a whole sentence aloud with device text-to-speech. Separate
   * from playWord(): word recordings and their fallback are unchanged.
   * Starting a sentence replaces the previous sentence playback.
   * Returns false when speech is unsupported or the text is empty.
   */
  speakText(text: string, options?: SpeakOptions): boolean;
  /** Stop sentence playback, if any. */
  stopSpeaking(): void;
}
