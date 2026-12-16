import type { Art } from "../../draw/art.ts";
import { audio } from "../../audio/audio.ts";
import type { Character } from "../../world/characters.ts";
import type { NavMap } from "../../world/nav.ts";
import type { SummerWorld } from "./api.ts";

export const swimSpeedScale = (depth: number) => 1 - 0.4 * Math.min(1, Math.max(0, depth / 0.6));
export const swimmingAt = (swimming: boolean, depth: number) => swimming ? depth >= 0.3 : depth > 0.42;
export const useSwimNav = (enabled: boolean, nav: NavMap | null) => enabled && nav !== null;

/** Search concentric grids, keeping the closest valid dry point in each ring. */
export function shoreExit(x: number, z: number, depth: (x: number, z: number) => number,
  blocked: (x: number, z: number) => boolean): [number, number] | null {
  const step = 0.25;
  if (depth(x, z) === 0 && !blocked(x, z)) return [x, z];
  for (let r = 1; r <= 400; r++) {
    let bestX = 0, bestZ = 0, best = Infinity;
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      const d = dx * dx + dz * dz, px = x + dx * step, pz = z + dz * step;
      if (d < best && depth(px, pz) === 0 && !blocked(px, pz)) { best = d; bestX = px; bestZ = pz; }
    }
    if (best < Infinity) return [bestX, bestZ];
  }
  return null;
}

export class PlayerSwim {
  enabled = false;
  swimming = false;
  depth = 0;
  private velocity = 0;
  private splashed = false;
  private baseSpeed: number | null = null;
  private appliedSpeed = 0;
  private nav: NavMap | null = null;
  private readonly collide = (x: number, z: number, r: number) => this.nav!.collides(x, z, r);
  private readonly route = (ax: number, az: number, x: number, z: number) => this.nav!.route(ax, az, x, z);
  private readonly normalCollide = (x: number, z: number, r: number) => this.normal().collides(x, z, r);
  private readonly normalRoute = (ax: number, az: number, x: number, z: number) => this.normal().route(ax, az, x, z);

  constructor(private readonly player: Character, private readonly world: SummerWorld, private readonly normal: () => NavMap) {}

  update(dt: number, allowed: boolean, art: Art | undefined) {
    const nav = allowed ? this.world.swimNav() : null;
    const enabled = useSwimNav(allowed, nav);
    if (this.enabled && !enabled) this.disable();
    this.nav = nav;
    if (enabled !== this.enabled) {
      this.enabled = enabled;
      this.player.collide = enabled ? this.collide : this.normalCollide;
      this.player.router = enabled ? this.route : this.normalRoute;
    }
    if (!enabled) return;
    const p = this.player.position;
    this.depth = this.world.lakeDepth(p.x, p.z);
    if (this.depth === 0 && p.y === 0) this.velocity = 0;
    else {
      const omega = 16, delta = p.y + this.depth, e = Math.exp(-omega * dt);
      const c = this.velocity + omega * delta;
      p.y = -this.depth + (delta + c * dt) * e;
      this.velocity = (this.velocity - omega * c * dt) * e;
      if (this.depth === 0 && Math.abs(p.y) < 0.001) { p.y = 0; this.velocity = 0; }
    }
    if (this.baseSpeed !== null && this.player.speed !== this.appliedSpeed) this.baseSpeed = this.player.speed;
    if (this.depth > 0) {
      this.baseSpeed ??= this.player.speed;
      this.appliedSpeed = this.baseSpeed * swimSpeedScale(this.depth);
      this.player.speed = this.appliedSpeed;
    } else this.restoreSpeed();
    const swimming = swimmingAt(this.swimming, this.depth);
    if (swimming !== this.swimming) {
      this.swimming = swimming;
      if (swimming && !this.splashed) {
        this.splashed = true;
        audio.noise(0.18, { freq: 1200, gain: 0.025, sweep: -500 });
      }
      this.world.setRingOn(this.player, swimming ? art ?? null : null);
      this.player.setBase(swimming ? "swim" : "idle");
    }
  }

  private restoreSpeed() {
    if (this.baseSpeed !== null && this.player.speed === this.appliedSpeed) this.player.speed = this.baseSpeed;
    this.baseSpeed = null;
  }

  disable() {
    const p = this.player.position;
    if (this.enabled && (this.depth > 0 || this.normal().collides(p.x, p.z, this.player.radius))) {
      const shore = shoreExit(p.x, p.z, (x, z) => this.world.lakeDepth(x, z), (x, z) => this.normal().collides(x, z, this.player.radius));
      if (shore) { this.player.stop(); p.x = shore[0]; p.z = shore[1]; }
    }
    p.y = 0; this.velocity = 0; this.depth = 0;
    this.restoreSpeed();
    if (this.swimming) { this.world.setRingOn(this.player, null); this.player.setBase("idle"); }
    this.swimming = false; this.enabled = false; this.nav = null;
    this.player.collide = this.normalCollide; this.player.router = this.normalRoute;
  }
}
