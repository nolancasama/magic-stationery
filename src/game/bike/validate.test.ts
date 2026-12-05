import { describe, expect, it } from "vitest";
import type { BikeDesign } from "../postgame.ts";
import { sampleBikeDesign, sampleBikeFitting } from "./samples.ts";
import { validate } from "./validate.ts";

const codes = (d: BikeDesign) => validate(d).problems.map((p) => p.code);
const clone = (d: BikeDesign): BikeDesign => JSON.parse(JSON.stringify(d));

describe("bicycle construction check", () => {
  it("round centred wheels on a connected frame are complete", () => {
    expect(validate(sampleBikeDesign("circle"))).toMatchObject({ status: "complete", problems: [] });
  });

  it("odd but sound bikes are imperfect and still rideable", () => {
    expect(validate(sampleBikeDesign("oval")).status).toBe("imperfect");
    expect(codes(sampleBikeDesign("oval"))).toEqual(expect.arrayContaining(["rearRound", "frontRound"]));
    expect(codes(sampleBikeDesign("offset"))).toContain("rearOffCentre");
    expect(validate(sampleBikeDesign("offset")).status).toBe("imperfect");
    expect(codes(sampleBikeDesign("mixed"))).toContain("sizes");
    expect(validate(sampleBikeDesign("irregular")).status).not.toBe("incomplete");
  });

  it("a missing wheel is incomplete", () => {
    const d = clone(sampleBikeDesign());
    d.front.art.strokes = [];
    expect(validate(d).status).toBe("incomplete");
    expect(codes(d)).toContain("frontMissing");
  });

  it("an open wheel outline is incomplete, not silently closed", () => {
    const d = clone(sampleBikeDesign());
    const p = d.rear.art.strokes[0].p;
    d.rear.art.strokes[0].p = p.slice(0, Math.floor(p.length * 0.6 / 2) * 2);
    expect(codes(d)).toContain("rearOpen");
    expect(validate(d).status).toBe("incomplete");
  });

  it("a frame that does not join the two wheels is incomplete", () => {
    const d = clone(sampleBikeDesign());
    // Keep only the front fork and the handlebar stroke: nothing reaches the back wheel.
    d.frame.strokes = d.frame.strokes.slice(2, 3);
    expect(codes(d)).toContain("frameRear");
    expect(validate(d).status).toBe("incomplete");
  });

  it("a frame in two separate pieces is incomplete", () => {
    const d = clone(sampleBikeDesign());
    const { rear, front } = d;
    d.frame.strokes = [
      { c: "#000000", p: [rear.hub.x, rear.hub.y, rear.hub.x + 120, rear.hub.y - 60] },
      { c: "#000000", p: [front.hub.x, front.hub.y, front.hub.x - 120, front.hub.y - 60] }
    ];
    expect(codes(d)).toContain("frameSplit");
  });

  it("a seat in the air is incomplete", () => {
    const d = clone(sampleBikeDesign());
    d.seat = { x: d.seat.x, y: 10 };
    d.frame.strokes = d.frame.strokes.slice(0, 3);
    expect(codes(d)).toContain("seatAir");
    expect(validate(d).status).toBe("incomplete");
  });

  it("missing frame is incomplete", () => {
    const d = clone(sampleBikeDesign());
    d.frame.strokes = [];
    expect(codes(d)).toContain("frameMissing");
  });

  it("keeps low and high reachable bars and a step-through frame rideable", () => {
    for (const fitting of ["low-bars", "high-bars", "step-through"] as const) {
      expect(validate(sampleBikeFitting(fitting)), fitting).toMatchObject({ status: "complete", problems: [] });
    }
  });

  it("points to low imported fittings and clamps without changing the design", () => {
    const design = sampleBikeFitting("low-fittings");
    const original = clone(design);
    const { placement, status, problems } = validate(design);
    expect(status).toBe("incomplete");
    expect(problems).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: "seatLow", part: "seat", en: "Move the seat higher!", ja: "サドルを もっと うえに！" }),
      expect.objectContaining({ code: "barsLow", part: "bars", en: "Move the handlebars higher!", ja: "ハンドルを もっと うえに！" })
    ]));
    expect(problems.map((p) => p.code)).not.toContain("seatAir");
    expect(problems.map((p) => p.code)).not.toContain("barsAir");
    for (const part of ["seat", "bars"] as const) {
      const fitting = placement[part].clamp(design[part]);
      expect(fitting.y).toBeLessThan(design[part].y);
      expect(placement[part].problem(fitting)).toBeNull();
    }
    expect(design).toEqual(original);
  });

  it("reports unreachable bars and a saddle too far back", () => {
    const design = sampleBikeDesign();
    design.bars.x = 785;
    design.seat.x = design.rear.hub.x - 30;
    const { placement, problems } = validate(design);
    expect(problems).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: "seatFar", part: "seat" }),
      expect.objectContaining({ code: "barsFar", part: "bars", en: "The handlebars are too far away!", ja: "ハンドルが とおすぎるよ！" })
    ]));
    expect(placement.seat.clamp(design.seat).x).toBeGreaterThan(design.rear.hub.x);
    expect(placement.bars.problem(placement.bars.clamp(design.bars))).toBeNull();
  });

  it("adapts to wheel sizes and respects drawing scale", () => {
    const circle = validate(sampleBikeDesign()).placement;
    const design = sampleBikeDesign("mixed");
    // Put the rear tyre into the otherwise reachable rear edge of the saddle guide.
    const { x, y } = design.rear.hub;
    design.rear.art.strokes[0].p = design.rear.art.strokes[0].p.map((p, i) => {
      const hub = i % 2 === 0 ? x : y;
      return hub + (p - hub) * 1.55;
    });
    const mixed = validate(design);
    const drag = { x: design.rear.hub.x, y: 129 };
    expect(mixed.status).toBe("imperfect");
    expect(mixed.placement.seat.clamp(drag).x).toBeGreaterThan(circle.seat.clamp(drag).x);

    const double = ({ x, y }: BikeDesign["seat"]) => ({ x: 2 * x, y: 2 * y });
    for (const art of [design.frame, design.rear.art, design.front.art]) {
      art.w *= 2;
      art.h *= 2;
      art.lw *= 2;
      for (const stroke of art.strokes) stroke.p = stroke.p.map((p) => 2 * p);
    }
    design.rear.hub = double(design.rear.hub);
    design.front.hub = double(design.front.hub);
    design.seat = double(design.seat);
    design.bars = double(design.bars);
    const scaled = validate(design);
    expect(scaled.status).toBe("imperfect");
    expect(scaled.placement.bars.problem(design.bars)).toBeNull();
  });
});
