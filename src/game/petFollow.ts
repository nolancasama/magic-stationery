/** The called pet owns one actor across town/shop; only { art, released } is persistent. */
import * as THREE from "three";
import type { Game } from "./game.ts";
import { PET_IDS, PetSession, shouldRecoverPet, petInstanceInvariant, type PetId } from "./pets.ts";
import { petActivitiesOpen } from "./save.ts";
import { PetCard } from "../world/town/petCard.ts";
import { petShopLayout, enclosurePetHeight } from "../world/areas/petShop.ts";
import { buildPetReturnRoute } from "./petShopWalk.ts";
import { doorInside } from "../world/areas/room.ts";
import type { PlaceId } from "../world/areas/town.ts";
import type { NavMap } from "../world/nav.ts";
import * as townPets from "./town/pets.ts";

export class PetFollow {
  private readonly session = new PetSession();
  private actor: PetCard | null = null;
  private area: "town" | "pets" | null = null;
  private waitingOutside: PlaceId | null = null;
  private path: [number, number][] = [];
  private leg = 0;
  private replan = 0;
  private targetX = Infinity;
  private targetZ = Infinity;
  private stuck = 0;
  private lastX = 0;
  private lastZ = 0;
  private backX = 0;
  private backZ = 1;
  private returnNav: NavMap | null = null;
  private returned: ((ok: boolean) => void) | null = null;
  private returnY = 0;
  private readonly projected = new THREE.Vector3();
  private calling: AbortController | null = null;

  constructor(private readonly g: Game) {}
  get following() { return this.session.following; }
  get finding() { return this.session.finding; }
  find(id: PetId) { if (petActivitiesOpen(this.g.save)) this.session.find(this.g.save.postgame.pets, id); }
  inShop(id: PetId) { return this.following === id && this.area === "pets"; }
  nearShopDoor() {
    return !!this.actor && this.area === "pets" && Math.hypot(this.actor.root.position.x - this.g.petShop.door.x,
      this.actor.root.position.z - this.g.petShop.door.z) < 1.5;
  }
  get position() { return this.actor?.root.position ?? null; }

  async call(id: PetId): Promise<void> {
    const g = this.g;
    if (!petActivitiesOpen(g.save) || this.following || this.calling || !g.seasonsBusReady || !townPets.callable(g, id)) return;
    const cancel = new AbortController();
    this.calling = cancel;
    g.scripting = true;
    g.player.stop(); g.player.drive.set(0, 0);
    townPets.holdForCall(id, true);
    try {
      const answer = await g.ask({ kind: "command", options: ["comeHere"],
        goal: { en: "Come here!", ja: "ここに おいで！" }, signal: cancel.signal });
      if (answer !== "comeHere" || cancel.signal.aborted || g.area !== "town" || !this.session.call(g.save.postgame.pets, id)) return;
      this.actor = townPets.takePet(g, id);
      if (!this.actor) { this.session.endFollowing(); return; }
      this.area = "town";
      this.actor.react();
      g.hud.say("Come here!", "ここに おいで！");
      this.resetRoute();
      this.assertInstances();
    } catch (error) {
      if (!cancel.signal.aborted) console.error("Calling pet", error);
    } finally {
      townPets.holdForCall(id, false);
      if (this.calling === cancel) {
        this.calling = null;
        if (g.area === "town") { g.scripting = false; g.engine.setLensShift(0); }
      }
    }
  }

  private resetRoute() {
    this.path.length = 0; this.leg = 0; this.stuck = 0; this.replan = 0;
    this.targetX = this.targetZ = Infinity;
    this.lastX = this.g.player.position.x; this.lastZ = this.g.player.position.z;
  }

  enterRoom(place: PlaceId) {
    this.calling?.abort();
    if (!this.actor) return;
    this.cancelReturn();
    if (place === "pets") {
      this.area = "pets"; this.waitingOutside = null;
      this.g.petShop.scene.add(this.actor.root);
      const entry = doorInside(this.g.petShop.door, 0.25);
      this.actor.root.position.set(entry.x, this.floorY(), entry.z);
      this.g.petShop.setDoor(1);
    } else {
      this.area = "town"; this.waitingOutside = place;
      const door = this.g.town.places[place].door;
      const [x, z] = this.g.town.nav.nearestFree(door.x + 0.8, door.z + 0.8);
      this.actor.root.position.set(x, this.floorY(), z);
      this.g.town.scene.add(this.actor.root);
    }
    this.resetRoute();
  }

  enterTown(from: PlaceId | null) {
    this.cancelReturn();
    if (!this.actor) return;
    const wasShop = this.area === "pets";
    this.area = "town"; this.waitingOutside = null;
    this.g.town.scene.add(this.actor.root);
    if (wasShop && from) {
      const door = this.g.town.places[from].door;
      const [x, z] = this.g.town.nav.nearestFree(door.x + 0.8, door.z + 0.8);
      this.actor.root.position.set(x, this.floorY(), z);
    }
    this.resetRoute();
  }

  /** Bus/Seasons/title end the command. Reload also starts with an empty PetSession. */
  end() {
    this.calling?.abort(); this.cancelReturn();
    this.actor?.dispose(); this.actor = null; this.area = null; this.waitingOutside = null;
    this.session.endFollowing();
  }

  redraw(id: PetId) {
    const art = this.g.save.postgame.pets[id].art;
    if (this.actor?.id !== id || !art || this.actor.art === art) return;
    const replacement = new PetCard(id, art);
    replacement.root.position.copy(this.actor.root.position);
    replacement.root.quaternion.copy(this.actor.root.quaternion);
    replacement.root.scale.copy(this.actor.root.scale);
    const scene = this.actor.root.parent;
    this.actor.dispose(); this.actor = replacement; scene?.add(replacement.root);
    this.assertInstances();
  }

  assertInstances() {
    if (!import.meta.env.DEV) return;
    for (const id of PET_IDS) petInstanceInvariant(id,
      townPets.petCount(id) + Number(this.actor?.id === id && this.area === "town"),
      Number(this.g.petShopActivity.hasPet(id)) + Number(this.actor?.id === id && this.area === "pets"));
  }

  returnToCage(id: PetId): Promise<boolean> {
    if (!petActivitiesOpen(this.g.save) || !this.inShop(id) || !this.actor || this.returned) return Promise.resolve(false);
    const people = [];
    for (const c of this.g.townCharacters()) {
      if (c.root.parent !== this.g.petShop.scene) continue;
      const radius = c === this.g.player ? 0.68 : 0.43;
      people.push({ minX: c.position.x - radius, maxX: c.position.x + radius,
        minZ: c.position.z - radius, maxZ: c.position.z + radius });
    }
    const p = this.actor.root.position;
    const route = buildPetReturnRoute(id, petShopLayout.plots, this.g.petShop.nav, p, people);
    if (!route.points.length) return Promise.resolve(false);
    this.returnNav = route.nav;
    this.path = route.points;
    this.returnY = p.y; this.leg = 0; this.stuck = 0;
    this.g.petShop.setEnclosureDoor(id, 1);
    return new Promise((resolve) => { this.returned = resolve; });
  }

  private cancelReturn() {
    const resolve = this.returned;
    this.returned = null; this.returnNav = null;
    resolve?.(false);
  }
  private floorY() { return this.following === "bird" ? 0.4 : 0.07; }

  private free(x: number, z: number, nav: NavMap): boolean {
    if (nav.collides(x, z, 0.18)) return false;
    const scene = this.area === "pets" ? this.g.petShop.scene : this.g.town.scene;
    for (const c of this.g.townCharacters()) {
      if (c.root.parent === scene && Math.hypot(x - c.position.x, z - c.position.z) < (c === this.g.player ? 0.85 : 0.6)) return false;
    }
    return this.area === "town" ? !townPets.petBlocked(x, z) : !this.g.petShopActivity.petBlocked(x, z);
  }

  /** Reuse scalar scratch values. Only changed destinations invoke the existing allocating router. */
  private recover(nav: NavMap): boolean {
    const player = this.g.player.position;
    let bestX = 0, bestZ = 0, best = -Infinity;
    for (let ring = 0; ring < 3; ring++) {
      for (let i = 0; i < 16; i++) {
        const angle = i * Math.PI / 8;
        const bx = this.backX * Math.cos(angle) - this.backZ * Math.sin(angle);
        const bz = this.backX * Math.sin(angle) + this.backZ * Math.cos(angle);
        const x = player.x + bx * (1.3 + ring * 0.35), z = player.z + bz * (1.3 + ring * 0.35);
        if (!this.free(x, z, nav) || !nav.clearLine(player.x, player.z, x, z, 0.18)) continue;
        this.projected.set(x, 0.4, z).project(this.g.engine.camera);
        const offscreen = Math.abs(this.projected.x) > 1 || Math.abs(this.projected.y) > 1;
        const score = bx * this.backX + bz * this.backZ + (offscreen ? 3 : 0) - ring * 0.1;
        if (score > best) { best = score; bestX = x; bestZ = z; }
      }
    }
    if (best === -Infinity || !this.actor) return false;
    this.actor.root.position.set(bestX, this.floorY(), bestZ);
    this.resetRoute();
    return true;
  }

  update(dt: number) {
    const g = this.g;
    if (g.seasons?.active || g.area === null) { if (this.following || this.calling) this.end(); return; }
    if (!this.actor || !this.following || this.waitingOutside || (g.area !== "town" && g.area !== "pets")) return;
    const p = this.actor.root.position, player = g.player.position;
    const dx = player.x - this.lastX, dz = player.z - this.lastZ, moved = Math.hypot(dx, dz);
    if (moved > 0.002) { this.backX = -dx / moved; this.backZ = -dz / moved; }
    this.lastX = player.x; this.lastZ = player.z;
    const nav = this.returnNav ?? (this.area === "pets" ? g.petShop.nav : g.town.nav);
    const distance = Math.hypot(p.x - player.x, p.z - player.z);
    if (!this.returned && (!this.free(p.x, p.z, nav) || shouldRecoverPet(distance, this.stuck))) this.recover(nav);
    this.replan -= dt;
    if (!this.returned && this.replan <= 0) {
      this.replan = 0.7;
      const tx = player.x + this.backX * 1.3, tz = player.z + this.backZ * 1.3;
      if (Math.hypot(tx - this.targetX, tz - this.targetZ) > 0.45 || (this.leg >= this.path.length && distance > 1.8)) {
        this.targetX = tx; this.targetZ = tz;
        this.path = nav.route(p.x, p.z, tx, tz); this.leg = 0;
      }
    }
    const ox = p.x, oz = p.z;
    if (this.leg < this.path.length && (this.returned || distance > 1.15)) {
      const pt = this.path[this.leg], vx = pt[0] - p.x, vz = pt[1] - p.z, d = Math.hypot(vx, vz);
      const speed = this.following === "snake" ? 2.7 : this.following === "bird" ? 3.3 : 3;
      const step = Math.min(d, speed * dt);
      for (let i = 0; i < 5 && d > 0; i++) {
        const angle = i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 6;
        const x = p.x + (vx * Math.cos(angle) - vz * Math.sin(angle)) / d * step;
        const z = p.z + (vx * Math.sin(angle) + vz * Math.cos(angle)) / d * step;
        if (nav.clearLine(p.x, p.z, x, z, 0.18) && this.free(x, z, nav)) { p.x = x; p.z = z; break; }
      }
      if (d < 0.08) this.leg++;
    }
    const progress = Math.hypot(p.x - ox, p.z - oz);
    if (progress < dt * 0.05 && (this.returned || distance > 1.8)) this.stuck += dt; else this.stuck = 0;
    if (this.returned) {
      const inside = petShopLayout.plots[this.following].inside;
      const d = Math.hypot(p.x - inside.x, p.z - inside.z);
      p.y = this.returnY + (enclosurePetHeight[this.following] - this.returnY) * Math.max(0, 1 - d / 0.8);
      if (this.leg >= this.path.length) {
        const id = this.following, resolve = this.returned;
        this.returned = null; this.returnNav = null;
        this.actor.dispose(); this.actor = null; this.area = null;
        this.session.returnPet(g.save.postgame.pets, id);
        if (!g.persist()) g.hud.say("We couldn't save. You can keep playing!", "ほぞん できなかったよ。あそびは つづけられるよ！");
        g.updateRoomHud(); resolve(true);
        return;
      }
      if (this.stuck >= 3) { this.cancelReturn(); this.resetRoute(); }
    } else p.y = this.floorY();
    this.actor.root.rotation.y = Math.atan2(g.engine.camPos.x - p.x, g.engine.camPos.z - p.z);
    this.actor.update(dt, this.following === "snake" ? "slither" : "follow", progress > 0.0001);
  }

  state() {
    const p = this.actor?.root.position;
    return { following: this.following, finding: this.finding, area: this.area, waitingOutside: this.waitingOutside,
      returning: !!this.returned, position: p ? { x: p.x, y: p.y, z: p.z } : null, prompt: townPets.callPrompt() };
  }
}
