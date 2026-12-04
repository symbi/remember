import { describe, expect, it } from "vitest";
import { DRIFT_PX, INSPECT_MS, PressMachine } from "../src/app/press";

describe("PressMachine", () => {
  it("a quick tap commits", () => {
    const m = new PressMachine();
    expect(m.down(1, 5, 100, 100, 1000)).toBe(true);
    expect(m.arrowId).toBe(5);
    expect(m.up(1, 1000 + INSPECT_MS - 1)).toBe("commit");
    expect(m.pressing).toBe(false);
  });

  it("a held press inspects instead of committing", () => {
    const m = new PressMachine();
    m.down(1, 5, 100, 100, 0);
    expect(m.up(1, INSPECT_MS)).toBe("inspect");
    expect(m.up(1, INSPECT_MS + 500)).toBeNull(); // press already ended
  });

  it("dragging beyond the drift threshold cancels", () => {
    const m = new PressMachine();
    m.down(1, 5, 100, 100, 0);
    m.move(1, 100 + DRIFT_PX + 1, 100);
    expect(m.up(1, 50)).toBe("cancel");
  });

  it("small movement still commits", () => {
    const m = new PressMachine();
    m.down(1, 5, 100, 100, 0);
    m.move(1, 100 + DRIFT_PX - 2, 100);
    expect(m.up(1, 50)).toBe("commit");
  });

  it("pointercancel cancels; a second pointer is ignored", () => {
    const m = new PressMachine();
    m.down(1, 5, 0, 0, 0);
    expect(m.down(2, 6, 0, 0, 0)).toBe(false);
    expect(m.up(2, 10)).toBeNull();
    expect(m.cancel(1)).toBe("cancel");
    expect(m.pressing).toBe(false);
    expect(m.cancel(1)).toBeNull();
  });
});
