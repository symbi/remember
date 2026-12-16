/**
 * Board press gesture (pure state machine; the app feeds it pointer
 * events and acts on the outcomes).
 *
 * The board used to fire an arrow on pointerdown, which made it
 * impossible to *look* at an arrow before committing to it — and
 * impossible to pan a zoomed board without firing whatever the
 * finger landed on. This machine separates the two:
 *
 * - Quick tap (release within INSPECT_MS, little movement):
 *   outcome "commit" — the tap fires the arrow, exactly as before.
 * - Press and hold (>= INSPECT_MS): outcome "inspect" — the press
 *   ends WITHOUT firing; the caller keeps the arrow selected with
 *   its exit-ray preview visible. A later quick tap on the selected
 *   arrow fires it (handled by the caller).
 * - Drag beyond DRIFT_PX (e.g. panning a zoomed board, or sliding
 *   off an arrow you decided against): outcome "cancel" — nothing
 *   fires, nothing is selected by this press.
 *
 * Only one pointer is tracked; extra pointers are ignored.
 */

export const INSPECT_MS = 300;
export const DRIFT_PX = 12;

export type PressOutcome = "commit" | "inspect" | "cancel" | null;

interface ActivePress {
  pointerId: number;
  arrowId: number;
  downX: number;
  downY: number;
  downAt: number;
  dragged: boolean;
}

export class PressMachine {
  private active: ActivePress | null = null;

  /** Begin tracking a press on an arrow. Returns false if a press is already active. */
  down(
    pointerId: number,
    arrowId: number,
    x: number,
    y: number,
    now: number,
  ): boolean {
    if (this.active !== null) return false;
    this.active = {
      pointerId,
      arrowId,
      downX: x,
      downY: y,
      downAt: now,
      dragged: false,
    };
    return true;
  }

  /** The arrow the current press is on, or null. */
  get arrowId(): number | null {
    return this.active?.arrowId ?? null;
  }

  get pressing(): boolean {
    return this.active !== null;
  }

  /** True once the active press has moved beyond the drift threshold. */
  get dragged(): boolean {
    return this.active?.dragged ?? false;
  }

  /** Drop any active press (a new pointerdown supersedes a stale one). */
  reset(): void {
    this.active = null;
  }

  move(pointerId: number, x: number, y: number): void {
    if (this.active === null || this.active.pointerId !== pointerId) return;
    if (Math.hypot(x - this.active.downX, y - this.active.downY) > DRIFT_PX) {
      this.active.dragged = true;
    }
  }

  /** End the press. Returns what the caller should do. */
  up(pointerId: number, now: number): PressOutcome {
    if (this.active === null || this.active.pointerId !== pointerId) {
      return null;
    }
    const press = this.active;
    this.active = null;
    if (press.dragged) return "cancel";
    return now - press.downAt < INSPECT_MS ? "commit" : "inspect";
  }

  cancel(pointerId: number): PressOutcome {
    if (this.active === null || this.active.pointerId !== pointerId) {
      return null;
    }
    this.active = null;
    return "cancel";
  }
}
