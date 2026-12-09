import { describe, expect, it } from "vitest";
import { artFromDrawing } from "../draw/art.ts";
import { bareWinterTree, treeColourFits } from "./tree.ts";

const tree = (colour: string) => artFromDrawing({ strokes: [
  { color: "#8d6e63", points: [[70, 75], [70, 180]] },
  { color: colour, points: [[70, 75], [20, 77], [10, 40], [55, 12], [106, 20], [124, 55], [95, 81], [70, 75]] }
] });

describe("seasonal tree drawings", () => {
  it("accepts pink in spring, green in summer and orange in autumn", () => {
    expect(treeColourFits(tree("#ec407a"), "spring")).toBe(true);
    expect(treeColourFits(tree("#ffffff"), "spring")).toBe(true);
    expect(treeColourFits(tree("#43a047"), "summer")).toBe(true);
    expect(treeColourFits(tree("#fb8c00"), "autumn")).toBe(true);
    expect(treeColourFits(tree("#43a047"), "autumn")).toBe(false);
  });

  it("allows brown bare branches in winter without applying a green requirement", () => {
    const drawing = artFromDrawing({ strokes: [
      { color: "#8d6e63", width: 6, points: [[70, 175], [66, 88], [72, 28], [79, 9]] },
      { color: "#8d6e63", width: 6, points: [[66, 86], [32, 58], [20, 24]] },
      { color: "#263238", width: 4, points: [[66, 103], [103, 70], [111, 24]] }
    ] });
    expect(treeColourFits(drawing, "winter")).toBe(true);
    expect(bareWinterTree(drawing)).toBe(true);
    expect(bareWinterTree(tree("#43a047"))).toBe(false);
  });
});
