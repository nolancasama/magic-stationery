/**
 * The child's cat on the owner's roof (2026-12-04 postgame). One upright card of the
 * child's drawing on the street-facing slope of the house at x -14.6, z 2.7; it only ever
 * moves along that slope. Idle moves are whole-card transforms (the drawing is never
 * redrawn, never mirrored: the card always faces the street camera).
 */
import * as THREE from "three";
import type { Art } from "../../draw/art.ts";
import { HOUSES } from "../areas/townLayout.ts";
import { artTexture } from "./artSprite.ts";

const [HX, HZ, HW, HD] = HOUSES[0];
/** The house's gable (town.ts `neighbour`): eaves at 2.3 m, rise 1.1 m, roof depth d + 0.5. */
const EAVE_Y = 2.3, RISE = 1.1, HALF_DEPTH = (HD + 0.5) / 2, ROOF_LEN = HW + 0.4;
export const CAT_HEIGHT = 0.8;

/** Height of the street-facing (south) roof slope at z. */
export function roofY(z: number): number {
  const t = Math.min(1, Math.max(0, (z - HZ) / HALF_DEPTH));
  return EAVE_Y + RISE * (1 - t);
}
export const ROOF_SLOPE = Math.atan2(RISE, HALF_DEPTH);

/**
 * Resting place: 45% down the street-facing slope (clear of ridge and eave), on the west half
 * of the roof, away from the utility pole at x -13.4 and its wires (checked in a rendered view).
 */
export const CAT_REST = { x: HX - 0.8, z: HZ + HALF_DEPTH * 0.45 };
/** The short walk along the same slope, well inside the roof's ends. */
export const CAT_WALK = { minX: HX - ROOF_LEN / 2 + 0.6, maxX: HX - 0.2 };

type Mood = "sit" | "look" | "stretch" | "curl" | "sleep" | "walk";
const MOODS: Mood[] = ["sit", "look", "sit", "stretch", "walk", "curl", "sleep", "look", "walk"];

export class RoofCat {
  readonly root = new THREE.Group();
  readonly card: THREE.Mesh;
  private mood: Mood = "sit";
  private left = 3;
  private t = 0;
  private moodIndex = 0;
  private target = CAT_REST.x;
  private hop = 0;
  readonly art: Art;

  constructor(art: Art) {
    this.art = art;
    const { texture, aspect } = artTexture(art, 256);
    const geo = new THREE.PlaneGeometry(CAT_HEIGHT * aspect, CAT_HEIGHT);
    geo.translate(0, CAT_HEIGHT / 2, 0);
    this.card = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.05 }));
    this.card.name = "roof-cat";
    this.root.add(this.card);
    this.root.name = "roof-cat-root";
    this.place(CAT_REST.x);
  }

  /** Stand on the slope at x (the card's bottom edge lies on the roof). */
  place(x: number) {
    this.root.position.set(x, roofY(CAT_REST.z) + 0.01, CAT_REST.z);
  }

  get state() {
    return { mood: this.mood, x: this.root.position.x, y: this.root.position.y, z: this.root.position.z };
  }

  /** A click: a little hop. */
  react() {
    this.hop = 1;
  }

  update(dt: number) {
    this.t += dt;
    this.left -= dt;
    if (this.left <= 0) {
      this.moodIndex = (this.moodIndex + 1) % MOODS.length;
      this.mood = MOODS[this.moodIndex];
      this.left = this.mood === "sleep" ? 7 : this.mood === "walk" ? 4 : 3 + (this.moodIndex % 3);
      if (this.mood === "walk") {
        const x = this.root.position.x;
        this.target = x > (CAT_WALK.minX + CAT_WALK.maxX) / 2 ? CAT_WALK.minX + 0.2 : CAT_WALK.maxX - 0.2;
      }
    }
    const c = this.card;
    let sx = 1, sy = 1 + 0.02 * Math.sin(this.t * 2.2), ry = 0, bob = 0;
    if (this.mood === "look") ry = 0.38 * Math.sin(this.t * 1.3);
    else if (this.mood === "stretch") { const k = Math.sin(Math.min(1, (3 - this.left) / 1.2) * Math.PI); sx = 1 + 0.18 * k; sy = 1 - 0.14 * k; }
    else if (this.mood === "curl" || this.mood === "sleep") { sx = 1.12; sy = 0.68 + (this.mood === "sleep" ? 0.02 * Math.sin(this.t * 1.4) : 0); }
    else if (this.mood === "walk") {
      const x = this.root.position.x;
      const step = Math.sign(this.target - x) * Math.min(Math.abs(this.target - x), dt * 0.35);
      if (step) { this.place(x + step); bob = Math.abs(Math.sin(this.t * 9)) * 0.03; }
    }
    if (this.hop > 0) {
      this.hop = Math.max(0, this.hop - dt * 2.2);
      bob += Math.sin((1 - this.hop) * Math.PI) * 0.22;
    }
    c.scale.set(sx, sy, 1);
    c.rotation.y = ry;
    c.position.y = bob;
  }

  dispose() {
    this.root.removeFromParent();
    (this.card.material as THREE.Material).dispose();
    this.card.geometry.dispose();
  }
}
