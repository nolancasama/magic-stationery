import * as THREE from "three";
import { applySeeThrough } from "./seeThrough.ts";
import type { Art } from "../../draw/art.ts";
import { Parts } from "../../world/parts.ts";
import type { SceneAssets } from "../scenery.ts";
import { avenuePlacements } from "../stories/hanamiGeometry.ts";
import { seasonPalette, type Season } from "./season.ts";
import { applySnowCover, snowUniform } from "./snowCover.ts";
import { picnicLawn } from "../spring/land.ts";
import { RESERVES } from "../layout.ts";

type Uniform = { value: number };
type Plant = { x: number; z: number; height: number; grove: number; kind: "tree" | "shrub" | "evergreen" };

// Groves sit beyond the playable plots and leave the roads, river and building approaches open.
// 2026-12-12 spring layout: groves at the edges of the countryside and flanking the river's valley entrance.
const PLANTS: readonly Plant[] = ([
  { x: -23.2, z: -21.2, height: 2.9, grove: 0, kind: "tree" },
  { x: -20.6, z: -22.6, height: 2.3, grove: 0, kind: "evergreen" },
  { x: -21.8, z: -19.8, height: 0.6, grove: 0, kind: "shrub" },
  { x: -24.6, z: -8.8, height: 2.6, grove: 1, kind: "tree" },
  { x: -24, z: -6.2, height: 0.55, grove: 1, kind: "shrub" },
  { x: -9.4, z: -23.4, height: 2.7, grove: 2, kind: "evergreen" },
  { x: -1.9, z: -23.3, height: 2.4, grove: 2, kind: "tree" },
  { x: -3.1, z: -27.5, height: 3.1, grove: 3, kind: "evergreen" },
  { x: -5.6, z: -29.6, height: 2.8, grove: 3, kind: "tree" },
  { x: 11.6, z: -27.6, height: 2.9, grove: 3, kind: "tree" },
  { x: 14, z: -30.2, height: 3.2, grove: 3, kind: "evergreen" },
  { x: 13.2, z: -19.6, height: 2.5, grove: 1, kind: "evergreen" },
  { x: 22.6, z: -26.2, height: 2.8, grove: 1, kind: "tree" },
  { x: 25.4, z: -27.3, height: 2.2, grove: 2, kind: "evergreen" },
  { x: 21.2, z: -25.4, height: 0.62, grove: 2, kind: "shrub" },
  { x: -8.3, z: 2.3, height: 2.6, grove: 0, kind: "tree" },
  { x: -15.4, z: 11.8, height: 1.95, grove: 3, kind: "tree" },
  { x: -16.6, z: 12.5, height: 0.63, grove: 3, kind: "shrub" },
  { x: 9, z: 12, height: 2.3, grove: 1, kind: "tree" },
  { x: 15.5, z: 11.6, height: 0.6, grove: 1, kind: "shrub" },
] satisfies Plant[]).filter(({ x, z, height }) => {
  const reach = height * 0.45;
  const valley = RESERVES.valley;
  return !picnicLawn(x, z, reach) && !(x > valley.minX - reach && x < valley.maxX + reach &&
    z > valley.minZ - reach && z < valley.maxZ + reach);
});

function noise(index: number, channel: number) {
  const n = Math.sin(index * 127.1 + channel * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

/** One batch for woody stems, one for broad leaves, and one for evergreen needles. */
function addGroves(root: THREE.Group, assets: SceneAssets) {
  const wood = new Parts();
  for (const [index, { x, z, height, kind }] of PLANTS.entries()) {
    const branch = kind !== "evergreen";
    const bark = index % 2 ? "#786c5e" : "#8d7966";
    const stem = height * (branch ? 0.82 : 0.7);
    wood.cyl(height * 0.012, height * 0.039, stem, bark, { p: [x, stem / 2, z] }, 5);
    if (branch) {
      const heading = noise(index, 6) * Math.PI;
      for (let side = 0; side < 3; side++) {
        const angle = heading + side * Math.PI * 2 / 3;
        const limbHeight = height * (0.29 + noise(index, side + 9) * 0.09);
        const limb = new THREE.CylinderGeometry(height * 0.005, height * 0.018, limbHeight, 4);
        limb.translate(0, limbHeight / 2, 0);
        limb.rotateZ(0.63 + side * 0.13);
        limb.rotateY(angle);
        wood.add(limb, bark, { p: [x, height * (0.46 + side * 0.075), z] });
      }
    }
  }
  const stems = wood.mesh(assets.own(applySeeThrough(applySnowCover(new THREE.MeshLambertMaterial({ vertexColors: true })), 0.5)));
  assets.own(stems.geometry);
  stems.name = "seasons-grove-branches";

  const foliageMaterial = assets.own(applySeeThrough(applySnowCover(new THREE.MeshLambertMaterial()), 1));
  const broadleaf = assets.own(new THREE.InstancedMesh(assets.own(new THREE.IcosahedronGeometry(1, 1)), foliageMaterial, PLANTS.length * 3));
  const needles = assets.own(new THREE.InstancedMesh(assets.own(new THREE.ConeGeometry(1, 1, 7)), foliageMaterial, PLANTS.length * 2));
  broadleaf.name = "seasons-grove-leaves";
  needles.name = "seasons-grove-evergreens";
  root.add(stems, broadleaf, needles);
  const transform = new THREE.Object3D(), color = new THREE.Color(), accent = new THREE.Color();
  return (season: Season) => {
    const palette = seasonPalette(season);
    broadleaf.count = needles.count = 0;
    for (const [index, { x, z, height, grove, kind }] of PLANTS.entries()) {
      if (kind !== "evergreen" && season === "winter") continue;
      const evergreen = kind === "evergreen";
      const mesh = evergreen ? needles : broadleaf;
      const primary = (grove + (noise(index, 2) < 0.28 ? 1 : 0)) % palette.foliage.length;
      for (let lobe = 0; lobe < (evergreen ? 2 : 3); lobe++) {
        const angle = index * 1.9 + lobe * 2.4;
        const spread = lobe && !evergreen ? height * 0.17 : 0;
        const radius = height * (lobe === 0 ? 0.28 : 0.22);
        transform.position.set(x + Math.cos(angle) * spread, height * (evergreen ? 0.56 + lobe * 0.21 : 0.8 - lobe * 0.08), z + Math.sin(angle) * spread);
        transform.rotation.y = angle;
        transform.scale.set(radius, evergreen ? height * 0.51 : radius * (kind === "shrub" ? 0.7 : 0.96), radius);
        transform.updateMatrix();
        color.set(evergreen ? palette.evergreen : palette.foliage[primary]);
        if (!evergreen) color.lerp(accent.set(palette.foliage[(primary + lobe) % palette.foliage.length]), lobe * 0.13);
        color.multiplyScalar(0.87 + noise(index, 15 + lobe) * 0.23);
        mesh.setMatrixAt(mesh.count, transform.matrix);
        mesh.setColorAt(mesh.count, color);
        mesh.count++;
      }
    }
    for (const mesh of [broadleaf, needles]) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      if (mesh.visible) mesh.computeBoundingSphere();
    }
  };
}

function decorAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 64;
  const paint = canvas.getContext("2d")!;
  paint.fillStyle = "#fffaf5";
  paint.beginPath();
  paint.moveTo(32, 13);
  paint.bezierCurveTo(14, 3, 10, 19, 16, 32);
  paint.quadraticCurveTo(22, 45, 37, 56);
  paint.quadraticCurveTo(55, 36, 52, 19);
  paint.quadraticCurveTo(49, 4, 32, 13);
  paint.fill();
  paint.fillStyle = "#fff5df";
  paint.beginPath();
  paint.moveTo(96, 6);
  paint.quadraticCurveTo(120, 32, 96, 54);
  paint.quadraticCurveTo(72, 32, 96, 6);
  paint.fill();
  paint.strokeStyle = "#c5a77e";
  paint.lineWidth = 2;
  paint.beginPath();
  paint.moveTo(96, 17);
  paint.quadraticCurveTo(98, 37, 94, 59);
  paint.stroke();
  const atlas = new THREE.CanvasTexture(canvas);
  atlas.colorSpace = THREE.SRGBColorSpace;
  return atlas;
}

/** Both seasonal scatters reuse one atlas, one instance buffer and the town's wind uniforms. */
export function addSeasonDecor(root: THREE.Group, assets: SceneAssets, windTime: Uniform, windStrength: Uniform) {
  const setGroves = addGroves(root, assets);
  const avenue = avenuePlacements();
  const groves = PLANTS.filter(({ kind }) => kind === "tree");
  const tile = { value: 0 };
  const geometry = assets.own(new THREE.PlaneGeometry().rotateX(-Math.PI / 2));
  const material = assets.own(new THREE.MeshLambertMaterial({ map: assets.own(decorAtlas()), alphaTest: 0.5, side: THREE.DoubleSide }));
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDecorTile = tile;
    shader.uniforms.uDecorTime = windTime;
    shader.uniforms.uDecorWind = windStrength;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uDecorTile, uDecorTime, uDecorWind;")
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvMapUv.x = (vMapUv.x + uDecorTile) * 0.5;")
      .replace("#include <project_vertex>", THREE.ShaderChunk.project_vertex.replace("mvPosition = instanceMatrix * mvPosition;", `
        mvPosition = instanceMatrix * mvPosition;
        vec2 anchor = instanceMatrix[3].xz;
        float phase = fract(uDecorTime * 0.32 + dot(anchor, vec2(0.67, 0.39)));
        float lift = pow(sin(phase * 3.14159), 2.0);
        mvPosition.xyz += uDecorWind * lift * vec3(phase * 0.44, 0.08, -phase * 0.19);
      `));
  };
  const scatter = assets.own(new THREE.InstancedMesh(geometry, material, 224));
  scatter.name = "seasons-ground-scatter";
  // The shader can move the pieces beyond their static bounds.
  scatter.frustumCulled = false;
  scatter.visible = false;
  root.add(scatter);
  const transform = new THREE.Object3D(), color = new THREE.Color();
  let season: Season = "spring";
  let creations: Readonly<Record<string, Art>> | undefined;
  let lastAvenue: boolean | undefined;

  function scatterForSeason(hasAvenue: boolean) {
    const spring = season === "spring";
    const colors = spring ? ["#f9d2df", "#e998b5", "#fff1e8", "#e8acc3"] : seasonPalette(season).foliage;
    tile.value = spring ? 0 : 1;
    scatter.count = 0;
    if (!spring && season !== "autumn") return;
    function place(x: number, z: number, scale: number) {
      if (picnicLawn(x, z, scale)) return;
      const i = scatter.count++;
      transform.position.set(x, 0.058 + noise(i, 4) * 0.012, z);
      transform.rotation.y = noise(i, 5) * Math.PI * 2;
      transform.scale.setScalar(scale);
      transform.updateMatrix();
      scatter.setMatrixAt(i, transform.matrix);
      scatter.setColorAt(i, color.set(colors[i % colors.length]));
    }
    const clusters = spring && hasAvenue ? avenue : groves;
    for (const [index, { x, z }] of clusters.entries()) {
      const count = spring ? hasAvenue ? 19 : 5 : 15;
      for (let i = 0; i < count; i++) {
        const seed = index * 23 + i;
        const angle = noise(seed, 0) * Math.PI * 2;
        const radius = 0.22 + Math.sqrt(noise(seed, 1)) * 1.27;
        place(x + Math.cos(angle) * radius, z + Math.sin(angle) * radius,
          (spring ? 0.12 : 0.19) + noise(seed, 2) * 0.14);
      }
    }
    if (!spring) for (let i = 0; i < 68; i++) {
      const x = -19 + (i * 0.57) % 38;
      const edge = i % 2 ? -4.05 : 3.35;
      if (x > 10.45 && x < 13.9 || Math.abs(x) < 1.55) continue;
      place(x, edge + (noise(i, 3) - 0.5) * 0.66, 0.18 + noise(i, 1) * 0.15);
    }
    scatter.instanceMatrix.needsUpdate = true;
    if (scatter.instanceColor) scatter.instanceColor.needsUpdate = true;
  }

  function update() {
    const hasAvenue = false; // the riverside grove has its own fallen petals (2026-12-12)
    if (lastAvenue !== hasAvenue) {
      lastAvenue = hasAvenue;
      scatterForSeason(hasAvenue);
    }
    scatter.visible = scatter.count > 0 && snowUniform.value < 0.65;
  }

  return {
    setSeason(next: Season) { season = next; setGroves(next); lastAvenue = undefined; update(); },
    setCreations(art: Readonly<Record<string, Art>>) { creations = art; void creations; update(); },
    update,
  };
}
