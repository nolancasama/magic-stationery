import { describe, expect, it } from "vitest";
import { launchReadiness } from "./launchPanelState.ts";

describe("launch readiness", () => {
  it("opens as soon as the cooldown expires", () => {
    expect(launchReadiness(0, 0, 0, 4)).toBe("ready");
    expect(launchReadiness(999, 1000, 0, 4)).toBe("cooldown");
    expect(launchReadiness(1000, 1000, 0, 4)).toBe("ready");
  });

  it("waits at or above the configured live limit", () => {
    expect(launchReadiness(2000, 1000, 2, 2)).toBe("live");
    expect(launchReadiness(2000, 1000, 3, 2)).toBe("live");
    expect(launchReadiness(2000, 1000, 1, 2)).toBe("ready");
  });

  it("still checks cooldown after a live slot opens", () => {
    expect(launchReadiness(500, 1000, 4, 4)).toBe("live");
    expect(launchReadiness(500, 1000, 3, 4)).toBe("cooldown");
  });
});
