/**
 * Board sizing (M4a): how wide the canvas should be, in CSS pixels.
 *
 * Pure function of the viewport, the container and the level grid —
 * rendering only. Level coordinates, arrow paths and hit-testing are
 * unaffected (hit-testing maps through the canvas bounding rect).
 *
 * Strategy:
 * - Auto-fit: the board's height targets ~50% of the viewport height;
 *   the width follows from the grid aspect ratio, capped by the
 *   container width and an absolute maximum.
 * - A user zoom multiplier (settings.boardScale) scales the auto-fit
 *   size, but the result is always capped so the board never overflows
 *   horizontally and never takes more than ~82% of the viewport height.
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
  const scaled = base * (input.userScale ?? 1);
  const heightCap = input.viewportHeight * HEIGHT_HARD_RATIO * aspect;
  const capped = Math.min(scaled, availW, heightCap);
  return Math.round(Math.max(Math.min(MIN_WIDTH, availW), capped));
}
