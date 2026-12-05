/**
 * Visual tokens (DESIGN 3.6 / section 6). One place for every colour and
 * board metric the renderer and pages use.
 */
export const THEME = {
  /** Kanji glyph background. */
  glyph: "#A98BE0",
  /** Arrow strokes. */
  arrow: "#241042",
  /** Dots left behind by cleared arrows. */
  dot: "#F08A24",
  /** Fill for a completed character component (lights up the part). */
  complete: "#2FA84F",
  /** Warning / hint highlight. */
  alert: "#E0245E",
  /** Page background. */
  page: "#F5ECDD",
  /** "Level N" title. */
  title: "#C07A3A",
  /** Reading subtitle. */
  subtitle: "#7B3FA6",
  /** Remaining lives. */
  water: "#4DA6F0",
  /** Spent lives. */
  waterEmpty: "#BFB3A0",
  /** Arrow stroke width in board px (DESIGN 3.7). */
  arrowLineWidth: 2.4,
  /** Arrowhead length in board px (DESIGN 3.7). */
  arrowHeadLength: 6,
  /** Radius of the dots left by cleared arrows, in board px. */
  dotRadius: 1.8,
} as const;
