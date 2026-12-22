/** Host-side physical forms and surface colours for the school/store drawings.
 * The pinned converter still owns silhouette extraction, bevels and validation. */
import { convert } from "../vendor/draw-to-3d/convert";
import { MeshBuilder } from "../vendor/draw-to-3d/methods/shared";
import { validateMesh } from "../vendor/draw-to-3d/mesh/validate";
import { computeProperties } from "../vendor/draw-to-3d/mesh/properties";
import type { ConversionResult, ConversionSettings, RasterImage } from "../vendor/draw-to-3d/types";

const solids = new Set(["eraser", "ruler", "notebook", "milk-carton", "schoolbag"]);
export const manufacturedCategories = new Set([...solids, "pencil", "marker", "crayon", "baseball-bat"]);

function inkBounds(im: RasterImage) {
  let left = im.width, right = -1, top = im.height, bottom = -1;
  for (let y = 0; y < im.height; y++) for (let x = 0; x < im.width; x++) {
    if (im.data[(y * im.width + x) * 4 + 3] < 128) continue;
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  return right > left && bottom > top ? { left, right, top, bottom } : null;
}

export function manufacturedSolid(im: RasterImage, category: string, settings: ConversionSettings): ConversionResult | undefined | null {
  if (!solids.has(category)) return undefined;
  const b = inkBounds(im);
  if (!b) return null;
  const width = (b.right - b.left + 1) * settings.metersPerPixel;
  const short = Math.min(b.right - b.left + 1, b.bottom - b.top + 1) * settings.metersPerPixel;
  const depth = category === "schoolbag" ? width * 0.52 : category === "milk-carton" ? width * 0.95 :
    category === "notebook" ? width * 0.075 : category === "ruler" ? width * 0.1 : short * 0.32;
  const r = convert({ drawing: im, settings: { ...settings, method: category === "ruler" || category === "milk-carton" ? {
    method: "extrude", depth, sideColoring: "edge-sample", sideColor: [200,200,200,255], backFace: "through", backColor: [255,255,255,255]
  } : {
    method: "bevel", depth, bevelSize: category === "schoolbag" ? width * 0.065 : depth * 0.15, bevelSegments: 2,
    sideColoring: "edge-sample", sideColor: [200,200,200,255], backFace: "through", backColor: [255,255,255,255]
  } } });
  if (!r.ok || !r.properties) return null;
  if (category !== "milk-carton") return r;
  // A carton is a single body. The first broad rows locate its shoulders;
  // the centre of the drawn upper edge locates the ridge, including off-centre peaks.
  if (r.parts.length !== 1 || r.diagnostics.stats.holes) return null;
  const span = b.right - b.left + 1, height = b.bottom - b.top + 1;
  const rows: { y: number; left: number; right: number }[] = [];
  for (let y = b.top; y <= b.bottom; y++) {
    let left = im.width, right = -1;
    for (let x = b.left; x <= b.right; x++) if (im.data[(y * im.width + x) * 4 + 3] >= 128) {
      left = Math.min(left,x); right = Math.max(right,x);
    }
    if (right >= left) rows.push({ y, left, right });
  }
  const shoulder = rows.find(row => row.right - row.left + 1 >= span * 0.88);
  if (!shoulder || shoulder.y - b.top < height * 0.06 || shoulder.y - b.top > height * 0.48) return null;
  const ridgeRows = rows.filter(row => row.y <= b.top + Math.max(1, height * 0.025));
  const peakX = ridgeRows.reduce((s,row) => s + (row.left + row.right) / 2, 0) / ridgeRows.length;
  const mpp = settings.metersPerPixel;
  const cx = (b.left + b.right + 1) / 2;
  const x0 = (b.left - cx) * mpp, x1 = (b.right + 1 - cx) * mpp;
  const y1 = (b.bottom + 1 - shoulder.y) * mpp, peak = height * mpp;
  const ridge = (peakX + 0.5 - cx) * mpp;
  const z0 = -depth / 2, z1 = depth / 2;
  type Point = [number, number, number];
  // Front and rear pentagons share a ridge running through the depth.
  const front: Point[] = [[x0,0,z1],[x1,0,z1],[x1,y1,z1],[ridge,peak,z1],[x0,y1,z1]];
  const back: Point[] = front.map(([x,y]) => [x,y,z0]);
  const mb = new MeshBuilder();
  const face = (points: Point[], group: "front" | "back" | "side") => {
    const ids = points.map(([x,y,z]) => mb.vertex(x,y,z, (x / mpp + cx) / im.width, (b.bottom + 1 - y / mpp) / im.height));
    for (let i = 1; i + 1 < ids.length; i++) mb.tri(group,ids[0],ids[i],ids[i+1]);
  };
  face(front,"front"); face([...back].reverse(),"back");
  for (let i = 0; i < front.length; i++) {
    const j = (i+1) % front.length;
    face([front[i],back[i],back[j],front[j]],"side");
  }
  const geometry = mb.finish();
  const validation = validateMesh(geometry.positions,geometry.indices);
  const properties = computeProperties(geometry.positions,geometry.indices,1000,true);
  r.parts = [{ ...geometry, id: "carton", componentIndex: 0, validation, properties }];
  r.properties = properties;
  r.diagnostics.stats.triangles = geometry.indices.length / 3;
  r.diagnostics.stats.vertices = geometry.positions.length / 3;
  return r;
}

/** One atlas, with the original front plus a narrow inferred-colour strip.
 * Split UV seams per triangle so front details cannot leak onto a rear face. */
/** Cap triangulation can leave a zero-area sliver over three collinear points of a
 * straight drawn edge (a ruled eraser's bottom). Dropping it would open the mesh, since
 * its edges are shared; instead split the neighbour across the long edge at the middle
 * point: sliver (a,m,c) + neighbour (c,a,x) become (a,m,x) + (m,c,x). Group sizes keep. */
export function splitSlivers(positions: Float32Array, indices: Uint32Array): number {
  const p = (i: number) => [positions[i*3], positions[i*3+1], positions[i*3+2]];
  const sub = (a: number[], b: number[]) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
  const len2 = (v: number[]) => v[0]*v[0] + v[1]*v[1] + v[2]*v[2];
  let fixed = 0;
  // Several collinear points along one edge leave a chain: each split can expose the next.
  for (let pass = 0, before = -1; pass < 8 && fixed !== before; pass++) {
  before = fixed;
  for (let t = 0; t < indices.length; t += 3) {
    const tri = [indices[t], indices[t+1], indices[t+2]];
    const [A, B, C] = tri.map(p);
    const u = sub(B, A), v = sub(C, A);
    const cross = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]];
    const edges = [len2(sub(B, A)), len2(sub(C, B)), len2(sub(A, C))];
    const longest = Math.max(...edges);
    if (!(longest > 0) || len2(cross) > longest * longest * 1e-10) continue;
    // Rotate so the middle vertex m is second: the long edge runs c -> a.
    const k = (edges.indexOf(longest) + 2) % 3; // vertex opposite the longest edge
    const a = tri[(k + 2) % 3], m = tri[k], c = tri[(k + 1) % 3];
    // Match the shared edge by position: caps may duplicate a vertex at one point.
    const same = (i: number, j: number) => i === j ||
      (positions[i*3] === positions[j*3] && positions[i*3+1] === positions[j*3+1] && positions[i*3+2] === positions[j*3+2]);
    for (let n = 0; n < indices.length; n += 3) {
      if (n === t) continue;
      for (let e = 0; e < 3; e++) {
        if (!same(indices[n+e], a) || !same(indices[n+(e+1)%3], c)) continue;
        const na = indices[n+e], nc = indices[n+(e+1)%3], x = indices[n+(e+2)%3];
        indices[t] = na; indices[t+1] = m; indices[t+2] = x;
        indices[n] = m; indices[n+1] = nc; indices[n+2] = x;
        fixed++;
        n = indices.length;
        break;
      }
    }
  }
  }
  return fixed;
}

export function manufacturedSurfaces(r: ConversionResult, im: RasterImage, category: string): void {
  if (!manufacturedCategories.has(category) || !r.texture || !r.properties) return;
  for (const part of r.parts) splitSlivers(part.positions, part.indices);
  const old = r.texture, pad = 16, width = old.width + pad;
  const data = new Uint8ClampedArray(width * old.height * 4);
  type ColourBin = { count: number; colour: number[] };
  const add = (bins: Map<number,ColourBin>, i: number) => {
    const c = Array.from(im.data.slice(i,i+4));
    const key = (c[0] >> 4) * 256 + (c[1] >> 4) * 16 + (c[2] >> 4);
    const bin = bins.get(key);
    if (bin) bin.count++; else bins.set(key,{ count: 1, colour: c });
  };
  const dominant = (bins: Map<number,ColourBin>) => [...bins.values()].sort((a,b) => b.count-a.count)[0]?.colour;
  const all = new Map<number,ColourBin>();
  for (let i = 0; i < im.data.length; i += 4) if (im.data[i+3] >= 128) add(all,i);
  const cover = dominant(all) ?? [200,200,200,255];
  // Representative row colours retain wrapper bands, without copying lettering,
  // tick marks or a bag's front pocket onto the sides and back.
  let last = cover;
  for (let y = 0; y < old.height; y++) {
    const bins = new Map<number,ColourBin>();
    const sy = Math.min(im.height-1, Math.floor(y * im.height / old.height));
    let left = im.width, right = -1;
    for (let x = 0; x < im.width; x++) if (im.data[(sy*im.width+x)*4+3] >= 128) {
      left = Math.min(left,x); right = Math.max(right,x);
    }
    for (let x = 0; x < im.width; x++) {
      const i = (sy * im.width + x) * 4;
      if (im.data[i+3] < 128) continue;
      // Sample the two edges: a wide central letter/tick must not turn an
      // entire rear row into that detail's colour (especially on a ruler).
      const across = (x-left) / Math.max(1,right-left);
      if (across > 0.22 && across < 0.78) continue;
      add(bins,i);
    }
    last = dominant(bins) ?? last;
    data.set(old.data.subarray(y * old.width * 4,(y+1) * old.width * 4),y * width * 4);
    for (let x = old.width; x < width; x++) {
      const page = y < 5 || y >= old.height-5 ? cover : (Math.floor(y / 3) % 2 ? [242,239,224,255] : [202,200,189,255]);
      data.set(x < old.width+8 ? last : page,(y * width + x) * 4);
    }
  }
  const depth = r.properties.dimensions[2], minZ = r.properties.bounds.min[2];
  // A revolved pen/pencil/crayon/bat has no sides: its rear half is the drawing seen through
  // (the lathe already insets those UVs past the outline). The row-colour strip is only for the
  // sides and backs of flat solids; on a narrow pen its edge bands are mostly outline ink,
  // which turned the whole rear dark grey.
  const revolved = !solids.has(category);
  for (const part of r.parts) {
    const positions: number[] = [], normals: number[] = [], uvs: number[] = [];
    const indices: number[] = [];
    for (const group of part.groups) for (let k = group.start; k < group.start+group.count; k++) {
      const i = part.indices[k];
      positions.push(...part.positions.subarray(i*3,i*3+3));
      normals.push(...part.normals.subarray(i*3,i*3+3));
      if (group.group === "front" || (revolved && group.group === "back")) {
        uvs.push(part.uvs[i*2] * old.width / width,part.uvs[i*2+1]);
      } else if (category === "notebook" && group.group === "side") {
        uvs.push((old.width+12) / width, Math.max(0.5/old.height, Math.min(1-0.5/old.height,(part.positions[i*3+2]-minZ)/depth)));
      } else {
        uvs.push((old.width+4) / width,part.uvs[i*2+1]);
      }
      indices.push(indices.length);
    }
    part.positions = Float32Array.from(positions); part.normals = Float32Array.from(normals);
    part.uvs = Float32Array.from(uvs); part.indices = Uint32Array.from(indices);
  }
  r.texture = { width, height: old.height, data };
  r.diagnostics.stats.textureWidth = width;
  r.diagnostics.stats.vertices = r.parts.reduce((n,p) => n + p.positions.length / 3,0);
}
