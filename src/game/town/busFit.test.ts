import { describe, expect, it } from "vitest";
import type { Art } from "../../draw/art.ts";
import { silhouette } from "../../draw/silhouette.ts";
import { BUS_STOP_X, busRootX, doorX, newBusCycle } from "./busCycle.ts";
import { BODY_Y, DOOR_MAX_SILL, SUPPORT_MAX, checkBus, legacyBusFit, type BusFit } from "./busFit.ts";

function outline(w: number, h: number, p = [8, 8, w - 8, 8, w - 8, h - 8, 8, h - 8, 8, 8]): Art {
  return { w, h, lw: 9, strokes: [{ c: "#20659e", p }] };
}

const rectangle = outline(420, 250);
const rounded = outline(510, 235, [
  8, 196, 12, 123, 33, 61, 74, 23, 145, 10, 328, 8, 416, 23, 470, 48,
  498, 111, 502, 185, 478, 222, 450, 227, 54, 227, 20, 215, 8, 196
]);
const wedge = outline(500, 240, [8, 230, 35, 83, 180, 26, 460, 8, 492, 220, 395, 232, 8, 230]);
const short = outline(440, 95);

function expectContained(art: Art, fit: BusFit) {
  // The extrusion uses the traced outer polygon. The raster mask can have
  // enclosed pixels missing that do not cut holes in the body.
  const profile = silhouette(art)!.outlines[0];
  const { door, scale, width } = fit;
  for (let i = 0; i <= 24; i++) for (let j = 0; j <= 36; j++) {
    const x = (door.x + door.w * (i / 24 - 0.5) + width / 2) / scale;
    const y = art.h - (door.bottom + door.h * j / 36 - BODY_Y) / scale;
    const intersections = profile.filter(([a, b], k) => {
      const [c, d] = profile[(k + 1) % profile.length];
      return (a > x) !== (c > x) && b + (d - b) * (x - a) / (c - a) > y;
    });
    expect(intersections.length % 2, `rectangle coverage at ${x}, ${y}`).toBe(1);
  }
}

describe("bus engineering", () => {
  it.each([["tall rectangle", rectangle], ["rounded body", rounded], ["asymmetric wedge", wedge]] as const)(
    "fits supported axles and an entire front doorway in a %s",
    (_, art) => {
      const checked = checkBus(art, silhouette(art));
      expect(checked.ok, JSON.stringify(checked.problems)).toBe(true);
      const fit = checked.fit!;
      const { door, wheels, chassis, supports } = fit;
      expect(door.w).toBeGreaterThanOrEqual(0.7);
      expect(door.h).toBeGreaterThanOrEqual(1.5);
      expect(door.x).toBeLessThan(0);
      expect(door.bottom).toBeGreaterThan(0);
      expect(door.bottom).toBeLessThanOrEqual(DOOR_MAX_SILL);
      expect(wheels.x[1] - wheels.x[0]).toBeGreaterThan(2 * wheels.r);
      expect(chassis.width).toBeGreaterThan(wheels.x[1] - wheels.x[0]);
      expect(chassis.bottom).toBeGreaterThan(0);
      expect(chassis.top).toBeLessThan(door.bottom);
      for (const support of supports) expect(support.top - chassis.top).toBeLessThanOrEqual(SUPPORT_MAX);
      for (const x of wheels.x) {
        expect(Math.abs(x - door.x) - wheels.r >= door.w / 2 || 2 * wheels.r < door.bottom).toBe(true);
      }
      expectContained(art, fit);
    }
  );

  it("prefers 1.7 m of headroom and keeps the fitted door at the stop", () => {
    const fit = checkBus(rectangle, silhouette(rectangle)).fit!;
    expect(fit.door.h).toBe(1.7);
    const c = { ...newBusCycle(), x: BUS_STOP_X };
    expect(busRootX(c.x, fit.door.x) + fit.door.x).toBeCloseTo(doorX(c), 12);
  });

  it("reports a short body and can still clip a legacy door inside it", () => {
    const shape = silhouette(short)!;
    const checked = checkBus(short, shape);
    expect(checked.problems[0]).toMatchObject({
      code: "height", en: "Make your bus taller! People need room to get inside!",
      ja: "バスを もっと たかく してね！"
    });
    const fit = legacyBusFit(short, shape);
    expect(fit.door.h).toBeGreaterThan(0);
    expect(fit.door.h).toBeLessThan(1.5);
    expectContained(short, fit);
  });

  it("clips even a thin, sloping legacy sketch to the artwork", () => {
    const art = { ...outline(440, 245, [8, 8, 432, 237]), lw: 2 };
    const shape = silhouette(art)!;
    const fit = legacyBusFit(art, shape);
    expect(fit.door.w).toBeGreaterThan(0);
    expect(fit.door.h).toBeGreaterThan(0);
    expectContained(art, fit);
  });

  it("rejects a tall body too narrow for separated wheels", () => {
    const art = outline(90, 270);
    expect(checkBus(art, silhouette(art)).problems[0]?.code).toBe("wheelbase");
  });

  it("rejects a body too high above the axles", () => {
    const art = outline(500, 245, [8, 8, 492, 8, 492, 170, 8, 170, 8, 8]);
    expect(checkBus(art, silhouette(art)).problems[0]?.code).toBe("attachment");
  });

  it("cannot put a tall door through a concave roof notch across the front half", () => {
    const notched = outline(500, 250, [
      8, 8, 38, 8, 38, 155, 216, 155, 216, 8, 492, 8, 492, 242, 8, 242, 8, 8
    ]);
    expect(checkBus(notched, silhouette(notched)).problems[0]?.code).toBe("door");
  });
});
