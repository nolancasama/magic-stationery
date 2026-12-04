import { describe, expect, it } from "vitest";
import type { BikeDesign } from "../postgame.ts";
import { sampleBikeDesign } from "./samples.ts";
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
});
