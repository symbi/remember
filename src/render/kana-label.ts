import { pointAt, type FlyPath } from "./arrow-path";

/**
 * Fly-through label: when an arrow is cleared, a label appears
 * ahead of the arrow, on its exit ray, and the arrow flies
 * through it. The label originally showed the word's kana
 * reading; since 2026-12-05 (owner decision) it shows the
 * word's English meaning instead, cycling through the senses
 * (see sensesOf). This module holds the pure geometry, timing
 * and sense-splitting; the renderer only draws what it is
 * given, and no game state is ever touched.
 *
 * The label anchor sits KANA_FRACTION of the way along the head's
 * remaining travel, clamped so the whole pill stays on the board.
 * The arrow's head reaches the anchor at `contactAdvance` of tail
 * travel; because the flight eases out (eased = 1 - (1 - t)^2),
 * the contact *time* fraction is the inverse of that easing.
 */

export const KANA_FONT_PX = 13;
export const KANA_FRACTION = 0.55;
/** After the flight ends, the label holds, then fades. */
export const KANA_HOLD_MS = 250;
export const KANA_FADE_MS = 300;
const FADE_IN_MS = 110;
const FLASH_MS = 130;

export interface KanaLabelSpot {
  /** Label centre, board px. */
  x: number;
  y: number;
  /** Tail advance (board px) at which the head reaches the centre. */
  contactAdvance: number;
}

function clampTo(value: number, lo: number, hi: number): number {
  if (hi < lo) return (lo + hi) / 2;
  return Math.min(hi, Math.max(lo, value));
}

/**
 * The label's spot, or null when the head starts so close to the
 * exit edge that a pill cannot fit ahead of it inside the board —
 * those arrows simply get no label rather than a misleading one.
 */
export function kanaLabelSpot(
  path: FlyPath,
  grid: { cols: number; rows: number; cell: number },
  halfW: number,
  halfH: number,
): KanaLabelSpot | null {
  const boardW = grid.cols * grid.cell;
  const boardH = grid.rows * grid.cell;
  const head = pointAt(path, path.bodyLength);
  const anchor = pointAt(
    path,
    path.bodyLength + path.exitDistance * KANA_FRACTION,
  );
  const x = clampTo(anchor[0], halfW + 2, boardW - halfW - 2);
  const y = clampTo(anchor[1], halfH + 2, boardH - halfH - 2);
  // Exit direction (the ray segment is axis-aligned in this game).
  const end = pointAt(path, path.bodyLength + path.exitDistance);
  const dx = Math.sign(end[0] - head[0]);
  const dy = Math.sign(end[1] - head[1]);
  const contactAdvance = (x - head[0]) * dx + (y - head[1]) * dy;
  if (contactAdvance < grid.cell) return null;
  return { x, y, contactAdvance };
}

/** Inverse of the flight's ease-out: time fraction when the head reaches `contactAdvance`. */
export function contactTimeFraction(
  contactAdvance: number,
  exitDistance: number,
): number {
  if (exitDistance <= 0) return 1;
  const ratio = Math.min(1, Math.max(0, contactAdvance / exitDistance));
  return 1 - Math.sqrt(1 - ratio);
}

export interface KanaLabelVisual {
  opacity: number;
  scale: number;
  flash: boolean;
}

/** Visual state of a label at `now`; null when it should not be drawn. */
export function kanaLabelVisual(
  now: number,
  bornAt: number,
  contactAt: number,
  goneAt: number,
): KanaLabelVisual | null {
  if (now < bornAt || now >= goneAt) return null;
  let opacity = 1;
  if (now - bornAt < FADE_IN_MS) opacity = (now - bornAt) / FADE_IN_MS;
  const fadeStart = goneAt - KANA_FADE_MS;
  if (now > fadeStart)
    opacity = Math.min(opacity, (goneAt - now) / KANA_FADE_MS);
  const flash = now >= contactAt && now < contactAt + FLASH_MS;
  return { opacity, scale: flash ? 1.16 : 1, flash };
}

/** Estimated half width of the pill for a reading (kana are full-width). */
export function kanaHalfWidth(text: string): number {
  return (text.length * KANA_FONT_PX) / 2 + 8;
}

export const KANA_HALF_HEIGHT = 10;

/**
 * The senses of a stored English meaning: the catalog joins
 * senses with "; " ("gloom; melancholy"). The fly-through
 * label cycles through them, one sense per cleared arrow, so
 * repeated clears teach every sense of the word.
 */
export function sensesOf(meaning: string): string[] {
  return meaning
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}
