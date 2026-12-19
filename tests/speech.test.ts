import { describe, expect, it } from "vitest";
import {
  pickJapaneseVoice,
  SpeechReader,
  type SpeechSynthesisLike,
  type SpeechUtteranceLike,
  type SpeechVoiceLike,
} from "../src/audio/speech";
import { WebAudioPlayer } from "../src/audio/audio-web";

/**
 * Sentence TTS behaviour with a fake SpeechSynthesis — no browser,
 * no network, no real audio.
 */

class FakeUtterance implements SpeechUtteranceLike {
  lang = "";
  rate = 1;
  voice: SpeechVoiceLike | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly text: string) {}
}

class FakeSynth implements SpeechSynthesisLike {
  spoken: FakeUtterance[] = [];
  cancelCount = 0;
  voices: SpeechVoiceLike[] = [];
  private listeners: Array<() => void> = [];

  speak(utterance: SpeechUtteranceLike): void {
    this.spoken.push(utterance as FakeUtterance);
  }
  cancel(): void {
    this.cancelCount += 1;
  }
  getVoices(): SpeechVoiceLike[] {
    return this.voices;
  }
  addEventListener(_type: "voiceschanged", listener: () => void): void {
    this.listeners.push(listener);
  }
  fireVoicesChanged(): void {
    for (const listener of this.listeners) listener();
  }
}

function readerWith(synth: FakeSynth | null): SpeechReader {
  return new SpeechReader({
    synth,
    createUtterance: (text) => new FakeUtterance(text),
    warn: () => undefined,
  });
}

describe("SpeechReader", () => {
  it("speaks Japanese at the chosen rate, cancelling first", () => {
    const synth = new FakeSynth();
    const reader = readerWith(synth);
    expect(reader.supported).toBe(true);
    expect(reader.speak("こんにちは。", { rate: "slow" })).toBe(true);
    expect(synth.cancelCount).toBe(1);
    expect(synth.spoken).toHaveLength(1);
    expect(synth.spoken[0]?.text).toBe("こんにちは。");
    expect(synth.spoken[0]?.lang).toBe("ja-JP");
    expect(synth.spoken[0]?.rate).toBe(0.75);
    expect(reader.speaking).toBe(true);
  });

  it("defaults to normal rate and reports done on end", () => {
    const synth = new FakeSynth();
    const reader = readerWith(synth);
    let done = 0;
    reader.speak("ありがとう。", { onDone: () => (done += 1) });
    expect(synth.spoken[0]?.rate).toBe(1);
    synth.spoken[0]?.onend?.();
    expect(done).toBe(1);
    expect(reader.speaking).toBe(false);
    // A late duplicate end event must not report twice.
    synth.spoken[0]?.onend?.();
    expect(done).toBe(1);
  });

  it("starting another sentence replaces the previous one", () => {
    const synth = new FakeSynth();
    const reader = readerWith(synth);
    const done: string[] = [];
    reader.speak("一つ目。", { onDone: () => done.push("first") });
    reader.speak("二つ目。", { onDone: () => done.push("second") });
    // The replaced sentence is reported done immediately, exactly once.
    expect(done).toEqual(["first"]);
    expect(synth.cancelCount).toBe(2);
    // Its late end event is ignored; only the current one reports.
    synth.spoken[0]?.onend?.();
    expect(done).toEqual(["first"]);
    synth.spoken[1]?.onend?.();
    expect(done).toEqual(["first", "second"]);
  });

  it("stop cancels and reports done once; idle stop is harmless", () => {
    const synth = new FakeSynth();
    const reader = readerWith(synth);
    let done = 0;
    reader.speak("止めてください。", { onDone: () => (done += 1) });
    reader.stop();
    expect(done).toBe(1);
    expect(reader.speaking).toBe(false);
    synth.spoken[0]?.onend?.();
    expect(done).toBe(1);
    expect(() => reader.stop()).not.toThrow();
  });

  it("unsupported browser: returns false, still calls onDone, never throws", () => {
    const reader = readerWith(null);
    let done = 0;
    expect(reader.supported).toBe(false);
    expect(reader.speak("こんにちは。", { onDone: () => (done += 1) })).toBe(
      false,
    );
    expect(done).toBe(1);
    expect(() => reader.stop()).not.toThrow();
  });

  it("empty text speaks nothing and cancels what was playing", () => {
    const synth = new FakeSynth();
    const reader = readerWith(synth);
    reader.speak("何か。");
    let done = 0;
    expect(reader.speak("   ", { onDone: () => (done += 1) })).toBe(false);
    expect(synth.spoken).toHaveLength(1);
    expect(done).toBe(1);
    expect(reader.speaking).toBe(false);
  });

  it("engine errors report done instead of crashing", () => {
    const synth = new FakeSynth();
    synth.speak = () => {
      throw new Error("engine unavailable");
    };
    const reader = readerWith(synth);
    let done = 0;
    expect(reader.speak("こんにちは。", { onDone: () => (done += 1) })).toBe(
      false,
    );
    expect(done).toBe(1);
    expect(reader.speaking).toBe(false);
  });

  it("utterance error events report done", () => {
    const synth = new FakeSynth();
    const reader = readerWith(synth);
    let done = 0;
    reader.speak("こんにちは。", { onDone: () => (done += 1) });
    synth.spoken[0]?.onerror?.();
    expect(done).toBe(1);
    expect(reader.speaking).toBe(false);
  });

  it("prefers a Japanese voice and picks it up on voiceschanged", () => {
    const synth = new FakeSynth();
    synth.voices = [{ lang: "en-US" }];
    const reader = readerWith(synth);
    reader.speak("一。");
    expect(synth.spoken[0]?.voice).toBeNull();
    // Voices arrive asynchronously in real browsers.
    synth.voices = [
      { lang: "en-US" },
      { lang: "ja_JP", name: "Kyoko" },
      { lang: "ja-JP", name: "Otoya" },
    ];
    synth.fireVoicesChanged();
    reader.speak("二。");
    expect(synth.spoken[1]?.voice?.name).toBe("Otoya");
  });

  it("pickJapaneseVoice: exact ja-JP first, then any Japanese", () => {
    expect(pickJapaneseVoice([])).toBeNull();
    expect(pickJapaneseVoice([{ lang: "en-GB" }])).toBeNull();
    expect(
      pickJapaneseVoice([{ lang: "ja" }, { lang: "ja-JP", name: "exact" }])
        ?.name,
    ).toBe("exact");
    expect(pickJapaneseVoice([{ lang: "JA-jp", name: "case" }])?.name).toBe(
      "case",
    );
  });
});

describe("WebAudioPlayer sentence reading", () => {
  it("speakText delegates to the speech reader; word audio untouched", () => {
    const synth = new FakeSynth();
    const reader = readerWith(synth);
    const player = new WebAudioPlayer({
      manifest: { assets: {}, wordAudio: {} },
      speechReader: reader,
      speechFallback: () => {
        throw new Error("word fallback must not fire for sentences");
      },
      warn: () => undefined,
    });
    expect(player.speakText("文章です。", { rate: "fast" })).toBe(true);
    expect(synth.spoken[0]?.text).toBe("文章です。");
    expect(synth.spoken[0]?.rate).toBe(1.25);
    player.stopSpeaking();
    expect(reader.speaking).toBe(false);
  });
});
