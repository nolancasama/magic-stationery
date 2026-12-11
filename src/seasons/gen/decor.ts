import * as THREE from "three";
import { Parts } from "../../world/parts.ts";
import * as L from "../layout.ts";
import { outerHillHeight, type SceneAssets } from "../scenery.ts";
import { applySnowCover } from "./snowCover.ts";

interface Planting {
  x: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  angle: number;
  color: string;
}

const FORBIDDEN = [...L.ROADS, L.PAVEMENT, L.RIVER, L.PARK, L.FESTIVAL_SQUARE, ...L.HOUSE_LOTS,
  ...L.FIELDS, L.ORCHARD, L.GREENHOUSE, L.VENDOR, L.STATION];

function openGround(x: number, z: number, margin: number) {
  return !FORBIDDEN.some((r) => x > r.minX - margin && x < r.maxX + margin && z > r.minZ - margin && z < r.maxZ + margin);
}

function plantBatch(root: THREE.Group, assets: SceneAssets, name: string, geometry: THREE.BufferGeometry,
  material: THREE.Material, items: Planting[]) {
  const mesh = assets.own(new THREE.InstancedMesh(assets.own(geometry), assets.own(material), items.length));
  mesh.name = name;
  const transform = new THREE.Object3D(), color = new THREE.Color();
  for (const [index, item] of items.entries()) {
    transform.position.set(item.x, outerHillHeight(item.x, item.z), item.z);
    transform.scale.set(item.width, item.height, item.depth);
    transform.rotation.y = item.angle;
    transform.updateMatrix();
    mesh.setMatrixAt(index, transform.matrix);
    mesh.setColorAt(index, color.set(item.color));
  }
  mesh.computeBoundingSphere();
  root.add(mesh);
}

function lowGrowth() {
  const blades = new THREE.BufferGeometry();
  blades.setAttribute("position", new THREE.Float32BufferAttribute([
    -0.12, 0, 0.01, -0.05, 0, -0.02, -0.20, 0.17, -0.035,
    -0.045, 0, 0.016, 0.033, 0, -0.015, -0.024, 0.22, 0.065,
    0.046, 0, 0.015, 0.116, 0, -0.035, 0.18, 0.13, -0.055
  ], 3));
  const growth = new Parts().add(blades, "#c6d3a8");
  growth.cyl(0.009, 0.012, 0.075, "#c6d3a8", { p: [0.085, 0.038, 0.095] }, 4);
  for (let i = 0; i < 3; i++) {
    const angle = i * Math.PI * 2 / 3;
    growth.disc(0.047, "#ffffff", { p: [0.085 + Math.cos(angle) * 0.048, 0.079, 0.095 + Math.sin(angle) * 0.048],
      s: [1.09, 1, 0.85], r: [0, -angle, 0] }, 7);
  }
  return growth.build();
}

/** Low clover and grass use the same accumulation uniform as their material's snow cover. */
function grassMaterial() {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uSeasonSnow;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        transformed *= 1.0 - smoothstep(0.28, 0.84, uSeasonSnow);`);
  };
  return applySnowCover(material);
}

export function addGroundDecor(root: THREE.Group, assets: SceneAssets) {
  // Seeded, deliberately irregular groups leave breaks between the districts and at the road ends.
  let seed = 2119;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const solid: Planting[] = [], grass: Planting[] = [];
  const shrubColors = ["#597957", "#6f8757", "#7f9461"];
  const stoneColors = ["#96998d", "#a9a696", "#898e84"];
  const grassColors = ["#7b9a58", "#92a568", "#688c55", "#a0ae76"];
  const borders = [
    [-19.95, -15.1], [-20.2, -7.65], [-20.3, -2.8], [-18.3, 1.65], [-16.75, 0.2],
    [-10.2, -8.65], [-16.1, -16.4], [-8.2, -16.85], [-3.4, -15.4], [-2.75, -9.15],
    [1.98, -15.95], [10.0, -10.9], [10.06, -3.55], [14.4, 2.95], [19.7, 2.3],
    [20.25, -1.9], [20.55, -8.65], [19.9, -15.8], [-16.1, 10.5], [-10.9, 10.95],
    [-4.8, 11.5], [2.7, 10.7], [8.0, 10.46], [16.7, 10.5], [20.3, 9.05]
  ];
  function place(items: Planting[], x: number, z: number, scale: number, lift: number, palette: string[], margin = scale) {
    if (!openGround(x, z, margin)) return;
    items.push({ x, z, width: scale, height: lift, depth: scale * (0.75 + random() * 0.42),
      angle: random() * Math.PI * 2, color: palette[Math.floor(random() * palette.length)] });
  }
  for (const [index, [x, z]] of borders.entries()) {
    if (index % 3 !== 1) {
      for (let i = 0; i < 3; i++) {
        const scale = 0.23 + random() * 0.28;
        place(solid, x + (random() - 0.5) * 1.35, z + (random() - 0.5) * 0.68, scale, scale * 0.56, shrubColors);
      }
    }
    for (let i = 0; i < 4; i++) {
      const scale = 0.06 + random() * 0.13;
      place(solid, x + (random() - 0.5) * 2.2, z + (random() - 0.5) * 1.65, scale, scale * 0.38, stoneColors);
    }
  }
  const grassCenters = [...borders, [-8.7, 10.4], [-6.2, 10.75], [-1.6, 11.25], [6.0, 10.4],
    [-4.3, 1.12], [-8.6, 0.65], [-14.8, 2.86], [3.67, 3.16], [7.46, 3.19], [-11.35, -7.2],
    [-3.85, -7.1], [9.93, -7.1], [14.3, -6.97], [18.35, -7.1], [16.8, -3.55]];
  for (const [x, z] of grassCenters) {
    for (let i = 0; i < 13; i++) {
      const scale = 0.43 + random() * 0.6;
      place(grass, x + (random() - 0.5) * 2.75, z + (random() - 0.5) * 1.45, scale, scale * 0.72, grassColors, 0.26);
    }
  }
  const stoneAndShrub = new THREE.IcosahedronGeometry(1, 1).translate(0, 0.57, 0);
  plantBatch(root, assets, "seasons-verge-stones-and-shrubs", stoneAndShrub,
    applySnowCover(new THREE.MeshLambertMaterial({ flatShading: true })), solid);
  plantBatch(root, assets, "seasons-short-grass-and-clover", lowGrowth(), grassMaterial(), grass);
}
