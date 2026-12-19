import { describe, expect, it } from "vitest";
import { Ray, Vector3 } from "three";
import { reconstructStructured, STRUCTURED_CATEGORIES, type StructuredResult } from "./structuredVolume";
import { validateMesh } from "../vendor/draw-to-3d/mesh/validate";
import { createDocument, renderDocument } from "../vendor/draw-to-3d/raster/rasterize";
import { floodRegion, growIntoLines, interior, softTint } from "../draw/fill";
import { mainColour, type Art, type ArtStroke } from "../draw/art";
import type { MeshPart, RasterImage, RGBA } from "../vendor/draw-to-3d/types";

const LIMIT = 4800;
const wood = [156, 87, 35], blue = [24, 95, 210], red = [224, 50, 23], white = [210, 216, 228];
function raster(paint: (x: number, y: number) => number[] | null): RasterImage {
  const data = new Uint8ClampedArray(128 * 128 * 4);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const c = paint(x, y);
    if (c) data.set([...c, 255], (y * 128 + x) * 4);
  }
  return { width: 128, height: 128, data };
}
function rect(x: number, y: number, x0: number, y0: number, x1: number, y1: number) {
  return x >= x0 && x <= x1 && y >= y0 && y <= y1;
}
function chair() {
  return raster((x, y) => rect(x,y,25,14,100,44) || rect(x,y,25,45,30,61) || rect(x,y,95,45,100,61) ||
    rect(x,y,25,62,100,69) || rect(x,y,28,70,34,116) || rect(x,y,90,70,96,116) ? wood : null);
}
function desk() {
  return raster((x, y) => rect(x,y,15,35,112,44) || rect(x,y,20,45,26,116) || rect(x,y,101,45,107,116) ? blue : null);
}
function racket(strings = false) {
  return raster((x, y) => {
    const d = ((x-64)/31)**2 + ((y-42)/34)**2;
    return (d <= 1 && d >= 0.8) || rect(x,y,61,75,67,117) ? red :
      strings && d < 0.8 && (x % 9 === 0 || y % 9 === 0) ? blue : null;
  });
}
function lineDistance(x: number, y: number, ax: number, ay: number, bx: number, by: number) {
  const t = Math.max(0, Math.min(1, ((x-ax)*(bx-ax)+(y-ay)*(by-ay))/((bx-ax)**2+(by-ay)**2)));
  return Math.hypot(x-ax-t*(bx-ax), y-ay-t*(by-ay));
}
// Controller fixtures copied verbatim from .ai/fixture-drawings.txt. Keep art-unit
// coordinates/widths: renderArt scales the long side, not both dimensions to 128.
const line = (p: number[], c: string, w?: number): ArtStroke => ({ p, c, w });
const art = (w: number, h: number, strokes: ArtStroke[], fills: Art["fills"] = []): Art => ({ w, h, lw: 4, strokes, fills });
const controllerDrawings = {
  chair: art(120, 165, [line([29, 12, 91, 13, 91, 80, 29, 81, 29, 12], "#467a9b"), line([20, 91, 101, 91, 102, 107, 19, 107, 20, 91], "#467a9b"), line([29, 80, 26, 151], "#467a9b", 7), line([92, 80, 96, 151], "#467a9b", 7), line([30, 130, 94, 130], "#467a9b", 5)], [{ x: 60, y: 40, c: "#91c0dc" }, { x: 60, y: 98, c: "#91c0dc" }]),
  desk: art(160, 125, [line([12, 17, 148, 17, 148, 38, 12, 38, 12, 17], "#93613e"), line([25, 39, 23, 114], "#647b96", 8), line([134, 39, 138, 114], "#647b96", 8), line([24, 78, 135, 78], "#647b96", 5)], [{ x: 60, y: 27, c: "#e3b77f" }]),
  racket: art(100, 200, [line([50, 10, 73, 17, 88, 37, 89, 69, 76, 94, 58, 106, 42, 106, 23, 93, 11, 68, 12, 39, 27, 17, 50, 10], "#2b8d77", 6), line([42, 105, 43, 180, 57, 180, 58, 105], "#2b8d77", 6), ...[30, 45, 60, 75].map(x => line([x, 29, x, 89], "#b4c9d4", 2)), ...[35, 50, 65, 80].map(y => line([23, y, 77, y], "#b4c9d4", 2)), line([44, 151, 56, 151], "#324564", 4), line([44, 161, 56, 161], "#324564", 4)]),
  hoop: art(150, 135, [line([14, 30, 22, 17, 53, 10, 96, 10, 127, 17, 137, 30, 126, 42, 96, 49, 53, 49, 22, 42, 14, 30], "#d46738", 6), line([21, 39, 42, 118, 108, 118, 129, 39], "#8d9dae", 3), ...[36, 61, 86, 111].map(x => line([x, 47, x + (75 - x) * 0.35, 118], "#8d9dae", 3)), line([30, 72, 120, 72], "#8d9dae", 3), line([36, 96, 114, 96], "#8d9dae", 3)])
};
function rgba(hex: string): RGBA {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16 & 255, n >> 8 & 255, n & 255, 255];
}
/** DOM-free counterpart of renderArt/paintFills: engine round polylines with AA,
 * identical scaling/minimum widths, and the actual game's bucket/auto-fill helpers. */
function fixtureRasters(drawing: Art): { raw: RasterImage; filled: RasterImage } {
  const scale = Math.min(4, 128 / Math.max(drawing.w, drawing.h));
  const w = Math.max(2, Math.ceil(drawing.w * scale)), h = Math.max(2, Math.ceil(drawing.h * scale));
  const strokeRaster = (widen: number, min: number) => {
    const doc = createDocument(w, h);
    doc.layers[0].ops = drawing.strokes.map((s,i) => ({ kind: "stroke", id: `stroke-${i}`, color: rgba(s.c),
      width: Math.max(min, (s.w ?? drawing.lw) * scale * widen),
      points: Array.from({length:s.p.length/2},(_,j) => ({x:s.p[j*2]*scale,y:s.p[j*2+1]*scale})) }));
    return renderDocument(doc);
  };
  const strokes = strokeRaster(1,1.5), thick = strokeRaster(1.8,3);
  const barrier = Uint8Array.from({length:w*h},(_,i) => thick.data[i*4+3] > 40 ? 1 : 0);
  const steps = Math.ceil(Math.max(1.5, Math.max(drawing.lw,...drawing.strokes.map(s => s.w ?? drawing.lw))*scale));
  const render = (auto: boolean): RasterImage => {
    const colors = new Array<string | null>(w*h).fill(null);
    for (const f of drawing.fills ?? []) {
      const region = floodRegion(barrier,w,h,f.x*scale,f.y*scale);
      if (region) for (let i = 0; i < region.length; i++) if (region[i]) colors[i] = f.c;
    }
    if (auto) {
      const inside = interior(barrier,w,h), tint = softTint(mainColour(drawing));
      for (let i = 0; i < colors.length; i++) if (inside[i] && !colors[i]) colors[i] = tint;
    }
    const regions = new Map<string,Uint8Array>(), data = new Uint8ClampedArray(w*h*4);
    colors.forEach((c,i) => {
      if (!c) return;
      if (!regions.has(c)) regions.set(c,new Uint8Array(w*h));
      regions.get(c)![i] = 1;
    });
    for (const [c,region] of regions) {
      const grown = growIntoLines(region,barrier,w,h,steps), color = rgba(c);
      for (let i = 0; i < grown.length; i++) if (grown[i]) data.set(color,i*4);
    }
    for (let i = 0; i < w*h; i++) {
      const p = i*4, a = strokes.data[p+3]/255, behind = data[p+3]/255*(1-a), total = a+behind;
      if (!total) continue;
      for (let c = 0; c < 3; c++) data[p+c] = (strokes.data[p+c]*a+data[p+c]*behind)/total;
      data[p+3] = total*255;
    }
    return {width:w,height:h,data};
  };
  return {raw:render(false),filled:render(true)};
}
function hoop() {
  return raster((x, y) => {
    const outer = ((x-64)/44)**2 + ((y-28)/10)**2;
    const inner = ((x-64)/40)**2 + ((y-28)/6)**2;
    if (outer <= 1 && inner >= 1) return red;
    if (y < 37 || y > 116) return null;
    const t = (y-37)/79, left = 21+21*t, right = 107-21*t;
    if (x < left-1 || x > right+1) return null;
    if ([55,75,96,115].some(row => Math.abs(y-row) < 1.2)) return white;
    for (let k = 0; k <= 5; k++) if (lineDistance(x,y,21+k*86/5,37,42+k*44/5,116) <= 1.3) return white;
    return null;
  });
}
function build(image: RasterImage, category: string, cap = LIMIT): StructuredResult | null {
  return reconstructStructured({ raw: image, filled: image }, category, cap);
}
function role(output: StructuredResult, name: string): MeshPart[] {
  const ids = output.result.diagnostics.messages.filter(m => m.code === "STRUCTURED_PART" && m.message.startsWith(name)).map(m => m.componentIndex);
  return output.result.parts.filter(p => ids.includes(p.componentIndex));
}
function check(output: StructuredResult | null): asserts output is StructuredResult {
  expect(output).not.toBeNull();
  const r = output!.result;
  expect(r.ok).toBe(true); expect(r.texture).not.toBeNull();
  expect(r.properties!.dimensions.every(d => Number.isFinite(d) && d > 0)).toBe(true);
  expect(r.properties!.bounds.min[1]).toBeCloseTo(0, 6);
  expect(r.properties!.bounds.min[0] + r.properties!.bounds.max[0]).toBeCloseTo(0, 6);
  expect(r.parts.reduce((n,p) => n + p.indices.length / 3, 0)).toBe(r.diagnostics.stats.triangles);
  expect(r.diagnostics.stats.triangles).toBeLessThanOrEqual(LIMIT);
  for (const p of r.parts) {
    const v = validateMesh(p.positions, p.indices);
    expect(v).toEqual(p.validation);
    expect(v.closed && v.manifold && v.consistentWinding && v.outwardOriented).toBe(true);
    expect(v.nonFiniteValues + v.degenerateTriangles).toBe(0);
    expect(p.properties.volume.available).toBe(true);
    expect([...p.normals, ...p.uvs].every(Number.isFinite)).toBe(true);
    expect([...p.uvs].every(u => u >= 0 && u <= 1)).toBe(true);
  }
}
function hits(parts: MeshPart[], origin: number[], direction: number[]): boolean {
  const ray = new Ray(new Vector3(...origin), new Vector3(...direction));
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), point = new Vector3();
  return parts.some(p => {
    for (let i = 0; i < p.indices.length; i += 3) {
      a.fromArray(p.positions, p.indices[i]*3); b.fromArray(p.positions, p.indices[i+1]*3); c.fromArray(p.positions, p.indices[i+2]*3);
      if (ray.intersectTriangle(a,b,c,false,point)) return true;
    }
    return false;
  });
}
function fourLegs(output: StructuredResult) {
  const legs = role(output, "leg-"); expect(legs).toHaveLength(4);
  const centres = legs.map(p => p.properties.bounds).map(b => [(b.min[0]+b.max[0])/2, (b.min[2]+b.max[2])/2]);
  expect(centres.filter(c => c[0] < 0)).toHaveLength(2);
  expect(centres.filter(c => c[1] < 0)).toHaveLength(2);
  for (let i = 0; i < legs.length; i++) for (let j = i+1; j < legs.length; j++) {
    const a = legs[i].properties.bounds, b = legs[j].properties.bounds;
    expect(a.max[0] < b.min[0] || b.max[0] < a.min[0] || a.max[2] < b.min[2] || b.max[2] < a.min[2]).toBe(true);
  }
}

describe("structured drawing reconstruction", () => {
  it.each(["chair","desk","racket","hoop"] as const)("reconstructs controller fixture %s at renderArt scale", category => {
    const drawing = controllerDrawings[category], input = fixtureRasters(drawing);
    expect(Math.max(input.raw.width,input.raw.height)).toBe(128);
    expect(input.raw.width).toBeLessThanOrEqual(128);
    const alphaAt = (image: RasterImage,x: number,y: number) => {
      const scale = 128/Math.max(drawing.w,drawing.h);
      return image.data[(Math.floor(y*scale)*image.width+Math.floor(x*scale))*4+3];
    };
    if (category === "chair") {
      // Raw contains the child's bucket fills, but only auto-fill closes the
      // space between the seat and cross rail that defeated frame detection.
      expect(alphaAt(input.raw,60,98)).toBe(255);
      expect(alphaAt(input.raw,60,117)).toBe(0);
      expect(alphaAt(input.filled,60,117)).toBe(255);
    } else if (category === "racket") {
      // Keep strings and grip cavities transparent in raw, unlike auto-fill.
      for (const y of [55,130]) {
        expect(alphaAt(input.raw,50,y)).toBe(0);
        expect(alphaAt(input.filled,50,y)).toBe(255);
      }
    }
    const output = reconstructStructured(input,category,LIMIT); check(output);
    expect(output.result.properties!.dimensions[2]).toBeGreaterThan(0.01);
    if (category === "chair" || category === "desk") {
      fourLegs(output);
      const slab = role(output,category === "chair" ? "seat" : "tabletop");
      expect(slab).toHaveLength(1);
      expect(slab[0].properties.dimensions[2]).toBeGreaterThan(slab[0].properties.dimensions[0]*0.6);
    } else if (category === "racket") {
      const head = role(output,"racket-frame"), handle = role(output,"handle");
      expect(head).toHaveLength(1); expect(handle).toHaveLength(1);
      const bounds = head[0].properties.bounds;
      expect(hits(output.result.parts,[(bounds.min[0]+bounds.max[0])/2,(bounds.min[1]+bounds.max[1])/2,2],[0,0,-1])).toBe(false);
      expect(handle[0].properties.dimensions[1]).toBeGreaterThan(0.2);
      expect(Math.abs(handle[0].properties.bounds.max[1]-bounds.min[1])).toBeLessThan(0.02);
    } else {
      const rim = role(output,"rim")[0];
      expect(rim.properties.dimensions[1]).toBeLessThan(rim.properties.dimensions[0]*0.1);
      expect(hits(output.result.parts,[0,2,0],[0,-1,0])).toBe(false);
    }
  });
  it("keeps the frozen category set", () => expect([...STRUCTURED_CATEGORIES]).toEqual(["chair", "desk", "racket", "hoop"]));
  it("reconstructs a chair's seat, thin backrest and four separated legs", () => {
    const output = build(chair(), "chair"); check(output); fourLegs(output);
    const seat = role(output, "seat")[0], back = role(output, "backrest")[0];
    expect(seat.properties.dimensions[2] / seat.properties.dimensions[0]).toBeCloseTo(0.95, 1);
    expect(back.properties.dimensions[2]).toBeLessThan(seat.properties.dimensions[2]*0.15);
    expect(back.properties.bounds.max[2]).toBeLessThan(0);
    expect(hits(role(output,"leg-"), [0,0.1,2], [0,0,-1])).toBe(false);
  });
  it("gives a desk a deep tabletop and four legs", () => {
    const output = build(desk(), "desk"); check(output); fourLegs(output);
    const top = role(output,"tabletop")[0];
    expect(top.properties.dimensions[2] / top.properties.dimensions[0]).toBeCloseTo(0.7,1);
  });
  it("repeats legs for a side-view chair with only a narrow back post", () => {
    const image = raster((x,y) => rect(x,y,25,14,31,61) || rect(x,y,25,62,100,69) ||
      rect(x,y,28,70,34,116) || rect(x,y,90,70,96,116) ? wood : null);
    const output = build(image,"chair"); check(output); fourLegs(output);
    expect(role(output,"backrest")).toHaveLength(1);
  });
  it("uses soft-filled panels while leaving the frame's gaps and rails open", () => {
    const filled = chair();
    for (let y = 89; y <= 93; y++) for (let x = 28; x <= 96; x++) filled.data.set([...wood,255],(y*128+x)*4);
    const raw = { ...filled, data: filled.data.slice() };
    for (let y = 1; y < 127; y++) for (let x = 1; x < 127; x++) {
      const i = y*128+x;
      if ([i-1,i+1,i-128,i+128].every(j => filled.data[j*4+3]===255)) raw.data[i*4+3] = 0;
    }
    const output = reconstructStructured({raw,filled},"chair",LIMIT); check(output); fourLegs(output);
    expect(role(output,"rail-")).toHaveLength(2);
    expect(hits(output.result.parts,[0,0.1,2],[0,0,-1])).toBe(false);
  });
  it.each([false,true])("keeps the racket head open, with drawn strings=%s", strings => {
    const output = build(racket(strings),"racket"); check(output);
    const head = role(output,"racket-frame"); expect(head).toHaveLength(1);
    const bounds = head[0].properties.bounds, y = (bounds.min[1]+bounds.max[1])/2;
    expect(hits(output.result.parts,[0,y,2],[0,0,-1])).toBe(false);
    expect(hits(head,[head[0].properties.dimensions[0]*0.48,y,2],[0,0,-1])).toBe(true);
  });
  it("builds a horizontal hoop with an open centre and a tapered open net", () => {
    const output = build(hoop(),"hoop"); check(output);
    const rim = role(output,"rim")[0], net = role(output,"net-");
    const [x,y,z] = rim.properties.dimensions;
    expect(y).toBeLessThan(x*0.1); expect(z/x).toBeCloseTo(1,1);
    expect(hits(output.result.parts,[0,2,0],[0,-1,0])).toBe(false);
    expect(net.length).toBeGreaterThanOrEqual(2);
    expect(net.every(p => p.properties.bounds.max[1] <= rim.properties.bounds.max[1]+0.01)).toBe(true);
    const points = net.flatMap(p => Array.from({length:p.positions.length/3},(_,i) => [p.positions[i*3+1],Math.hypot(p.positions[i*3],p.positions[i*3+2])]));
    const highRadius = Math.max(...points.filter(p => p[0] > rim.properties.bounds.min[1]*0.9).map(p => p[1]));
    const lowRadius = Math.max(...points.filter(p => p[0] < rim.properties.bounds.min[1]*0.1).map(p => p[1]));
    expect(lowRadius).toBeLessThan(highRadius*0.75);
  });
  it("handles a hoop on a rectangular raster without squashing its circular rim", () => {
    const source = hoop(), data = new Uint8ClampedArray(128*104*4);
    data.set(source.data.subarray(15*128*4,119*128*4));
    const output = build({width:128,height:104,data},"hoop"); check(output);
    const rim = role(output,"rim")[0];
    expect(rim.properties.dimensions[2]/rim.properties.dimensions[0]).toBeCloseTo(1,1);
  });
  it("keeps front detail and uses sampled colour rather than front detail on hidden faces", () => {
    const image = desk();
    for (let y = 37; y < 42; y++) for (let x = 58; x < 67; x++) image.data.set([255,0,0,255],(y*128+x)*4);
    const output = build(image,"desk"); check(output);
    const top = role(output,"tabletop")[0], texture = output.result.texture!;
    const swatches = new Set<string>();
    for (const g of top.groups.filter(g => g.group !== "front")) for (let i = g.start; i < g.start+g.count; i++) {
      const v = top.indices[i]*2;
      const x = Math.floor(top.uvs[v]*texture.width), y = Math.floor(top.uvs[v+1]*texture.height);
      swatches.add([...texture.data.subarray((y*texture.width+x)*4,(y*texture.width+x)*4+4)].join(","));
    }
    expect(swatches.size).toBe(1);
    expect([...swatches][0]).not.toBe("255,0,0,255");
    expect([...texture.data].some((n,i) => i%4===0 && n===255 && texture.data[i+1]===0 && texture.data[i+2]===0)).toBe(true);
  });
  it("rejects blank, junk, missing structure, invalid inputs and insufficient triangle budgets", () => {
    const blank = raster(() => null), junk = raster((x,y) => Math.hypot(x-64,y-64)<35 ? blue : null);
    for (const category of STRUCTURED_CATEGORIES) {
      expect(build(blank,category)).toBeNull(); expect(build(junk,category)).toBeNull();
    }
    expect(build(raster((x,y) => rect(x,y,20,20,107,60) ? wood : null),"chair")).toBeNull();
    expect(build(raster((x,y) => Math.abs(x-y)<2 ? red : null),"racket")).toBeNull();
    expect(build(desk(),"desk",12)).toBeNull(); expect(build(chair(),"other")).toBeNull();
    expect(build(chair(),"chair",NaN)).toBeNull();
    expect(reconstructStructured({raw:blank,filled:{...blank,width:127}},"chair",LIMIT)).toBeNull();
    expect(reconstructStructured(null as unknown as {raw:RasterImage;filled:RasterImage},"chair",LIMIT)).toBeNull();
  });
  it("records desktop CPU reconstruction timings at 128px", () => {
    const cases = [["chair",chair()],["desk",desk()],["racket",racket(true)],["hoop",hoop()]] as const;
    const timings: Record<string,number[]> = {};
    for (const [category,image] of cases) {
      timings[category] = [];
      for (let i = 0; i < 6; i++) {
        const output = build(image,category); expect(output).not.toBeNull();
        if (i) timings[category].push(output!.result.diagnostics.totalMs);
      }
    }
    console.info("[structuredVolume desktop ms, median of 5]", Object.fromEntries(Object.entries(timings).map(([k,v]) => [k,Number(v.sort((a,b)=>a-b)[2].toFixed(2))])));
  });
});
