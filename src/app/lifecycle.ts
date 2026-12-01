/**
 * Animation lifecycle guard for the web shell.
 *
 * Problem it solves (PR #4 review): animations run on requestAnimationFrame
 * and setTimeout. If the player leaves the game view (or restarts a level)
 * while a fly/shake animation or the hint timer is still pending, the old
 * callbacks used to fire against the NEW session/renderer - e.g. a stale
 * "done" callback clearing the new board's input lock, or a stale hint
 * timer erasing a fresh highlight.
 *
 * Mechanism: a monotonically increasing generation counter. Every piece of
 * scheduled work captures the generation at schedule time and only runs
 * while that generation is still current. `invalidate()` bumps the
 * generation, cancels the pending animation frame and clears every tracked
 * timer, so nothing scheduled before the invalidation can ever fire again.
 *
 * The scheduler is injectable so the whole lifecycle is unit-testable
 * without a DOM.
 */
export interface Scheduler {
  now(): number;
  requestFrame(cb: (now: number) => void): number;
  cancelFrame(id: number): void;
  setTimer(cb: () => void, ms: number): number;
  clearTimer(id: number): void;
}

const browserScheduler: Scheduler = {
  now: () => performance.now(),
  requestFrame: (cb) => requestAnimationFrame(cb),
  cancelFrame: (id) => cancelAnimationFrame(id),
  setTimer: (cb, ms) => window.setTimeout(cb, ms),
  clearTimer: (id) => window.clearTimeout(id),
};

export class AnimationLifecycle {
  private generation = 0;
  private frameId: number | null = null;
  private readonly timers = new Set<number>();
  private readonly scheduler: Scheduler;

  constructor(scheduler: Scheduler = browserScheduler) {
    this.scheduler = scheduler;
  }

  /** The current generation. Scheduled work captures and compares this. */
  get currentGeneration(): number {
    return this.generation;
  }

  isCurrent(generation: number): boolean {
    return generation === this.generation;
  }

  /**
   * Invalidate all pending work: bump the generation, cancel the pending
   * animation frame and clear every tracked timer. Call this whenever the
   * view changes (back to select, restart, next level).
   */
  invalidate(): void {
    this.generation += 1;
    if (this.frameId !== null) {
      this.scheduler.cancelFrame(this.frameId);
      this.frameId = null;
    }
    for (const id of this.timers) this.scheduler.clearTimer(id);
    this.timers.clear();
  }

  /**
   * Run one animation: rAF runs only for its duration (DESIGN section 6).
   * `frame(t)` receives progress 0..1; `done()` runs exactly once at t = 1.
   * If the lifecycle is invalidated mid-animation, the loop stops silently:
   * neither `frame` nor `done` is called again.
   */
  runAnimation(
    durationMs: number,
    frame: (t: number) => void,
    done: () => void,
  ): void {
    const generation = this.generation;
    const started = this.scheduler.now();
    const step = (now: number): void => {
      if (!this.isCurrent(generation)) return;
      this.frameId = null;
      const t = Math.min(1, (now - started) / durationMs);
      frame(t);
      // frame() itself may have invalidated (e.g. a view switch).
      if (!this.isCurrent(generation)) return;
      if (t < 1) {
        this.frameId = this.scheduler.requestFrame(step);
      } else {
        done();
      }
    };
    if (this.frameId !== null) this.scheduler.cancelFrame(this.frameId);
    this.frameId = this.scheduler.requestFrame(step);
  }

  /**
   * setTimeout tied to the current generation: the callback runs only if
   * the lifecycle has not been invalidated since it was scheduled, and the
   * timer is auto-cleared by invalidate().
   */
  delay(ms: number, cb: () => void): void {
    const generation = this.generation;
    const id = this.scheduler.setTimer(() => {
      this.timers.delete(id);
      if (this.isCurrent(generation)) cb();
    }, ms);
    this.timers.add(id);
  }
}
