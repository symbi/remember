import type { AudioPlayer, SfxName, SpeakOptions } from "./audio-types";

/**
 * No-op AudioPlayer for M2: the game is fully playable silently.
 * M3 will add a real implementation behind the same interface.
 */
export class NullAudioPlayer implements AudioPlayer {
  unlock(): void {
    // Nothing to unlock: there is no audio output yet.
  }

  preload(_wordIds: string[]): void {
    // Nothing to preload yet. (Parameter kept for the interface.)
    void _wordIds;
  }

  playWord(_wordId: string): void {
    void _wordId;
  }

  playSfx(_name: SfxName): void {
    void _name;
  }

  speakText(_text: string, options?: SpeakOptions): boolean {
    void _text;
    options?.onUnavailable?.();
    options?.onDone?.();
    return false;
  }

  stopSpeaking(): void {
    // Nothing is ever speaking.
  }
}

/** Shared instance used by the app until M3 wires real audio. */
export const audioPlayer: AudioPlayer = new NullAudioPlayer();
