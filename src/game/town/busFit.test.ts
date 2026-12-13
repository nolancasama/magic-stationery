import { describe, expect, it } from "vitest";
import type { Art } from "../../draw/art.ts";
import { silhouette } from "../../draw/silhouette.ts";
import { BUS_STOP_X, busRootX, doorX, newBusCycle } from "./busCycle.ts";
import {
  BODY_Y, DOOR_MAX_SILL, DOOR_MIN_HEIGHT, DOOR_MIN_WIDTH,
  busHubs, busSilhouette, checkBus, legacyBusFit, savedBusFit, savedChassisBusFit, type BusFit
} from "./busFit.ts";

function outline(w: number, h: number, p = [8, 8, w - 8, 8, w - 8, h - 8, 8, h - 8, 8, 8]): Art {
  return { w, h, lw: 9, strokes: [{ c: "#20659e", p }] };
}

const rectangle = outline(420, 250);
const flat = outline(520, 160);
const rounded = outline(510, 235, [
  8, 196, 12, 123, 33, 61, 74, 23, 145, 10, 328, 8, 416, 23, 470, 48,
  498, 111, 502, 185, 478, 222, 450, 227, 54, 227, 20, 215, 8, 196
]);
const wedge = outline(500, 240, [8, 230, 35, 83, 180, 26, 460, 8, 492, 220, 395, 232, 8, 230]);
const curved = outline(520, 240, [
  8, 8, 512, 8, 512, 227, 457, 232, 372, 230, 332, 202, 305, 183, 267, 178,
  220, 188, 182, 216, 164, 228, 110, 232, 8, 226, 8, 8
]);
const asymmetric = outline(530, 235, [
  8, 18, 158, 8, 348, 27, 505, 57, 522, 125, 464, 180, 450, 219, 392, 227,
  247, 201, 174, 219, 104, 227, 8, 224, 8, 18
]);
const short = outline(440, 95);
const doorSkirt = outline(380, 260, [
  8, 8, 372, 8, 372, 212, 180, 212, 180, 252, 50, 252, 50, 212, 8, 212, 8, 8
]);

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
  it.each([
    ["flat body", flat], ["tall rectangle", rectangle], ["rounded body", rounded],
    ["wedge", wedge], ["curved underside", curved], ["asymmetric body", asymmetric]
  ] as const)(
    "fits supported axles and an entire front doorway in a %s",
    (_, art) => {
      const checked = checkBus(art, silhouette(art));
      expect(checked.ok, JSON.stringify(checked.problems)).toBe(true);
      const fit = checked.fit!;
      const { door, wheels } = fit;
      expect(door.w).toBeGreaterThanOrEqual(DOOR_MIN_WIDTH);
      expect(door.h).toBeGreaterThanOrEqual(DOOR_MIN_HEIGHT);
      expect(door.x).toBeLessThan(0);
      expect(door.bottom).toBeGreaterThan(0);
      expect(door.bottom).toBeLessThanOrEqual(DOOR_MAX_SILL);
      expect(wheels.x[1] - wheels.x[0]).toBeGreaterThan(2 * wheels.r);
      for (const [i, x] of wheels.x.entries()) {
        expect(wheels.mounts[i]).toBeLessThanOrEqual(2 * wheels.r + 0.1);
        expect(Math.abs(x - door.x) - wheels.r >= door.w / 2 || 2 * wheels.r < door.bottom).toBe(true);
      }
      expectContained(art, fit);
    }
  );

  it("fits the mounts to the underside even when the artwork has the same dimensions", () => {
    const straight = outline(asymmetric.w, asymmetric.h);
    const straightFit = checkBus(straight, silhouette(straight)).fit!;
    const asymmetricFit = checkBus(asymmetric, silhouette(asymmetric)).fit!;
    expect(asymmetricFit.wheels.mounts[1]).toBeGreaterThan(straightFit.wheels.mounts[1] + 0.01);
  });

  it.each([
    ["short", outline(320, 260)], ["long", flat], ["irregular", asymmetric], ["curved", curved]
  ] as const)("keeps a supported wheelbase and body beyond both axles for a %s drawing", (_, art) => {
    const before = structuredClone(art);
    const shape = busSilhouette(art)!;
    const checked = checkBus(art, shape);
    expect(checked.ok, JSON.stringify(checked.problems)).toBe(true);
    const fit = checked.fit!;
    const xs = shape.outlines[0].map(([x]) => x * fit.scale - fit.width / 2);
    const left = Math.min(...xs), right = Math.max(...xs);
    const frontOverhang = fit.wheels.x[0] - left;
    const rearOverhang = right - fit.wheels.x[1];
    expect(frontOverhang).toBeGreaterThanOrEqual(fit.wheels.r - 1e-8);
    expect(frontOverhang).toBeLessThan((right - left) * 0.6);
    // There is visible body behind the rear tyre, not merely behind its centre.
    expect(rearOverhang - fit.wheels.r).toBeGreaterThan(0.09);
    expect(rearOverhang).toBeLessThan((right - left) * 0.35);
    expect(fit.wheels.x[1] - fit.wheels.x[0]).toBeGreaterThanOrEqual(Math.max(0.85, 2 * fit.wheels.r + 0.15));
    expect(savedBusFit(art, shape).fit?.wheels).toEqual(fit.wheels);
    expect(fit.width).toBe(art.w * fit.scale);
    expect(art).toEqual(before);
    expectContained(art, fit);
  });

  it("retains the previous rear hub for saved chassis ink while body-only saves gain an overhang", () => {
    const shape = busSilhouette(rectangle)!;
    const chassis = savedChassisBusFit(rectangle, shape).fit!;
    const body = savedBusFit(rectangle, shape).fit!;
    const right = Math.max(...shape.outlines[0].map(([x]) => x * chassis.scale - chassis.width / 2));
    expect(chassis.wheels.x[1]).toBeCloseTo(right - chassis.wheels.r);
    expect(body.wheels.x[1]).toBeLessThan(chassis.wheels.x[1] - 0.1);
  });

  it("projects the fitted wheel centres into the body art for the preview", () => {
    const fit = checkBus(rectangle, silhouette(rectangle)).fit!;
    const hubs = busHubs(rectangle, fit);
    expect(hubs[0][0]).toBeLessThan(hubs[1][0]);
    for (const [i, hub] of hubs.entries()) {
      expect(hub[0] * fit.scale - fit.width / 2).toBeCloseTo(fit.wheels.x[i]);
      expect(BODY_Y + (rectangle.h - hub[1]) * fit.scale).toBeCloseTo(fit.wheels.r);
    }
  });

  it("prefers 1.7 m of headroom and keeps the fitted door at the stop", () => {
    const fit = checkBus(rectangle, silhouette(rectangle)).fit!;
    expect(fit.door.h).toBe(1.7);
    const c = { ...newBusCycle(), x: BUS_STOP_X };
    expect(busRootX(c.x, fit.door.x) + fit.door.x).toBeCloseTo(doorX(c), 12);
  });

  it("uses the minimum door height when the flat body cannot provide preferred headroom", () => {
    expect(checkBus(flat, silhouette(flat)).fit?.door.h).toBe(DOOR_MIN_HEIGHT);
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
    expect(checkBus(art, silhouette(art)).problems[0]).toMatchObject({
      code: "wheelbase", en: "Make the bottom longer!", ja: "バスの したを もっと ながく してね！"
    });
  });

  it("rejects a body too high above the axles", () => {
    const art = outline(500, 245, [8, 8, 492, 8, 492, 170, 8, 170, 8, 8]);
    expect(checkBus(art, silhouette(art)).problems[0]).toMatchObject({
      code: "attachment", en: "Connect your bus to both wheels!", ja: "バスを ふたつの タイヤに つなげよう！"
    });
  });

  it("circles the lower edge of a door when no attached axle pair clears it", () => {
    const shape = silhouette(doorSkirt)!;
    const { problems } = checkBus(doorSkirt, shape);
    expect(problems[0]).toMatchObject({ code: "wheels", en: "Make room for the wheels!", ja: "タイヤの ばしょを あけてね！" });
    const [x, y] = problems[0]!.at;
    const oldFit = savedChassisBusFit(doorSkirt, shape).fit!;
    expect(x).toBeGreaterThan(50);
    expect(x).toBeLessThan(180);
    const sill = BODY_Y + (doorSkirt.h - y) * oldFit.scale;
    expect(sill).toBeGreaterThanOrEqual(BODY_Y);
    expect(sill).toBeLessThanOrEqual(DOOR_MAX_SILL);
  });

  it("keeps the previous mount tolerance for saved chassis artwork", () => {
    const checked = savedChassisBusFit(doorSkirt, silhouette(doorSkirt)!);
    expect(checked.ok, JSON.stringify(checked.problems)).toBe(true);
    const { wheels } = checked.fit!;
    expect(wheels.mounts[1]).toBeGreaterThan(2 * wheels.r + 0.1);
  });

  it("cannot put a tall door through a concave roof notch across the front half", () => {
    const notched = outline(500, 250, [
      8, 8, 38, 8, 38, 155, 216, 155, 216, 8, 492, 8, 492, 242, 8, 242, 8, 8
    ]);
    expect(checkBus(notched, silhouette(notched)).problems[0]).toMatchObject({
      code: "door", en: "Make more room for the door!", ja: "ドアの ばしょを もっと ひろく してね！"
    });
  });
});
