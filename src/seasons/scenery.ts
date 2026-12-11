import * as THREE from "three";
import { seasonPalette, type Season } from "./gen/season.ts";
import { RIDGES } from "./layout.ts";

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
  return height;
}

const OUTER_HILLS = [
  [-36, -13, 15.6, 13, 2.1], [-57, -19, 22, 21, 3.2],
  [32, -14, 11.6, 13, 1.8], [53, -20, 20, 20, 2.8],
  [-24, -38, 28, 16, 2.3], [39, -42, 23, 21, 2.7],
  [-30, 28, 23, 16, 1.5], [34, 29, 19, 14, 1.4], [-2, 38, 12, 9, 1.1]
] as const;

function cloudTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const g = canvas.getContext("2d")!;
  const contour = new Path2D();
  contour.moveTo(8, 91);
  contour.bezierCurveTo(6, 74, 27, 67, 49, 70);
  contour.bezierCurveTo(53, 48, 78, 36, 98, 48);
  contour.bezierCurveTo(109, 21, 150, 16, 175, 54);
  contour.bezierCurveTo(196, 45, 213, 56, 223, 72);
  contour.bezierCurveTo(252, 72, 261, 91, 237, 99);
  contour.bezierCurveTo(196, 111, 58, 112, 8, 91);
  const colour = g.createLinearGradient(0, 30, 0, 107);
  colour.addColorStop(0, "#fffdf4");
  colour.addColorStop(0.55, "#fffefa");
  colour.addColorStop(1, "#e1edf4");
  g.fillStyle = colour;
  g.fill(contour);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function addSky(root: THREE.Group, assets: SceneAssets, clouds: readonly [number, number, number, number][]) {
  const dome = new THREE.Mesh(
    assets.own(new THREE.SphereGeometry(172, 24, 12)),
    assets.own(new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        horizon: { value: new THREE.Color("#e8f4ef") },
        zenith: { value: new THREE.Color("#79bddd") }
      },
      vertexShader: `
        varying vec3 skyDirection;
        void main() {
          skyDirection = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position.z = gl_Position.w;
        }`,
      fragmentShader: `
        varying vec3 skyDirection;
        uniform vec3 horizon;
        uniform vec3 zenith;
        void main() {
          float height = normalize(skyDirection).y;
          gl_FragColor = vec4(mix(horizon, zenith, smoothstep(-0.08, 0.48, height)), 1.0);
          #include <colorspace_fragment>
        }`
    }))
  );
  dome.name = "seasons-sky-dome";
  dome.renderOrder = -10;
  root.add(dome);

  const material = assets.own(new THREE.SpriteMaterial({
    map: assets.own(cloudTexture()), opacity: 0.88, depthWrite: false, fog: false
  }));
  for (const [x, y, z, width] of clouds) {
    const cloud = new THREE.Sprite(material);
    cloud.position.set(x, y, z);
    cloud.scale.set(width, width * 0.5, 1);
    root.add(cloud);
  }
}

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
