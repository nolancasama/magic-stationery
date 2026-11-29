import * as THREE from "three";
import type { Character } from "../world/characters.ts";
import type { Slot } from "../world/areas/room.ts";

type MeshMaterial = THREE.Material | THREE.Material[];
type Binding = { mesh: THREE.Mesh; original: MeshMaterial; faded: MeshMaterial };
type Fade = { opacity: number; bindings: Binding[]; materials: { original: THREE.Material; material: THREE.Material }[] };

export class ObstructionFade {
  private readonly box = new THREE.Box3();
  private readonly ray = new THREE.Ray();
  private readonly hit = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly states = new Map<Character, Fade>();
  private active = 0;

  constructor(private readonly characters: readonly Character[]) {}

  opacity(character: Character): number {
    return this.states.get(character)?.opacity ?? 1;
  }

  update(dt: number, camera: THREE.Vector3, scene: THREE.Scene, slots: Record<string, Slot>, ids: readonly string[] | undefined, flight: Slot | null) {
    if (!ids && !flight && !this.active) return;
    for (const character of this.characters) {
      const state = this.states.get(character);
      const inScene = character.root.parent === scene && character.root.visible;
      let blocks = false;
      if (inScene && (ids || flight)) {
        const { x, y, z } = character.position;
        const radius = character.radius + 0.08;
        const height = (character.seated ? 1.0 : 1.35) * (character.look.scale ?? 1);
        this.box.min.set(x - radius, y, z - radius);
        this.box.max.set(x + radius, y + height, z + radius);
        blocks = !!flight && this.blocksSlot(camera, flight);
        if (ids && !blocks) {
          for (const id of ids) {
            const slot = slots[id];
            if (slot && this.blocksSlot(camera, slot)) {
              blocks = true;
              break;
            }
          }
        }
      }
      const previous = state?.opacity ?? 1;
      const opacity = blocks ? Math.max(0.3, previous - dt * 0.7 / 0.25)
        : inScene ? Math.min(1, previous + dt * 0.7 / 0.3) : 1;
      if (opacity === previous) continue;
      const fade = state ?? this.createFade(character);
      if (previous === 1) {
        this.active++;
        for (const { mesh, faded } of fade.bindings) mesh.material = faded;
      }
      fade.opacity = opacity;
      if (opacity === 1) {
        this.active--;
        for (const { mesh, original } of fade.bindings) mesh.material = original;
        for (const { material } of fade.materials) material.dispose();
        this.states.delete(character);
      } else {
        for (const { original, material } of fade.materials) material.opacity = original.opacity * opacity;
      }
    }
  }

  private blocksSlot(camera: THREE.Vector3, slot: Slot): boolean {
    if (this.blocksSegment(camera, slot.marker)) return true;
    for (const item of slot.items) {
      if (!item?.root.visible || !item.root.parent) continue;
      this.target.setFromMatrixPosition(item.root.matrixWorld);
      if (this.blocksSegment(camera, this.target)) return true;
    }
    return false;
  }

  private blocksSegment(camera: THREE.Vector3, target: THREE.Vector3): boolean {
    this.ray.origin.copy(camera);
    this.ray.direction.subVectors(target, camera);
    const length = this.ray.direction.length();
    if (!length) return false;
    this.ray.direction.multiplyScalar(1 / length);
    return !!this.ray.intersectBox(this.box, this.hit) && this.hit.distanceToSquared(camera) < length * length;
  }

  private createFade(character: Character): Fade {
    const fade: Fade = { opacity: 1, bindings: [], materials: [] };
    const clones = new Map<THREE.Material, THREE.Material>();
    const clone = (original: THREE.Material) => {
      const existing = clones.get(original);
      if (existing) return existing;
      const material = original.clone();
      material.onBeforeCompile = original.onBeforeCompile;
      material.customProgramCacheKey = original.customProgramCacheKey;
      material.transparent = true;
      material.depthWrite = false;
      material.forceSinglePass = true;
      clones.set(original, material);
      fade.materials.push({ original, material });
      return material;
    };
    character.root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const original = object.material as MeshMaterial;
      fade.bindings.push({ mesh: object, original, faded: Array.isArray(original) ? original.map(clone) : clone(original) });
    });
    this.states.set(character, fade);
    return fade;
  }
}
