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

export interface WickerBasketShape {
  rTop: number;
  rBottom: number;
  height: number;
  /** Wall thickness. */
  wall: number;
  /** Top of the solid bottom: the inside floor that fruit rests on. */
  floor: number;
  seg?: number;
}

/** Inside radius of the wall at height `y` (for keeping fruit off the walls). */
export function basketInnerRadius(shape: WickerBasketShape, y: number) {
  const k = Math.max(0, Math.min(1, y / shape.height));
  return shape.rBottom + (shape.rTop - shape.rBottom) * k - shape.wall;
}

/**
 * One closed wicker shell for every basket (2026-12-13 fs8: the farm baskets were open-ended cylinders, with no
 * bottom and walls that vanished from inside). A single lathe contour runs round the solid cross-section: underside
 * out from the axis, outer wall up, rim in, inner wall down, inside floor back to the axis. The contour keeps one
 * orientation, so every face points out of the wicker (no double-sided material); tiny bevels keep the corners crisp.
 */
export function wickerBasket(parts: Parts, shape: WickerBasketShape, color: string, rim: string,
  at: [number, number, number], handle = true) {
  const { rTop, rBottom, height: h, wall: w, floor, seg = 12 } = shape;
  const e = Math.min(0.006, w / 3);
  const innerBottom = basketInnerRadius(shape, floor);
  const innerTop = rTop - w;
  parts.lathe([
    [0, 0], [rBottom - e, 0], [rBottom, e], [rTop, h - e], [rTop - e, h], [innerTop + e, h], [innerTop, h - e],
    [innerBottom, floor + e], [innerBottom - e, floor], [0, floor]
  ], color, { p: at }, seg);
  parts.torus(rTop - w / 2, w * 0.75, rim, { p: [at[0], at[1] + h, at[2]], r: [Math.PI / 2, 0, 0] }, 5, Math.max(12, seg + 4));
  // The handle's feet stand on the rim.
  if (handle) parts.torus(rTop - w, Math.max(0.011, w * 0.55), rim, { p: [at[0], at[1] + h, at[2]] }, 5, 12, Math.PI);
}

/** The carried and picnic strawberry basket. */
export const STRAWBERRY_BASKET: WickerBasketShape = { rTop: 0.15, rBottom: 0.115, height: 0.13, wall: 0.014, floor: 0.018 };

export class StrawberryBasket {
  readonly group = new THREE.Group();
  private readonly berries: THREE.InstancedMesh;
  private readonly paint: THREE.MeshLambertMaterial;
  private art: Art | null = null;
  private aspect = 1;
  private texture?: THREE.Texture;
  private count = 0;
  private readonly berryPose = new THREE.Object3D();
  private readonly berryFacing = new THREE.Quaternion();

  constructor(private readonly assets: SceneAssets) {
    this.group.name = "seasons-strawberry-basket";
    const wicker = new Parts();
    wickerBasket(wicker, STRAWBERRY_BASKET, "#b88c55", "#9c7444", [0, 0, 0], false);
    // A low arch meets the palm at y=.17, the existing hand attachment's handle anchor.
    wicker.torus(0.13, 0.011, "#9c7444", { p: [0, 0.14, 0], s: [1, 0.25, 1] }, 5, 12, Math.PI);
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
    this.count = n;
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
    this.updateBerries();
  }

  private updateBerries() {
    const dummy = this.berryPose;
    // Keep even wide drawings inside the narrowest part of the basket. Every sprite's lower edge
    // stays above the solid base; the fifth berry rests on the lower layer.
    const height = 0.078 / Math.max(1, this.aspect), width = height * this.aspect;
    const radius = Math.hypot(width, height) / 2;
    for (let i = 0; i < MAX; i++) {
      const ring = i < 4, a = i * Math.PI / 2 + 0.4;
      dummy.position.set(ring ? Math.cos(a) * 0.04 : 0, STRAWBERRY_BASKET.floor + 0.001 + radius + (ring ? 0 : height * 0.65),
        ring ? Math.sin(a) * 0.04 : 0);
      dummy.quaternion.copy(this.berryFacing);
      const shown = i < this.count ? 1 : 0.0001;
      dummy.scale.set(width * shown, height * shown, 1);
      dummy.updateMatrix();
      this.berries.setMatrixAt(i, dummy.matrix);
    }
    this.berries.instanceMatrix.needsUpdate = true;
  }

  /** Billboard the berries toward the camera (they are flat drawings). */
  face(camera: THREE.Camera) {
    if (!this.group.visible) return;
    this.group.getWorldQuaternion(this.berryFacing).invert().multiply(camera.quaternion);
    // Rotate each drawing about its own centre, never the whole heap (which would swing fruit
    // out through the walls when the camera turns). Its centre remains attached to the basket.
    this.updateBerries();
  }
}
