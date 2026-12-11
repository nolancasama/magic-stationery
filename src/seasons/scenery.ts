import * as THREE from "three";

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
