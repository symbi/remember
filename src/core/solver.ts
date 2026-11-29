import { clearArrow, createState, isBlocked, isSolved } from "./rules";
import type { Level } from "./types";

/**
 * Find a clearing order for the level. Repeatedly clears any alive arrow
 * that is not blocked (scanning in level order, so the result is
 * deterministic). Returns the order, or null if the level is stuck
 * (every remaining arrow is blocked).
 */
export function solve(level: Level): number[] | null {
  const state = createState(level);
  const order: number[] = [];
  while (!isSolved(state)) {
    let progressed = false;
    for (const arrow of level.arrows) {
      if (!state.alive.has(arrow.id)) continue;
      if (!isBlocked(state, arrow.id)) {
        clearArrow(state, arrow.id);
        order.push(arrow.id);
        progressed = true;
        break;
      }
    }
    if (!progressed) return null;
  }
  return order;
}

/**
 * Replay a proposed clearing order against the rules. Returns true only if
 * every step names an alive, unblocked arrow and the board ends empty.
 */
export function replay(level: Level, order: readonly number[]): boolean {
  if (order.length !== level.arrows.length) return false;
  const state = createState(level);
  for (const arrowId of order) {
    if (!state.alive.has(arrowId)) return false;
    if (isBlocked(state, arrowId)) return false;
    clearArrow(state, arrowId);
  }
  return isSolved(state);
}
