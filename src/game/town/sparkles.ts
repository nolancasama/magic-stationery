/**
 * In-world hints for tappable postgame activities (2026-12-06). After the main story, a small
 * floating star hovers over each outdoor activity the child has not finished yet (each unplanted
 * flowerbed, the bus stop, Mrs. Neko, the bicycle). It is faint from afar and clearer up close;
 * the existing town prompt gives the label ("Make a Bicycle!") when the child is near and still.
 * Finished activities have no star; they still open by tapping as before.
 *
 * Stars are tappable (2026-12-08): a screen-space square around each star's projected position
 * (`pick`) starts the same activity as tapping its spot, walking the player there first.
 *
 * One canvas texture and one material for all; one sprite per spot, made once and reused.
 */
import * as THREE from "three";
import { spotRestored, type SpotId } from "../postgame.ts";
import { postGameOpen, type SaveData } from "../save.ts";
import type { TownSpotId } from "../townSpots.ts";

/** Which restoration a town spot finishes. */
export function spotTarget(id: TownSpotId): SpotId {
  if (id === "bus") return "busStop";
  if (id === "cat") return "catHouse";
  if (id === "bike") return "bike";
  return `bed${Number(id.slice(7))}` as SpotId;
}

/**
 * The town spots that should sparkle now: only after the main story, only unfinished ones, and of
 * the six flowerbeds only the next unplanted one (six stars at once would be noise).
 */
export function sparkleSpots(save: SaveData, ids: readonly TownSpotId[]): TownSpotId[] {
  if (!postGameOpen(save)) return [];
  const open = ids.filter((id) => !spotRestored(save.postgame, spotTarget(id)));
  const firstBed = open.find((id) => id.startsWith("flowers"));
  return open.filter((id) => !id.startsWith("flowers") || id === firstBed);
}

const NEAR = 4, FAR = 14;

/**
 * Half the side of a star's invisible touch target in CSS px (2026-12-08): a 56 px square around the
 * star's projected centre, above the 48 px touch minimum, or the drawn star's own size if larger.
 */
export const STAR_HIT_HALF = 28;
/** How long a tapped star pulses (s). */
const PULSE = 0.45;

/**
 * The star under a screen point: the one whose target square holds the point, nearest centre
 * first (so two close stars split the overlap). Pure, for unit tests.
 */
export function hitStar(stars: readonly { id: TownSpotId; x: number; y: number; half: number }[], px: number, py: number): TownSpotId | null {
  let best: TownSpotId | null = null;
  let bestD = Infinity;
  for (const s of stars) {
    const half = Math.max(STAR_HIT_HALF, s.half);
    if (Math.abs(px - s.x) > half || Math.abs(py - s.y) > half) continue;
    const d = Math.hypot(px - s.x, py - s.y);
    if (d < bestD) { best = s.id; bestD = d; }
  }
  return best;
}

let texture: THREE.CanvasTexture | null = null;
function starTexture(): THREE.CanvasTexture {
  if (texture) return texture;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const glow = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  glow.addColorStop(0, "rgba(255, 246, 200, 0.95)");
  glow.addColorStop(0.35, "rgba(255, 220, 120, 0.45)");
  glow.addColorStop(1, "rgba(255, 220, 120, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 ? 6 : 22, a = -Math.PI / 2 + (i * Math.PI) / 4;
    ctx[i ? "lineTo" : "moveTo"](32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fillStyle = "#fff4c2";
  ctx.strokeStyle = "rgba(240, 180, 60, 0.9)";
  ctx.lineWidth = 2;
  ctx.fill();
  ctx.stroke();
  texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class TownSparkles {
  readonly group = new THREE.Group();
  private readonly material: THREE.SpriteMaterial;
  private readonly sprites = new Map<TownSpotId, THREE.Sprite>();
  private time = 0;
  private pulseId: TownSpotId | null = null;
  private pulseAt = -Infinity;
  private readonly edge = new THREE.Vector3();

  constructor() {
    this.group.name = "postgame-sparkles";
    this.material = new THREE.SpriteMaterial({ map: starTexture(), transparent: true, depthWrite: false });
  }

  /** The sparkling spots right now (tests). */
  get shown(): TownSpotId[] {
    return [...this.sprites].filter(([, s]) => s.visible).map(([id]) => id);
  }

  /**
   * Place a star over each spot in `spots` (anchor x, z and the prompt height), hide the rest.
   * `player` controls how clear each one is.
   */
  update(dt: number, spots: { id: TownSpotId; x: number; z: number; height: number }[], player: { x: number; z: number }) {
    this.time += dt;
    const wanted = new Set(spots.map((s) => s.id));
    for (const [id, sprite] of this.sprites) if (!wanted.has(id)) sprite.visible = false;
    for (const [i, s] of spots.entries()) {
      let sprite = this.sprites.get(s.id);
      if (!sprite) {
        // Each sprite gets its own material clone only for opacity; texture shared.
        sprite = new THREE.Sprite(this.material.clone());
        sprite.name = `sparkle-${s.id}`;
        sprite.renderOrder = 5;
        this.sprites.set(s.id, sprite);
        this.group.add(sprite);
      }
      const d = Math.hypot(player.x - s.x, player.z - s.z);
      const near = THREE.MathUtils.clamp((FAR - d) / (FAR - NEAR), 0, 1);
      const bob = Math.sin(this.time * 2.2 + i * 1.7) * 0.06;
      const twinkle = 0.85 + 0.15 * Math.sin(this.time * 5.3 + i * 2.3);
      sprite.visible = true;
      sprite.position.set(s.x, s.height + 0.35 + bob, s.z);
      // A tapped star swells and brightens briefly.
      const pulse = s.id === this.pulseId ? Math.max(0, 1 - (this.time - this.pulseAt) / PULSE) : 0;
      const scale = (0.26 + 0.16 * near) * twinkle * (1 + 0.7 * Math.sin(pulse * Math.PI));
      sprite.scale.set(scale, scale, 1);
      (sprite.material as THREE.SpriteMaterial).opacity = Math.max(0.45 + 0.5 * near, pulse > 0 ? 1 : 0);
    }
  }

  /** Acknowledge a tap on a star (a short swell; the star stays shown while the player walks there). */
  pulse(id: TownSpotId) {
    this.pulseId = id;
    this.pulseAt = this.time;
  }

  /**
   * The visible star under a screen point (CSS px), using each star's projected position now, so the
   * target follows the star as the camera moves. `project` is the engine's toScreen; `up` the
   * camera's world up, used to measure the drawn star's size on screen.
   */
  pick(px: number, py: number, project: (p: THREE.Vector3) => { x: number; y: number } | null, up: THREE.Vector3): TownSpotId | null {
    if (!this.group.parent) return null;
    const stars: { id: TownSpotId; x: number; y: number; half: number }[] = [];
    for (const [id, sprite] of this.sprites) {
      if (!sprite.visible) continue;
      const c = project(sprite.position);
      if (!c || c.x < 0 || c.y < 0 || c.x > window.innerWidth || c.y > window.innerHeight) continue;
      const e = project(this.edge.copy(up).multiplyScalar(sprite.scale.y / 2).add(sprite.position));
      stars.push({ id, x: c.x, y: c.y, half: e ? Math.hypot(e.x - c.x, e.y - c.y) : 0 });
    }
    return hitStar(stars, px, py);
  }

  hideAll() {
    for (const sprite of this.sprites.values()) sprite.visible = false;
  }
}
