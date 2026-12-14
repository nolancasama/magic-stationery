/**
 * Town pets keep the child's complete drawing on one upright, street-facing card.
 * Motion transforms the whole card: no replacement art, mirroring, extra meshes or shadows.
 * The controller owns root position; animation is confined to the child mesh.
 */
import * as THREE from "three";
import type { Art } from "../../draw/art.ts";
import type { PetId } from "../../game/pets.ts";
import { artTexture } from "./artSprite.ts";

const HEIGHT: Record<PetId, number> = { dog: 0.7, cat: 0.6, bird: 0.35, snake: 0.3 };

export class PetCard {
  readonly root = new THREE.Group();
  readonly card: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  readonly art: Art;
  readonly id: PetId;
  private t = 0;
  private hop = 0;

  constructor(id: PetId, art: Art) {
    this.id = id;
    this.art = art;
    const { texture, aspect } = artTexture(art, 256);
    const h = HEIGHT[id];
    const geometry = new THREE.PlaneGeometry(h * aspect, h);
    geometry.translate(0, h / 2, 0);
    this.card = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
      map: texture, transparent: true, alphaTest: 0.05
    }));
    this.card.name = `pet-${id}`;
    this.root.name = `pet-${id}-root`;
    this.root.add(this.card);
  }

  /** Click acknowledgement; root movement continues while this hop plays. */
  react(): void {
    this.hop = 1;
  }

  update(dt: number, mode: string, moving: boolean): void {
    this.t += dt;
    const t = this.t;
    let x = 0, y = 0, sx = 1, sy = 1, roll = 0, yaw = 0;
    switch (this.id) {
      case "dog": {
        const wag = mode === "pat" || mode === "wag" || mode === "bark";
        y = moving ? Math.abs(Math.sin(t * 10)) * 0.045 : 0;
        roll = Math.sin(t * (wag ? 17 : 9)) * (wag ? 0.085 : moving ? 0.025 : 0.008);
        yaw = Math.sin(t * (wag ? 17 : 9)) * (wag ? 0.12 : 0.025);
        sy = 1 + Math.sin(t * 2.5) * 0.015;
        break;
      }
      case "cat": {
        const crouch = mode === "stalk" || mode === "creep";
        if (moving) {
          y = Math.abs(Math.sin(t * (mode === "flee" ? 15 : 8))) * 0.025;
          roll = Math.sin(t * 8) * 0.025;
          sy = crouch ? 0.65 : 1;
        } else {
          // A quiet sit, groom and stretch cycle, without moving its planted feet.
          const phase = t % 13;
          if (phase < 3) {
            sy = 0.79 + Math.sin(t * 2) * 0.015;
            sx = 1.04;
          } else if (phase < 5) {
            sy = 0.8;
            roll = Math.sin(t * 7) * 0.065;
          } else if (phase < 7) {
            const stretch = Math.sin((phase - 5) * Math.PI / 2);
            sx = 1 + stretch * 0.16;
            sy = 1 - stretch * 0.16;
          } else sy = 1 + Math.sin(t * 2) * 0.015;
        }
        break;
      }
      case "bird": {
        const flying = moving || mode === "fly" || mode === "exit";
        const flap = Math.sin(t * (flying ? 15 : 5));
        sx = 1 + flap * (flying ? 0.1 : 0.025);
        sy = 1 - flap * (flying ? 0.1 : 0.025);
        y = (1 + Math.sin(t * (flying ? 7 : 3))) * (flying ? 0.04 : 0.008);
        roll = Math.sin(t * (flying ? 7 : 2)) * (flying ? 0.08 : 0.025);
        break;
      }
      case "snake": {
        if (moving) {
          // Alternating side sway and lean give a low travelling S rhythm.
          x = Math.sin(t * 5) * 0.04;
          roll = Math.sin(t * 5 + Math.PI / 2) * 0.055;
          sx = 1 + Math.sin(t * 10) * 0.035;
          sy = 0.9 + Math.sin(t * 5) * 0.025;
        } else {
          sx = 0.82;
          sy = 1.04 + Math.sin(t * 1.8) * 0.025;
        }
        break;
      }
    }
    if (this.hop > 0) {
      this.hop = Math.max(0, this.hop - dt * 2.2);
      y += Math.sin((1 - this.hop) * Math.PI) * 0.22;
    }
    this.card.position.set(x, y, 0);
    this.card.scale.set(sx, sy, 1);
    this.card.rotation.set(0, yaw, roll);
  }

  dispose(): void {
    this.root.removeFromParent();
    this.card.geometry.dispose();
    this.card.material.dispose();
    // artTexture owns its shared, cached texture (also used by redraw previews).
  }
}
