import { describe, expect, it } from "vitest";
import {
  pickLocalJapaneseVoice,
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
  voices: SpeechVoiceLike[] = [
    { lang: "ja-JP", name: "Local Kyoko", localService: true },
  ];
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

  it("prefers a local Japanese voice and picks it up on voiceschanged", () => {
    const synth = new FakeSynth();
    synth.voices = [{ lang: "en-US", localService: true }];
    const reader = readerWith(synth);
    let unavailable = 0;
    expect(
      reader.speak("一。", { onUnavailable: () => (unavailable += 1) }),
    ).toBe(false);
    expect(unavailable).toBe(1);
    expect(synth.spoken).toHaveLength(0);
    // Voices arrive asynchronously in real browsers.
    synth.voices = [
      { lang: "en-US", localService: true },
      { lang: "ja_JP", name: "Kyoko", localService: true },
      { lang: "ja-JP", name: "Otoya", localService: true },
    ];
    synth.fireVoicesChanged();
    expect(reader.localVoiceAvailable).toBe(true);
    reader.speak("二。");
    expect(synth.spoken[0]?.voice?.name).toBe("Otoya");
  });

  it("never selects a remote Japanese voice", () => {
    const synth = new FakeSynth();
    synth.voices = [{ lang: "ja-JP", name: "Remote", localService: false }];
    const reader = readerWith(synth);
    let unavailable = 0;
    let done = 0;
    expect(reader.localVoiceAvailable).toBe(false);
    expect(
      reader.speak("文章です。", {
        onUnavailable: () => (unavailable += 1),
        onDone: () => (done += 1),
      }),
    ).toBe(false);
    expect(unavailable).toBe(1);
    expect(done).toBe(1);
    expect(synth.spoken).toHaveLength(0);
  });

  it("fails closed when voice locality is unknown", () => {
    const synth = new FakeSynth();
    synth.voices = [{ lang: "ja-JP", name: "Mystery" }];
    const reader = readerWith(synth);
    expect(reader.localVoiceAvailable).toBe(false);
    expect(reader.speak("文章です。")).toBe(false);
    expect(synth.spoken).toHaveLength(0);
  });

  it("unsupported browser reports unavailable", () => {
    const reader = readerWith(null);
    let unavailable = 0;
    expect(
      reader.speak("こんにちは。", {
        onUnavailable: () => (unavailable += 1),
      }),
    ).toBe(false);
    expect(unavailable).toBe(1);
  });

  it("pickLocalJapaneseVoice: local ja-JP first, then any local Japanese", () => {
    expect(pickLocalJapaneseVoice([])).toBeNull();
    expect(
      pickLocalJapaneseVoice([{ lang: "en-GB", localService: true }]),
    ).toBeNull();
    expect(
      pickLocalJapaneseVoice([
        { lang: "ja-JP", name: "remote", localService: false },
        { lang: "ja", name: "local", localService: true },
      ])?.name,
    ).toBe("local");
    expect(
      pickLocalJapaneseVoice([
        { lang: "ja", name: "generic", localService: true },
        { lang: "ja-JP", name: "exact", localService: true },
      ])?.name,
    ).toBe("exact");
    expect(
      pickLocalJapaneseVoice([
        { lang: "JA-jp", name: "case", localService: true },
      ])?.name,
    ).toBe("case");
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
