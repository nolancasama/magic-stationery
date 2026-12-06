/**
 * The zoo as seen from town (2026-12-04): a low miniature of the playable zoo behind the town
 * fence, generated from zooLayout.ts through one affine map so every area keeps its place —
 * elephants (yard, pond) on the left, the monkey island at the back in the middle, the panda
 * garden at the back right, the penguin pool front right, the fountain garden in the centre,
 * the promenade along the front. One perimeter encloses it: hedges on three sides and a low
 * fence along the front with the gate in it. It is scenery (not walkable) and merges into the zoo
 * district's mesh, so it follows the zoo's restoration and adds no draw calls.
 */
import { DOOR, ELEPHANT, FOUNTAIN, FRONT_FENCE_Z, GATE_GAP, GATE_PATH, GATE_POST, GATE_POST_X, GROUND, HABITATS, MONKEY, PANDA, PENGUIN, PROMENADE, BACK_PATH, EAST_PATH, WEST_PATH, CROSS_EW, CROSS_NS } from "../areas/zooLayout.ts";
import type { Rect } from "../nav.ts";
import type { Parts } from "../parts.ts";
import type { RestoreUniforms } from "../materials.ts";
import { buildZooEntrance } from "../zooEntrance.ts";

/** Town x of the zoo's west and east edges (west reaches the Toy Store), and its front fence line. */
export const ZOO_TOWN = { minX: -24.0, maxX: -3.65, frontZ: -9.2, backZ: -17.2 };
const SX = (ZOO_TOWN.maxX - ZOO_TOWN.minX) / (GROUND.maxX - GROUND.minX);
const SZ = (ZOO_TOWN.backZ - ZOO_TOWN.frontZ) / (GROUND.minZ - FRONT_FENCE_Z);

const tx = (x: number) => ZOO_TOWN.minX + (x - GROUND.minX) * SX;
/** The zoo's open front (+z) lands on the town fence; its back goes north (−z in town). */
const tz = (z: number) => ZOO_TOWN.frontZ + (z - FRONT_FENCE_Z) * SZ;

export const ZOO_TOWN_GATE = {
  x: tx(DOOR.x),
  z: ZOO_TOWN.frontZ,
  minX: tx(GATE_GAP.minX),
  maxX: tx(GATE_GAP.maxX),
  postX: GATE_POST_X.map(tx),
  postWidth: GATE_POST.width * SX
};

/** Same structure, proportions and +z-facing lettering as the playable entrance. */
export function buildZooTownEntrance(ox: number, oz: number, uniforms: RestoreUniforms) {
  const entrance = buildZooEntrance({ scale: SX, gap: GATE_GAP.maxX - GATE_GAP.minX, uniforms });
  entrance.root.position.set(ZOO_TOWN_GATE.x - ox, 0, ZOO_TOWN_GATE.z - oz);
  return entrance;
}

/** Playable zoo point → town point. */
export function zooToTown(p: { x: number; z: number }) {
  return { x: tx(p.x), z: tz(p.z) };
}

export function zooRectToTown(r: Rect): Rect {
  const a = tx(r.minX), b = tx(r.maxX), c = tz(r.minZ), d = tz(r.maxZ);
  return { minX: Math.min(a, b), maxX: Math.max(a, b), minZ: Math.min(c, d), maxZ: Math.max(c, d) };
}

/** Subtract an existing path rectangle so the union has no coincident crossing faces. */
function subtractRect(rect: Rect, cut: Rect): Rect[] {
  const minX = Math.max(rect.minX, cut.minX), maxX = Math.min(rect.maxX, cut.maxX);
  const minZ = Math.max(rect.minZ, cut.minZ), maxZ = Math.min(rect.maxZ, cut.maxZ);
  if (minX >= maxX || minZ >= maxZ) return [rect];
  const pieces: Rect[] = [];
  if (rect.minX < minX) pieces.push({ ...rect, maxX: minX });
  if (maxX < rect.maxX) pieces.push({ ...rect, minX: maxX });
  if (rect.minZ < minZ) pieces.push({ minX, maxX, minZ: rect.minZ, maxZ: minZ });
  if (maxZ < rect.maxZ) pieces.push({ minX, maxX, minZ: maxZ, maxZ: rect.maxZ });
  return pieces;
}

const miniPaths: Rect[] = [];
for (const path of [PROMENADE, BACK_PATH, EAST_PATH, WEST_PATH, CROSS_EW, CROSS_NS,
  { ...GATE_PATH, minZ: PROMENADE.maxZ, maxZ: FRONT_FENCE_Z }]) {
  let pieces = [path];
  for (const laid of miniPaths) pieces = pieces.flatMap((piece) => subtractRect(piece, laid));
  miniPaths.push(...pieces);
}

/** Explicit town-scale top heights: lawn, habitat and path are each 1.5 cm apart. */
export const ZOO_MINI_GROUND_PATCHES = [
  { rect: zooRectToTown({ ...GROUND, maxZ: FRONT_FENCE_Z }), top: 0.015, color: "#a5d17a" },
  { rect: zooRectToTown(HABITATS.elephants.rect), top: 0.030, color: "#d2b98d" },
  { rect: zooRectToTown(HABITATS.pandas.rect), top: 0.030, color: "#8fc26f" },
  ...miniPaths.map((rect) => ({ rect: zooRectToTown(rect), top: 0.045, color: "#ead9b8" }))
];

/** The miniature's footprint in town (for clearance checks). */
export const ZOO_TOWN_RECT: Rect = { minX: ZOO_TOWN.minX, maxX: ZOO_TOWN.maxX, minZ: ZOO_TOWN.backZ, maxZ: ZOO_TOWN.frontZ };

/** The fence line: the zoo's front edge, in line with the gate posts. */
const FENCE = { z: ZOO_TOWN.frontZ, height: 0.62 };

/**
 * Build into `p`, whose origin is at town (ox, oz) (the zoo facade's local frame).
 */
export function buildZooMini(p: Parts, ox: number, oz: number) {
  const at = (x: number, z: number): [number, number] => [x - ox, z - oz];
  const oval = (o: { x: number; z: number; rx: number; rz: number }, y: number, h: number, color: string) => {
    const [x, z] = at(tx(o.x), tz(o.z));
    const rx = o.rx * SX, rz = Math.abs(o.rz * SZ);
    p.cyl(1, 1, h, color, { p: [x, y, z], s: [rx, 1, rz] }, 18);
  };
  const tree = (x: number, z: number, s: number, color = "#6fb36a") => {
    const [lx, lz] = at(tx(x), tz(z));
    p.cyl(0.12 * s, 0.16 * s, 1.4 * s, "#8d6e63", { p: [lx, 0.7 * s, lz] }, 7);
    p.sphere(0.75 * s, color, { p: [lx, 1.75 * s, lz] }, 9, 7);
  };

  // Lawn, then the paths and the habitats' grounds.
  for (const { rect, top, color } of ZOO_MINI_GROUND_PATCHES) {
    const [x, z] = at((rect.minX + rect.maxX) / 2, (rect.minZ + rect.maxZ) / 2);
    p.box(rect.maxX - rect.minX, 0.04, rect.maxZ - rect.minZ, color, { p: [x, top - 0.02, z] });
  }
  // Elephants: pond, mud, two big grey elephants.
  oval(ELEPHANT.water, 0.045, 0.04, "#6fb7e0");
  oval(ELEPHANT.mud, 0.04, 0.03, "#9c7a55");
  for (const t of ELEPHANT.trees) tree(t.x, t.z, 1.1);
  for (const [ex, ez, dir] of [[-7.6, -4.0, 1], [-9.2, 1.4, -1]] as const) {
    const [x, z] = at(tx(ex), tz(ez));
    p.rbox(1.1, 0.7, 0.6, 0.22, "#9aa3ad", { p: [x, 0.8, z] });
    p.rbox(0.5, 0.48, 0.5, 0.18, "#9aa3ad", { p: [x + dir * 0.68, 0.98, z] });
    p.cyl(0.07, 0.09, 0.55, "#9aa3ad", { p: [x + dir * 0.95, 0.68, z], r: [0, 0, dir * 0.3] }, 6);
    for (const [lx, lz] of [[-0.35, -0.18], [0.35, -0.18], [-0.35, 0.18], [0.35, 0.18]]) p.cyl(0.11, 0.11, 0.5, "#9aa3ad", { p: [x + lx, 0.25, z + lz] }, 6);
  }
  // Monkey island: water ring, island, its trees.
  oval({ ...MONKEY.island, rx: MONKEY.island.rx + 0.7, rz: MONKEY.island.rz + 0.7 }, 0.045, 0.04, "#6fb7e0");
  oval(MONKEY.island, 0.1, 0.16, "#9ccc65");
  for (const t of MONKEY.trees) tree(t.x, t.z, 1.15, "#5aa55a");
  // Panda garden: bamboo clumps, a tree, a panda.
  for (const [bx, bz] of [[6.8, -3.6], [8.2, -6.6], [10.6, -5.0], [6.2, -6.4], [11.0, -7.8]]) {
    const [x, z] = at(tx(bx), tz(bz));
    for (let k = 0; k < 4; k++) p.cyl(0.04, 0.05, 1.6 + k * 0.25, "#7cb342", { p: [x + (k % 2) * 0.16 - 0.08, 0.8 + k * 0.12, z + (k > 1 ? 0.12 : -0.08)] }, 5);
    p.sphere(0.32, "#8bc34a", { p: [x, 1.85, z] }, 7, 5);
  }
  for (const t of PANDA.trees) tree(t.x, t.z, 1.2);
  {
    const [x, z] = at(tx(8.6), tz(-3.9));
    p.rbox(0.62, 0.48, 0.44, 0.18, "#fafafa", { p: [x, 0.35, z] });
    p.sphere(0.24, "#fafafa", { p: [x - 0.36, 0.55, z] }, 8, 6);
    for (const s of [-1, 1]) p.sphere(0.08, "#263238", { p: [x - 0.38, 0.76, z + s * 0.15] }, 6, 4);
    p.rbox(0.66, 0.18, 0.46, 0.08, "#263238", { p: [x, 0.3, z] });
  }
  // Penguin pool with its rim and a few penguins on the ice.
  oval({ ...PENGUIN.pool, rx: PENGUIN.pool.rx + 0.35, rz: PENGUIN.pool.rz + 0.35 }, 0.05, 0.08, "#eceff1");
  oval(PENGUIN.pool, 0.07, 0.06, "#4fa3d9");
  for (const [px, pz] of [[7.4, 3.9], [7.9, 4.3], [11.3, 3.6]]) {
    const [x, z] = at(tx(px), tz(pz));
    p.rbox(0.2, 0.36, 0.18, 0.08, "#263238", { p: [x, 0.22, z] });
    p.rbox(0.12, 0.26, 0.02, 0.04, "#fafafa", { p: [x, 0.2, z + 0.09] });
  }
  // The fountain garden.
  oval({ ...FOUNTAIN, rx: FOUNTAIN.rx + 0.25, rz: FOUNTAIN.rz + 0.25 }, 0.12, 0.22, "#e0e0e0");
  oval(FOUNTAIN, 0.2, 0.1, "#81d4fa");
  {
    const [x, z] = at(tx(FOUNTAIN.x), tz(FOUNTAIN.z));
    p.cyl(0.08, 0.1, 0.7, "#e0e0e0", { p: [x, 0.5, z] }, 8);
  }
  // The front fence joins each arch post at the same opening as the playable zoo.
  const [westPost, eastPost] = ZOO_TOWN_GATE.postX;
  // End the small fence posts against the entrance posts' outer sides, not inside them.
  const postClearance = ZOO_TOWN_GATE.postWidth / 2 + 0.09 / 2;
  for (const [start, end] of [[ZOO_TOWN.minX, westPost - postClearance], [eastPost + postClearance, ZOO_TOWN.maxX]]) {
    const a = start - ox, b = end - ox;
    const n = Math.max(1, Math.round((b - a) / 0.5));
    for (let i = 0; i <= n; i++) p.box(0.09, FENCE.height, 0.09, "#a1887f", { p: [a + (b - a) * i / n, FENCE.height / 2, FENCE.z - oz] });
    for (const k of [0.4, 0.82]) p.box(b - a, 0.07, 0.05, "#8d6e63", { p: [(a + b) / 2, FENCE.height * k, FENCE.z - oz] });
  }
  // Perimeter hedges along the sides and back.
  const hedge = (ax: number, az: number, bx: number, bz: number) => {
    const [x1, z1] = at(ax, az), [x2, z2] = at(bx, bz);
    p.box(Math.max(0.5, Math.abs(x2 - x1)), 0.9, Math.max(0.5, Math.abs(z2 - z1)), "#4f8f4a", { p: [(x1 + x2) / 2, 0.45, (z1 + z2) / 2] });
  };
  hedge(ZOO_TOWN.minX, ZOO_TOWN.frontZ, ZOO_TOWN.minX, ZOO_TOWN.backZ);
  hedge(ZOO_TOWN.maxX, ZOO_TOWN.frontZ, ZOO_TOWN.maxX, ZOO_TOWN.backZ);
  hedge(ZOO_TOWN.minX, ZOO_TOWN.backZ, ZOO_TOWN.maxX, ZOO_TOWN.backZ);
  // The hedge between the monkey island and the panda garden.
  hedge(tx(3.9), tz(-8.7), tx(3.9), tz(-2.4));
}
