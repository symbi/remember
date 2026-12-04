/**
 * Single-tap recognition that is safe against pinch zoom.
 *
 * The board used to act on pointerdown directly: the first finger of
 * a two-finger pinch therefore triggered an arrow before the browser
 * could turn the gesture into a zoom. This tracker defers the tap to
 * pointerup and cancels it as soon as a second pointer appears (or
 * the pointer is cancelled, moves too far, or is held too long), so:
 * - a quick single-finger tap still registers, at the release point;
 * - a pinch (or any multi-touch) never produces a tap;
 * - a scroll/drag never produces a tap.
 *
 * Pure state machine (no DOM): the app feeds it pointer events with
 * CSS-pixel coordinates and millisecond timestamps.
 */

export interface TapPoint {
  x: number;
  y: number;
}

/** Longest press that still counts as a tap. */
export const MAX_TAP_MS = 500;
/** Largest drift from the press point that still counts as a tap. */
export const MAX_TAP_MOVE_PX = 12;

export class TapTracker {
  private readonly active = new Set<number>();
  private candidate: { id: number; x: number; y: number; t: number } | null =
    null;
  private multiTouch = false;

  pointerDown(id: number, x: number, y: number, t: number): void {
    if (this.active.size > 0) {
      // A second finger: this is a pinch/scroll gesture, not a tap.
      this.multiTouch = true;
      this.candidate = null;
    } else if (!this.multiTouch) {
      this.candidate = { id, x, y, t };
    }
    this.active.add(id);
  }

  /** Returns the tap point when a genuine single tap ends, else null. */
  pointerUp(id: number, x: number, y: number, t: number): TapPoint | null {
    const wasActive = this.active.delete(id);
    if (this.active.size > 0) return null;
    const candidate = this.candidate;
    const multi = this.multiTouch;
    this.candidate = null;
    this.multiTouch = false;
    if (!wasActive || candidate === null || multi || candidate.id !== id) {
      return null;
    }
    if (t - candidate.t > MAX_TAP_MS) return null;
    if (Math.hypot(x - candidate.x, y - candidate.y) > MAX_TAP_MOVE_PX) {
      return null;
    }
    return { x, y };
  }

  pointerCancel(id: number): void {
    this.active.delete(id);
    if (this.active.size === 0) {
      this.candidate = null;
      this.multiTouch = false;
    }
  }
}
