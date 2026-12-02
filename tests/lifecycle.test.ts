import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AnimationLifecycle, type Scheduler } from "../src/app/lifecycle";
import { clickArrow, createSession, type Session } from "../src/core/session";
import type { Level } from "../src/core/types";

/** Deterministic Scheduler: frames and timers fire only when the test says so. */
class FakeScheduler implements Scheduler {
  time = 0;
  private nextId = 1;
  private readonly frames = new Map<number, (now: number) => void>();
  private readonly timers = new Map<
    number,
    { fireAt: number; cb: () => void }
  >();

  now(): number {
    return this.time;
  }
  requestFrame(cb: (now: number) => void): number {
    const id = this.nextId++;
    this.frames.set(id, cb);
    return id;
  }
  cancelFrame(id: number): void {
    this.frames.delete(id);
  }
  setTimer(cb: () => void, ms: number): number {
    const id = this.nextId++;
    this.timers.set(id, { fireAt: this.time + ms, cb });
    return id;
  }
  clearTimer(id: number): void {
    this.timers.delete(id);
  }
  get pendingFrames(): number {
    return this.frames.size;
  }
  get pendingTimers(): number {
    return this.timers.size;
  }
  /** Run every queued frame callback once at the current time. */
  flushFrames(): void {
    const cbs = [...this.frames.values()];
    this.frames.clear();
    for (const cb of cbs) cb(this.time);
  }
  /** Move the clock forward, firing due timers in order. */
  advance(ms: number): void {
    this.time += ms;
    const due = [...this.timers.entries()]
      .filter(([, t]) => t.fireAt <= this.time)
      .sort((a, b) => a[1].fireAt - b[1].fireAt);
    for (const [id, t] of due) {
      if (this.timers.delete(id)) t.cb();
    }
  }
}

function loadLevel(wordId: string): Level {
  const levels = JSON.parse(
    readFileSync(`public/levels/${wordId}.json`, "utf8"),
  ) as Level[];
  return levels[0] as Level;
}

/**
 * Minimal driver that mirrors src/app/main.ts exactly: a cleared click
 * starts lifecycle.runAnimation and locks input via `animating`; leaving
 * or (re)starting a level calls lifecycle.invalidate() and resets the
 * transient flags. If main.ts changes its pattern, update this driver.
 */
class FakeGame {
  readonly lifecycle: AnimationLifecycle;
  session: Session | null = null;
  animating = false;
  highlightId: number | undefined;
  readonly framesDrawn: string[] = [];
  readonly animationsDone: string[] = [];

  constructor(scheduler: Scheduler) {
    this.lifecycle = new AnimationLifecycle(scheduler);
  }

  start(level: Level): void {
    this.lifecycle.invalidate();
    this.animating = false;
    this.highlightId = undefined;
    this.session = createSession(level);
  }

  leaveToSelect(): void {
    this.lifecycle.invalidate();
    this.animating = false;
    this.highlightId = undefined;
    this.session = null;
  }

  /** Click the next arrow in solution order (always clearable). */
  clickNext(tag: string): string {
    if (this.session === null || this.animating) return "ignored";
    const own = this.session;
    const id = own.level.solution.find((aid) => own.state.alive.has(aid));
    if (id === undefined) return "ignored";
    const result = clickArrow(own, id);
    if (result === "cleared") {
      this.animating = true;
      this.lifecycle.runAnimation(
        600,
        () => {
          if (this.session === own) this.framesDrawn.push(tag);
        },
        () => {
          this.animationsDone.push(tag);
          if (this.session === own) this.animating = false;
        },
      );
    }
    return result;
  }

  hint(tag: string): void {
    if (this.session === null) return;
    this.highlightId = 999;
    this.lifecycle.delay(1500, () => {
      this.highlightId = undefined;
      this.framesDrawn.push(`hint-cleared:${tag}`);
    });
  }
}

describe("AnimationLifecycle", () => {
  it("completes a normal animation exactly once", () => {
    const scheduler = new FakeScheduler();
    const lifecycle = new AnimationLifecycle(scheduler);
    const frames: number[] = [];
    let done = 0;
    lifecycle.runAnimation(
      600,
      (t) => frames.push(t),
      () => done++,
    );
    scheduler.advance(300);
    scheduler.flushFrames();
    scheduler.advance(300);
    scheduler.flushFrames();
    expect(frames).toEqual([0.5, 1]);
    expect(done).toBe(1);
    expect(scheduler.pendingFrames).toBe(0);
  });

  it("invalidate() cancels the pending frame and every timer", () => {
    const scheduler = new FakeScheduler();
    const lifecycle = new AnimationLifecycle(scheduler);
    let fired = 0;
    lifecycle.runAnimation(
      600,
      () => fired++,
      () => fired++,
    );
    lifecycle.delay(100, () => fired++);
    expect(scheduler.pendingFrames).toBe(1);
    expect(scheduler.pendingTimers).toBe(1);
    lifecycle.invalidate();
    expect(scheduler.pendingFrames).toBe(0);
    expect(scheduler.pendingTimers).toBe(0);
    scheduler.advance(5000);
    scheduler.flushFrames();
    expect(fired).toBe(0);
  });
});

describe("PR #4 regression: stale animation must not leak into the next level", () => {
  it("fly out, back to select mid-flight, enter another word: new level is playable at once and untouched by the old animation", () => {
    const scheduler = new FakeScheduler();
    const game = new FakeGame(scheduler);
    const levelA = loadLevel("n5-0159"); // 学校
    const levelB = loadLevel("n5-0335"); // 先生

    // Level A: clear one arrow, fly animation starts (600 ms).
    game.start(levelA);
    expect(game.clickNext("A")).toBe("cleared");
    expect(game.animating).toBe(true);
    scheduler.advance(200);
    scheduler.flushFrames(); // mid-flight frame drawn for A
    expect(game.framesDrawn).toEqual(["A"]);

    // Player goes back to select mid-flight, then immediately opens B.
    game.leaveToSelect();
    game.start(levelB);

    // The new level must accept input immediately (input lock was reset,
    // and no stale frame is pending that could unlock/lock it wrongly).
    expect(game.animating).toBe(false);
    expect(scheduler.pendingFrames).toBe(0);
    expect(game.clickNext("B")).toBe("cleared");
    expect(game.animating).toBe(true);

    // Let wall-clock time run far past A's original animation duration.
    scheduler.advance(5000);
    scheduler.flushFrames(); // B mid frame
    scheduler.advance(5000);
    scheduler.flushFrames(); // B final frame

    // A's animation never completed and never drew again after the switch;
    // only B's animation ran to completion.
    expect(game.animationsDone).toEqual(["B"]);
    expect(game.framesDrawn.filter((f) => f === "A")).toEqual(["A"]);
    expect(game.animating).toBe(false);

    // B's board state reflects exactly B's own single cleared arrow.
    expect(game.session?.level).toBe(levelB);
    expect(game.session?.cleared.length).toBe(1);
    expect(game.session?.status).toBe("playing");
  });

  it("a stale hint timer cannot erase the next level's highlight", () => {
    const scheduler = new FakeScheduler();
    const game = new FakeGame(scheduler);
    game.start(loadLevel("n5-0159"));
    game.hint("A");
    expect(game.highlightId).toBe(999);

    // Switch levels before the 1500 ms hint timeout fires.
    game.leaveToSelect();
    game.start(loadLevel("n5-0335"));
    game.highlightId = 42; // new level shows its own highlight

    scheduler.advance(5000); // A's timer would have fired long ago
    expect(game.framesDrawn).toEqual([]); // A's clear callback never ran
    expect(game.highlightId).toBe(42); // B's highlight untouched
  });

  it("restarting the same level mid-animation also isolates the new run", () => {
    const scheduler = new FakeScheduler();
    const game = new FakeGame(scheduler);
    const level = loadLevel("n5-0159");
    game.start(level);
    expect(game.clickNext("run1")).toBe("cleared");
    scheduler.advance(100);
    scheduler.flushFrames();

    game.start(level); // retry button: fresh session, same level data
    expect(game.animating).toBe(false);
    expect(game.session?.cleared.length).toBe(0);
    scheduler.advance(5000);
    scheduler.flushFrames();
    expect(game.animationsDone).toEqual([]); // run1's done never fired
    expect(game.clickNext("run2")).toBe("cleared"); // new run playable
  });
});
