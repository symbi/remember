import { clearArrow, createState, isBlocked, isSolved } from "./rules";
import type { GameState } from "./rules";
import type { Rng } from "./rng";
import type { Cell, Level } from "./types";

/**
 * Pure game-session state machine (no DOM): lives, dots left behind by
 * cleared arrows, win/lose status. The web layer renders this and feeds
 * it clicks; M2's test plays a whole level through it.
 */
export type SessionStatus = "playing" | "won" | "lost";
export type ClickResult = "cleared" | "blocked" | "ignored";

export interface Session {
  readonly level: Level;
  readonly state: GameState;
  readonly maxLives: number;
  lives: number;
  status: SessionStatus;
  /** Cells of cleared arrows, in the order they were cleared. */
  readonly dots: Cell[];
  /** Arrow ids in the order they were cleared. */
  readonly cleared: number[];
}

export function createSession(level: Level, maxLives = 3): Session {
  return {
    level,
    state: createState(level),
    maxLives,
    lives: maxLives,
    status: "playing",
    dots: [],
    cleared: [],
  };
}

/**
 * Apply a click on an arrow.
 * - not playing / unknown / already cleared -> "ignored"
 * - blocked (DESIGN section 2): lose a life, lose the game at 0
 * - clearable: the arrow leaves, its cells become dots, win when empty
 */
export function clickArrow(session: Session, arrowId: number): ClickResult {
  if (session.status !== "playing") return "ignored";
  if (!session.state.alive.has(arrowId)) return "ignored";
  if (isBlocked(session.state, arrowId)) {
    session.lives -= 1;
    if (session.lives <= 0) {
      session.lives = 0;
      session.status = "lost";
    }
    return "blocked";
  }
  const arrow = session.state.arrowsById.get(arrowId);
  clearArrow(session.state, arrowId);
  if (arrow !== undefined) {
    for (const cell of arrow.cells) session.dots.push(cell);
  }
  session.cleared.push(arrowId);
  if (isSolved(session.state)) session.status = "won";
  return "cleared";
}

/** Ids of arrows that can be cleared right now. */
export function clearableArrows(session: Session): number[] {
  const ids: number[] = [];
  for (const id of session.state.alive) {
    if (!isBlocked(session.state, id)) ids.push(id);
  }
  return ids;
}

/** Pick one currently-clearable arrow at random (hint button). */
export function pickHint(session: Session, rng: Rng): number | undefined {
  const ids = clearableArrows(session);
  if (ids.length === 0) return undefined;
  return ids[Math.floor(rng() * ids.length)];
}
