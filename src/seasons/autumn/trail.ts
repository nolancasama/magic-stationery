/**
 * The mountain trail from the lake's north shore (2026-12-28): the only way into Waterfall Valley. In the town it is
 * a worn path that leaves the shore, climbs between two wooded hills and disappears among the trees; walking to
 * its end opens the valley (a separate scene). A small creek runs beside it, dry until the child's waterfall
 * flows, then carrying the valley's water down into the lake. Trees along it follow the season.
 */
import * as THREE from "three";
import type { Season } from "../calendar.ts";
import { seasonPalette } from "../gen/season.ts";
import type { Rect } from "../../world/nav.ts";
import { Parts } from "../../world/parts.ts";
import type { SceneAssets } from "../scenery.ts";
import type { Path } from "../spring/land.ts";
import type { LakeMask } from "../summer/lake.ts";

/** The trail centre line, shore to the woods (town coordinates). */
export const TRAIL_POINTS: readonly (readonly [number, number])[] = [
  [32, -23.6], [32.3, -26.4], [31.7, -29.4], [32.4, -32.4], [33.5, -36], [33.1, -40.5], [32, -45]
];
export const TRAIL_PATHS: readonly Path[] = [
  { points: TRAIL_POINTS, width: 1.8 },
  // The north shore walk, so the trail is easy to find from either side of the lake.
  { points: [[19.5, -25.2], [25, -25.6], [32, -25.2], [38.5, -25.5], [45.5, -24.8]], width: 1.3, strength: 0.7 }
];
/** Walkable additions north of the old land edge (z -24): the shore strip and the trail corridor. */
export const NORTH_SHORE: Rect = { minX: 18.6, maxX: 46, minZ: -27, maxZ: -24 };
export const TRAIL_CORRIDOR: Rect = { minX: 30.3, maxX: 34.1, minZ: -34, maxZ: -26.8 };
/** Walking north past this line (inside the corridor) opens the valley. */
export const TRAIL_TRIGGER_Z = -32.6;
/** Where a visitor coming back from the valley appears, facing the lake. */
export const TRAIL_RETURN = { x: 32.2, z: -30.6, heading: 0 } as const;
export const TRAIL_SIGN = { x: 30.4, z: -26.1 } as const;
/** The creek: down from the woods beside the trail (east side) toward the lake. */
const CREEK: readonly (readonly [number, number])[] = [[35.6, -46], [35.2, -40], [35.4, -35], [34.9, -30], [35.1, -26.5], [35, -23.8]];

/** Blocks for the land north of z -24 except the shore strip and the corridor (the new BOUNDS reach z -34). */
export function northEdgeBlocks(minX: number, maxX: number, minZ: number): Rect[] {
  const top = -24;
  return [
    { minX, maxX: NORTH_SHORE.minX, minZ, maxZ: top },
    { minX: NORTH_SHORE.maxX, maxX, minZ, maxZ: top },
    { minX: NORTH_SHORE.minX, maxX: TRAIL_CORRIDOR.minX, minZ, maxZ: NORTH_SHORE.minZ },
    { minX: TRAIL_CORRIDOR.maxX, maxX: NORTH_SHORE.maxX, minZ, maxZ: NORTH_SHORE.minZ }
  ];
}

/** 0 on the trail's floor, 1 away from it: the north hills part around the trail instead of burying it. */
export function trailClearing(x: number, z: number) {
  if (z > -22 || z < -60) return 1;
  let best = Infinity;
  for (let i = 1; i < TRAIL_POINTS.length; i++) {
    const [ax, az] = TRAIL_POINTS[i - 1], [bx, bz] = TRAIL_POINTS[i];
    const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  const s = Math.max(0, Math.min(1, (best - 2.2) / 6));
  return s * s * (3 - 2 * s);
}

const TREE_COLOURS: Record<Season, readonly string[]> = {
  spring: ["#7fae55", "#9cc263", "#6b9a4f"], summer: ["#4c8448", "#629e4c", "#3f7550"],
  autumn: ["#c2412d", "#dd6f2b", "#e8a136", "#b8322f", "#f0c447"], winter: []
};

export class TownTrail {
  readonly root = new THREE.Group();
  private readonly crowns: THREE.InstancedMesh;
  private readonly cedars: THREE.InstancedMesh;
  private readonly water: THREE.Mesh;
  private readonly time = { value: 0 };
  private flowing = false;

  constructor(private readonly assets: SceneAssets, height: (x: number, z: number) => number,
    shapes: { trunk: THREE.BufferGeometry; crown: THREE.BufferGeometry; cedar: THREE.BufferGeometry; sign: THREE.Texture }) {
    this.root.name = "seasons-valley-trail";
    const rand = seeded(23);
    const maples: { x: number; z: number; s: number }[] = [], cedarSpots: { x: number; z: number; s: number }[] = [];
    // Two lines of trees frame the trail's mouth; the woods thicken up the hills behind.
    for (let z = -27; z > -62; z -= 1.9) for (let side = -1; side <= 1; side += 2) {
      for (let k = 0; k < 3; k++) {
        const along = trailX(z);
        const off = 2.9 + k * 2.4 + rand() * 1.6 + Math.max(0, -z - 34) * 0.12;
        const x = along + side * off, zz = z + (rand() - 0.5) * 1.4;
        if (zz > -27.5 && k > 0) continue;
        if (rand() < 0.12) continue;
        const s = 0.8 + rand() * 0.45 + Math.max(0, -zz - 30) * 0.01;
        if (rand() < 0.3 + Math.max(0, -zz - 36) * 0.02) cedarSpots.push({ x, z: zz, s });
        else maples.push({ x, z: zz, s });
      }
    }
    const wood = assets.own(new THREE.MeshLambertMaterial({ color: "#5e4334" }));
    const trunks = assets.own(new THREE.InstancedMesh(shapes.trunk, wood, maples.length + cedarSpots.length));
    this.crowns = assets.own(new THREE.InstancedMesh(shapes.crown, assets.own(new THREE.MeshLambertMaterial({ vertexColors: true })), maples.length));
    this.cedars = assets.own(new THREE.InstancedMesh(shapes.cedar, assets.own(new THREE.MeshLambertMaterial({ vertexColors: true })), cedarSpots.length));
    const dummy = new THREE.Object3D(), colour = new THREE.Color();
    [...maples, ...cedarSpots].forEach((t, i) => {
      dummy.position.set(t.x, height(t.x, t.z) - 0.1, t.z);
      dummy.rotation.y = rand() * Math.PI * 2;
      dummy.scale.setScalar(t.s);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      if (i < maples.length) this.crowns.setMatrixAt(i, dummy.matrix);
      else {
        dummy.scale.set(t.s, t.s * 1.2, t.s);
        dummy.updateMatrix();
        this.cedars.setMatrixAt(i - maples.length, dummy.matrix);
        this.cedars.setColorAt(i - maples.length, colour.set("#3f5d45").offsetHSL(0, 0, (rand() - 0.5) * 0.08));
      }
    });
    for (const m of [trunks, this.crowns, this.cedars]) { m.computeBoundingSphere(); this.root.add(m); }
    trunks.name = "trail-trunks"; this.crowns.name = "trail-maples"; this.cedars.name = "trail-cedars";

    // Signpost at the shore.
    const p = new Parts();
    p.box(0.12, 1.7, 0.12, "#6e4a34", { p: [TRAIL_SIGN.x, 0.85, TRAIL_SIGN.z] });
    p.box(0.5, 0.12, 0.08, "#7c5a3c", { p: [TRAIL_SIGN.x + 0.28, 1.72, TRAIL_SIGN.z], r: [0, 0, 0.5] });
    // Dry creek bed: pebbles in a shallow line (always), the water ribbon on top once the falls run.
    const bed = ribbon(CREEK, 0.95, (x, z) => height(x, z) + 0.02);
    const bedMesh = new THREE.Mesh(assets.own(bed), assets.own(new THREE.MeshLambertMaterial({ color: "#8f8a7f" })));
    bedMesh.name = "trail-creek-bed";
    this.root.add(bedMesh);
    const props = p.mesh(assets.own(new THREE.MeshLambertMaterial({ vertexColors: true })));
    assets.own(props.geometry);
    this.root.add(props);
    const board = new THREE.Mesh(assets.own(new THREE.PlaneGeometry(1.25, 0.6)), assets.own(new THREE.MeshLambertMaterial({ map: shapes.sign })));
    board.position.set(TRAIL_SIGN.x, 1.42, TRAIL_SIGN.z + 0.08);
    board.name = "trail-sign";
    this.root.add(board);
    this.water = new THREE.Mesh(assets.own(ribbon(CREEK, 0.7, (x, z) => height(x, z) + 0.06)), this.creekMaterial());
    this.water.name = "trail-creek";
    this.water.visible = false;
    this.water.renderOrder = 2;
    this.root.add(this.water);
  }

  private creekMaterial() {
    const time = this.time;
    const material = new THREE.MeshLambertMaterial({ color: "#4489a8", transparent: true, opacity: 0.85, depthWrite: false });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = time;
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute float along; varying float vAlong;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAlong = along;");
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uTime; varying float vAlong;")
        .replace("#include <color_fragment>", `#include <color_fragment>
          float r = sin(vAlong * 5.0 - uTime * 6.0) * 0.5 + 0.5;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.94, 0.97), smoothstep(0.8, 1.0, r) * 0.45);`);
    };
    return this.assets.own(material);
  }

  setSeason(season: Season) {
    const colours = TREE_COLOURS[season], rand = seeded(5), colour = new THREE.Color();
    this.crowns.visible = colours.length > 0;
    for (let i = 0; i < this.crowns.count; i++) {
      colour.set(colours[Math.floor(rand() * Math.max(1, colours.length))] ?? seasonPalette(season).evergreen);
      this.crowns.setColorAt(i, colour.offsetHSL(0, 0, (rand() - 0.5) * 0.05));
    }
    if (this.crowns.instanceColor) this.crowns.instanceColor.needsUpdate = true;
  }

  /** The creek carries the valley's water once the child's waterfall flows (any season but winter's freeze). */
  setCreek(flowing: boolean, lake: LakeMask | null) {
    this.flowing = flowing;
    this.water.visible = flowing;
    void lake;
  }

  get creekFlowing() { return this.flowing; }

  update(dt: number) { this.time.value += dt; }
}

function trailX(z: number) {
  for (let i = 1; i < TRAIL_POINTS.length; i++) {
    const [ax, az] = TRAIL_POINTS[i - 1], [bx, bz] = TRAIL_POINTS[i];
    if (z <= az && z >= bz) return ax + (bx - ax) * (az - z) / (az - bz);
  }
  return TRAIL_POINTS[TRAIL_POINTS.length - 1][0];
}

function ribbon(points: readonly (readonly [number, number])[], width: number, y: (x: number, z: number) => number) {
  const dense: [number, number][] = [];
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1], [bx, bz] = points[i];
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5);
    for (let k = 0; k < n; k++) dense.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
  }
  dense.push([points[points.length - 1][0], points[points.length - 1][1]]);
  const positions: number[] = [], along: number[] = [], index: number[] = [];
  let s = 0;
  dense.forEach(([x, z], i) => {
    const [nx0, nz0] = dense[Math.min(dense.length - 1, i + 1)], [px, pz] = dense[Math.max(0, i - 1)];
    const tx = nx0 - px, tz = nz0 - pz, len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len, nz = tx / len;
    if (i) s += Math.hypot(x - dense[i - 1][0], z - dense[i - 1][1]);
    const w = width * (0.85 + 0.15 * Math.sin(i * 0.9));
    for (const side of [-1, 1]) {
      const vx = x + nx * w / 2 * side, vz = z + nz * w / 2 * side;
      positions.push(vx, y(vx, vz), vz);
      along.push(s);
    }
    if (i) { const a = (i - 1) * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("along", new THREE.Float32BufferAttribute(along, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
