/** Released Pet Shop drawings live only in the original town. No quest, spot or save writes. */
import * as THREE from "three";
import { audio } from "../../audio/audio.ts";
import { PetCard } from "../../world/town/petCard.ts";
import type { Character } from "../../world/characters.ts";
import { PLACES } from "../../world/areas/townLayout.ts";
import type { Game } from "../game.ts";
import { PET_IDS, pendingExits, petsInTown, type PetId } from "../pets.ts";
import { petShopOpen } from "../save.ts";
import {
  PET_GROUND, PET_ROOFS, PET_PERCHES, PET_EXIT_START, PET_EXIT_END,
  interactionReady, type PetInteraction, type PetPoint
} from "./petLife.ts";

type Mode = "exit" | "wander" | "follow" | "roof" | "perch" | "fly" | "slither" | "rest" |
  "jump" | "flee" | "chase" | "stalk" | "pat" | "bark" | "recover";
interface Pet {
  actor: PetCard;
  mode: Mode;
  target: THREE.Vector3;
  from: THREE.Vector3;
  path: [number, number][];
  leg: number;
  rest: number;
  next: number;
  sequence: number;
  elapsed: number;
  duration: number;
  arc: number;
  roof: PetPoint;
  stuck: number;
  tick: number;
  visible: boolean;
  followUntil: number;
  followAgain: number;
  bubble: HTMLDivElement | null;
  bubbleUntil: number;
}

const pets: Pet[] = [];
const cards: THREE.Object3D[] = [];
const residents: Character[] = [];
const projected = new THREE.Vector3();
const last: Record<PetInteraction, number> = {
  dogChasesCat: -30, catStalksBird: -30, snakeSurprisesResident: -30, residentPetsDog: -30
};
const recent: { kind: PetInteraction; t: number }[] = [];
let time = 0, checkIn = 1;
let residentVisit: { who: Character; until: number; pat: boolean } | null = null;
let active: Game | null = null;
const get = (id: PetId) => pets.find((p) => p.actor.id === id);
const distance = (a: PetPoint, b: PetPoint) => Math.hypot(a.x - b.x, a.z - b.z);

function visible(g: Game, at: PetPoint, height = 0.4): boolean {
  projected.set(at.x, at.y + height, at.z).project(g.engine.camera);
  return projected.z >= -1 && projected.z <= 1 && Math.abs(projected.x) < 1.08 && Math.abs(projected.y) < 1.08;
}

function clearResident(g: Game): void {
  if (!residentVisit) return;
  if (residentVisit.pat) {
    const dog = get("dog");
    if (dog?.mode === "pat") { dog.mode = "rest"; dog.rest = 2; }
  }
  residentVisit.who.stop();
  g.petYield.delete(residentVisit.who);
  residentVisit = null;
}

export function leaveTown(g: Game): void {
  clearResident(g);
  for (const p of pets) { p.bubble?.remove(); p.actor.dispose(); }
  pets.length = cards.length = residents.length = 0;
  active = null;
}

/** Also used for redraws: replace the mesh in place, keeping its route and current position. */
export function enterTown(g: Game): void {
  if (active && active !== g) leaveTown(active);
  if (!petShopOpen(g.save) || g.seasons?.active) { leaveTown(g); return; }
  active = g;
  clearResident(g);
  const released = petsInTown(g.save.postgame.pets);
  for (let i = pets.length - 1; i >= 0; i--) {
    const p = pets[i];
    if (!released.includes(p.actor.id)) {
      p.bubble?.remove(); p.actor.dispose(); pets.splice(i, 1);
    }
  }
  for (const id of released) {
    const art = g.save.postgame.pets[id].art!;
    const old = get(id);
    if (old) {
      if (old.actor.art !== art) {
        const actor = new PetCard(id, art);
        actor.root.position.copy(old.actor.root.position);
        old.actor.dispose(); old.actor = actor;
      }
      g.town.scene.add(old.actor.root);
      continue;
    }
    const actor = new PetCard(id, art);
    const exiting = pendingExits.has(id);
    const start = exiting ? PET_EXIT_START : id === "cat" ? PET_ROOFS[0] :
      id === "bird" ? PET_PERCHES[0] : PET_GROUND[id][0];
    actor.root.position.set(start.x, start.y, start.z);
    const p: Pet = {
      actor, mode: exiting ? "exit" : id === "cat" ? "roof" : id === "bird" ? "perch" : "rest",
      target: new THREE.Vector3(start.x, start.y, start.z), from: new THREE.Vector3(),
      path: [], leg: 0, rest: exiting ? 0 : 4, next: 0, sequence: PET_IDS.indexOf(id),
      elapsed: 0, duration: 0, arc: 0, roof: PET_ROOFS[0], stuck: 0, tick: 0,
      visible: false, followUntil: 0, followAgain: time + 8, bubble: null, bubbleUntil: 0
    };
    pets.push(p); g.town.scene.add(actor.root);
    if (exiting) air(p, PET_EXIT_END, "exit", 0, 0.8);
  }
  cards.length = 0;
  for (const p of pets) cards.push(p.actor.card);
}

function air(p: Pet, to: PetPoint, mode: Mode, arc: number, speed: number): void {
  p.from.copy(p.actor.root.position);
  p.target.set(to.x, to.y, to.z);
  p.mode = mode; p.elapsed = 0;
  p.duration = Math.max(0.65, p.from.distanceTo(p.target) / speed);
  p.arc = arc; p.rest = 0; p.path.length = 0;
}

/** Plan only on a new destination. Reject NavMap's unreachable direct-line fallback. */
function walk(g: Game, p: Pet, to: PetPoint, mode: Mode): void {
  const at = p.actor.root.position;
  const nav = g.town.nav;
  const [x, z] = nav.nearestFree(to.x, to.z);
  const path = nav.route(at.x, at.z, x, z);
  let ax = at.x, az = at.z, length = 0;
  for (const pt of path) {
    length += Math.hypot(pt[0] - ax, pt[1] - az);
    if (length > 45 || !nav.clearLine(ax, az, pt[0], pt[1], 0.12)) {
      p.path.length = 0; p.rest = 1; p.mode = "rest"; return;
    }
    [ax, az] = pt;
  }
  p.target.set(x, 0.07, z); p.path = path; p.leg = 0; p.rest = 0;
  p.mode = mode; p.stuck = 0;
}

function roofApproach(g: Game, roof: PetPoint): PetPoint {
  const [x, z] = g.town.nav.nearestFree(roof.x, 5.5);
  return { x, y: 0.07, z };
}

function closestRoof(at: PetPoint): PetPoint {
  let best = PET_ROOFS[0], d = Infinity;
  for (const roof of PET_ROOFS) {
    const dd = distance(at, roof);
    if (dd < d) { d = dd; best = roof; }
  }
  return best;
}

function groundChoice(g: Game, p: Pet): void {
  const points = PET_GROUND[p.actor.id === "bird" ? "cat" : p.actor.id];
  p.sequence++;
  walk(g, p, points[p.sequence % points.length], p.actor.id === "snake" ? "slither" : "wander");
}

function choose(g: Game, p: Pet): void {
  const at = p.actor.root.position;
  p.sequence++;
  if (p.actor.id === "bird") {
    air(p, PET_PERCHES[p.sequence % PET_PERCHES.length], "fly", 0.8, 2.1);
  } else if (p.actor.id === "cat") {
    if (at.y > 0.3) {
      if (p.sequence % 3 === 0) air(p, roofApproach(g, p.roof), "jump", 0.8, 2.5);
      else {
        // Two points on the same roof; never cross a gap without jumping down first.
        const roof = PET_ROOFS.indexOf(p.roof);
        const other = PET_ROOFS[roof ^ 1];
        p.roof = other;
        air(p, other, "roof", 0, 0.4);
      }
    } else if (p.sequence % 3 === 1) groundChoice(g, p);
    else {
      p.roof = PET_ROOFS[(Math.floor(p.sequence / 3) % (PET_ROOFS.length / 2)) * 2];
      walk(g, p, roofApproach(g, p.roof), "flee");
    }
  } else groundChoice(g, p);
}

function arrived(g: Game, p: Pet): void {
  const mode = p.mode;
  p.duration = 0;
  p.path.length = 0;
  if (mode === "exit") {
    pendingExits.delete(p.actor.id);
    if (p.actor.id === "cat") { p.roof = PET_ROOFS[0]; air(p, p.roof, "jump", 1, 2.3); }
    else if (p.actor.id === "bird") air(p, PET_PERCHES[0], "fly", 0.8, 2);
    else groundChoice(g, p);
    return;
  }
  if (mode === "flee") { air(p, p.roof, "jump", 1, 3); return; }
  if (mode === "chase") { p.mode = "bark"; p.rest = 2.5; speak(g, p); return; }
  if (mode === "stalk") {
    const bird = get("bird");
    if (bird && bird.mode === "perch") flyHigh(bird);
  }
  p.mode = p.actor.id === "bird" ? "perch" : atRoof(p) ? "roof" : "rest";
  p.rest = p.actor.id === "bird" ? 5 + p.sequence % 4 : 3 + p.sequence % 3;
}

const atRoof = (p: Pet) => p.actor.id === "cat" && p.actor.root.position.y > 0.3;

function flyHigh(bird: Pet): void {
  let high = PET_PERCHES[0], d = Infinity;
  for (const perch of PET_PERCHES) {
    const dd = distance(bird.actor.root.position, perch);
    if (perch.y >= 3 && dd < d) { high = perch; d = dd; }
  }
  air(bird, high, "fly", 1.1, 2.6);
}

function speak(g: Game, p: Pet): void {
  if (!p.bubble) {
    p.bubble = document.createElement("div");
    p.bubble.className = "door-bubble passthrough";
    p.bubble.style.width = "auto";
    p.bubble.style.minWidth = "60px";
    p.bubble.dataset.test = `pet-bubble-${p.actor.id}`;
    p.bubble.setAttribute("role", "status");
    p.bubble.textContent = { dog: "Woof!", cat: "Meow!", bird: "Tweet!", snake: "Hiss!" }[p.actor.id];
    g.ui.appendChild(p.bubble);
  }
  p.bubbleUntil = time + 1.7;
  p.actor.react(); audio.animal(p.actor.id);
}

export function townPickables(_g: Game): THREE.Object3D[] { return cards; }
export async function townClick(g: Game, object: THREE.Object3D): Promise<void> {
  for (const p of pets) if (p.actor.card === object) { speak(g, p); return; }
}

/** Ground pets yield without joining the player's collision system or reserving a doorway. */
function yieldDog(g: Game, p: Pet): boolean {
  const at = p.actor.root.position, player = g.player.position;
  if (distance(at, player) > 1.05) return false;
  if (p.next <= time) {
    let x = at.x - player.x, z = at.z - player.z;
    if (Math.hypot(x, z) < 0.01) x = 1;
    const d = Math.hypot(x, z);
    const [tx, tz] = g.town.nav.nearestFree(at.x + x / d * 1.2, at.z + z / d * 1.2);
    walk(g, p, { x: tx, y: 0.07, z: tz }, "wander"); p.next = time + 1;
  }
  return true;
}

function step(g: Game, p: Pet, dt: number): void {
  const at = p.actor.root.position, nav = g.town.nav;
  const ox = at.x, oz = at.z;
  if (p.mode === "stalk" && time >= p.next) {
    const bird = get("bird");
    if (bird?.mode === "perch") flyHigh(bird);
    p.mode = "rest"; p.rest = 2; p.path.length = 0;
  }
  if (p.mode === "exit" || p.mode === "fly" || p.mode === "jump" || (p.mode === "roof" && p.duration > 0)) {
    p.elapsed = Math.min(p.duration, p.elapsed + dt);
    const k = p.duration ? p.elapsed / p.duration : 1;
    at.lerpVectors(p.from, p.target, k);
    at.y += Math.sin(k * Math.PI) * p.arc;
    if (k === 1) arrived(g, p);
  } else {
    // An obstacle moved onto a pet: take small outward steps, never snap its position.
    if (at.y < 0.3 && nav.collides(at.x, at.z, 0.12) && p.mode !== "recover") {
      const [x, z] = nav.nearestFree(at.x, at.z);
      p.target.set(x, 0.07, z); p.mode = "recover"; p.path.length = 0;
    }
    if (p.mode === "recover") {
      const d = at.distanceTo(p.target);
      if (d < 0.03) { p.mode = "rest"; p.rest = 0.5; }
      else at.lerp(p.target, Math.min(1, dt * 0.6 / d));
    } else {
      if (p.actor.id === "dog" && p.mode !== "pat") {
        const yielding = yieldDog(g, p);
        const near = distance(at, g.player.position);
        if (!yielding && p.mode === "follow" && time < p.followUntil && near < 9) {
          if (time >= p.next) {
            if (near > 1.8) {
              const k = 1.5 / near;
              const x = g.player.position.x + (at.x - g.player.position.x) * k;
              const z = g.player.position.z + (at.z - g.player.position.z) * k;
              // Following stays in the street/park neighbourhood, clear of building doors.
              if (x >= -25 && x <= -2 && z >= -5 && z <= 6 && !nearDoor(x, z)) {
                walk(g, p, { x, y: 0.07, z }, "follow");
              }
            } else p.path.length = 0;
            p.next = time + 0.8;
          }
        } else if (!yielding && time >= p.followAgain && near < 5 && p.mode !== "chase" && p.mode !== "bark") {
          p.followAgain = time + 35;
          if (Math.random() < 0.55) { p.mode = "follow"; p.followUntil = time + 10; p.next = 0; p.rest = 0; }
        } else if (p.mode === "follow" && (time >= p.followUntil || near >= 9)) groundChoice(g, p);
      }
      if (p.rest > 0) p.rest = Math.max(0, p.rest - dt);
      else if (p.leg < p.path.length) {
        const pt = p.path[p.leg];
        const dx = pt[0] - at.x, dz = pt[1] - at.z, d = Math.hypot(dx, dz);
        const speed = p.mode === "flee" ? 2.5 : p.mode === "chase" ? 2 : p.mode === "stalk" ? 0.25 :
          p.actor.id === "snake" ? 0.26 : p.actor.id === "cat" ? 0.75 : 1.2;
        const k = Math.min(1, dt * speed / (d || 1));
        const x = at.x + dx * k, z = at.z + dz * k;
        if (nav.clearLine(at.x, at.z, x, z, 0.12)) { at.x = x; at.z = z; at.y = 0.07; }
        if (d < 0.04) p.leg++;
        if (p.leg >= p.path.length && p.mode !== "follow") arrived(g, p);
        if (Math.hypot(at.x - ox, at.z - oz) < 0.001) p.stuck += dt; else p.stuck = 0;
        if (p.stuck >= 3) groundChoice(g, p);
      } else if (p.mode !== "follow" && p.mode !== "pat") choose(g, p);
    }
  }
  p.actor.update(dt, p.mode, Math.hypot(at.x - ox, at.z - oz) > 0.0001);
}

function nearDoor(x: number, z: number): boolean {
  for (const id in PLACES) {
    const door = PLACES[id as keyof typeof PLACES].door;
    if (Math.hypot(x - door.x, z - door.z) < 1) return true;
  }
  return false;
}

function perform(g: Game, kind: PetInteraction): boolean {
  const dog = get("dog"), cat = get("cat"), bird = get("bird"), snake = get("snake");
  let a: Pet | undefined, b: Pet | undefined;
  if (kind === "dogChasesCat") { a = dog; b = cat; }
  if (kind === "catStalksBird") { a = cat; b = bird; }
  if (a && b) {
    if (a.mode === "exit" || b.mode === "exit" || a.mode === "recover" || b.mode === "recover" ||
      a.mode === "jump" || b.mode === "jump" || a.mode === "pat") return false;
    if (!interactionReady(kind, time, last[kind], a.actor.root.position, b.actor.root.position, a.visible && b.visible)) return false;
    if (kind === "dogChasesCat") {
      cat!.roof = closestRoof(cat!.actor.root.position);
      const below = roofApproach(g, cat!.roof);
      walk(g, cat!, below, "flee"); walk(g, dog!, below, "chase");
    } else {
      if (bird!.mode !== "perch") return false;
      walk(g, cat!, { x: bird!.actor.root.position.x, y: 0.07, z: bird!.actor.root.position.z + 0.8 }, "stalk");
      cat!.next = time + 2.5;
      bird!.rest = 5;
    }
  } else if (kind === "snakeSurprisesResident" || kind === "residentPetsDog") {
    a = kind === "snakeSurprisesResident" ? snake : dog;
    if (!a || residentVisit || a.mode === "exit" || a.mode === "recover") return false;
    g.townPetResidents(residents);
    let who: Character | undefined;
    for (const c of residents) {
      if (interactionReady(kind, time, last[kind], a.actor.root.position, c.position, a.visible && visible(g, c.position, 1))) { who = c; break; }
    }
    if (!who) return false;
    g.petYield.add(who); who.stop(); who.faceTo(a.actor.root.position.x, a.actor.root.position.z);
    const pat = kind === "residentPetsDog";
    residentVisit = { who, until: time + 2.8, pat };
    who.emote(pat ? "bow" : "surprised", 2);
    if (pat) { a.mode = "pat"; a.path.length = 0; a.rest = 3; }
    else {
      const at = a.actor.root.position;
      const dx = who.position.x - at.x, dz = who.position.z - at.z, d = Math.hypot(dx, dz) || 1;
      const [x, z] = g.town.nav.nearestFree(who.position.x + dx / d * 0.9, who.position.z + dz / d * 0.9);
      void who.go(x, z);
      a.rest = 3; a.path.length = 0; a.mode = "rest";
    }
  } else return false;
  last[kind] = time;
  recent.push({ kind, t: time }); if (recent.length > 16) recent.shift();
  return true;
}

export function townUpdate(g: Game, dt: number): void {
  if (active !== g || g.seasons?.active) return;
  time += dt;
  if (residentVisit && (time >= residentVisit.until || !g.seasonsBusReady)) {
    clearResident(g);
  }
  for (let i = 0; i < pets.length; i++) {
    const p = pets[i];
    p.visible = visible(g, p.actor.root.position);
    p.tick += dt;
    if (!p.visible || g.engine.camera.position.distanceToSquared(p.actor.root.position) > 42 * 42) {
      if (p.tick < 0.1) continue;
    }
    step(g, p, p.tick); p.tick = 0;
    if (p.bubble) {
      projected.copy(p.actor.root.position).setY(p.actor.root.position.y + (p.actor.id === "dog" ? 0.95 : 0.8)).project(g.engine.camera);
      p.bubble.hidden = time > p.bubbleUntil || !p.visible;
      if (!p.bubble.hidden) {
        p.bubble.style.setProperty("--door-x", `${(projected.x + 1) * window.innerWidth / 2}px`);
        p.bubble.style.top = `${(1 - projected.y) * window.innerHeight / 2}px`;
      }
    }
  }
  checkIn -= dt;
  if (checkIn <= 0 && g.seasonsBusReady) {
    checkIn = 0.5;
    if (!perform(g, "dogChasesCat") && !perform(g, "catStalksBird") && Math.random() < 0.3) {
      if (!perform(g, "snakeSurprisesResident")) perform(g, "residentPetsDog");
    }
  }
}

/** Force the next eligible interaction; never teleport actors or bypass proximity/cooldowns. */
export function petsForce(kind: PetInteraction): boolean {
  if (!active || !active.seasonsBusReady) return false;
  for (const p of pets) p.visible = visible(active, p.actor.root.position);
  return perform(active, kind);
}

export function petsState() {
  return {
    pets: pets.map((p) => ({ id: p.actor.id, x: p.actor.root.position.x, y: p.actor.root.position.y,
      z: p.actor.root.position.z, mode: p.mode, target: { x: p.target.x, y: p.target.y, z: p.target.z } })),
    interactions: recent.map((entry) => ({ ...entry }))
  };
}
