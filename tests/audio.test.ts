import { describe, expect, it } from "vitest";
import {
  WebAudioPlayer,
  type AudioContextLike,
  type AudioElementLike,
  type GainLike,
  type OscillatorLike,
} from "../src/audio/audio-web";

/**
 * Player behaviour tests (M3) with fake media elements and a fake
 * AudioContext — no DOM or real audio needed.
 */

class FakeElement implements AudioElementLike {
  src = "";
  preload = "";
  currentTime = 0;
  playCount = 0;
  pauseCount = 0;
  loadCount = 0;
  play(): Promise<void> {
    this.playCount += 1;
    return Promise.resolve();
  }
  pause(): void {
    this.pauseCount += 1;
  }
  load(): void {
    this.loadCount += 1;
  }
}

class FakeOscillator implements OscillatorLike {
  type = "sine";
  started = 0;
  stopped = 0;
  readonly ramps: Array<[number, number]> = [];
  frequency = {
    setValueAtTime: (value: number, time: number): void => {
      this.ramps.push([value, time]);
    },
    linearRampToValueAtTime: (value: number, time: number): void => {
      this.ramps.push([value, time]);
    },
  };
  connect(): void {}
  start(): void {
    this.started += 1;
  }
  stop(): void {
    this.stopped += 1;
  }
}

class FakeGain implements GainLike {
  gain = {
    setValueAtTime: (): void => {},
    linearRampToValueAtTime: (): void => {},
  };
  connect(): void {}
}

class FakeContext implements AudioContextLike {
  currentTime = 0;
  destination = {};
  state = "running";
  readonly oscillators: FakeOscillator[] = [];
  resumeCount = 0;
  resume(): Promise<void> {
    this.resumeCount += 1;
    this.state = "running";
    return Promise.resolve();
  }
  createOscillator(): FakeOscillator {
    const osc = new FakeOscillator();
    this.oscillators.push(osc);
    return osc;
  }
  createGain(): FakeGain {
    return new FakeGain();
  }
}

// Manifest v2 (M4b): assets have their own ids; words reference them.
const MANIFEST = {
  assets: {
    "asset-gakkou": {
      src: "words/n5-0159.mp3",
      voice: "male",
      source: "tofugu",
      license: "CC-BY-SA-4.0",
    },
    "asset-sensei": {
      src: "words/n5-0335.mp3",
      voice: "male",
      source: "tofugu",
      license: "CC-BY-SA-4.0",
    },
  },
  wordAudio: {
    "n5-0159": "asset-gakkou",
    "n5-0335": "asset-sensei",
  },
};

function makePlayer(
  extra: Partial<ConstructorParameters<typeof WebAudioPlayer>[0]> = {},
) {
  const elements: FakeElement[] = [];
  const context = new FakeContext();
  const warnings: string[] = [];
  const spoken: string[] = [];
  const player = new WebAudioPlayer({
    baseUrl: "/",
    manifest: MANIFEST,
    createAudioElement: () => {
      const el = new FakeElement();
      elements.push(el);
      return el;
    },
    createAudioContext: () => context,
    speechFallback: (text) => spoken.push(text),
    warn: (m) => warnings.push(m),
    ...extra,
  });
  return { player, elements, context, warnings, spoken };
}

/** playWord resolves through a promise chain; flush microtasks. */
async function flush(): Promise<void> {
  await new Promise((r) => setTimeout(r, 0));
  await new Promise((r) => setTimeout(r, 0));
}

describe("WebAudioPlayer word playback", () => {
  it("plays the word's file from the manifest", async () => {
    const { player, elements } = makePlayer();
    player.playWord("n5-0159");
    await flush();
    expect(elements).toHaveLength(1);
    expect(elements[0]?.src).toBe("/audio/words/n5-0159.mp3");
    expect(elements[0]?.playCount).toBe(1);
  });

  it("a new playWord interrupts the previous word (no overlap)", async () => {
    const { player, elements } = makePlayer();
    player.playWord("n5-0159");
    await flush();
    player.playWord("n5-0335");
    await flush();
    expect(elements).toHaveLength(2);
    expect(elements[0]?.pauseCount).toBe(1);
    expect(elements[1]?.playCount).toBe(1);
  });

  it("rapid consecutive playWord calls leave only the last one playing", async () => {
    const { player, elements } = makePlayer();
    player.playWord("n5-0159");
    player.playWord("n5-0335");
    player.playWord("n5-0159");
    await flush();
    const played = elements.filter((e) => e.playCount > 0);
    expect(played).toHaveLength(1);
    expect(played[0]?.src).toBe("/audio/words/n5-0159.mp3");
  });

  it("missing word: warns, uses speech fallback once, never throws", async () => {
    const { player, warnings, spoken } = makePlayer();
    expect(() => player.playWord("n5-0439")).not.toThrow();
    await flush();
    expect(warnings.some((w) => w.includes("n5-0439"))).toBe(true);
    expect(spoken).toEqual(["ともだち"]);
  });

  it("preload creates elements only for words in the manifest", async () => {
    const { player, elements } = makePlayer();
    player.preload(["n5-0159", "n5-0439"]);
    await flush();
    expect(elements).toHaveLength(1);
    expect(elements[0]?.loadCount).toBe(1);
  });

  it("a rejected play() promise warns and never crashes or falls back to speech", async () => {
    class RejectingElement extends FakeElement {
      override play(): Promise<void> {
        this.playCount += 1;
        return Promise.reject(new Error("NotAllowedError"));
      }
    }
    const rejecting: RejectingElement[] = [];
    const { player, warnings, spoken } = makePlayer({
      createAudioElement: () => {
        const el = new RejectingElement();
        rejecting.push(el);
        return el;
      },
    });
    expect(() => player.playWord("n5-0159")).not.toThrow();
    await flush();
    expect(rejecting).toHaveLength(1);
    expect(rejecting[0]?.playCount).toBe(1);
    // Existing semantics: playback failure is a warning only — the
    // speech fallback is reserved for words with no recording at all.
    expect(warnings.some((w) => w.includes("playback failed"))).toBe(true);
    expect(spoken).toEqual([]);
  });

  it("the player still works after a rejected play()", async () => {
    let fail = true;
    const created: FakeElement[] = [];
    const { player, warnings } = makePlayer({
      createAudioElement: () => {
        const el = new FakeElement();
        if (fail) {
          el.play = () => {
            el.playCount += 1;
            return Promise.reject(new Error("NotAllowedError"));
          };
        }
        created.push(el);
        return el;
      },
    });
    player.playWord("n5-0159");
    await flush();
    expect(warnings.some((w) => w.includes("playback failed"))).toBe(true);
    fail = false;
    player.playWord("n5-0335");
    await flush();
    const played = created.filter((e) => e.playCount > 0);
    expect(played.length).toBeGreaterThan(0);
  });

  it("a failing manifest fetch degrades to warn + fallback, no crash", async () => {
    const warnings: string[] = [];
    const spoken: string[] = [];
    const player = new WebAudioPlayer({
      baseUrl: "/",
      fetchManifest: () => Promise.reject(new Error("offline")),
      createAudioElement: () => new FakeElement(),
      createAudioContext: () => new FakeContext(),
      speechFallback: (text) => spoken.push(text),
      warn: (m) => warnings.push(m),
    });
    player.playWord("n5-0159");
    await flush();
    expect(warnings.length).toBeGreaterThan(0);
    expect(spoken).toEqual(["がっこう"]);
  });
});

describe("WebAudioPlayer sound effects", () => {
  it("fly is a 520->880 Hz sine sweep of ~0.14 s", () => {
    const { player, context } = makePlayer();
    player.playSfx("fly");
    expect(context.oscillators).toHaveLength(1);
    const osc = context.oscillators[0] as FakeOscillator;
    expect(osc.type).toBe("sine");
    expect(osc.ramps[0]?.[0]).toBe(520);
    expect(osc.ramps[1]?.[0]).toBe(880);
    expect(osc.started).toBe(1);
  });

  it("wrong is a low square buzz", () => {
    const { player, context } = makePlayer();
    player.playSfx("wrong");
    expect(context.oscillators).toHaveLength(1);
    expect(context.oscillators[0]?.type).toBe("square");
  });

  it("win plays a three-note arpeggio", () => {
    const { player, context } = makePlayer();
    player.playSfx("win");
    expect(context.oscillators).toHaveLength(3);
  });

  it("click is one brief, quiet triangle tick (button feedback)", () => {
    const { player, context } = makePlayer();
    player.playSfx("click");
    expect(context.oscillators).toHaveLength(1);
    const osc = context.oscillators[0] as FakeOscillator;
    expect(osc.type).toBe("triangle");
    expect(osc.ramps[0]?.[0]).toBe(1250);
    expect(osc.ramps[1]?.[0]).toBe(700);
  });

  it("playSfx also resumes a suspended context before scheduling", () => {
    const { player, context } = makePlayer();
    context.state = "suspended";
    player.playSfx("click");
    expect(context.resumeCount).toBe(1);
    expect(context.oscillators).toHaveLength(1);
  });

  it("unlock resumes a suspended context (autoplay policy)", () => {
    const { player, context } = makePlayer();
    context.state = "suspended";
    player.unlock();
    expect(context.resumeCount).toBe(1);
  });

  it("SFX with no AudioContext available is a silent no-op", () => {
    const { player } = makePlayer({ createAudioContext: () => null });
    expect(() => player.playSfx("fly")).not.toThrow();
  });
});
