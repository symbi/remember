/**
 * Audio abstraction (DESIGN 7.3). The game depends only on this
 * interface; M2 ships a null implementation, M3 adds real audio.
 */
export type SfxName = "fly" | "wrong" | "win" | "click";

export interface AudioPlayer {
  /** Call inside the first user gesture so later playback is allowed. */
  unlock(): void;
  /** Preload word audio before entering a level. */
  preload(wordIds: string[]): void;
  /** Play a word's reading; a new call interrupts the previous word. */
  playWord(wordId: string): void;
  /** Short UI sound effects. */
  playSfx(name: SfxName): void;
}
