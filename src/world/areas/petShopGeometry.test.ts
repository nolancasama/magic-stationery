import { Euler, Matrix4, Mesh, Vector3 } from "three";
import { expect, it, vi } from "vitest";
import { PET_IDS } from "../../game/pets.ts";
import { Parts, type PartBox } from "../parts.ts";
import { buildPetShopDisplays, buildPetShopWindowFrames } from "../petShopDisplays.ts";
import { PetShopArea, petShopDisplayPlacement, petShopLayout } from "./petShop.ts";

type Box = { min: number[]; max: number[]; radius: number; label: string };

/** Keep actual flat faces of rounded boxes; sloping/rotated faces are not AABB faces. */
function axisBox(box: PartBox, world: Matrix4, label: string): Box | undefined {
  const rotation = box.at?.r ?? [0, 0, 0];
  if (rotation.some((angle) => Math.abs(angle / (Math.PI / 2) - Math.round(angle / (Math.PI / 2))) > 1e-6)) return;
  const transform = world.clone();
  // The primitive pose is applied before the leaf's hinge transform.
  const local = new Matrix4();
  local.makeRotationFromEuler(new Euler(...rotation));
  local.setPosition(...(box.at?.p ?? [0, 0, 0]));
  transform.multiply(local);
  const e = transform.elements;
  if ([e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]].some((n) => Math.abs(n) > 1e-6 && Math.abs(Math.abs(n) - 1) > 1e-6)) return;
  const points = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => new Vector3(x * box.size[0] / 2, y * box.size[1] / 2, z * box.size[2] / 2).applyMatrix4(transform).toArray())));
  return { min: [0, 1, 2].map((i) => Math.min(...points.map((p) => p[i]))), max: [0, 1, 2].map((i) => Math.max(...points.map((p) => p[i]))), radius: box.radius, label };
}

function conflicts(boxes: Box[], tolerance: number): string[] {
  const problems: string[] = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    for (const axis of [0, 1, 2]) for (const sa of ["min", "max"] as const) for (const sb of ["min", "max"] as const) {
      const distance = Math.abs(a[sa][axis] - b[sb][axis]);
      if (distance > tolerance + 1e-8) continue;
      const transverse = [0, 1, 2].filter((k) => k !== axis);
      const overlaps = transverse.map((k) => [Math.max(a.min[k] + a.radius, b.min[k] + b.radius), Math.min(a.max[k] - a.radius, b.max[k] - b.radius)]);
      if (overlaps.some(([lo, hi]) => hi <= lo) || overlaps.reduce((area, [lo, hi]) => area * (hi - lo), 1) <= 1e-6) continue;
      // A face buried inside the other solid is invisible; same-facing exterior faces are visible.
      const visible = (face: number, sign: string, other: Box) => {
        const outward = face + (sign === "max" ? 1e-7 : -1e-7);
        return outward <= other.min[axis] || outward >= other.max[axis];
      };
      if (!visible(a[sa][axis], sa, b) && !visible(b[sb][axis], sb, a)) continue;
      problems.push(`${a.label}/${b.label} axis=${axis} ${sa}/${sb} gap=${distance.toFixed(5)}`);
    }
  }
  return problems;
}

it("has no exposed overlapping near-coplanar enclosure box faces, closed or open", () => {
  const records = new Map<Parts, PartBox[]>(), meshes = new Map<Mesh, Parts>();
  Parts.recordBox = (parts, box) => { const list = records.get(parts) ?? []; list.push(box); records.set(parts, list); };
  const original = Parts.prototype.mesh;
  const spy = vi.spyOn(Parts.prototype, "mesh").mockImplementation(function (this: Parts, material) {
    const mesh = original.call(this, material); meshes.set(mesh, this); return mesh;
  });
  let room: PetShopArea;
  try { room = new PetShopArea(); } finally { Parts.recordBox = undefined; spy.mockRestore(); }
  const staticMesh = room.solids.at(-1) as Mesh;
  const staticBoxes = records.get(meshes.get(staticMesh)!)!.filter((b) => (b.at?.p?.[2] ?? 0) < -1);
  for (const open of [0, 1]) {
    for (const id of PET_IDS) room.setEnclosureDoor(id, open);
    room.scene.updateMatrixWorld(true);
    const boxes = staticBoxes.map((b, i) => axisBox(b, staticMesh.matrixWorld, `static${i}`)).filter((b): b is Box => !!b);
    for (const id of PET_IDS) {
      const hinge = petShopLayout.plots[id].hinge;
      const leaf = room.scene.children.find((o) => o.position.x === hinge.x && o.position.z === hinge.z && o.children[0] instanceof Mesh)!;
      const mesh = leaf.children[0] as Mesh;
      boxes.push(...records.get(meshes.get(mesh)!)!.map((b, i) => axisBox(b, mesh.matrixWorld, `${id}${i}`)).filter((b): b is Box => !!b));
    }
    // 3 mm is ~50x the depth resolution at the room's viewing distance (near 0.1, far 200, ~10 m away: ~0.06 mm),
    // so separated layers beyond it cannot flicker; the old geometry failed this with 110 pairs.
    expect(conflicts(boxes, 0.003), `gate pose ${open}`).toEqual([]);
  }
});

it("has no overlapping coplanar display frame or shelf faces on the east wall", () => {
  const records: PartBox[] = [];
  Parts.recordBox = (_parts, box) => records.push(box);
  try {
    const parts = new Parts();
    buildPetShopWindowFrames(parts, petShopDisplayPlacement, true);
    buildPetShopDisplays(parts, petShopDisplayPlacement);
    const boxes = records.map((b, i) => axisBox(b, new Matrix4(), `display${i}`)).filter((b): b is Box => !!b);
    expect(conflicts(boxes, 0.003)).toEqual([]);
  } finally { Parts.recordBox = undefined; }
});
