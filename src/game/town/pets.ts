/** Released Pet Shop drawings live only in the original town. No quest, spot or save writes. */
import * as THREE from "three";
import { audio } from "../../audio/audio.ts";
import { PetCard } from "../../world/town/petCard.ts";
import type { Character } from "../../world/characters.ts";
import { PLACES } from "../../world/areas/townLayout.ts";
import type { Game } from "../game.ts";
import { PET_IDS, PETS, pendingExits, petsInTown, type PetId } from "../pets.ts";
import { petActivitiesOpen } from "../save.ts";
import { starTexture } from "./sparkles.ts";
import {
  PET_GROUND, PET_ROOFS, PET_PERCHES, PET_LOW_LANDING, PET_EXIT_START, PET_EXIT_END,
  interactionReady, chooseEncounter, PET_INTERACTIONS, type PetInteraction, type PetPoint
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
let time = 0, checkIn = 40 + Math.random() * 40;
let residentVisit: { who: Character; until: number; pat: boolean } | null = null;
interface Staging { kind: PetInteraction; started: number; next: number; forced: boolean; who: Character | null; a: Pet; b: Pet | null }
let staging: Staging | null = null;
let active: Game | null = null;
let sessionOwner: Game | null = null;
let heldForCall: PetId | null = null;
let prompt: PetId | null = null;
let finder: THREE.Sprite | null = null;
const callScreen = { x: 0, y: 0 };
const callLabels = Object.fromEntries(PET_IDS.map((id) => [id,
  { en: `Call the ${PETS[id].en}`, ja: `${PETS[id].ja}を よぶ` }])) as Record<PetId, { en: string; ja: string }>;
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
  abortStage(g);
  clearResident(g);
  for (const p of pets) { p.bubble?.remove(); p.actor.dispose(); }
  pets.length = cards.length = residents.length = 0;
  active = null;
  prompt = null; heldForCall = null;
  finder?.removeFromParent();
}

/** Also used for redraws: replace the mesh in place, keeping its route and current position. */
export function enterTown(g: Game): void {
  if (active && active !== g) leaveTown(active);
  // Visits share a director; independent games must not inherit its clock or encounter history.
  if (sessionOwner !== g) {
    sessionOwner = g;
    time = 0; checkIn = 40 + Math.random() * 40; recent.length = 0;
    for (const kind of PET_INTERACTIONS) last[kind] = -30;
  }
  if (!petActivitiesOpen(g.save) || g.seasons?.active) { leaveTown(g); return; }
  active = g;
  abortStage(g);
  clearResident(g);
  const released = petsInTown(g.save.postgame.pets).filter((id) => g.petFollow.following !== id);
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
        actor.root.quaternion.copy(old.actor.root.quaternion);
        actor.root.scale.copy(old.actor.root.scale);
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
  g.petFollow.assertInstances();
}

export function petCount(id: PetId): number {
  let count = 0;
  for (const p of pets) if (p.actor.id === id) count++;
  return count;
}

/** Transfer ownership without building another mesh. Director participants cannot retain the pet. */
export function takePet(g: Game, id: PetId): PetCard | null {
  const p = get(id);
  if (!p) return null;
  abortStage(g); clearResident(g);
  p.bubble?.remove();
  pets.splice(pets.indexOf(p), 1);
  cards.splice(cards.indexOf(p.actor.card), 1);
  pendingExits.delete(id);
  return p.actor;
}

export function petBlocked(x: number, z: number): boolean {
  for (const p of pets) {
    const at = p.actor.root.position;
    if (at.y < 0.5 && Math.hypot(at.x - x, at.z - z) < 0.65) return true;
  }
  return false;
}

export function callable(g: Game, id: PetId): boolean {
  const p = get(id), player = g.player.position;
  if (!p || p.actor.root.position.y > 0.5 || p.mode === "exit" || p.mode === "jump" || p.mode === "fly") return false;
  const at = p.actor.root.position;
  return distance(at, player) <= 2.2 && g.town.nav.clearLine(at.x, at.z, player.x, player.z, 0.12);
}
export function holdForCall(id: PetId, hold: boolean) { heldForCall = hold ? id : heldForCall === id ? null : heldForCall; }
export function callPrompt() { return prompt; }

/** Shares the existing primary bubble, after ordinary town prompts have been placed. */
export function updateCallPrompt(g: Game) {
  prompt = null;
  if (!petActivitiesOpen(g.save) || !g.seasonsBusReady || g.petFollow.following) return;
  let best = 2.2;
  for (const p of pets) {
    const d = distance(p.actor.root.position, g.player.position);
    if (d <= best && callable(g, p.actor.id)) { prompt = p.actor.id; best = d; }
  }
  const p = prompt && get(prompt);
  if (!p || !prompt) return;
  projected.copy(p.actor.root.position).setY(1.15).project(g.engine.camera);
  if (projected.z < -1 || projected.z > 1) { prompt = null; return; }
  callScreen.x = (projected.x + 1) * window.innerWidth / 2;
  callScreen.y = (1 - projected.y) * window.innerHeight / 2;
  g.hud.setTownSpotPrompt(callScreen, callLabels[prompt]);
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
  for (const p of pets) if (p.actor.card === object) {
    if (!g.petFollow.following && callable(g, p.actor.id)) await g.petFollow.call(p.actor.id);
    else speak(g, p);
    return;
  }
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
      if (p.actor.id === "dog" && p.mode !== "pat" && !isStaged(p)) {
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

function perform(g: Game, kind: PetInteraction, forced = false, stagedResident: Character | null = null): boolean {
  const dog = get("dog"), cat = get("cat"), bird = get("bird"), snake = get("snake");
  let a: Pet | undefined, b: Pet | undefined;
  if (kind === "dogChasesCat") { a = dog; b = cat; }
  if (kind === "catStalksBird") { a = cat; b = bird; }
  if (a && b) {
    if (a.mode === "exit" || b.mode === "exit" || a.mode === "recover" || b.mode === "recover" ||
      a.mode === "jump" || b.mode === "jump" || a.mode === "pat") return false;
    if (!interactionReady(kind, time, forced ? -Infinity : last[kind], a.actor.root.position, b.actor.root.position, forced || (a.visible && b.visible))) return false;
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
    if (!stagedResident) g.townPetResidents(residents);
    let who: Character | undefined;
    for (const c of stagedResident ? [stagedResident] : residents) {
      if (interactionReady(kind, time, forced ? -Infinity : last[kind], a.actor.root.position, c.position, forced || (a.visible && visible(g, c.position, 1)))) { who = c; break; }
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

const isStaged = (p: Pet) => !!staging && (staging.a === p || staging.b === p);
const busy = (p: Pet) => p.mode === "exit" || p.mode === "recover" || p.mode === "jump" || p.mode === "fly" ||
  p.mode === "chase" || p.mode === "flee" || p.mode === "stalk" || p.mode === "pat" || p.mode === "bark";
const nearCamera = (g: Game, p: Pet) => p.visible || distance(p.actor.root.position, g.player.position) <= 12;

function abortStage(g: Game): void {
  if (!staging) return;
  if (staging.who) { staging.who.stop(); g.petYield.delete(staging.who); }
  for (const p of [staging.a, staging.b]) {
    if (!p) continue;
    // Let an in-progress jump or flight finish; ground routes can stop immediately.
    if (p.mode !== "jump" && p.mode !== "fly" && p.mode !== "exit") {
      p.path.length = 0; p.mode = atRoof(p) ? "roof" : p.actor.id === "bird" ? "perch" : "rest"; p.rest = 1;
    }
  }
  staging = null;
}

function actors(kind: PetInteraction): [Pet | undefined, Pet | undefined] {
  if (kind === "dogChasesCat") return [get("dog"), get("cat")];
  if (kind === "catStalksBird") return [get("cat"), get("bird")];
  return [get(kind === "residentPetsDog" ? "dog" : "snake"), undefined];
}

function startStage(g: Game, kind: PetInteraction, forced: boolean): boolean {
  const [a, b] = actors(kind);
  const needsTwo = kind === "dogChasesCat" || kind === "catStalksBird";
  if (!a || (needsTwo && !b)) return false;
  if (a.actor.id === g.petFollow.finding || b?.actor.id === g.petFollow.finding ||
    a.actor.id === heldForCall || b?.actor.id === heldForCall) return false;
  if (!forced && (busy(a) || (b && busy(b)) || !nearCamera(g, a) || (b && !nearCamera(g, b)))) return false;
  let who: Character | null = null;
  if (!needsTwo) {
    g.townPetResidents(residents, staging?.who ?? undefined);
    let best = Infinity;
    for (const c of residents) {
      const d = distance(c.position, a.actor.root.position);
      if ((forced || visible(g, c.position, 1) || distance(c.position, g.player.position) < 12) && d < best) { who = c; best = d; }
    }
    if (!who) return false;
  }
  abortStage(g);
  if (residentVisit) clearResident(g);
  staging = { kind, a, b: b ?? null, who, forced, started: time, next: 0 };
  if (who) { g.petYield.add(who); who.stop(); }
  return true;
}

/** Actors keep their ordinary walking, flying and jumping; paths are replanned at most once a second. */
function updateStage(g: Game): void {
  const s = staging;
  if (!s) return;
  if (!g.seasonsBusReady || time - s.started >= 12 || !pets.includes(s.a) || (s.b && !pets.includes(s.b)) ||
    (s.who && (s.who.root?.parent && s.who.root.parent !== g.town.scene || g.bikeYield?.has(s.who)))) {
    abortStage(g); return;
  }
  if (s.who) {
    g.townPetResidents(residents, s.who);
    if (!residents.includes(s.who)) { abortStage(g); return; }
  }
  if (time < s.next) return;
  s.next = time + 1;
  const { a, b, who, kind } = s;
  if (a.mode === "exit" || a.mode === "recover" || a.mode === "jump" || a.mode === "fly" ||
    (b && (b.mode === "exit" || b.mode === "recover" || b.mode === "jump" || b.mode === "fly"))) return;
  if (kind === "dogChasesCat" || kind === "catStalksBird") {
    const cat = kind === "dogChasesCat" ? b! : a;
    if (atRoof(cat)) { air(cat, roofApproach(g, cat.roof), "jump", 0.8, 2.5); return; }
    if (kind === "catStalksBird") {
      const bird = b!;
      if (bird.mode !== "perch" || bird.actor.root.position.y > 1.2 || distance(bird.actor.root.position, cat.actor.root.position) > 5) {
        let low = PET_PERCHES[0];
        for (const p of PET_PERCHES) if (p.y <= 1.2 && distance(p, cat.actor.root.position) < distance(low, cat.actor.root.position)) low = p;
        if (distance(PET_LOW_LANDING, cat.actor.root.position) < distance(low, cat.actor.root.position)) low = PET_LOW_LANDING;
        air(bird, low, "fly", 0.8, 2.1); return;
      }
      bird.rest = 30;
    }
  }
  if (perform(g, kind, s.forced, who)) { staging = null; return; }
  if (!s.forced && (!nearCamera(g, a) || (b && !nearCamera(g, b)))) { abortStage(g); return; }
  if (who) {
    const at = a.actor.root.position;
    // The stroller walks toward the pet; the pet approaches too, respecting its normal speed.
    if (distance(who.position, at) > 1) {
      const [x, z] = g.town.nav.nearestFree(at.x + 0.7, at.z);
      void who.go(x, z);
      if ((a.mode !== "slither" && a.mode !== "wander") || distance(a.target, who.position) > 1) {
        walk(g, a, { x: who.position.x, y: 0.07, z: who.position.z }, a.actor.id === "snake" ? "slither" : "wander");
      }
    }
  } else if (b) {
    const second = b.actor.root.position;
    if (kind === "dogChasesCat") {
      if (a.mode !== "wander" || distance(a.target, second) > 1) walk(g, a, second, "wander");
      b.path.length = 0; b.mode = "rest"; b.rest = 30;
    } else if (a.mode !== "wander" || distance(a.target, second) > 2) {
      walk(g, a, { x: second.x, y: 0.07, z: second.z + 1 }, "wander");
    }
  }
}

export function townUpdate(g: Game, dt: number): void {
  if (active !== g || g.seasons?.active) return;
  time += dt;
  if (residentVisit && (time >= residentVisit.until || !g.seasonsBusReady)) {
    clearResident(g);
  }
  updateStage(g);
  for (let i = 0; i < pets.length; i++) {
    const p = pets[i];
    const finding = g.petFollow.finding === p.actor.id;
    const at = p.actor.root.position;
    // A pet the child is finding ("Find animal") comes down from a roof or perch to the ground near them.
    // Only then: bringing every roof pet down whenever the player passed by cancelled the natural roof
    // encounters (cat stalks bird), so they stay intact otherwise.
    if (finding && p.mode !== "exit") {
      if (isStaged(p)) abortStage(g);
      if (at.y > 0.3 && !((p.mode === "jump" || p.mode === "fly") && p.target.y < 0.3)) {
        const [x, z] = g.town.nav.nearestFree(finding ? g.player.position.x + 1.3 : at.x, finding ? g.player.position.z : 5.5);
        air(p, { x, y: 0.07, z }, p.actor.id === "bird" ? "fly" : "jump", 0.6, 2.5);
      } else if (at.y <= 0.3 && p.mode !== "jump" && p.mode !== "fly") {
        p.path.length = 0; p.mode = "rest"; p.rest = 8;
      }
    }
    p.visible = visible(g, p.actor.root.position);
    p.tick += dt;
    if (!p.visible || g.engine.camera.position.distanceToSquared(p.actor.root.position) > 42 * 42) {
      if (p.tick < 0.1) continue;
    }
    if (heldForCall !== p.actor.id && !(finding && at.y <= 0.3 && p.mode === "rest")) step(g, p, p.tick);
    else p.actor.update(p.tick, "rest", false);
    p.tick = 0;
    if (p.bubble) {
      projected.copy(p.actor.root.position).setY(p.actor.root.position.y + (p.actor.id === "dog" ? 0.95 : 0.8)).project(g.engine.camera);
      p.bubble.hidden = time > p.bubbleUntil || !p.visible;
      if (!p.bubble.hidden) {
        p.bubble.style.setProperty("--door-x", `${(projected.x + 1) * window.innerWidth / 2}px`);
        p.bubble.style.top = `${(1 - projected.y) * window.innerHeight / 2}px`;
      }
    }
  }
  const found = g.petFollow.finding && get(g.petFollow.finding);
  if (found) {
    if (!finder) {
      finder = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTexture(), transparent: true, depthWrite: false }));
      finder.name = "pet-finder-star"; finder.renderOrder = 5;
    }
    if (!finder.parent) g.town.scene.add(finder);
    finder.visible = true;
    const p = found.actor.root.position;
    finder.position.set(p.x, p.y + 1.05 + Math.sin(time * 2.2) * 0.06, p.z);
    const scale = 0.42 * (0.85 + 0.15 * Math.sin(time * 5.3));
    finder.scale.set(scale, scale, 1);
  } else if (finder) finder.visible = false;
  checkIn -= dt;
  if (checkIn <= 0 && g.seasonsBusReady && !staging && !residentVisit) {
    checkIn = 40 + Math.random() * 40;
    const available = {} as Record<PetInteraction, boolean>;
    g.townPetResidents(residents);
    for (const kind of PET_INTERACTIONS) {
      const [a, b] = actors(kind);
      const needsTwo = kind === "dogChasesCat" || kind === "catStalksBird";
      available[kind] = !!a && !busy(a) && nearCamera(g, a) && (needsTwo ? !!b && !busy(b) && nearCamera(g, b) : residents.length > 0);
    }
    if (pets.some((p) => distance(p.actor.root.position, g.player.position) <= 12)) {
      const kind = chooseEncounter(time, last, available);
      if (kind) startStage(g, kind, false);
    }
  }
}

/** Debug request stages ordinary motion; it can override cooldown and camera framing. */
export function petsForce(kind: PetInteraction): boolean {
  if (!active || !active.seasonsBusReady) return false;
  return startStage(active, kind, true);
}

export function petsState() {
  const follow = active?.petFollow.state();
  const entries = pets.map((p) => ({ id: p.actor.id, x: p.actor.root.position.x, y: p.actor.root.position.y,
    z: p.actor.root.position.z, mode: p.mode, target: { x: p.target.x, y: p.target.y, z: p.target.z } }));
  if (follow?.following && follow.area === "town" && follow.position) entries.push({ id: follow.following,
    ...follow.position, mode: "follow", target: { ...follow.position } });
  return {
    pets: entries,
    following: follow?.following ?? null,
    finding: follow?.finding ?? null,
    interactions: recent.map((entry) => ({ ...entry })),
    staging: staging ? { kind: staging.kind, elapsed: time - staging.started } : null
  };
}
