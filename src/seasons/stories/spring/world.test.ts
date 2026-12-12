import { describe, expect, it, vi } from "vitest";
import { artFromDrawing } from "../../../draw/art.ts";
import { seasonsDefaults } from "../../save.ts";
import type { SpringWorld } from "../../spring/api.ts";
import { restoreSpringWorld } from "./world.ts";

describe("restoring spring landforms", () => {
  it("reinstalls the river before the bridge and preserves the saved shape", async () => {
    const art = artFromDrawing({ strokes: [{ color: "#2474c2", points: [[10, 10], [90, 50], [150, 25]] }] });
    const save = seasonsDefaults(4);
    save.creations = { "spring-river": art, "spring-bridge": art, "spring-sakura": art };
    save.geography = { river: { v: 1, offsets: Array(48).fill(0.3) }, bridge: { v: 1, rise: 0.2 } };
    const steps: string[] = [];
    const scenery = {
      riverBuilt: false, bridgeBuilt: false, groveBuilt: false,
      buildRiver: vi.fn(async () => { steps.push("river"); scenery.riverBuilt = true; }),
      buildBridge: vi.fn(async () => { steps.push("bridge"); scenery.bridgeBuilt = true; return { v: 1, rise: 0.2 }; }),
      plantGrove: vi.fn(async () => { steps.push("grove"); scenery.groveBuilt = true; })
    };
    const world = scenery as unknown as SpringWorld;
    await restoreSpringWorld(world, save);
    await restoreSpringWorld(world, save);
    expect(steps).toEqual(["river", "bridge", "grove"]);
    expect(scenery.buildRiver).toHaveBeenCalledWith(art, save.geography.river, false);
    expect(scenery.buildBridge).toHaveBeenCalledWith(art, { v: 1, rise: 0.2 }, false);
    expect(scenery.plantGrove).toHaveBeenCalledWith(art, false);
    expect(save.geography.bridge).toEqual({ v: 1, rise: 0.2 });
  });
});
