import * as THREE from "three";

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
