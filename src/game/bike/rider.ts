import * as THREE from "three";
import type { DrawnBike } from "../../objects/drawnBike.ts";
import { Character, type Look } from "../../world/characters.ts";

/** A rider model seated on a drawn bike: hands on the bars, feet following the pedals. */
export function seatRider(bike: DrawnBike, look: Look) {
  const character = new Character(look);
  const pivot = new THREE.Group();
  bike.seatAnchor.add(pivot);
  pivot.add(character.model);
  pivot.rotation.z = -0.18;
  const model = character.model;
  model.rotation.set(0, Math.PI / 2, 0);
  model.position.y = -0.355 * model.scale.y;
  character.head.rotation.y = -0.18;

  const down = new THREE.Vector3(0, -1, 0);
  const target = new THREE.Vector3();
  function reach(limb: THREE.Group, anchor: THREE.Object3D, length: number, z = 0) {
    target.set(0, 0, z);
    anchor.localToWorld(target);
    model.worldToLocal(target);
    target.sub(limb.position);
    limb.scale.y = target.length() / length;
    limb.quaternion.setFromUnitVectors(down, target.normalize());
  }
  reach(character.armL, bike.barsAnchor, 0.29, 0.126);
  reach(character.armR, bike.barsAnchor, 0.29, -0.126);

  const legL = character.legL;
  const legR = character.legR;
  const riderGeometries = new Set<THREE.BufferGeometry>();
  model.traverse((node) => {
    if (node instanceof THREE.Mesh) riderGeometries.add(node.geometry);
  });
  return {
    pose() {
      // Stretch the stock character's simple one-piece legs to the pedals.
      reach(legL, bike.pedalAnchors[0], 0.34);
      reach(legR, bike.pedalAnchors[1], 0.34);
    },
    character,
    dispose() {
      character.model.removeFromParent();
      pivot.removeFromParent();
      for (const riderGeometry of riderGeometries) riderGeometry.dispose();
    }
  };
}

