/** The town layout is consistent: every door is reachable from everywhere, paths are wide, buildings have room. */
import { describe, expect, it } from "vitest";
import { DOOR, FOUNTAIN, FRONT_FENCE_Z, GATE_GAP, MONKEY, PENGUIN } from "./zooLayout.ts";
import { ZOO_TOWN_GATE, ZOO_TOWN_RECT, zooToTown } from "../town/zooMini.ts";
import { SPOT_IDS } from "../../game/postgame.ts";
import * as L from "./townLayout.ts";
import type { Rect } from "../nav.ts";

const nav = L.townNav();
// These checks describe the unchanged, closed-shop town. The replacement is checked below.
const ids = (Object.keys(L.PLACES) as L.PlaceId[]).filter((id) => id !== "pets");

function reaches(a: L.P2, b: L.P2): boolean {
  const r = nav.route(a.x, a.z, b.x, b.z);
  const end = r[r.length - 1];
  return r.length > 0 && Math.hypot(end[0] - b.x, end[1] - b.z) < 0.15 && r.every(([x, z]) => !nav.collides(x, z, nav.agentRadius * 0.9));
}

function length(a: L.P2, b: L.P2): number {
  let d = 0;
  let p = a;
  for (const [x, z] of nav.route(a.x, a.z, b.x, b.z)) {
    d += Math.hypot(x - p.x, z - p.z);
    p = { x, z };
  }
  return d;
}

const box = (x: number, z: number, w: number, d: number): Rect =>
  ({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
const overlaps = (a: Rect, b: Rect): boolean =>
  a.minX < b.maxX - 1e-8 && a.maxX > b.minX + 1e-8 && a.minZ < b.maxZ - 1e-8 && a.maxZ > b.minZ + 1e-8;
const discClearance = (x: number, z: number, r: number, b: Rect): number =>
  Math.hypot(x - Math.max(b.minX, Math.min(x, b.maxX)), z - Math.max(b.minZ, Math.min(z, b.maxZ))) - r;

function buildings(): { name: string; rect: Rect }[] {
  return [
    ...ids.map((id) => ({ name: id, rect: box(L.PLACES[id].at.x, L.PLACES[id].at.z, L.PLACES[id].w, L.PLACES[id].d) })),
    ...[...L.HOUSES, ...L.FAR_HOUSES].map(([x, z, w, d], i) => ({ name: `house ${i}`, rect: box(x, z, w, d) })),
    { name: "shrine", rect: L.shrineFootprint() }
  ];
}

function foliage(): { name: string; x: number; z: number; r: number }[] {
  return [
    ...[...L.TREES, ...L.BACK_TREES].map(([x, z, size, kind], i) => ({
      name: `tree ${i} (${x},${z})`, x, z,
      // tree(): round/sakura include the offset outer crown; pines use the cone base.
      r: (kind === "pine" ? 0.95 : 0.95 + 0.45) * size
    }))
  ];
}

function doorCorridors(): { name: string; rect: Rect }[] {
  return [...ids.map((id) => {
    const p = L.PLACES[id];
    return { name: `${id} door`, rect: { minX: p.door.x - 0.8, maxX: p.door.x + 0.8, minZ: p.at.z + p.d / 2, maxZ: p.door.z + 0.6 } };
  }), ...L.HOUSES.map(([x, z, w, d], i) => ({ name: `house ${i} door`, rect: {
    minX: x - w * 0.25 - 0.8, maxX: x - w * 0.25 + 0.8, minZ: z + d / 2, maxZ: L.PAVEMENT.north.minZ + 0.6
  } }))];
}

function expectRouteClear(route: Rect, name: string): void {
  expect(route.maxZ - route.minZ, `${name} pedestrian width`).toBeGreaterThanOrEqual(0.9 - 1e-8);
  const z = (route.minZ + route.maxZ) / 2;
  // A 0.9 m walking envelope, including both edges, rather than only its centre.
  for (let x = route.minX + 0.3; x <= route.maxX - 0.3; x += 0.2) {
    for (const dz of [-0.15, 0, 0.15]) expect(nav.collides(x, z + dz, 0.3), `${name} ${x},${z + dz}`).toBe(false);
  }
  expect(reaches({ x: route.minX + 0.4, z }, { x: route.maxX - 0.4, z }), name).toBe(true);
}

describe("town layout", () => {
  it("gives every overlapping ground patch a distinct top face", () => {
    const patches = L.TOWN_GROUND_PATCHES;
    expect(new Set(patches.map((patch) => patch.name)).size).toBe(patches.length);
    for (const name of ["base grass", "main street", "north pavement", "south pavement", "bus waiting recess", "north lane", "zoo forecourt", "park path", "toy meadow", "meadow path", "schoolyard", "school frontage", "goal mat", "store entrance", "market entrance", "toys entrance", "graphics entrance", "bookstore entrance"]) {
      expect(patches.some((patch) => patch.name === name), name).toBe(true);
    }
    for (let i = 0; i < patches.length; i++) {
      const a = patches[i];
      expect(a.maxX, a.name).toBeGreaterThan(a.minX);
      expect(a.maxZ, a.name).toBeGreaterThan(a.minZ);
      expect(a.thickness, a.name).toBeGreaterThan(0);
      for (const b of patches.slice(i + 1)) if (overlaps(a, b)) {
        expect(Math.abs(a.top - b.top), `${a.name} / ${b.name} overlapping top faces`).toBeGreaterThanOrEqual(0.01 - 1e-8);
      }
    }
  });

  it("assigns exactly the intended scenery to the independent restoration spots", () => {
    const spots = L.SPOT_GEOMETRY;
    expect(Object.keys(spots)).toEqual(SPOT_IDS);
    for (const [i, id] of L.BED_SPOTS.entries()) expect(spots[id]).toBe(L.BEDS[i]);
    expect(spots.busStop.bench).toBe(L.BUS_STOP);
    expect(spots.busStop.sign).toBe(L.BUS_SIGN);
    expect(Object.values(spots.busStop)).not.toContain(L.NOTICEBOARD);
    expect(spots.catHouse).toBe(L.HOUSES[0]);
    expect(spots.catHouse.slice(0, 4)).toEqual([-14.6, 2.7, 3.6, 3]);
    expect(spots.bike).toBe(L.BIKES[0]);
    expect(spots.bike.slice(0, 2)).toEqual([-4.35, 4.65]);
    expect(spots.bookstore).toBe(L.PLACES.books);
    expect(spots.bookstore.at).toEqual({ x: 1.3, z: 2.7 });
    expect([spots.bookstore.w, spots.bookstore.d]).toEqual([3, 2.8]);
    expect(L.HOUSES.some(([x]) => x === 1.3)).toBe(false);
    for (const scenery of [L.BAKERY, L.PLACES.store, ...L.HOUSES.slice(1), ...L.FAR_HOUSES, ...L.BIKES.slice(1)]) {
      expect(Object.values(spots)).not.toContain(scenery);
    }
  });

  it("removes only the activity bike collider when the bike is away", () => {
    const unparked = L.townNav(false);
    for (const [i, [x, z]] of L.BIKES.entries()) {
      expect(nav.collides(x, z, 0.01), `parked bike ${i}`).toBe(true);
      expect(unparked.collides(x, z, 0.01), `bike ${i} with the activity bike away`).toBe(i !== 0);
    }
  });

  it("owner stations are reachable, near their building and clear of every door", () => {
    for (const id of ids) {
      const s = L.OWNER_STATIONS[id];
      const door = L.PLACES[id].door;
      expect(nav.collides(s.x, s.z, nav.agentRadius), id).toBe(false);
      expect(reaches(L.SPAWN, s), `${id} station approach`).toBe(true);
      expect(reaches(door, s), `${id} door to station`).toBe(true);
      expect(Math.hypot(s.x - door.x, s.z - door.z), id).toBeLessThan(4);
      for (const other of ids) {
        const d = L.PLACES[other].door;
        expect(Math.hypot(s.x - d.x, s.z - d.z), `${id} / ${other} hotspot`).toBeGreaterThan(1.4);
      }
      for (const corridor of doorCorridors()) {
        expect(discClearance(s.x, s.z, nav.agentRadius, corridor.rect), `${id} / ${corridor.name}`).toBeGreaterThan(0);
      }
    }
  });

  it("the spawn, every door and every stroll spot are free", () => {
    expect(nav.collides(L.SPAWN.x, L.SPAWN.z, nav.agentRadius)).toBe(false);
    for (const id of ids) expect(nav.collides(L.PLACES[id].door.x, L.PLACES[id].door.z, nav.agentRadius), id).toBe(false);
    for (const [k, spots] of Object.entries(L.STROLL)) for (const s of spots) expect(nav.collides(s.x, s.z, nav.agentRadius), `${k} ${s.x},${s.z}`).toBe(false);
  });

  it("every door is reachable from the spawn and from every other door", () => {
    const starts = [{ x: L.SPAWN.x, z: L.SPAWN.z }, ...ids.map((id) => L.PLACES[id].door)];
    for (const a of starts) for (const id of ids) expect(reaches(a, L.PLACES[id].door), `${a.x},${a.z} -> ${id}`).toBe(true);
  });

  it("stroll loops are walkable", () => {
    for (const spots of Object.values(L.STROLL)) for (const s of spots) expect(reaches(spots[0], s)).toBe(true);
  });

  it("the farthest walk between two places stays short enough for a lesson (< 34 m)", () => {
    const core = ids.filter((id) => id !== "toys" && id !== "graphics" && id !== "books");
    let worst = 0;
    for (const a of core) for (const b of core) if (a < b) worst = Math.max(worst, length(L.PLACES[a].door, L.PLACES[b].door));
    expect(worst).toBeLessThan(34);
    expect(worst).toBeGreaterThan(18);
  });

  it("the shops at either end of the street are a walk along it, and the map travels there (< 44 m)", () => {
    // 2026-12-02: the plan puts the toy store at the west end and the graphics shop at the east end.
    let worst = 0;
    for (const a of ids) for (const b of ids) if (a < b) worst = Math.max(worst, length(L.PLACES[a].door, L.PLACES[b].door));
    expect(worst).toBeLessThan(44);
    expect(length(L.PLACES.store.door, L.PLACES.toys.door)).toBeLessThan(15);
    expect(length(L.PLACES.market.door, L.PLACES.graphics.door)).toBeLessThan(10);
  });

  it("the toy store is not beside the stationery store, and the meadow is reached from the park path", () => {
    const store = L.PLACES.store, toys = L.PLACES.toys;
    expect(store.at.x - store.w / 2 - (toys.at.x + toys.w / 2)).toBeGreaterThan(6);
    expect(reaches({ x: -10, z: -2.2 }, { x: -21.4, z: -1.3 })).toBe(true);
    expect(reaches(L.PLACES.toys.door, { x: -21.4, z: -1.3 })).toBe(true);
    for (const p of [L.KITE.player, L.KITE.customer]) expect(nav.collides(p.x, p.z, nav.agentRadius)).toBe(false);
    // The graphics shop stands where the last house was, and the house at x 11.6 still separates it from the market.
    expect(L.HOUSES.some(([x]) => x === 11.6)).toBe(true);
    expect(L.HOUSES.some(([x]) => x === 15.4)).toBe(false);
    expect(L.HOUSES.some(([x]) => x === -14.6)).toBe(true);
  });

  it("buildings are not crowded: at least 0.8 m between footprints, a clear apron before each door", () => {
    const boxes = (["store", "market", "school", "gym", "books"] as const).map((id) => L.PLACES[id]);
    for (const [x, z, w, d] of L.HOUSES) boxes.push({ at: { x, z }, w, d, door: { x, z } });
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const gx = Math.abs(a.at.x - b.at.x) - (a.w + b.w) / 2;
        const gz = Math.abs(a.at.z - b.at.z) - (a.d + b.d) / 2;
        expect(Math.max(gx, gz), `${i}/${j}`).toBeGreaterThan(0.8);
      }
    }
    // A 1.6 m wide apron in front of each door: room to arrive and to stand.
    for (const id of ids) {
      const { x, z } = L.PLACES[id].door;
      for (const dx of [-0.8, 0, 0.8]) expect(nav.collides(x + dx, z + 0.4, 0.2), `${id} apron`).toBe(false);
    }
  });

  it("the main paths are at least 2 m wide", () => {
    const clear = (x: number, z: number, axis: "x" | "z") => [-1, 0, 1].every((k) => !nav.collides(axis === "x" ? x + k * 0.9 : x, axis === "z" ? z + k * 0.9 : z, 0.1));
    for (let z = -10.8; z < 5.5; z += 0.5) expect(clear(L.LANE.x, z, "x"), `lane z ${z}`).toBe(true);
    for (let x = -16; x < 16.4; x += 0.5) expect(clear(x, L.STREET.z, "z"), `street x ${x}`).toBe(true);
    for (let z = L.SCHOOL_GATE.minZ + 0.5; z < L.SCHOOL_GATE.maxZ - 0.4; z += 0.5) expect(nav.collides(-0.6, z, 0.3), `gate z ${z}`).toBe(false);
  });

  it("the schoolyard has room for the festival (an open 10 x 4 m area)", () => {
    for (let x = 2.4; x <= 12.4; x += 0.5) for (let z = -6.8; z <= -2.8; z += 0.5) expect(nav.collides(x, z, 0.3), `${x},${z}`).toBe(false);
  });

  it("tree trunks clear every building, house and shrine footprint", () => {
    for (const [x, z, size] of [...L.TREES, ...L.BACK_TREES]) for (const b of buildings()) {
      expect(discClearance(x, z, 0.25 * size, b.rect), `trunk ${x},${z} / ${b.name}`).toBeGreaterThanOrEqual(0);
    }
    const { ovals } = L.obstacles();
    for (const [x, z, size] of L.TREES) expect(ovals).toContainEqual({ x, z, rx: 0.25 * size, rz: 0.25 * size });
  });

  it("canopies have visual clearance from buildings, houses and the shrine", () => {
    // Separate from trunk collision: even a walkable tree can cover a wall or roof.
    for (const t of foliage()) for (const b of buildings()) {
      expect(discClearance(t.x, t.z, t.r, b.rect), `${t.name} / ${b.name}`).toBeGreaterThanOrEqual(0.05);
    }
  });

  it("canopies leave doors, the torii approach and the lane centre open", () => {
    const corridors = [...doorCorridors(), { name: "torii approach", rect: L.TORII_APPROACH },
      { name: "lane centre", rect: { minX: L.LANE.x - 0.45, maxX: L.LANE.x + 0.45, minZ: L.LANE.minZ, maxZ: L.LANE.maxZ } }];
    for (const t of foliage()) for (const c of corridors) {
      expect(discClearance(t.x, t.z, t.r, c.rect), `${t.name} / ${c.name}`).toBeGreaterThanOrEqual(0);
    }
    for (const p of L.TORII_POSTS) expect(nav.collides(p.x, p.z, 0.01), "torii post collider").toBe(true);
    const shrine = L.shrineFootprint();
    expect(nav.collides((shrine.minX + shrine.maxX) / 2, (shrine.minZ + shrine.maxZ) / 2, 0.01)).toBe(true);
    expect(nav.collides(L.LANE.x, L.TORII_APPROACH.maxZ - 0.4, nav.agentRadius)).toBe(false);
    expect(reaches(L.SPAWN, { x: L.LANE.x, z: L.SHRINE.z + 0.4 }), "walk through torii").toBe(true);
  });

  it("draws the town zoo as a miniature of the playable zoo, west to the Toy Store, clear of its neighbours", () => {
    const at = (p: { x: number; z: number }) => zooToTown(p);
    const el = at({ x: -8, z: -2 }), mk = at(MONKEY.island), pd = at({ x: 8.5, z: -5.5 }), pg = at(PENGUIN.pool), ft = at(FOUNTAIN);
    // Left to right: elephants, monkey island, panda garden; penguins at the front right; fountain in the middle.
    expect(el.x).toBeLessThan(mk.x);
    expect(mk.x).toBeLessThan(pd.x);
    expect(pg.x).toBeGreaterThan(ft.x);
    expect(pg.z).toBeGreaterThan(pd.z); // nearer the fence (front)
    expect(mk.z).toBeLessThan(ft.z); // further back
    // Extends west to about the Toy Store and ends before the lane.
    expect(ZOO_TOWN_RECT.minX).toBeLessThanOrEqual(-22);
    expect(ZOO_TOWN_RECT.maxX).toBeLessThan(L.LANE.minX);
    // Its front edge is the gate's line, clear of the toy meadow, the kite plane and the forecourt.
    expect(ZOO_TOWN_RECT.maxZ).toBeCloseTo(L.PLACES.zoo.at.z);
    expect(ZOO_TOWN_RECT.maxZ).toBeLessThan(L.TOY_MEADOW.minZ);
    expect(ZOO_TOWN_RECT.maxZ).toBeLessThan(L.KITE.plane.z);
    expect(ZOO_TOWN_RECT.maxZ).toBeLessThan(L.ZOO_FORECOURT.minZ);
    // No background tree grows inside it, and the town gate is at the right end of the fence.
    for (const [x, z] of L.BACK_TREES) expect(x < ZOO_TOWN_RECT.minX || x > ZOO_TOWN_RECT.maxX || z > ZOO_TOWN_RECT.maxZ, `tree ${x},${z}`).toBe(true);
    expect(L.PLACES.zoo.at.x).toBeGreaterThan((ZOO_TOWN_RECT.minX + ZOO_TOWN_RECT.maxX) / 2 + 5);
    // The playable zoo's gate is the same gate: in the front fence, at the same place along it.
    const gate = at({ x: DOOR.x, z: FRONT_FENCE_Z });
    expect(Math.abs(gate.x - L.PLACES.zoo.at.x)).toBeLessThan(0.1);
    expect(gate.z).toBeCloseTo(L.PLACES.zoo.at.z);
    expect(ZOO_TOWN_GATE.minX).toBeCloseTo(at({ x: GATE_GAP.minX, z: FRONT_FENCE_Z }).x);
    expect(ZOO_TOWN_GATE.maxX).toBeCloseTo(at({ x: GATE_GAP.maxX, z: FRONT_FENCE_Z }).x);
    expect(ZOO_TOWN_GATE.maxX - ZOO_TOWN_GATE.minX).toBeCloseTo(3.56, 2);
    expect(ZOO_TOWN_GATE.postX[1] + ZOO_TOWN_GATE.postWidth / 2).toBeLessThan(ZOO_TOWN_RECT.maxX);
    expect(DOOR.outsideZ).toBeGreaterThan(FRONT_FENCE_Z);
    expect(GATE_GAP.minX + GATE_GAP.maxX).toBeCloseTo(DOOR.x * 2);
  });

  it("parks all bicycles clear of walls, doors and the shop pavement route", () => {
    const parked = L.BIKES.map(([x, z, r]) => L.bikeFootprint(x, z, r));
    const { rects } = L.obstacles();
    for (let i = 0; i < parked.length; i++) {
      const bike = parked[i];
      const [x, z, heading] = L.BIKES[i];
      expect(rects, `bike ${i} collider`).toContainEqual(bike);
      expect((bike.minX + bike.maxX) / 2).toBeCloseTo(x);
      expect((bike.minZ + bike.maxZ) / 2).toBeCloseTo(z);
      // Rendered local extents are .4 x 1.46 m; heading rotates the complete bike.
      expect(bike.maxX - bike.minX).toBeCloseTo(Math.abs(Math.cos(heading)) * 0.4 + Math.abs(Math.sin(heading)) * 1.46);
      expect(bike.maxZ - bike.minZ).toBeCloseTo(Math.abs(Math.cos(heading)) * 1.46 + Math.abs(Math.sin(heading)) * 0.4);
      for (const b of [...buildings(), ...doorCorridors()]) expect(overlaps(bike, b.rect), `bike ${i} / ${b.name}`).toBe(false);
      expect(overlaps(bike, L.SHOP_PAVEMENT_ROUTE), `bike ${i} pedestrian route`).toBe(false);
      for (let j = i + 1; j < parked.length; j++) expect(overlaps(bike, parked[j]), `bikes ${i}/${j}`).toBe(false);
    }
    expectRouteClear(L.SHOP_PAVEMENT_ROUTE, "shop pavement");
  });

  it("keeps the pavement in front of the bakery clear of utility poles", () => {
    const west = L.BAKERY.x - L.BAKERY.w / 2 - 1;
    const east = L.BAKERY.x + L.BAKERY.w / 2 + 1;
    expect(L.POLES.filter((x) => x > west && x < east)).toEqual([]);
    // Their collision went with them: the whole frontage is walkable along the pole line.
    for (let x = west; x <= east; x += 0.1) expect(nav.collides(x, L.POLE_Z, nav.agentRadius * 0.9), x.toFixed(1)).toBe(false);
    // The poles that stay are still solid.
    for (const x of L.POLES) expect(nav.collides(x, L.POLE_Z, nav.agentRadius), `pole ${x}`).toBe(true);
  });

  it("benches face their target paths and leave an approachable spot in front", () => {
    expect(L.BENCH_TARGETS).toHaveLength(L.BENCHES.length);
    for (const [i, [x, z, r]] of L.BENCHES.entries()) {
      const facing = L.benchFacing(r);
      expect(Math.hypot(facing.x, facing.z)).toBeCloseTo(1);
      const target = L.BENCH_TARGETS[i];
      const dx = target.x - x, dz = target.z - z;
      expect((facing.x * dx + facing.z * dz) / Math.hypot(dx, dz), `bench ${i} facing`).toBeGreaterThan(0.95);
      const footprint = box(x, z, Math.abs(Math.cos(r)) * 1.6 + Math.abs(Math.sin(r)) * 0.5, Math.abs(Math.cos(r)) * 0.5 + Math.abs(Math.sin(r)) * 1.6);
      for (const route of [L.PARK_PATH, L.SHOP_PAVEMENT_ROUTE, L.SOUTH_PAVEMENT_ROUTE, L.LANE]) expect(overlaps(footprint, route), `bench ${i} route`).toBe(false);
      for (const [bx, bz, w, d] of L.BEDS) expect(overlaps(footprint, box(bx, bz, w, d)), `bench ${i} bed`).toBe(false);
      for (const [tx, tz, size] of L.TREES) expect(discClearance(tx, tz, 0.25 * size, footprint), `bench ${i} trunk`).toBeGreaterThanOrEqual(0);
      const front = { x: x + facing.x * 0.8, z: z + facing.z * 0.8 };
      expect(nav.collides(front.x, front.z, nav.agentRadius), `bench ${i} front`).toBe(false);
      expect(reaches(L.SPAWN, front), `bench ${i} approach`).toBe(true);
    }
  });

  it("provides a bus waiting recess, a separate sign collider and a clear pavement", () => {
    const bench = box(L.BUS_STOP.x, L.BUS_STOP.z, 1.6, 0.5);
    expect(L.BUS_RECESS.minZ).toBeGreaterThanOrEqual(L.PAVEMENT.south.maxZ);
    expect(bench.minX).toBeGreaterThanOrEqual(L.BUS_RECESS.minX);
    expect(bench.maxX).toBeLessThanOrEqual(L.BUS_RECESS.maxX);
    expect(bench.minZ).toBeGreaterThanOrEqual(L.BUS_RECESS.minZ);
    expect(bench.maxZ).toBeLessThanOrEqual(L.BUS_RECESS.maxZ);
    expect(L.BOUNDS.maxZ).toBeGreaterThanOrEqual(L.BUS_RECESS.maxZ);
    expect(L.obstacles().rects).toContainEqual(bench);
    expect(L.BUS_SIGN_RADIUS).toBeCloseTo(0.12);
    expect(L.obstacles().ovals).toContainEqual({ ...L.BUS_SIGN, rx: L.BUS_SIGN_RADIUS, rz: L.BUS_SIGN_RADIUS });
    expect(nav.collides(L.BUS_SIGN.x, L.BUS_SIGN.z, 0.01)).toBe(true);
    const before = { x: L.BUS_SIGN.x, z: L.BUS_SIGN.z - 0.55 };
    const after = { x: L.BUS_SIGN.x, z: L.BUS_SIGN.z + 0.5 };
    expect(nav.clearLine(before.x, before.z, after.x, after.z)).toBe(false);
    let previous = before;
    for (const [x, z] of nav.route(before.x, before.z, after.x, after.z)) {
      expect(nav.clearLine(previous.x, previous.z, x, z), "route around sign").toBe(true);
      previous = { x, z };
    }
    expect(previous.x).toBeCloseTo(after.x);
    expect(previous.z).toBeCloseTo(after.z);
    expect(overlaps(bench, L.SOUTH_PAVEMENT_ROUTE)).toBe(false);
    expect(discClearance(L.BUS_SIGN.x, L.BUS_SIGN.z, L.BUS_SIGN_RADIUS, L.SOUTH_PAVEMENT_ROUTE)).toBeGreaterThanOrEqual(0);
    expectRouteClear(L.SOUTH_PAVEMENT_ROUTE, "bus stop pavement");
    expect(reaches(L.SPAWN, { x: L.BUS_STOP.x, z: bench.minZ - 0.4 }), "bus bench approach").toBe(true);
    // Extending the bounds must not open the entire strip behind the pavement.
    for (const x of [L.BOUNDS.minX + 0.5, L.BOUNDS.maxX - 0.5]) expect(nav.collides(x, L.BUS_RECESS.maxZ - 0.2, 0.1)).toBe(true);
  });

  it("large scenery has separate footprints clear of buildings and other scenery", () => {
    const scenery = L.sceneryFootprints();
    expect(scenery).toHaveLength(6 + L.VENDING.length + L.BEDS.length);
    for (let i = 0; i < scenery.length; i++) {
      const a = scenery[i];
      expect(L.obstacles().rects, `${a.name} collider`).toContainEqual(a.rect);
      for (const b of buildings()) expect(overlaps(a.rect, b.rect), `${a.name} / ${b.name}`).toBe(false);
      for (let j = i + 1; j < scenery.length; j++) expect(overlaps(a.rect, scenery[j].rect), `${a.name} / ${scenery[j].name}`).toBe(false);
    }
  });
});

describe("postgame Pet Shop town layout", () => {
  const p = L.PET_SHOP;
  const footprint = box(p.at.x, p.at.z, p.w, p.d);
  const roof = box(p.at.x, p.at.z, p.w + 2 * p.roof.overhang, p.d + 2 * p.roof.overhang);
  const open = L.townNav(true);

  it("uses the reserved place and covers both replaced buildings beneath its roof", () => {
    expect(L.PLACES.pets).toBe(p);
    const [x, z, w, d] = L.SPOT_GEOMETRY.catHouse;
    const replaced = [box(L.BAKERY.x, L.BAKERY.z, L.BAKERY.w, L.BAKERY.d), box(x, z, w, d)];
    for (const old of replaced) {
      expect(roof.minX).toBeLessThanOrEqual(old.minX);
      expect(roof.maxX).toBeGreaterThanOrEqual(old.maxX);
      expect(roof.minZ).toBeLessThanOrEqual(old.minZ);
      expect(roof.maxZ).toBeGreaterThanOrEqual(old.maxZ);
    }
  });

  it("clears its neighbours, utility poles and the street pavement", () => {
    for (const id of ["store", "toys"] as const) {
      const b = L.PLACES[id];
      expect(overlaps(roof, box(b.at.x, b.at.z, b.w, b.d)), id).toBe(false);
    }
    expect(roof.maxZ).toBeLessThan(L.PAVEMENT.north.minZ);
    expect(overlaps(footprint, L.SHOP_PAVEMENT_ROUTE)).toBe(false);
    for (const x of L.POLES) expect(discClearance(x, L.POLE_Z, 0.14, roof)).toBeGreaterThan(0);
    expect(p.door.x).toBe(p.at.x);
    expect(p.door.z).toBeGreaterThanOrEqual(L.PAVEMENT.north.minZ);
    expect(p.door.z).toBeLessThan(L.PAVEMENT.north.maxZ);
    expect(p.door.z - footprint.maxZ).toBeLessThan(1);
  });

  it("stands from the start, leaving the frontage and all street stations reachable", () => {
    const [hx, hz] = L.SPOT_GEOMETRY.catHouse;
    // 2026-12-15: one footprint from the start (the shop is built before it opens); no house, no bakery.
    expect(open.collides(L.BAKERY.x, L.BAKERY.z, 0.1)).toBe(true);
    expect(open.collides(hx, hz, 0.1)).toBe(true);
    expect(open.collides(-16.8, p.at.z, 0.05)).toBe(true);
    expect(L.obstacles(true).rects).not.toContainEqual({ minX: L.BAKERY.x - L.BAKERY.w / 2 - 0.1, maxX: L.BAKERY.x + L.BAKERY.w / 2 + 0.1,
      minZ: L.BAKERY.z - L.BAKERY.d / 2 - 0.1, maxZ: L.BAKERY.z + L.BAKERY.d / 2 + 0.1 });
    expect(L.obstacles(true).rects).toContainEqual({
      minX: footprint.minX - 0.1, maxX: footprint.maxX + 0.1,
      minZ: footprint.minZ - 0.1, maxZ: footprint.maxZ + 0.1
    });
    for (let x = footprint.minX; x <= footprint.maxX; x += 0.2) {
      expect(open.collides(x, p.door.z, open.agentRadius), `frontage ${x}`).toBe(false);
    }
    const destinations = [p.door, ...Object.values(L.OWNER_STATIONS), ...Object.values(L.STROLL).flat()];
    for (const target of destinations) {
      expect(open.collides(target.x, target.z, open.agentRadius), `${target.x},${target.z}`).toBe(false);
      const route = open.route(L.SPAWN.x, L.SPAWN.z, target.x, target.z);
      const end = route.at(-1);
      expect(end, `${target.x},${target.z} approach`).toBeDefined();
      expect(Math.hypot(end![0] - target.x, end![1] - target.z)).toBeLessThan(0.15);
    }
    expect(L.townNav(false).collides(L.BIKES[0][0], L.BIKES[0][1], 0.01)).toBe(false);
  });
});

describe("gym cutaways in the schoolyard", () => {
  const places: [string, L.P2][] = [
    ["soccer ken", L.CUTAWAY.soccer.ken], ["soccer player", L.CUTAWAY.soccer.player],
    ["pitcher", L.CUTAWAY.baseball.pitcher], ["batter", L.CUTAWAY.baseball.batter], ["plate", L.CUTAWAY.baseball.plate],
    ["window onlooker", L.WINDOW_ONLOOKER]
  ];
  it.each(places)("%s stands on free schoolyard ground", (_name, p) => {
    expect(p.x).toBeGreaterThan(L.SCHOOLYARD.minX + 0.5);
    expect(p.x).toBeLessThan(L.SCHOOLYARD.maxX - 0.5);
    expect(p.z).toBeGreaterThan(L.SCHOOLYARD.minZ + 0.5);
    expect(p.z).toBeLessThan(L.SCHOOLYARD.maxZ - 0.5);
    expect(nav.collides(p.x, p.z, 0.3)).toBe(false);
  });

  it("reports the raised schoolyard and goal mat so a soccer ball rests on them", () => {
    const { ken, player } = L.CUTAWAY.soccer;
    expect(L.groundTopAt(ken.x + 0.4, ken.z + 0.25)).toBe(L.GROUND_TOP.path);
    expect(L.groundTopAt(player.x + 0.35, player.z - 0.1)).toBe(L.GROUND_TOP.path);
    expect(L.groundTopAt(L.GOAL.x, L.GOAL.z)).toBe(L.GROUND_TOP.goalMat);
    expect(L.groundTopAt(0, -40)).toBe(L.GROUND_TOP.grass);
  });

  it("keeps the window onlooker away from the entrance and off the running track", () => {
    const { x, z } = L.WINDOW_ONLOOKER;
    const { at, d, door } = L.PLACES.school;
    expect(z - (at.z + d / 2)).toBeGreaterThan(0.8);
    expect(Math.abs(x - (at.x + L.SCHOOL_WINDOW.x))).toBeLessThan(1);
    expect(Math.abs(x - door.x)).toBeGreaterThan(2);
    const { x: trackX, z: trackZ, rx, rz } = L.TRACK;
    expect(Math.hypot((x - trackX) / (rx + 0.9), (z - trackZ) / (rz + 0.9))).toBeGreaterThan(1);
  });

  it("the soccer player kicks towards the goal mouth from in front of it", () => {
    const { player } = L.CUTAWAY.soccer;
    expect(player.x).toBeLessThan(L.GOAL.x - 1.0);
    expect(Math.abs(player.z - L.GOAL.z)).toBeLessThan(0.9);
  });

  it("the batter faces the school with the pitcher between them", () => {
    const { pitcher, batter } = L.CUTAWAY.baseball;
    const schoolFront = L.PLACES.school.at.z + L.PLACES.school.d / 2;
    expect(pitcher.z).toBeLessThan(batter.z);
    expect(pitcher.z).toBeGreaterThan(schoolFront + 1.5);
    expect(Math.abs(batter.x - 8.6)).toBeLessThan(0.6);
  });
});
