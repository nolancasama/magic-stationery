import * as THREE from "three";
import { Parts } from "../../world/parts.ts";
import { freeGround, openMeadow, pathWear, type Path } from "../spring/land.ts";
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

// 2026-12-12 spring layout: decor grows on free countryside only (never where the child's river could run).
function openGround(x: number, z: number, margin: number) {
  return freeGround(x, z, margin);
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
  // Keep the original transforms so removing or moving a path restores the same seeded planting.
  const original = items.map((_, index) => {
    const matrix = new THREE.Matrix4();
    mesh.getMatrixAt(index, matrix);
    return matrix;
  });
  return (paths: readonly Path[]) => {
    const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
    items.forEach((item, index) => mesh.setMatrixAt(index,
      pathWear(item.x, item.z, paths) > 0.05 ? hidden : original[index]));
    mesh.instanceMatrix.needsUpdate = true;
  };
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

/** A few blooms on short stems; the instance colour tints the petals (stems are dark so they stay green-brown). */
function wildflower() {
  const flower = new Parts();
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1, r = 0.06 + i * 0.025;
    flower.cyl(0.006, 0.008, 0.16 + i * 0.03, "#3d4a2c", { p: [Math.cos(a) * r, 0.08 + i * 0.015, Math.sin(a) * r] }, 3);
    flower.disc(0.035, "#ffffff", { p: [Math.cos(a) * r, 0.17 + i * 0.03, Math.sin(a) * r], r: [-1.2, a, 0] }, 6);
  }
  return flower.build();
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
  const flowers: Planting[] = [];
  const flowerColors = ["#f3d55b", "#ffffff", "#b99ae0", "#f2a2bd", "#f6c26b"];
  function place(items: Planting[], x: number, z: number, scale: number, lift: number, palette: string[], margin = scale) {
    if (!openGround(x, z, margin)) return;
    items.push({ x, z, width: scale, height: lift, depth: scale * (0.75 + random() * 0.42),
      angle: random() * Math.PI * 2, color: palette[Math.floor(random() * palette.length)] });
  }
  const span = { minX: -29, maxX: 34, minZ: -27, maxZ: 11.5 };
  const at = () => [span.minX + random() * (span.maxX - span.minX), span.minZ + random() * (span.maxZ - span.minZ)] as const;
  // Shrub clumps and stones: loose groups, more toward the land's edges, none on reserved open meadows.
  for (let n = 0; n < 70; n++) {
    const [x, z] = at();
    const edge = Math.max(Math.abs(x) / 26, (-z) / 24, z > 8 ? 1 : 0);
    if (openMeadow(x, z) || random() > 0.35 + edge * 0.6) continue;
    for (let i = 0; i < 2 + Math.floor(random() * 3); i++) {
      const scale = 0.22 + random() * 0.3;
      place(solid, x + (random() - 0.5) * 1.5, z + (random() - 0.5) * 0.8, scale, scale * 0.56, shrubColors);
    }
    for (let i = 0; i < 3; i++) {
      const scale = 0.06 + random() * 0.13;
      place(solid, x + (random() - 0.5) * 2.4, z + (random() - 0.5) * 1.7, scale, scale * 0.38, stoneColors);
    }
  }
  // Grass tufts everywhere free; wildflower patches in the meadows (generic specks, not the child's flowers).
  for (let n = 0; n < 900; n++) {
    const [x, z] = at();
    const scale = 0.4 + random() * 0.6;
    place(grass, x, z, scale, scale * 0.72, grassColors, 0.2);
  }
  for (let n = 0; n < 46; n++) {
    const [cx, cz] = at();
    const palette = [flowerColors[n % flowerColors.length]];
    for (let i = 0; i < 9; i++) {
      const scale = 0.7 + random() * 0.5;
      place(flowers, cx + (random() - 0.5) * 2.2, cz + (random() - 0.5) * 1.4, scale, scale, palette, 0.15);
    }
  }
  // 2026-12-16 summer expansion: the new east land (lake's east shore, festival grounds' edges) gets its own seeded
  // pass, so every planting west of x 34 stays exactly where it was.
  seed = 7411;
  const east = { minX: 34, maxX: 61, minZ: -27, maxZ: 1.5 };
  const atEast = () => [east.minX + random() * (east.maxX - east.minX), east.minZ + random() * (east.maxZ - east.minZ)] as const;
  for (let n = 0; n < 34; n++) {
    const [x, z] = atEast();
    if (openMeadow(x, z)) continue;
    for (let i = 0; i < 2 + Math.floor(random() * 3); i++) {
      const scale = 0.22 + random() * 0.3;
      place(solid, x + (random() - 0.5) * 1.5, z + (random() - 0.5) * 0.8, scale, scale * 0.56, shrubColors);
    }
    const scale = 0.06 + random() * 0.13;
    place(solid, x + (random() - 0.5) * 2.4, z + (random() - 0.5) * 1.7, scale, scale * 0.38, stoneColors);
  }
  for (let n = 0; n < 420; n++) {
    const [x, z] = atEast();
    const scale = 0.4 + random() * 0.6;
    place(grass, x, z, scale, scale * 0.72, grassColors, 0.2);
  }
  for (let n = 0; n < 16; n++) {
    const [cx, cz] = atEast();
    const palette = [flowerColors[n % flowerColors.length]];
    for (let i = 0; i < 9; i++) {
      const scale = 0.7 + random() * 0.5;
      place(flowers, cx + (random() - 0.5) * 2.2, cz + (random() - 0.5) * 1.4, scale, scale, palette, 0.15);
    }
  }
  const stoneAndShrub = new THREE.IcosahedronGeometry(1, 1).translate(0, 0.57, 0);
  const batches = [
    plantBatch(root, assets, "seasons-verge-stones-and-shrubs", stoneAndShrub,
      applySnowCover(new THREE.MeshLambertMaterial({ flatShading: true })), solid),
    plantBatch(root, assets, "seasons-short-grass-and-clover", lowGrowth(), grassMaterial(), grass),
    plantBatch(root, assets, "seasons-wildflowers", wildflower(), grassMaterial(), flowers)
  ];
  return { setPaths(paths: readonly Path[]) { for (const update of batches) update(paths); } };
}
