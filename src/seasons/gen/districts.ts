import * as THREE from "three";
import type { Col, Parts } from "../../world/parts.ts";
import type { Rect } from "../../world/nav.ts";
import * as L from "../layout.ts";

// District dressing. Everything solid stays inside the existing obstacle rects
// (fields, orchard, greenhouse, vendor) so navigation is unchanged; the park and
// festival square only get low, small props at their edges.

/** World height of the noren rail; the cloth shader flutters below it. */
export const NOREN_TOP = 1.64;

function center({ minX, maxX, minZ, maxZ }: Rect) {
  return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
}

function patch(parts: Parts, r: Rect, top: number, color: Col) {
  const { x, z } = center(r);
  parts.box(r.maxX - r.minX, 0.04, r.maxZ - r.minZ, color, { p: [x, top - 0.02, z] });
}

/** A path laid as short rotated slabs along a quadratic curve. */
function curvedPath(parts: Parts, from: [number, number], via: [number, number], to: [number, number], width: number, color: Col) {
  const steps = 14;
  const at = (t: number) => {
    const u = 1 - t;
    return [u * u * from[0] + 2 * u * t * via[0] + t * t * to[0], u * u * from[1] + 2 * u * t * via[1] + t * t * to[1]] as const;
  };
  for (let i = 0; i < steps; i++) {
    const [ax, az] = at(i / steps), [bx, bz] = at((i + 1) / steps);
    const len = Math.hypot(bx - ax, bz - az);
    parts.box(width, 0.04, len + 0.08, color, { p: [(ax + bx) / 2, 0.017, (az + bz) / 2], r: [0, Math.atan2(bx - ax, bz - az), 0] });
  }
}

function bench(parts: Parts, x: number, z: number, yaw: number) {
  const r: [number, number, number] = [0, yaw, 0];
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const off = (dx: number, dz: number): [number, number] => [x + dx * c + dz * s, z - dx * s + dz * c];
  for (const dx of [-0.42, 0.42]) {
    const [px, pz] = off(dx, 0);
    parts.box(0.06, 0.24, 0.3, "#5d5f5c", { p: [px, 0.12, pz], r });
  }
  const [sx, sz] = off(0, 0);
  parts.box(1.0, 0.05, 0.32, "#b08a62", { p: [sx, 0.26, sz], r });
  const [bx, bz] = off(0, -0.15);
  parts.box(1.0, 0.16, 0.04, "#a27e58", { p: [bx, 0.42, bz], r });
}

export function buildPark(civic: Parts, lawn: Parts, foliage: Parts) {
  patch(lawn, L.PARK, 0.03, "#ffffff");
  // Gravel paths curve along the lawn edges and leave the middle open for play.
  const gravel = "#d5c9ae";
  curvedPath(civic, [L.PARK.minX + 0.1, -10.3], [4.6, -9.1], [7.0, -10.4], 0.95, gravel);
  curvedPath(civic, [7.0, -10.4], [8.9, -11.4], [L.PARK.maxX - 0.1, -12.2], 0.95, gravel);
  curvedPath(civic, [5.6, L.PARK.maxZ - 0.05], [6.4, -8.6], [7.0, -10.4], 0.85, gravel);
  // Stepping stones and timber edging where the path meets the lawn.
  for (let i = 0; i < 5; i++) civic.cyl(0.2, 0.22, 0.05, "#bdb6a6", { p: [3.3 + i * 0.42, 0.04, -11.6 - i * 0.55] }, 7);
  bench(civic, 4.6, -8.35, 0);
  bench(civic, 8.75, -10.9, -Math.PI / 2 + 0.4);
  bench(civic, 2.55, -12.6, Math.PI / 2);
  // Low grass tufts and a few shrubs along the boundary sway with the wind.
  for (let i = 0; i < 24; i++) {
    const x = 2.0 + (i * 1.73) % 7.2;
    const z = i % 2 ? L.PARK.minZ + 0.35 + (i % 5) * 0.12 : L.PARK.maxZ - 0.3 - (i % 4) * 0.1;
    foliage.box(0.065, 0.22 + (i % 3) * 0.045, 0.065, "#ffffff", { p: [x, 0.13, z], r: [0, 0, (i % 3 - 1) * 0.2] });
  }
  for (let i = 0; i < 5; i++) {
    foliage.sphere(0.32, "#e1ecd0", { p: [2.15 + i * 0.9, 0.24, L.PARK.minZ + 0.45], s: [1.2, 0.8, 1] }, 6, 4);
  }
}

export function buildAgriculture(civic: Parts, seedlings: Parts) {
  for (const [index, field] of L.FIELDS.entries()) {
    const { z } = center(field);
    const depth = field.maxZ - field.minZ;
    patch(civic, field, 0.03, "#b79e7c");
    // Timber edging, then raised soil rows with season-tinted seedlings.
    for (const zz of [field.minZ + 0.05, field.maxZ - 0.05]) civic.box(field.maxX - field.minX, 0.1, 0.07, "#8e7156", { p: [center(field).x, 0.06, zz] });
    for (let x = field.minX + 0.34; x < field.maxX - 0.25; x += 0.52) {
      civic.box(0.34, 0.1, depth - 0.7, "#7b5d45", { p: [x, 0.06, z] });
      for (let sz = field.minZ + 0.5; sz < field.maxZ - 0.45; sz += 0.32) {
        const h = 0.1 + ((x * 7 + sz * 3) % 1 + 1) % 1 * 0.06;
        seedlings.cone(0.07, h, "#ffffff", { p: [x, 0.11 + h / 2, sz] }, 5);
      }
    }
    // Irrigation: a blue pipe along one long edge with a tap and a hose reel.
    const edgeX = index === 0 ? field.maxX - 0.12 : field.minX + 0.12;
    civic.cyl(0.035, 0.035, depth - 0.3, "#3d6f8f", { p: [edgeX, 0.07, z], r: [Math.PI / 2, 0, 0] }, 6);
    civic.box(0.08, 0.5, 0.08, "#6f6a60", { p: [edgeX, 0.25, field.minZ + 0.25] });
    civic.torus(0.14, 0.04, "#3f8a63", { p: [edgeX, 0.24, field.minZ + 0.42], r: [0, Math.PI / 2, 0] }, 2 * Math.PI, 5, 12);
    // Harvest crates stacked at the road corner.
    for (let i = 0; i < 3; i++) {
      civic.box(0.4, 0.24, 0.3, i === 2 ? "#c09a6b" : "#a9835a", { p: [edgeX + (index === 0 ? -0.3 : 0.3), 0.12 + (i === 2 ? 0.24 : 0), field.maxZ - 0.3 - (i % 2) * 0.34] });
    }
  }
  // Small tool shed in the corner of the west field.
  const west = L.FIELDS[1];
  const shed = { x: west.minX + 0.55, z: west.minZ + 0.6 };
  civic.box(0.9, 0.9, 0.8, "#8c6d55", { p: [shed.x, 0.45, shed.z] });
  civic.box(1.05, 0.06, 0.95, "#5c5d61", { p: [shed.x, 0.95, shed.z], r: [0, 0, 0.18] });
  civic.box(0.34, 0.62, 0.02, "#6a4f3c", { p: [shed.x + 0.15, 0.31, shed.z + 0.41] });

  // Orchard: trunks plus season-tinted crowns.
  patch(civic, L.ORCHARD, 0.034, "#b8a882");
  for (let z = L.ORCHARD.minZ + 0.67; z < L.ORCHARD.maxZ - 0.35; z += 1.42) {
    for (let x = L.ORCHARD.minX + 0.63; x < L.ORCHARD.maxX - 0.4; x += 1.27) {
      civic.cyl(0.05, 0.065, 0.72, "#977357", { p: [x, 0.36, z] }, 5);
      seedlings.add(new THREE.IcosahedronGeometry(1, 0), "#d6e2c4", { p: [x, 0.99, z], s: [0.53, 0.59, 0.51] });
    }
  }

  // Pipe-frame greenhouse: milky film over arched hoops on a low sill.
  const { x, z } = center(L.GREENHOUSE);
  const length = 4.35, half = 1.3;
  civic.box(4.55, 0.12, 2.9, "#c6b8a2", { p: [x, 0.06, z] });
  const film = new THREE.CylinderGeometry(half, half, length, 14, 1, true, -Math.PI / 2, Math.PI);
  film.scale(1, 1, 0.95);
  civic.add(film, "#e4ece6", { p: [x, 0.12, z], r: [0, 0, Math.PI / 2] });
  civic.box(0.02, 0.9, 2.5, "#dfe7e1", { p: [x - length / 2, 0.55, z] });
  civic.box(0.02, 0.9, 2.5, "#dfe7e1", { p: [x + length / 2, 0.55, z] });
  for (let i = 0; i <= 5; i++) {
    civic.torus(half + 0.02, 0.022, "#8c9a99", { p: [x - length / 2 + i * length / 5, 0.12, z], r: [0, Math.PI / 2, 0] }, Math.PI, 4, 14);
  }
  civic.box(length, 0.035, 0.035, "#8c9a99", { p: [x, 0.12 + half * 0.95, z] });
  civic.box(0.6, 0.85, 0.03, "#a9b8b3", { p: [x + length / 2 + 0.01, 0.55, z], r: [0, Math.PI / 2, 0] });
}

export function buildVendor(civic: Parts, cloth: Parts) {
  const { x, z } = center(L.VENDOR);
  patch(civic, L.VENDOR, 0.027, "#d5c6aa");
  const front = z + 0.5;
  for (const [n, offset] of [-1.3, 1.3].entries()) {
    const cx = x + offset;
    civic.box(2.13, 0.69, 0.8, "#b29475", { p: [cx, 0.365, z] });
    civic.box(2.19, 0.08, 0.98, "#d7c7a7", { p: [cx, 0.75, z] });
    for (const side of [-0.92, 0.92]) {
      civic.box(0.075, 1.9, 0.07, "#a19883", { p: [cx + side, 0.95, z - 0.36] });
      civic.box(0.06, 1.68, 0.06, "#a19883", { p: [cx + side, 0.84, front] });
    }
    for (let i = 0; i < 6; i++) {
      civic.box(0.35, 0.09, 1.06, i % 2 ? "#ebe2c9" : n ? "#6f8f7c" : "#b99a80", { p: [cx - 0.875 + i * 0.35, 1.76, z - 0.02], r: [0.16, 0, 0] });
    }
    civic.box(1.9, 0.04, 0.04, "#6b5a46", { p: [cx, NOREN_TOP + 0.02, front] });
    // Three noren panels pinned to the rail; the shader moves their hems.
    for (const dx of [-0.62, 0, 0.62]) {
      cloth.plane(0.56, 0.44, n ? "#3f5a7a" : "#7a3f3a", { p: [cx + dx, NOREN_TOP - 0.22, front + 0.01] });
    }
    // Produce trays and a paper lantern at the outer post.
    for (let i = 0; i < 4; i++) {
      civic.box(0.4, 0.07, 0.32, "#a7865f", { p: [cx - 0.68 + i * 0.45, 0.82, z + 0.12] });
      civic.sphere(0.07, ["#d9643f", "#e6b43c", "#7fa34b", "#c44a3c"][(i + n) % 4], { p: [cx - 0.68 + i * 0.45, 0.89, z + 0.12], s: [1.4, 0.7, 1.1] }, 6, 4);
    }
    civic.cyl(0.13, 0.13, 0.3, "#f2e3bf", { p: [cx + (n ? 0.98 : -0.98), 1.38, front + 0.08] }, 8);
    // Planter and a bench in front of each counter.
    civic.box(0.5, 0.3, 0.3, "#8b6f57", { p: [cx + (n ? 0.75 : -0.75), 0.15, L.VENDOR.maxZ - 0.3] });
    civic.sphere(0.22, "#6f9356", { p: [cx + (n ? 0.75 : -0.75), 0.38, L.VENDOR.maxZ - 0.3], s: [1.1, 0.7, 0.7] }, 6, 4);
  }
  bench(civic, x, L.VENDOR.maxZ - 0.35, Math.PI);
}

export function buildFestival(civic: Parts) {
  const sq = L.FESTIVAL_SQUARE;
  // Perimeter only: low timber posts with a rope line, leaving the square open.
  const posts: [number, number][] = [];
  for (let x = sq.minX + 0.2; x <= sq.maxX - 0.2; x += 1.2) posts.push([x, sq.minZ + 0.15]);
  for (let z = sq.minZ + 1.35; z <= sq.maxZ - 1.2; z += 1.2) {
    posts.push([sq.minX + 0.15, z], [sq.maxX - 0.15, z]);
  }
  for (const [x, z] of posts) {
    civic.cyl(0.05, 0.06, 0.55, "#8a6c50", { p: [x, 0.275, z] }, 6);
    civic.box(0.12, 0.04, 0.12, "#6d543e", { p: [x, 0.57, z] });
  }
  civic.box(sq.maxX - sq.minX - 0.4, 0.02, 0.02, "#d8c79c", { p: [(sq.minX + sq.maxX) / 2, 0.47, sq.minZ + 0.15] });
  // Community notice board at the north-west corner.
  const bx = sq.minX + 0.75, bz = sq.minZ + 0.5;
  for (const dx of [-0.45, 0.45]) civic.box(0.07, 1.25, 0.07, "#7a5c43", { p: [bx + dx, 0.62, bz] });
  civic.box(1.0, 0.6, 0.05, "#c9a77a", { p: [bx, 0.95, bz] });
  civic.box(1.15, 0.05, 0.22, "#5e5a57", { p: [bx, 1.28, bz], r: [0.25, 0, 0] });
  for (const [i, c] of ["#f2ede0", "#e8d7a8", "#dbe6ee"].entries()) {
    civic.box(0.24, 0.3, 0.01, c, { p: [bx - 0.28 + i * 0.28, 0.95 + (i % 2) * 0.05, bz + 0.03] });
  }
}
