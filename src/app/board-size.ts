/**
 * Board sizing (M4a): how wide the canvas should be, in CSS pixels.
 *
 * Pure function of the viewport, the container and the level grid —
 * rendering only. Level coordinates, arrow paths and hit-testing are
 * unaffected (hit-testing maps through the canvas bounding rect).
 *
 * Strategy:
 * - Auto-fit (userScale null): the board's height targets ~50% of the
 *   viewport height; the width follows from the grid aspect ratio,
 *   capped by the container width and an absolute maximum. The board
 *   never overflows in auto mode.
 * - Zoomed (userScale set): the auto-fit width is multiplied by the
 *   user's scale. The result MAY exceed the container width — that
 *   is the point of zooming in. (The original implementation capped
 *   the scaled width back at the container width, which made Zoom In
 *   a dead button on phones, where auto-fit already saturates the
 *   container: the label changed, the board did not.) The board wrap
 *   scrolls horizontally when the board is wider than it, and the
 *   only remaining caps are a floor and an absolute ceiling.
 */

export interface BoardSizeInput {
  viewportWidth: number;
  viewportHeight: number;
  /** Width available inside the board container, CSS px. */
  containerWidth: number;
  cols: number;
  rows: number;
  /** User zoom multiplier; null = auto (1). */
  userScale: number | null;
}

const HEIGHT_TARGET_RATIO = 0.5;
const HEIGHT_HARD_RATIO = 0.82;
const ABSOLUTE_MAX_WIDTH = 880;
/** Zoomed boards may grow to this many CSS px wide at most. */
const ZOOMED_MAX_WIDTH = 1760;
const MIN_WIDTH = 200;

export function computeBoardCssWidth(input: BoardSizeInput): number {
  const aspect = input.cols / input.rows;
  const availW = Math.max(
    0,
    Math.min(input.containerWidth, input.viewportWidth),
  );
  const widthForTargetHeight =
    input.viewportHeight * HEIGHT_TARGET_RATIO * aspect;
  const base = Math.min(availW, widthForTargetHeight, ABSOLUTE_MAX_WIDTH);
  const floor = Math.min(MIN_WIDTH, availW);
  if (input.userScale === null) {
    const heightCap = input.viewportHeight * HEIGHT_HARD_RATIO * aspect;
    const capped = Math.min(base, availW, heightCap);
    return Math.round(Math.max(floor, capped));
  }
  const scaled = base * input.userScale;
  return Math.round(Math.max(floor, Math.min(scaled, ZOOMED_MAX_WIDTH)));
}
