import { describe, expect, it } from "vitest";
import { TapTracker } from "../src/app/tap-gesture";

describe("TapTracker", () => {
  it("fires a quick single tap at the release point", () => {
    const tap = new TapTracker();
    tap.pointerDown(1, 100, 200, 0);
    expect(tap.pointerUp(1, 102, 201, 120)).toEqual({ x: 102, y: 201 });
  });

  it("cancels the tap when a second finger lands (pinch)", () => {
    const tap = new TapTracker();
    tap.pointerDown(1, 100, 200, 0);
    tap.pointerDown(2, 160, 200, 40);
    expect(tap.pointerUp(1, 100, 200, 90)).toBeNull();
    expect(tap.pointerUp(2, 160, 200, 95)).toBeNull();
    // After the pinch fully ends, the next single tap works again.
    tap.pointerDown(3, 50, 50, 500);
    expect(tap.pointerUp(3, 50, 50, 600)).toEqual({ x: 50, y: 50 });
  });

  it("cancels on pointercancel (browser took the gesture)", () => {
    const tap = new TapTracker();
    tap.pointerDown(1, 10, 10, 0);
    tap.pointerCancel(1);
    expect(tap.pointerUp(1, 10, 10, 50)).toBeNull();
  });

  it("rejects long presses and drags", () => {
    const tap = new TapTracker();
    tap.pointerDown(1, 0, 0, 0);
    expect(tap.pointerUp(1, 0, 0, 900)).toBeNull();
    tap.pointerDown(1, 0, 0, 1000);
    expect(tap.pointerUp(1, 40, 0, 1100)).toBeNull();
  });

  it("ignores an up for a pointer that never went down", () => {
    const tap = new TapTracker();
    expect(tap.pointerUp(9, 0, 0, 0)).toBeNull();
  });
});
