import * as THREE from "three";
import { Parts, type V3 } from "../../../world/parts.ts";
import { seasonPalette } from "../../gen/season.ts";
import { applySnowCover } from "../../gen/snowCover.ts";
import type { SceneAssets } from "../../scenery.ts";
import type { Course } from "./simulation.ts";

const winter = seasonPalette("winter");
const snow = "#e6edf4";
const orange = "#f36b28";
const steel = "#49647c";

function bank(course: Course, lift: boolean, offset: number, z: number) {
  // Leave the lift corridor level with the piste, including under its towers.
  const margin = lift && offset < 0 && z < 96 ? 9 : 2;
  const rise = Math.max(0, Math.abs(offset) - course.halfWidth - margin);
  return rise * (0.14 + 0.08 * Math.sin(z * 0.09 + offset));
}

/** The snow and the two fence strips share the same one-metre samples as the physics. */
function ribbons(scene: THREE.Scene, assets: SceneAssets, course: Course, lift: boolean) {
  const positions: number[] = [], colours: number[] = [], indices: number[] = [];
  const colour = new THREE.Color();
  function vertex(x: number, y: number, z: number, tint: string) {
    positions.push(x, y, z);
    colour.set(tint).toArray(colours, colours.length);
  }
  function join(columns: number) {
    const row = positions.length / 3 - columns;
    for (let i = row; i < row + columns - 1; i++) {
      indices.push(i - columns, i, i + 1, i - columns, i + 1, i + 1 - columns);
    }
  }

  const w = course.halfWidth;
  const columns = [-64, -34, -16, -w - 2, -w, -w * 0.65, 0, w * 0.65, w, w + 2, 16, 34, 64];
  for (let z = -24; z <= course.length + 42; z++) {
    const y = course.height(z), x = course.center(z);
    for (const offset of columns) {
      const side = Math.abs(offset);
      const tint = side > 30 ? winter.hills.near : side > w ? "#c3d5e6" : side === w ? "#cfdfed" : snow;
      vertex(x + offset, y + bank(course, lift, offset, z), z, tint);
    }
    if (z > -24) join(columns.length);
  }
  for (const side of [-1, 1]) {
    for (let z = -4; z <= course.length + 6; z++) {
      const x = course.center(z) + side * w, y = course.height(z);
      vertex(x, y - 0.04, z, "#dc5022");
      vertex(x, y + 0.6, z, orange);
      vertex(x, y + 0.68, z, "#ffae51");
      if (z > -4 && !(lift && side < 0 && z > -2 && z <= 2)) join(3);
    }
  }
  const geometry = assets.own(new THREE.BufferGeometry());
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = assets.own(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  scene.add(new THREE.Mesh(geometry, material));
}

interface Prop { p: V3; s?: number | V3; yaw?: number }

function scatter(scene: THREE.Scene, assets: SceneAssets, course: Course, lift: boolean) {
  const paint = assets.own(new THREE.MeshLambertMaterial({ vertexColors: true }));
  const coated = assets.own(applySnowCover(new THREE.MeshLambertMaterial({ vertexColors: true }), {
    uniform: { value: 0.94 }
  }));
  function place(parts: Parts, items: Prop[], material: THREE.Material) {
    const mesh = assets.own(new THREE.InstancedMesh(assets.own(parts.build()), material, items.length));
    const dummy = new THREE.Object3D();
    items.forEach(({ p, s = 1, yaw = 0 }, i) => {
      dummy.position.set(...p);
      dummy.rotation.y = yaw;
      if (typeof s === "number") dummy.scale.setScalar(s);
      else dummy.scale.set(...s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    scene.add(mesh);
  }

  const posts: Prop[] = [], trees: Prop[] = [], rocks: Prop[] = [];
  for (const side of [-1, 1]) {
    for (let z = -4; z <= course.length + 6; z += 4) {
      if (lift && side < 0 && Math.abs(z) < 2) continue;
      posts.push({ p: [course.center(z) + side * course.halfWidth, course.height(z), z] });
    }
    for (let z = -12; z < course.length + 30; z += 4) {
      const edge = course.halfWidth + (lift && side < 0 && z < 96 ? 9 : 3);
      const wave = Math.sin(z * 2.17 + side);
      const offset = edge + 1.7 * (1 + wave);
      const point = (distance: number, along: number): V3 => [
        course.center(along) + side * distance,
        course.height(along) + bank(course, lift, side * distance, along),
        along
      ];
      trees.push({ p: point(offset, z), s: 0.95 + 0.28 * Math.cos(z * 0.81), yaw: z });
      trees.push({ p: point(offset + 6, z + 1), s: 1.36 + 0.28 * wave, yaw: -z });
      if (wave > 0.3) rocks.push({
        p: point(edge - 1, z + 1), s: [1.1, 0.77, 0.81], yaw: z
      });
    }
  }
  const pole = new Parts().box(0.09, 1, 0.09, "#c24326", { p: [0, 0.35, 0] })
    .box(0.1, 0.13, 0.1, "#fff8dd", { p: [0, 0.76, 0] });
  place(pole, posts, paint);
  const pine = new Parts().cyl(0.12, 0.2, 1.7, "#68503f", { p: [0, 0.45, 0] }, 6);
  for (let i = 0; i < 3; i++) {
    const r = 1.35 - i * 0.29;
    const y = 1.47 + i * 0.93;
    pine.cone(r, 2.15, winter.evergreen, { p: [0, y, 0] }, 7)
      .cone(r * 0.94, 2.08, snow, { p: [0, y + 0.24, 0] }, 7);
  }
  place(pine, trees, coated);
  const boulder = new Parts().add(new THREE.DodecahedronGeometry(1), "#857e76");
  if (!course.sled) {
    for (const { x, z, radius } of course.obstacles) {
      rocks.push({ p: [course.center(z) + x, course.height(z) + radius * 0.23, z], s: radius });
    }
  }
  place(boulder, rocks, coated);
  if (course.sled && course.obstacles.length) {
    const cushion = new Parts().sphere(1, "#ef8551", { s: [1, 0.85, 1] }, 10, 6)
      .cyl(1, 1, 0.28, "#fff4cc", {}, 10);
    place(cushion, course.obstacles.map(({ x, z, radius }) => ({
      p: [course.center(z) + x, course.height(z) + radius * 0.35, z], s: radius
    })), paint);
  }
}

function markers(parts: Parts, course: Course) {
  course.gates.forEach(({ x, z, halfWidth }, index) => {
    const tint = index % 2 ? "#2461c9" : "#eb3047";
    const y = course.height(z);
    for (const side of [-1, 1]) {
      const pole = course.center(z) + x + side * halfWidth;
      parts.cyl(0.036, 0.045, 1.9, tint, { p: [pole, y + 0.85, z] }, 6)
        .box(0.68, 0.53, 0.045, tint, { p: [pole + side * 0.34, y + 1.48, z] })
        .box(0.68, 0.09, 0.05, "#fff8ed", { p: [pole + side * 0.34, y + 1.3, z] });
    }
  });
  const z = course.length, x = course.center(z), y = course.height(z);
  const width = course.halfWidth * 2;
  for (const side of [-1, 1]) {
    const pole = x + side * width / 2;
    parts.box(0.23, 3.8, 0.26, "#ed5940", { p: [pole, y + 1.85, z] })
      .box(0.26, 0.3, 0.29, "#ffce5d", { p: [pole, y + 3.69, z] });
  }
  const tile = width / 24;
  for (let i = 0; i < 24; i++) {
    for (let row = 0; row < 2; row++) {
      parts.box(tile, 0.36, 0.1, (i + row) % 2 ? "#223b5e" : "#fffdf4", {
        p: [x - width / 2 + (i + 0.5) * tile, y + 3.3 + row * 0.36, z]
      });
    }
  }
  parts.box(width, 0.025, 0.24, "#ef6550", { p: [x, y, z] });
}

function chairlift(parts: Parts, course: Course) {
  const drop = course.height(90);
  const cableY = (z: number) => 3.6 + drop * z / 90;
  parts.cyl(0.045, 0.045, Math.hypot(90, drop), "#38475b", {
    p: [-7, cableY(45), 45], r: [Math.atan2(90, drop), 0, 0]
  }, 6);
  for (const z of [0, 23, 46, 69, 90]) {
    const y = course.height(z), top = cableY(z);
    const h = top - y;
    parts.cyl(0.19, 0.26, h + 0.15, steel, { p: [-9.6, y + h / 2, z] }, 8)
      .box(3.1, 0.18, 0.25, steel, { p: [-8.25, top + 0.14, z] })
      .box(0.65, 0.6, 0.65, "#e95e31", { p: [-9.6, y + 0.3, z] });
    for (const dz of [-0.28, 0.28]) {
      parts.cyl(0.2, 0.2, 0.14, "#314861", { p: [-7, top + 0.18, z + dz], r: [0, 0, Math.PI / 2] }, 10);
    }
    if (z === 0 || z === 90) {
      parts.box(3.7, 0.32, 4, "#b48256", { p: [-7.15, y + 0.16, z] })
        .box(3.7, 0.06, 4, snow, { p: [-7.15, y + 0.34, z] })
        .box(4.5, 0.22, 4.5, "#cc5345", { p: [-7.4, top + 0.65, z] })
        .box(4.6, 0.15, 4.6, snow, { p: [-7.4, top + 0.83, z] });
      for (const dz of [-1.8, 1.8]) {
        parts.box(0.18, h + 0.65, 0.18, steel, { p: [-9.4, y + (h + 0.65) / 2, z + dz] });
      }
      parts.box(0.6, 0.18, 3.6, "#c9d9e4", { p: [-5, y + 0.09, z] });
    }
  }
}

export function buildTerrain(scene: THREE.Scene, assets: SceneAssets, course: Course, lift: boolean) {
  ribbons(scene, assets, course, lift);
  scatter(scene, assets, course, lift);
  const parts = new Parts();
  markers(parts, course);
  if (lift) chairlift(parts, course);
  const material = assets.own(new THREE.MeshLambertMaterial({ vertexColors: true }));
  scene.add(new THREE.Mesh(assets.own(parts.build()), material));
}
