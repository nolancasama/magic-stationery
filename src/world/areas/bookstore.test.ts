import { Raycaster, Vector3, type Mesh } from "three";
import { describe, expect, it } from "vitest";
import { BookstoreArea } from "./bookstore.ts";

/** Surfaces sharing a plane flicker: a ray into the furniture then meets two faces at one distance, in two colours. */
describe("bookstore shelves", () => {
  const room = new BookstoreArea();
  room.scene.updateMatrixWorld(true);
  const colourAt = (mesh: Mesh, face: { a: number }) => {
    const c = mesh.geometry.getAttribute("color");
    return [c.getX(face.a), c.getY(face.a), c.getZ(face.a)].map((v) => v.toFixed(3)).join();
  };
  const clash = (from: Vector3, dir: Vector3) => {
    const hits = new Raycaster(from, dir, 0, 12).intersectObjects(room.solids, false);
    const first = hits[0];
    if (!first) return null;
    const same = hits.filter((h) => h.distance - first.distance < 0.0015);
    return new Set(same.map((h) => colourAt(h.object as Mesh, h.face!))).size > 1 ? first.point.toArray().map((n) => n.toFixed(3)).join() : null;
  };

  it("has no two different surfaces in one plane on the fronts, sides and tops", () => {
    const clashes: string[] = [];
    const check = (from: Vector3, dir: Vector3) => { const c = clash(from, dir); if (c) clashes.push(c); };
    for (let x = -4.213; x < 4.25; x += 0.0531) for (let y = 0.031; y < 2.65; y += 0.0437) check(new Vector3(x, y, -2.2), new Vector3(0, 0, -1));
    // The gaps between the shelves, looking left and right; then straight down.
    for (const x of [-4.3, -2.3, 0.02, 2.55]) for (const s of [-1, 1]) {
      for (let y = 0.031; y < 2.6; y += 0.0337) for (let z = -2.927; z < -2.4; z += 0.0313) check(new Vector3(x, y, z), new Vector3(s, 0, 0));
    }
    for (let x = -4.213; x < 4.25; x += 0.0531) for (let z = -2.921; z < -2.4; z += 0.0313) check(new Vector3(x, 3.2, z), new Vector3(0, -1, 0));
    expect(clashes).toEqual([]);
  });

  it("leaves the finished book's place free", () => {
    const { x, y, z } = room.finishedBookSlot.position;
    for (const dx of [-0.3, 0, 0.3]) for (const dy of [0.06, 0.2, 0.35]) {
      const hit = new Raycaster(new Vector3(x + dx, y + dy, z + 2), new Vector3(0, 0, -1), 0, 1.95).intersectObjects(room.solids, false)[0];
      expect(hit, `${dx},${dy}`).toBeUndefined();
    }
  });
});
