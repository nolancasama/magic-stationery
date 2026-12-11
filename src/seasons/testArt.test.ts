import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { artFromDrawing } from "../draw/art.ts";
import { strokesOf, type Drawing } from "../draw/drawing.ts";
import { parseModel } from "../recognition/model.ts";
import { judge } from "../recognition/policy.ts";
import { Recognizer } from "../recognition/recognizer.ts";
import type { TargetId } from "../recognition/vocab.ts";
import { bareTreeDrawing, cloudDrawing, juiceDrawing, mountainDrawing, rainDrawing, riceBallDrawing, sandwichDrawing, snowflakeDrawing, strawberryDrawing, sunDrawing, treeDrawing } from "./testArt.ts";
import { isRiceBall } from "./stories/hanamiGeometry.ts";
import { bareWinterTree, treeColourFits } from "./tree.ts";
import { acceptRainDrawing } from "./weather.ts";

const file = path.resolve(__dirname, "../../public/models/sketch-model.bin");

describe.skipIf(!fs.existsSync(file))("Four Seasons test drawings", () => {
  const buf = fs.readFileSync(file);
  const rec = new Recognizer(parseModel(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)));
  const cases: [TargetId, ReturnType<typeof sunDrawing>][] = [
    ["sun", sunDrawing()], ["cloud", cloudDrawing()], ["snowflake", snowflakeDrawing()],
    ["mountain", mountainDrawing()], ["tree", treeDrawing("#e91e63")], ["tree", treeDrawing("#43a047")], ["tree", treeDrawing("#fb8c00")],
    ["sandwich", sandwichDrawing()], ["strawberry", strawberryDrawing()], ["juice", juiceDrawing()]
  ];
  for (const [word, drawing] of cases) {
    it(`the ${word} test drawing is accepted at the first strict try`, () => {
      const r = rec.recognize(strokesOf(drawing));
      const verdict = judge(r, word, { strict: true });
      expect(verdict.kind, `${word}: ${r.ranked.slice(0, 3).map((x) => `${x.label} ${x.p.toFixed(2)}`).join(", ")}`).toBe("accept");
    });
  }

  it("the rain and seasonal tree drawings pass their contextual checks", () => {
    expect(isRiceBall(artFromDrawing(riceBallDrawing()))).toBe(true);
    expect(acceptRainDrawing(artFromDrawing(rainDrawing()))).toBe(true);
    expect(treeColourFits(artFromDrawing(treeDrawing("#e91e63")), "spring")).toBe(true);
    expect(treeColourFits(artFromDrawing(treeDrawing("#43a047")), "summer")).toBe(true);
    expect(treeColourFits(artFromDrawing(treeDrawing("#fb8c00")), "autumn")).toBe(true);
    expect(treeColourFits(artFromDrawing(treeDrawing("#43a047")), "autumn")).toBe(false);
    expect(bareWinterTree(artFromDrawing(bareTreeDrawing()))).toBe(true);
  });
});

describe("Four Seasons test house", () => {
  it("passes the house check when its layers share one page", async () => {
    const { checkHouse } = await import("./gen/houseFit.ts");
    const { houseLayers } = await import("./testArt.ts");
    const layers = houseLayers();
    // The designer keeps every layer in the paper's own coordinates (no per-layer cropping).
    const part = (d: Drawing) => ({ w: 255, h: 255, lw: artFromDrawing(d).lw, strokes: d.strokes.map((s) => ({ c: s.color, p: s.points.flat() })) });
    const result = checkHouse({ walls: part(layers.walls), roof: part(layers.roof), door: part(layers.door), windows: part(layers.windows) });
    expect(result.problems).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.windows.length).toBe(2);
  });
});
