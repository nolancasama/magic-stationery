import { describe, expect, it, vi } from "vitest";
import { renderArt, type Art } from "./art.ts";
import { autoFillColour } from "./autoFillColour.ts";
import { textureOf } from "../objects/living.ts";

const drawing = (c: string): Art => ({ w: 100, h: 100, lw: 4, strokes: [{ c, p: [10,50, 14,34, 25,20, 40,12, 60,12, 75,20, 86,34, 90,50, 86,66, 75,80, 60,88, 40,88, 25,80, 14,66, 10,50] }, { c, p: [50,12, 50,88] }], fills: [{ x: 70, y: 50, c: "#ff0000" }] });

// Minimal pixel canvas for exercising the actual renderArt pipeline in Node.
function canvasDocument() {
  return { createElement: () => {
    const canvas = { width: 0, height: 0, getContext: () => ctx };
    let pixels = new Uint8ClampedArray(0), points: number[][] = [];
    const ensure = () => { if (pixels.length !== canvas.width * canvas.height * 4) pixels = new Uint8ClampedArray(canvas.width * canvas.height * 4); };
    const ctx = {
      lineCap: "", lineJoin: "", lineWidth: 1, strokeStyle: "#000000", fillStyle: "#000000",
      beginPath() { points = []; }, moveTo(x: number, y: number) { points.push([x,y]); }, lineTo(x: number, y: number) { points.push([x,y]); },
      stroke() {
        ensure(); const n = parseInt(this.strokeStyle.slice(1), 16), radius = this.lineWidth / 2;
        for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) for (let j = 1; j < points.length; j++) {
          const [ax,ay] = points[j-1], [bx,by] = points[j], dx = bx-ax, dy = by-ay;
          const t = Math.max(0, Math.min(1, ((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy || 1)));
          if (Math.hypot(x-ax-t*dx,y-ay-t*dy) <= radius) { pixels.set([n >> 16 & 255,n >> 8 & 255,n & 255,255], (y*canvas.width+x)*4); break; }
        }
      },
      getImageData() { ensure(); return { data: pixels.slice() }; },
      createImageData(w: number, h: number) { return { data: new Uint8ClampedArray(w*h*4) }; },
      putImageData(image: { data: Uint8ClampedArray }) { pixels = image.data.slice(); }
    };
    return canvas;
  } };
}

describe("category-aware automatic fill", () => {
  it("uses white only for dark neutral ink on white-default categories", () => {
    // #263238 is the drawing palette's black crayon (src/draw/drawing.ts).
    for (const colour of ["#000000", "#383a39", "#263238"]) {
      expect(autoFillColour(drawing(colour), "egg")).toBe("#fbfaf6");
      expect(autoFillColour(drawing(colour), "apple")).not.toBe("#fbfaf6");
    }
    expect(autoFillColour(drawing("#0000cc"), "egg")).toBe(autoFillColour(drawing("#0000cc"), "apple"));
    // The default magic ink is a deliberate navy, and brown is a colour: both keep their tint.
    for (const colour of ["#2f3a75", "#8d6e63"]) expect(autoFillColour(drawing(colour), "milk")).not.toBe("#fbfaf6");
    expect(autoFillColour(drawing("#000000"), "soccer-ball")).toBe("#fbfaf6");
  });

  it("preserves outline and bucket paint while filling empty regions and separating cached variants", () => {
    vi.stubGlobal("document", canvasDocument());
    try {
      const art = drawing("#000000");
      const pixel = (category: string, x: number, y: number) => Array.from(renderArt(art, 100, { category }).canvas.getContext("2d")!.getImageData(x,y,1,1).data.slice((y*100+x)*4,(y*100+x)*4+4));
      expect(pixel("egg", 30, 50)).toEqual([251,250,246,255]);
      expect(pixel("egg", 70, 50)).toEqual([255,0,0,255]);
      expect(pixel("egg", 50, 50)).toEqual([0,0,0,255]);
      expect(pixel("apple", 30, 50)).toEqual([153,153,153,255]);
      const egg = textureOf(art, true, "egg"), apple = textureOf(art, true, "apple");
      expect(egg).not.toBe(apple);
      expect(textureOf(art, true, "milk")).toBe(egg);
      expect(textureOf(art, true, "apple")).toBe(apple);
    } finally { vi.unstubAllGlobals(); }
  });
});
