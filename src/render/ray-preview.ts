import { cellKey, ray, type GameState } from "../core/rules";
import type { Cell } from "../core/types";

/**
 * Exit-ray preview for one arrow: exactly the cells the arrow's head
 * would travel through, stopping at (and including) the first cell
 * occupied by another alive arrow. This is computed from the same
 * `ray()` and occupancy map that `isBlocked()` uses, so the preview
 * can never disagree with the game's own collision result:
 * `blockedBy === null` if and only if `isBlocked(state, id)` is
 * false. Rendering only — it never changes game state.
 */
export interface RayPreview {
  arrowId: number;
  /** Ray cells from the head outward; the blocker's cell is last when blocked. */
  cells: Cell[];
  /** Id of the first arrow blocking the path, or null when clear. */
  blockedBy: number | null;
}

export function computeRayPreview(
  state: GameState,
  arrowId: number,
): RayPreview | null {
  const arrow = state.arrowsById.get(arrowId);
  if (arrow === undefined || !state.alive.has(arrowId)) return null;
  const cells: Cell[] = [];
  let blockedBy: number | null = null;
  for (const [x, y] of ray(arrow, state.grid)) {
    const occupant = state.occupied.get(cellKey(x, y));
    cells.push([x, y]);
    if (occupant !== undefined && occupant !== arrowId) {
      blockedBy = occupant;
      break;
    }
  }
  return { arrowId, cells, blockedBy };
}
