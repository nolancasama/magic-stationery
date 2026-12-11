import * as THREE from "three";
import { BUS_WIDTH } from "../../game/town/busCycle.ts";
import { blobTexture } from "../../world/materials.ts";
import type { DrawnBus } from "../../world/town/bus.ts";
import type { SceneAssets } from "../scenery.ts";

/** The same radial decal for static props and moving actors. All positions use the town's XZ plane. */
export class ContactShadows {
  private readonly mesh: THREE.InstancedMesh;
  private readonly transform = new THREE.Object3D();
  private readonly replaced = new Set<THREE.Mesh>();
  private readonly instance = new THREE.Matrix4();
  private readonly location = new THREE.Vector3();
  private count = 0;

  constructor(root: THREE.Group, assets: SceneAssets) {
    const geometry = assets.own(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
    const material = assets.own(new THREE.MeshBasicMaterial({
      map: blobTexture(), opacity: 0.65, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
    }));
    this.mesh = assets.own(new THREE.InstancedMesh(geometry, material, 128));
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.name = "seasons-contact-shadows";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.count = 0;
    root.add(this.mesh);
  }

  add(x: number, z: number, width: number, depth: number, y = 0.053) {
    if (this.count >= this.mesh.instanceMatrix.count) return;
    this.transform.position.set(x, y, z);
    this.transform.scale.set(width, 1, depth);
    this.transform.updateMatrix();
    this.mesh.setMatrixAt(this.count++, this.transform.matrix);
  }

  character(root: THREE.Object3D, width: number, depth: number) {
    if (!root.visible || !root.parent) return;
    for (const child of root.children) {
      if (child instanceof THREE.Mesh && child.visible && child.material instanceof THREE.MeshBasicMaterial &&
          child.material.map === blobTexture()) {
        this.replaced.add(child);
        child.visible = false;
      }
    }
    const { x, z } = root.getWorldPosition(this.location);
    this.add(x, z, width, depth);
  }

  bus(scene: THREE.Scene, bus: DrawnBus | null) {
    if (bus?.root.parent !== scene || !bus.root.visible) return;
    const { x, z } = bus.root.position;
    const { width, depth } = bus.fit;
    this.add(x, z + (BUS_WIDTH - depth) / 2, width * 1.27, Math.max(depth, 0.9) * 1.38);
  }

  trees(mesh: THREE.InstancedMesh, stride = 1) {
    if (!mesh.visible) return;
    mesh.updateWorldMatrix(true, false);
    for (let i = 0; i < mesh.count; i += stride) {
      mesh.getMatrixAt(i, this.instance);
      this.location.setFromMatrixPosition(this.instance).applyMatrix4(mesh.matrixWorld);
      this.add(this.location.x, this.location.z, 0.94, 0.76);
    }
  }

  flush() {
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.count = 0;
  }

  restoreCharacters() {
    for (const shadow of this.replaced) shadow.visible = true;
    this.replaced.clear();
  }
}
