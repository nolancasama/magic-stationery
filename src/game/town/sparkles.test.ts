import { describe, expect, it } from "vitest";
import type { Art } from "../../draw/art.ts";
import { completePlace } from "../debug.ts";
import { defaults } from "../save.ts";
import type { TownSpotId } from "../townSpots.ts";
import { hitStar, sparkleSpots, spotTarget, STAR_HIT_HALF } from "./sparkles.ts";

const art: Art = { w: 10, h: 10, lw: 9, strokes: [{ c: "#222222", p: [0, 0, 9, 9] }] };
const IDS: TownSpotId[] = ["flowers0", "flowers1", "flowers2", "flowers3", "flowers4", "flowers5", "bus", "cat", "bike"];

function finished() {
  const save = defaults();
  save.started = true;
  for (const p of ["store", "school", "zoo", "market", "gym"] as const) completePlace(save, p);
  if (!save.gym.steps.includes("festival")) save.gym.steps.push("festival");
  return save;
}

describe("postgame sparkles", () => {
  it("maps each town spot to the restoration it finishes", () => {
    expect(spotTarget("bus")).toBe("busStop");
    expect(spotTarget("cat")).toBe("catHouse");
    expect(spotTarget("bike")).toBe("bike");
    expect(spotTarget("flowers4")).toBe("bed4");
  });

  it("shows nothing before the main story is over", () => {
    expect(sparkleSpots(defaults(), IDS)).toEqual([]);
  });

  it("sparkles over unfinished activities only, and only the next unplanted flowerbed", () => {
    const save = finished();
    expect(sparkleSpots(save, IDS)).toEqual(["flowers0", "bus", "cat", "bike"]);
    save.postgame.flowers.designs = [art];
    save.postgame.flowers.beds[0] = 0;
    save.postgame.bike = { design: null, restored: false };
    save.postgame.bus = { art, restored: true, passenger: "bench" };
    expect(sparkleSpots(save, IDS)).toEqual(["flowers1", "cat", "bike"]);
    save.postgame.flowers.beds = [0, 0, 0, 0, 0, 0];
    save.postgame.cat = { art, restored: true };
    expect(sparkleSpots(save, IDS)).toEqual(["bike"]);
  });
});

describe("star touch targets", () => {
  const stars = [
    { id: "bike" as TownSpotId, x: 400, y: 300, half: 6 },
    { id: "bus" as TownSpotId, x: 440, y: 300, half: 6 }
  ];

  it("gives a small star at least a 48 px square target", () => {
    expect(STAR_HIT_HALF * 2).toBeGreaterThanOrEqual(48);
    expect(hitStar(stars.slice(0, 1), 400 - 24, 300 + 24)).toBe("bike");
    expect(hitStar(stars.slice(0, 1), 400, 300 - STAR_HIT_HALF - 1)).toBeNull();
  });

  it("does not reach beyond the target square", () => {
    expect(hitStar(stars, 200, 300)).toBeNull();
    expect(hitStar(stars, 400, 360)).toBeNull();
  });

  it("splits an overlap between two close stars by the nearer centre", () => {
    expect(hitStar(stars, 415, 300)).toBe("bike");
    expect(hitStar(stars, 425, 300)).toBe("bus");
  });

  it("uses the drawn star's size when it is larger than the minimum", () => {
    expect(hitStar([{ id: "cat", x: 100, y: 100, half: 50 }], 145, 100)).toBe("cat");
  });
});
