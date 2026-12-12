/**
 * The strawberry basket (2026-12-13): a small wicker basket holding the child's strawberries, as many as the
 * child asked for. It hangs from a character's hand (the farmer picking, then the player after "Here you are!")
 * or sits on the picnic blanket. Two draw calls: the wicker, and one instanced berry sprite.
 */
import * as THREE from "three";
import { renderArt, type Art } from "../../draw/art.ts";
import { Parts } from "../../world/parts.ts";
import type { SceneAssets } from "../scenery.ts";

const MAX = 5;

export class StrawberryBasket {
  readonly group = new THREE.Group();
  private readonly berries: THREE.InstancedMesh;
  private readonly paint: THREE.MeshLambertMaterial;
  private art: Art | null = null;
  private aspect = 1;
  private texture?: THREE.Texture;

  constructor(private readonly assets: SceneAssets) {
    this.group.name = "seasons-strawberry-basket";
    const wicker = new Parts();
    wicker.cyl(0.15, 0.115, 0.13, "#b88c55", { p: [0, 0.065, 0] }, 12, true);
    wicker.torus(0.15, 0.014, "#9c7444", { p: [0, 0.13, 0], r: [Math.PI / 2, 0, 0] }, 5, 16);
    wicker.torus(0.13, 0.011, "#9c7444", { p: [0, 0.14, 0] }, 5, 12, Math.PI);
    const body = wicker.mesh(assets.own(new THREE.MeshLambertMaterial({ vertexColors: true })));
    assets.own(body.geometry);
    body.name = "seasons-strawberry-basket-wicker";
    this.paint = assets.own(new THREE.MeshLambertMaterial({ alphaTest: 0.4, side: THREE.DoubleSide }));
    this.berries = new THREE.InstancedMesh(assets.own(new THREE.PlaneGeometry(1, 1)), this.paint, MAX);
    this.berries.name = "seasons-strawberry-basket-berries";
    this.group.add(body, this.berries);
    this.group.visible = false;
  }

  /** Show `count` of the child's strawberries (0 hides the basket). */
  set(count: number, art: Art | null) {
    const n = Math.max(0, Math.min(MAX, Math.round(count)));
    this.group.visible = n > 0 && !!art;
    if (!art || !n) return;
    if (art !== this.art) {
      this.art = art;
      this.texture?.dispose();
      const { canvas, aspect } = renderArt(art, 128);
      this.aspect = aspect;
      this.texture = this.assets.own(new THREE.CanvasTexture(canvas));
      this.texture.colorSpace = THREE.SRGBColorSpace;
      this.paint.map = this.texture;
      this.paint.needsUpdate = true;
    }
    const dummy = new THREE.Object3D();
    const size = 0.1;
    for (let i = 0; i < MAX; i++) {
      // A little heap above the rim: a ring of up to four and one on top.
      const ring = i < 4, a = i * Math.PI / 2 + 0.4;
      dummy.position.set(ring ? Math.cos(a) * 0.06 : 0, ring ? 0.15 : 0.2, ring ? Math.sin(a) * 0.05 : 0);
      dummy.rotation.set(-0.15, ring ? a * 0.3 : 0, ring ? (i % 2 ? 0.2 : -0.2) : 0);
      const shown = i < n ? 1 : 0.0001;
      dummy.scale.set(size * this.aspect * shown, size * shown, 1);
      dummy.updateMatrix();
      this.berries.setMatrixAt(i, dummy.matrix);
    }
    this.berries.instanceMatrix.needsUpdate = true;
  }

  /** Billboard the berries toward the camera (they are flat drawings). */
  face(camera: THREE.Camera) {
    if (!this.group.visible) return;
    this.berries.quaternion.copy(camera.quaternion);
    const parent = this.group.getWorldQuaternion(new THREE.Quaternion()).invert();
    this.berries.quaternion.premultiply(parent);
  }
}
