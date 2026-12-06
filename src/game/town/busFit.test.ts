import { describe, expect, it } from "vitest";
import type { Art } from "../../draw/art.ts";
import { silhouette } from "../../draw/silhouette.ts";
import { BUS_STOP_X, busRootX, doorX, newBusCycle } from "./busCycle.ts";
import { BODY_Y, DOOR_MAX_SILL, SUPPORT_MAX, busHubs, checkBus, checkChassis, legacyBusFit, type BusFit } from "./busFit.ts";
import type { Point } from "../../recognition/strokes.ts";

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

describe("student-drawn bus chassis", () => {
  const fit = checkBus(rectangle, silhouette(rectangle)).fit!;
  const [front, rear] = fit.wheels.x;
  const r = fit.wheels.r, middle = (front + rear) / 2;
  const art = (paths: Point[][], body = rectangle, fitting = fit, widths?: number[]): Art => ({
    w: body.w, h: body.h, lw: 4,
    strokes: paths.map((points, i) => ({
      c: i % 2 ? "#ca4678" : "#20a569",
      p: points.flatMap(([x, y]) => [(x + fitting.width / 2) / fitting.scale, body.h - (y - BODY_Y) / fitting.scale]),
      ...(widths?.[i] !== undefined ? { w: widths[i] } : {})
    }))
  });
  const straight: Point[] = [[front, r], [rear, r]];

  it("derives hub guides in the unchanged body canvas frame", () => {
    const hubs = busHubs(rectangle, fit);
    expect(hubs[0][0]).toBeLessThan(hubs[1][0]);
    for (const [i, hub] of hubs.entries()) {
      expect(hub[0] * fit.scale - fit.width / 2).toBeCloseTo(fit.wheels.x[i]);
      expect(BODY_Y + (rectangle.h - hub[1]) * fit.scale).toBeCloseTo(r);
    }
  });

  it.each([
    ["straight", straight],
    ["curved", [[front, r], [front + 0.25, r - 0.05], [middle - 0.3, r - 0.12], [middle, r - 0.13], [middle + 0.3, r - 0.12], [rear - 0.25, r - 0.05], [rear, r]]],
    ["zigzag", [[front, r], [front + 0.3, r - 0.1], [middle - 0.5, r], [middle, r - 0.1], [middle + 0.5, r], [rear - 0.3, r - 0.1], [rear, r]]],
    ["asymmetric", [[front, r], [middle, r - 0.07], [rear - 0.35, r + 0.35], [rear, r]]]
  ] as [string, Point[]][])("accepts a connected %s chassis without straightening it", (_, path) => {
    expect(checkChassis(rectangle, art([path]), fit)).toEqual({ ok: true, problems: [] });
  });

  it("joins multiple strokes across a child-sized gap and preserves varying pen widths", () => {
    const chassis = art([
      [[front, r], [middle - r * 0.06, r]],
      [[middle + r * 0.06, r], [rear, r]]
    ], rectangle, fit, [2, 5]);
    const before = JSON.stringify(chassis);
    expect(checkChassis(rectangle, chassis, fit).ok).toBe(true);
    expect(JSON.stringify(chassis)).toBe(before);
  });

  it("rejects disconnected wheel links, including a separate decorative body attachment", () => {
    const checked = checkChassis(rectangle, art([
      [[front, r], [middle - 0.22, r]],
      [[middle + 0.22, r], [rear, r]],
      [[middle, r + 0.35], [middle, r + 0.6]]
    ]), fit);
    expect(checked.problems[0]).toMatchObject({ code: "connect", en: "Connect the two wheels!", ja: "ふたつの タイヤを つなげよう！" });
    expect(checked.problems[0]!.at.every(Number.isFinite)).toBe(true);
  });

  it("requires the same component to reach both hubs", () => {
    expect(checkChassis(rectangle, art([[[front + 0.5, r], [rear, r]]]), fit).problems[0]?.code).toBe("connect");
    expect(checkChassis(rectangle, art([]), fit).problems[0]?.code).toBe("connect");
  });

  it("rejects a hub-to-hub chassis floating below the body", () => {
    const body = outline(260, 290);
    const fitting = checkBus(body, silhouette(body)).fit!;
    expect(fitting).not.toBeNull();
    const [a, b] = fitting.wheels.x;
    const chassis = art([[[a, fitting.wheels.r], [b, fitting.wheels.r]]], body, fitting);
    expect(checkChassis(body, chassis, fitting).problems[0]).toMatchObject({
      code: "attachment", en: "Connect the chassis to the bus!", ja: "フレームを バスに つなげよう！"
    });
    const separateAttachment = art([
      [[a, fitting.wheels.r], [b, fitting.wheels.r]],
      [[b, 0.7], [b, 0.9]]
    ], body, fitting);
    expect(checkChassis(body, separateAttachment, fitting).problems[0]?.code).toBe("attachment");
  });

  it("rejects ground-scraping ink, even when the wheel link itself is valid", () => {
    const chassis = art([straight, [[middle, r], [middle, r * 0.15]]]);
    expect(checkChassis(rectangle, chassis, fit).problems[0]).toMatchObject({
      code: "clearance", en: "Make some room under the bus!", ja: "バスの したに すきまを つくろう！"
    });
  });

  it("uses each stroke's actual width for ground clearance", () => {
    const low: Point[] = [[front, r], [middle, r * 0.35], [rear, r]];
    expect(checkChassis(rectangle, art([low], rectangle, fit, [1]), fit).ok).toBe(true);
    expect(checkChassis(rectangle, art([low], rectangle, fit, [10]), fit).problems[0]?.code).toBe("clearance");
  });

  it("rejects actual ink inside the door and circles it in body coordinates", () => {
    const { door } = fit;
    const chassis = art([straight, [[door.x, r], [door.x, door.bottom + 0.5]]]);
    const checked = checkChassis(rectangle, chassis, fit);
    expect(checked.problems[0]).toMatchObject({ code: "door", en: "Keep the door clear!", ja: "ドアの まえを あけよう！" });
    const [x, y] = checked.problems[0]!.at;
    expect(x * fit.scale - fit.width / 2).toBeCloseTo(door.x);
    expect(BODY_Y + (rectangle.h - y) * fit.scale).toBeGreaterThan(door.bottom);
  });

  it("catches a wide stroke whose centre line stays outside the doorway", () => {
    const y = fit.door.bottom - 0.03;
    const chassis = art([straight, [[fit.door.x - 0.2, y], [fit.door.x + 0.2, y]]], rectangle, fit, [4, 8]);
    expect(y).toBeLessThan(fit.door.bottom);
    expect(y + 8 * fit.scale / 2).toBeGreaterThan(fit.door.bottom);
    expect(checkChassis(rectangle, chassis, fit).problems[0]?.code).toBe("door");
  });
});
