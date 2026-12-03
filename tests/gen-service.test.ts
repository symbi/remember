import { afterEach, describe, expect, it, vi } from "vitest";
import type { Level } from "../src/core/types";
import type {
  GeneratedLevel,
  GenerationRequest,
} from "../src/app/difficulty-gen";
import {
  FallbackTransport,
  InlineTransport,
  PreviewController,
  WorkerTransport,
  createDebouncer,
  type GenTransport,
} from "../src/app/gen-service";

/**
 * Issue #18: preview generation service — cache, latest-only gate,
 * worker failure/timeout handling, and the flagged fallback.
 */

const anchors = { lo: 46, mid: 50, hi: 50 };
const mask = Array.from({ length: 36 }, () => Array(40).fill(true));

function fakeLevel(arrows: number): Level {
  const cells = Array.from({ length: arrows }, (_, i) => [
    i % 40,
    Math.floor(i / 40),
  ] as [number, number]);
  const ordered = [...cells.keys()].sort((a, b) => {
    const ay = Math.floor(a / 40);
    const by = Math.floor(b / 40);
    return ay - by || (b % 40) - (a % 40);
  });
  return {
    wordId: "w",
    grid: { cols: 40, rows: 36, cell: 9 },
    seed: 1,
    arrows: cells.map((cell, id) => ({
      id,
      cells: [cell],
      dir: [1, 0] as const,
    })),
    solution: ordered,
  };
}

function fakeGenerated(arrows: number): GeneratedLevel {
  return {
    level: fakeLevel(arrows),
    arrows,
    targetArrows: arrows,
    seed: 7,
    params: {
      targetArrows: arrows,
      minLen: 3,
      maxLen: 9,
      turnProbability: 0.3,
      maxAttempts: 9000,
      cell: 9,
    },
    ms: 1,
  };
}

const req = (
  difficulty: number,
): GenerationRequest & { variants: Level[] } => ({
  wordId: "w",
  mask,
  difficulty,
  attempt: 0,
  anchors,
  variants: [fakeLevel(46), fakeLevel(50), fakeLevel(50)],
});

class StubTransport implements GenTransport {
  calls = 0;
  constructor(
    private readonly impl: (
      r: GenerationRequest,
    ) => Promise<GeneratedLevel | null>,
  ) {}
  async generate(r: GenerationRequest): Promise<GeneratedLevel | null> {
    this.calls++;
    return this.impl(r);
  }
}

describe("PreviewController", () => {
  it("serves a repeated request from cache without regenerating", async () => {
    const stub = new StubTransport(async () => fakeGenerated(48));
    const c = new PreviewController(stub);
    const first = await c.request(req(50));
    const second = await c.request(req(50));
    expect(first.status).toBe("generated");
    expect(second).toEqual({
      status: "generated",
      result: fakeGenerated(48),
      fromCache: true,
    });
    expect(stub.calls).toBe(1);
  });

  it("a stale result never surfaces (latest-only gate)", async () => {
    let releaseFirst: ((v: GeneratedLevel) => void) | undefined;
    const stub = new StubTransport((r) =>
      r.difficulty === 10
        ? new Promise<GeneratedLevel>((res) => {
            releaseFirst = res;
          })
        : Promise.resolve(fakeGenerated(60)),
    );
    const c = new PreviewController(stub);
    const slow = c.request(req(10));
    const fast = await c.request(req(90));
    expect(fast.status).toBe("generated");
    releaseFirst?.(fakeGenerated(20));
    await expect(slow).resolves.toEqual({ status: "stale" });
    // ...but the stale result was still cached for later
    const again = await c.request(req(10));
    expect(again.status).toBe("generated");
    if (again.status === "generated") expect(again.fromCache).toBe(true);
  });

  it("falls back to the closest variant, flagged, when generation fails", async () => {
    const stub = new StubTransport(async () => null);
    const c = new PreviewController(stub);
    const out = await c.request(req(100)); // target 60 -> closest is 50
    expect(out.status).toBe("fallback");
    if (out.status === "fallback") {
      expect(out.arrows).toBe(50);
      expect(out.targetArrows).toBe(60);
    }
    const easy = await c.request(req(0)); // target 25 -> closest is 46
    expect(easy.status).toBe("fallback");
    if (easy.status === "fallback") expect(easy.arrows).toBe(46);
  });

  it("rejects an invalid pre-generated fallback instead of exposing it", async () => {
    const bad = { ...fakeLevel(46), solution: [] };
    const c = new PreviewController(new StubTransport(async () => null));
    const out = await c.request({ ...req(50), variants: [bad] });
    expect(out.status).toBe("unavailable");
  });

  it("a throwing transport also lands on the flagged fallback", async () => {
    const stub = new StubTransport(async () => {
      throw new Error("boom");
    });
    const c = new PreviewController(stub);
    const out = await c.request(req(50));
    expect(out.status).toBe("fallback");
  });
});

describe("FallbackTransport", () => {
  it("uses the secondary only on transport failure, not on gate failure", async () => {
    const secondary = new StubTransport(async () => fakeGenerated(44));
    const gateFail = new FallbackTransport(
      new StubTransport(async () => null),
      secondary,
    );
    await expect(gateFail.generate(req(50))).resolves.toBeNull();
    expect(secondary.calls).toBe(0);

    const broken = new FallbackTransport(
      new StubTransport(async () => {
        throw new Error("dead");
      }),
      secondary,
    );
    await expect(broken.generate(req(50))).resolves.toEqual(fakeGenerated(44));
    expect(secondary.calls).toBe(1);
  });

  it("inline transport runs the real pipeline (empty mask -> null)", async () => {
    const empty = Array.from({ length: 36 }, () => Array(40).fill(false));
    await expect(
      new InlineTransport().generate({ ...req(50), mask: empty }),
    ).resolves.toBeNull();
  });
});

describe("WorkerTransport", () => {
  afterEach(() => vi.useRealTimers());

  function fakeWorker(respond: boolean) {
    const listeners = new Map<string, (e: { data?: unknown }) => void>();
    return {
      posted: [] as unknown[],
      terminated: false,
      postMessage(message: unknown) {
        this.posted.push(message);
        if (respond) {
          const { id } = message as { id: number };
          queueMicrotask(() =>
            listeners.get("message")?.({
              data: { id, result: fakeGenerated(41) },
            }),
          );
        }
      },
      addEventListener(
        type: string,
        listener: (e: { data?: unknown }) => void,
      ) {
        listeners.set(type, listener);
      },
      terminate() {
        this.terminated = true;
      },
    };
  }

  it("round-trips a request through the worker", async () => {
    const worker = fakeWorker(true);
    const t = new WorkerTransport(() => worker, 1_000);
    await expect(t.generate(req(50))).resolves.toEqual(fakeGenerated(41));
    expect(worker.posted.length).toBe(1);
  });

  it("times out, kills the stuck worker, and recreates it next time", async () => {
    vi.useFakeTimers();
    const stuck = fakeWorker(false);
    const fresh = fakeWorker(true);
    const workers = [stuck, fresh];
    const t = new WorkerTransport(() => workers.shift()!, 500);
    const pending = t.generate(req(50));
    const assertion = expect(pending).rejects.toThrow("timed out");
    await vi.advanceTimersByTimeAsync(600);
    await assertion;
    expect(stuck.terminated).toBe(true);
    vi.useRealTimers();
    await expect(t.generate(req(50))).resolves.toEqual(fakeGenerated(41));
  });

  it("a worker that cannot be constructed rejects (transport failure)", async () => {
    const t = new WorkerTransport(() => {
      throw new Error("no workers here");
    });
    await expect(t.generate(req(50))).rejects.toThrow("unavailable");
  });
});

describe("createDebouncer", () => {
  afterEach(() => vi.useRealTimers());

  it("collapses a burst into one trailing call", () => {
    vi.useFakeTimers();
    const schedule = createDebouncer(180);
    const fn = vi.fn();
    schedule(fn);
    schedule(fn);
    schedule(fn);
    vi.advanceTimersByTime(179);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
