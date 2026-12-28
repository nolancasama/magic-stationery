import * as THREE from "three";
import { seasonPalette, type Season } from "./gen/season.ts";
import { RIDGES, RIVER_SPINE } from "./layout.ts";
import { trailClearing } from "./autumn/trail.ts";
import { DISTRICT_FLAT, SLED_HILL } from "./winter/layout.ts";

export { addSky } from "./gen/sky.ts";

/** Keep scene-owned GPU resources separate from the player and the borrowed bus. */
export class SceneAssets {
  private readonly assets = new Set<{ dispose(): void }>();

  own<T extends { dispose(): void }>(asset: T): T {
    this.assets.add(asset);
    return asset;
  }

  dispose() {
    for (const asset of this.assets) asset.dispose();
    this.assets.clear();
  }
}

export function countryScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#def1f4");
  scene.fog = new THREE.Fog("#def1f0", 45, 172);
  scene.add(new THREE.HemisphereLight("#fff8e4", "#96a6a6", 2.0));
  const sun = new THREE.DirectionalLight("#fff2d9", 1.35);
  sun.position.set(-10, 24, 13);
  scene.add(sun);
  return scene;
}

/** Low, rounded banks with compact footprints beyond the town, clear of the road and canal. */
export function outerHillHeight(x: number, z: number) {
  let height = 0;
  for (const [cx, cz, rx, rz, rise] of OUTER_HILLS) {
    const inside = 1 - ((x - cx) / rx) ** 2 - ((z - cz) / rz) ** 2;
    if (inside > 0) height += rise * inside ** 2;
  }
  // The river leaves east along the spine (its ends are fixed): a low valley keeps the water, which sits at
  // a fixed level, from running under the east hill (2026-12-12).
  if (x > 24 && height > 0) height *= THREE.MathUtils.smoothstep(Math.abs(z - EAST_EXIT_Z), 2.5, 8);
  // Summer (2026-12-13): the small east hill is levelled where the lake and the festival go (the walkable land now
  // reaches x 36) and rises again gently beyond them; the northern hill stays as the lake's backdrop.
  if (height > 0 && x > 14) {
    const dx = Math.max(SUMMER_FLAT.minX - x, 0, x - SUMMER_FLAT.maxX), dz = Math.max(SUMMER_FLAT.minZ - z, 0, z - SUMMER_FLAT.maxZ);
    height *= THREE.MathUtils.smoothstep(Math.hypot(dx, dz), 0, 9);
  }
  // 2026-12-28 autumn: the north hills part for the mountain trail into Waterfall Valley.
  if (height > 0 && z < -22) height *= trailClearing(x, z);
  // 2026-12-28 winter: the west hills are levelled for the district (they rise again beyond it), and the gentle
  // sledding hill stands in its far west. The hill is not walkable (a nav obstacle); only the sledders ride it.
  if (x < -20) {
    if (height > 0) {
      const dx = Math.max(DISTRICT_FLAT.minX - x, 0, x - DISTRICT_FLAT.maxX), dz = Math.max(DISTRICT_FLAT.minZ - z, 0, z - DISTRICT_FLAT.maxZ);
      height *= THREE.MathUtils.smoothstep(Math.hypot(dx, dz), 0, 9);
    }
    height += sledHillHeight(x, z);
  }
  return height;
}

/** The sledding hill's rise above the level district (a smooth rounded mound; 0 outside it). */
export function sledHillHeight(x: number, z: number) {
  const inside = 1 - ((x - SLED_HILL.x) / SLED_HILL.radiusX) ** 2 - ((z - SLED_HILL.z) / SLED_HILL.radiusZ) ** 2;
  return inside > 0 ? SLED_HILL.height * inside * inside * (3 - 2 * inside) : 0;
}

// 2026-12-16 summer expansion: level out to the east grounds (x 59) as well; the hills rise again beyond them.
const SUMMER_FLAT = { minX: 18, maxX: 60.5, minZ: -25.5, maxZ: 3 };

const EAST_EXIT_Z = RIVER_SPINE[RIVER_SPINE.length - 1][1];

// Rings the land (x -26…26, z -24…) and leaves a valley notch north of x ≈ 4 where the river comes from
// (2026-12-12; the autumn valley/waterfall reserve). Nothing rises inside the walkable land.
const OUTER_HILLS = [
  [-45, -8, 18, 22, 2.6], [-62, -22, 22, 21, 3.4],
  [45, -9, 18, 20, 2.3], [62, -22, 20, 20, 3],
  [-23, -41, 24, 16, 3.2], [31, -41, 15, 16, 3], [6, -64, 22, 13, 3.6],
  [-30, 28, 23, 16, 1.5], [34, 29, 19, 14, 1.4], [-2, 38, 12, 9, 1.1]
] as const;

/** Low distant hills, from the nearest silhouette to the pale horizon behind it. */
export function addDistantHills(root: THREE.Group, assets: SceneAssets) {
  const bands = [0, 0.55, 0.76, 0.9, 1];
  const hills = RIDGES.map(({ z, profile }, index) => {
    const positions: number[] = [], triangles: number[] = [];
    const crest = Math.max(...profile.map(([, y]) => y));
    // Extra columns let the snowline cross the profile instead of connecting only peak vertices.
    for (let edge = 0; edge < profile.length - 1; edge++) {
      const [x0, y0] = profile[edge], [x1, y1] = profile[edge + 1];
      for (let step = 0; step < 8; step++) {
        const t = step / 8;
        for (const band of bands) positions.push(THREE.MathUtils.lerp(x0, x1, t), THREE.MathUtils.lerp(-0.08, THREE.MathUtils.lerp(y0, y1, t), band), 0);
      }
    }
    const [lastX, lastY] = profile[profile.length - 1];
    for (const band of bands) positions.push(lastX, THREE.MathUtils.lerp(-0.08, lastY, band), 0);
    for (let column = 0; column < positions.length / 3 - bands.length; column += bands.length) {
      for (let band = 0; band < bands.length - 1; band++) {
        const a = column + band, b = a + bands.length;
        triangles.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geometry = assets.own(new THREE.BufferGeometry());
    const colors = new THREE.BufferAttribute(new Float32Array(positions.length), 3);
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", colors);
    geometry.setIndex(triangles);
    const fill = new THREE.Mesh(geometry, assets.own(new THREE.MeshBasicMaterial({ vertexColors: true })));
    fill.position.z = z;
    fill.renderOrder = -3 + index;
    fill.name = `seasons-distant-hill-${index}`;
    root.add(fill);
    return { positions, colors, crest };
  });
  const base = new THREE.Color(), fog = new THREE.Color(), snow = new THREE.Color(), shade = new THREE.Color();
  return (season: Season) => {
    const palette = seasonPalette(season);
    fog.set(palette.fog);
    if (palette.hills.snow) snow.set(palette.hills.snow);
    for (const [index, { positions, colors, crest }] of hills.entries()) {
      const depth = 1 - index / (hills.length - 1);
      base.set(palette.hills.near).lerp(shade.set(palette.hills.far), depth);
      for (let i = 0; i < colors.count; i++) {
        const x = positions[i * 3], height = positions[i * 3 + 1] / crest;
        shade.copy(base);
        if (palette.hills.snow) {
          const snowline = 0.63 + Math.sin(x * 0.38 + index) * 0.055;
          shade.lerp(snow, THREE.MathUtils.smoothstep(height, snowline, snowline + 0.14));
        }
        shade.lerp(fog, 0.08 + depth * 0.28 + (1 - Math.max(0, height)) * 0.09);
        colors.setXYZ(i, shade.r, shade.g, shade.b);
      }
      colors.needsUpdate = true;
    }
  };
}
