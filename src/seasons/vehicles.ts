import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { LAND, LOTS_V2 } from "./layout.ts";
import { FARM_PATHS, pathWear, riverZone, type Path } from "./spring/land.ts";
import type { Capsule } from "../world/nav.ts";

/**
 * The residents' own vehicles (2026-12-15, DESIGN_DECISIONS "Plan review: Pet Shop visibility and spring refinements"
 * §5): Emi's small car beside her finished house, Ren's bicycle beside his. Procedural, one vertex-coloured mesh each
 * (one draw call), parked along a side wall behind the front line, so the door, its approach and the resident's
 * idle spot in front stay open. They follow the saved design, so reloads and redesigns keep them.
 */
export type VehicleKind = "car" | "bicycle";

/** Lot index → vehicle and its paint (Emi's coral, Ren's blue, after their shirts); lots without one get none. */
export const LOT_VEHICLES: readonly ({ kind: VehicleKind; colour: string } | null)[] = [
  { kind: "car", colour: "#d7655a" }, { kind: "bicycle", colour: "#3f7fbf" }
];

const SIZE: Record<VehicleKind, { length: number; width: number }> = {
  car: { length: 2.2, width: 1.16 },
  bicycle: { length: 1.7, width: 0.5 }
};
/** Gap between a house's side wall and the vehicle (the garden bushes sit in the first 0.4 m). */
const WALL_GAP = 0.45;
/** How far behind the front wall the vehicle's nose stops. */
const BEHIND_FRONT = 0.15;

export interface VehiclePlacement {
  kind: VehicleKind;
  /** World centre and heading (the vehicle's length runs along its local z). */
  x: number;
  z: number;
  heading: number;
  /** +1 the lot's local +x side, −1 its −x side. */
  side: 1 | -1;
  capsule: Capsule;
}

function placementAt(kind: VehicleKind, lotIndex: number, w: number, d: number, side: 1 | -1): VehiclePlacement {
  const lot = LOTS_V2[lotIndex];
  const { length, width } = SIZE[kind];
  const lx = side * (w / 2 + WALL_GAP + width / 2);
  // Nose just behind the front wall; a short house lets the tail stand a little past its back.
  const lz = d / 2 - BEHIND_FRONT - length / 2;
  const c = Math.cos(lot.heading), s = Math.sin(lot.heading);
  const world = (px: number, pz: number) => ({ x: lot.x + px * c + pz * s, z: lot.z - px * s + pz * c });
  const centre = world(lx, lz);
  const half = length / 2 - width / 2;
  const a = world(lx, lz - half), b = world(lx, lz + half);
  return { kind, x: centre.x, z: centre.z, heading: lot.heading, side,
    capsule: { ax: a.x, az: a.z, bx: b.x, bz: b.z, r: width / 2 } };
}

/** Sample points over a placement's footprint (corners, edges, centre). */
function footprint(p: VehiclePlacement) {
  const { length, width } = SIZE[p.kind];
  const c = Math.cos(p.heading), s = Math.sin(p.heading);
  const points: { x: number; z: number }[] = [];
  for (const u of [-0.5, 0, 0.5]) for (const v of [-0.5, -0.25, 0, 0.25, 0.5]) {
    const px = u * width, pz = v * length;
    points.push({ x: p.x + px * c + pz * s, z: p.z - px * s + pz * c });
  }
  return points;
}

function capsuleDistance(x: number, z: number, q: Capsule) {
  const dx = q.bx - q.ax, dz = q.bz - q.az;
  const t = Math.max(0, Math.min(1, ((x - q.ax) * dx + (z - q.az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - q.ax - dx * t, z - q.az - dz * t) - q.r;
}

/**
 * Chooses the side: away from the nearest other lot first (the gap between houses stays a walkway), then the other
 * side. A side is refused when any part of the vehicle would sit on a worn path, in the river's possible corridor,
 * outside the level land, or within a walking gap (0.9 m) of another house's walls or vehicle.
 */
export function placeVehicle(kind: VehicleKind, lotIndex: number, w: number, d: number, others: readonly Capsule[], paths: readonly Path[] = FARM_PATHS): VehiclePlacement {
  const lot = LOTS_V2[lotIndex];
  const nearest = LOTS_V2.filter((_, i) => i !== lotIndex)
    .reduce((best, other) => Math.hypot(other.x - lot.x, other.z - lot.z) < Math.hypot(best.x - lot.x, best.z - lot.z) ? other : best);
  // The lot's local +x in world terms; the neighbour's side is the one it points towards.
  const towards = (nearest.x - lot.x) * Math.cos(lot.heading) - (nearest.z - lot.z) * Math.sin(lot.heading);
  const away: 1 | -1 = towards > 0 ? -1 : 1;
  const candidates = [placementAt(kind, lotIndex, w, d, away), placementAt(kind, lotIndex, w, d, away === 1 ? -1 : 1)];
  const clear = (p: VehiclePlacement) => footprint(p).every(({ x, z }) =>
    x > LAND.minX + 0.6 && x < LAND.maxX - 0.6 && z > LAND.minZ + 0.6 && z < LAND.maxZ - 0.6
    && pathWear(x, z, paths) < 0.05 && !riverZone(x, z, 0.3)
    && others.every((q) => capsuleDistance(x, z, q) > 0.9));
  return candidates.find(clear) ?? candidates[0];
}

function painted(geometry: THREE.BufferGeometry, colour: THREE.ColorRepresentation) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (g !== geometry) geometry.dispose();
  g.deleteAttribute("uv");
  const c = new THREE.Color(colour);
  const count = g.getAttribute("position").count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colours.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  return g;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, colour: THREE.ColorRepresentation) {
  return painted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), colour);
}

function wheel(radius: number, thickness: number, x: number, y: number, z: number, colour: THREE.ColorRepresentation, segments = 12) {
  return painted(new THREE.CylinderGeometry(radius, radius, thickness, segments).rotateZ(Math.PI / 2).translate(x, y, z), colour);
}

function rod(from: THREE.Vector3, to: THREE.Vector3, radius: number, colour: THREE.ColorRepresentation) {
  const length = from.distanceTo(to);
  const g = new THREE.CylinderGeometry(radius, radius, length, 6);
  g.translate(0, length / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()));
  g.translate(from.x, from.y, from.z);
  return painted(g, colour);
}

/** A small rounded hatchback, nose towards +z. */
function carGeometry(body: THREE.ColorRepresentation) {
  const glass = "#2f4655", tyre = "#2a2a2e", trim = "#d9d9d9";
  const lower = new THREE.Color(body), roof = lower.clone().offsetHSL(0, 0, 0.08);
  const parts = [
    box(1.12, 0.42, 2.12, 0, 0.42, 0, lower),
    box(1.0, 0.36, 1.26, 0, 0.81, -0.22, roof),
    // Windows: windscreen, rear and both sides, set just proud of the cabin.
    box(0.9, 0.26, 0.02, 0, 0.82, 0.42, glass),
    box(0.9, 0.24, 0.02, 0, 0.82, -0.86, glass),
    box(0.02, 0.24, 1.08, 0.51, 0.83, -0.22, glass),
    box(0.02, 0.24, 1.08, -0.51, 0.83, -0.22, glass),
    box(1.14, 0.08, 0.06, 0, 0.27, 1.06, trim),
    box(1.14, 0.08, 0.06, 0, 0.27, -1.06, trim),
    box(0.2, 0.08, 0.03, 0.38, 0.5, 1.07, "#fff6c8"),
    box(0.2, 0.08, 0.03, -0.38, 0.5, 1.07, "#fff6c8"),
    box(0.18, 0.08, 0.03, 0.4, 0.5, -1.07, "#d9443b"),
    box(0.18, 0.08, 0.03, -0.4, 0.5, -1.07, "#d9443b")
  ];
  for (const z of [0.68, -0.68]) for (const x of [0.52, -0.52]) parts.push(wheel(0.22, 0.16, x, 0.22, z, tyre));
  return parts;
}

/** A town bicycle on its kickstand, front wheel towards +z, leaning a little. */
function bicycleGeometry(frame: THREE.ColorRepresentation) {
  const tyre = "#2b2b2e", steel = "#9aa0a6", seat = "#3b2c25";
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const r = 0.33, rear = v(0, r, -0.55), front = v(0, r, 0.55);
  const crank = v(0, 0.3, -0.08), seatTop = v(0, 0.86, -0.22), head = v(0, 0.86, 0.38);
  const ring = (at: THREE.Vector3) => painted(new THREE.TorusGeometry(r, 0.035, 6, 18).rotateY(Math.PI / 2).translate(at.x, at.y, at.z), tyre);
  const parts = [
    ring(rear), ring(front),
    wheel(0.04, 0.06, 0, r, -0.55, steel, 6), wheel(0.04, 0.06, 0, r, 0.55, steel, 6),
    rod(rear, crank, 0.022, frame), rod(rear, seatTop, 0.022, frame), rod(crank, seatTop, 0.026, frame),
    rod(crank, head, 0.026, frame), rod(seatTop.clone().setY(0.8), head.clone().setY(0.8), 0.024, frame),
    rod(front, head, 0.022, steel), rod(head, v(0, 1.0, 0.34), 0.02, steel),
    rod(v(-0.24, 1.0, 0.34), v(0.24, 1.0, 0.34), 0.018, steel),
    box(0.12, 0.05, 0.24, 0, 0.9, -0.24, seat),
    box(0.26, 0.14, 0.22, 0, 0.62, 0.62, "#c79a55"),
    rod(crank, v(0.12, 0.02, -0.12), 0.012, steel)
  ];
  return parts;
}

export function buildVehicle(kind: VehicleKind, colour: THREE.ColorRepresentation) {
  const parts = kind === "car" ? carGeometry(colour) : bicycleGeometry(colour);
  const geometry = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `seasons-vehicle-${kind}`;
  if (kind === "bicycle") mesh.rotation.z = 0.1;
  const group = new THREE.Group();
  group.name = `seasons-vehicle-${kind}`;
  group.add(mesh);
  return { group, dispose() { geometry.dispose(); material.dispose(); } };
}
