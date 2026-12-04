/**
 * The bicycle by the Stationery Store (2026-12-04 postgame). Hana needs a bicycle; the child
 * draws the wheels and frame, Hana test-rides it (the child's own wheel outlines decide how it
 * rolls: game/bike/physics.ts), the child can change it and ride again, and Finish restores
 * the bike's colour. Afterwards Hana now and then rides it round town and parks it again.
 * The bike is never parked and moving at once; one rider, one bike.
 */
import * as THREE from "three";
import { audio } from "../../audio/audio.ts";
import { buildDrawnBike, type DrawnBike } from "../../objects/drawnBike.ts";
import { openBikeDesigner } from "../../ui/bikeDesigner.ts";
import { wait } from "../../world/tween.ts";
import { bikeScale, bikeWheelbase } from "../bike/layout.ts";
import { BIKE_RUN_DISTANCE, createBikeSim, sample, type RideMetrics } from "../bike/physics.ts";
import { seatRider } from "../bike/rider.ts";
import { bendFactor, bikeRoute, PARK_CENTRE, parkingHub } from "../bike/townRoute.ts";
import { CAST } from "../cast.ts";
import type { Game } from "../game.ts";
import type { BikeDesign } from "../postgame.ts";
import { postGameOpen } from "../save.ts";
import { shopMenu } from "../toys/shopMenu.ts";
import { saveTown } from "./common.ts";
import { SOUTH_LANE_Z, townTraffic } from "./traffic.ts";

/** Hana waits west of the bike, clear of its route (which leaves and returns on the east). */
const HANA_SPOT = { x: PARK_CENTRE.x - 1.3, z: 5.45 };
const TEST = { startX: -2.2, z: SOUTH_LANE_Z };
const RIDE_MIN = 60, RIDE_SPAN = 60;

type Ride = {
  kind: "test" | "town";
  bike: DrawnBike;
  holder: THREE.Group;
  sim: ReturnType<typeof createBikeSim>;
  rider: ReturnType<typeof seatRider>;
  curve?: THREE.CatmullRomCurve3;
  length: number;
  done: () => void;
  heights: number[];
  lift: number;
};

let parked: { bike: DrawnBike; holder: THREE.Group; design: BikeDesign; facing: 1 | -1; rest: ReturnType<typeof createBikeSim>["state"] } | null = null;
let ride: Ride | null = null;
let rideIn = RIDE_MIN;
let lastTest: { metrics: RideMetrics; feedback: { en: string; ja: string } } | null = null;

const yaw = (dx: number, dz: number) => Math.atan2(-dz, dx);
/** Road top is 3 cm up, pavement 5 cm; the drawn tyre line reaches half a pen width below the contour. */
function lift(design: BikeDesign) {
  return 0.05 + (Math.max(design.rear.art.lw, design.front.art.lw) / 2) * bikeScale(design);
}

function placeHana(g: Game) {
  const c = g.cast.hana;
  if (!postGameOpen(g.save)) { c.root.removeFromParent(); return; }
  g.town.scene.add(c.root);
  c.stop();
  c.holdPosition = true;
  c.collide = null;
  c.setBase("idle");
  c.place(HANA_SPOT.x, HANA_SPOT.z, 0);
  c.faceTo(PARK_CENTRE.x, PARK_CENTRE.z);
}

/** The child's restored bike in its spot (facing east or west), or the original grey one. */
function showParked(g: Game) {
  const design = g.save.postgame.bike.design;
  const restored = g.save.postgame.bike.restored && !!design;
  for (const child of g.town.bike.children) child.visible = !restored;
  if (!restored) { removeParked(); return; }
  if (!parked || parked.design !== design) {
    removeParked();
    const bike = buildDrawnBike(design!, g.town.spotUniforms("bike"));
    const holder = new THREE.Group();
    holder.name = "child-bike";
    holder.add(bike.group);
    parked = { bike, holder, design: design!, facing: 1, rest: createBikeSim(design!).state };
  }
  const wb = bikeWheelbase(parked.design);
  const hub = parkingHub(wb, parked.facing);
  parked.holder.position.set(hub.x, lift(parked.design), hub.z);
  parked.holder.rotation.y = parked.facing > 0 ? 0 : Math.PI;
  parked.bike.applyState(parked.rest);
  parked.bike.group.position.x = 0;
  parked.holder.visible = true;
  g.town.scene.add(parked.holder);
  g.town.setBikeParked(true);
  for (const child of g.town.bike.children) child.visible = false;
}

function removeParked() {
  if (!parked) return;
  parked.holder.removeFromParent();
  parked.bike.dispose();
  parked = null;
}

function startRide(g: Game, kind: "test" | "town", design: BikeDesign, bike: DrawnBike, holder: THREE.Group): Promise<void> {
  const wb = bikeWheelbase(design);
  const curve = kind === "town" ? bikeRoute(wb) : undefined;
  const length = curve ? curve.getLength() : BIKE_RUN_DISTANCE;
  const sim = createBikeSim(design, length);
  const rider = seatRider(bike, CAST.hana.look);
  g.cast.hana.root.visible = false;
  return new Promise((done) => {
    ride = { kind, bike, holder, sim, rider, curve, length, done, heights: [], lift: lift(design) };
    poseRide(ride);
  });
}

function poseRide(r: Ride) {
  const s = r.sim.state;
  r.bike.applyState(s);
  r.bike.group.position.x = -s.x;
  if (r.curve) {
    const u = Math.min(1, s.x / r.length);
    const p = r.curve.getPointAt(u), t = r.curve.getTangentAt(u);
    r.holder.position.set(p.x, r.lift, p.z);
    r.holder.rotation.y = yaw(t.x, t.z);
  } else {
    r.holder.position.set(TEST.startX - s.x, r.lift, TEST.z);
    r.holder.rotation.y = Math.PI;
  }
  r.rider.pose();
}

function endRide(g: Game) {
  const r = ride;
  if (!r) return;
  ride = null;
  r.rider.dispose();
  townTraffic.release("bike");
  g.cast.hana.root.visible = true;
  r.done();
}

/** Someone just ahead of the front wheel: wait (never ride through people). */
function blocked(g: Game, r: Ride): boolean {
  const front = r.bike.frontWheel.getWorldPosition(new THREE.Vector3());
  const ahead = new THREE.Vector3(1, 0, 0).applyQuaternion(r.holder.quaternion);
  const people = [g.player, ...Object.values(g.cast)].filter((c) => c !== g.cast.hana && c.root.parent === g.town.scene && c.root.visible);
  return people.some((c) => {
    const dx = c.position.x - front.x, dz = c.position.z - front.z;
    const along = dx * ahead.x + dz * ahead.z;
    return along > -0.2 && along < 1.4 && Math.abs(dx * ahead.z - dz * ahead.x) < 0.7;
  });
}

async function waitForRoad(owner: "bike", span: { minX: number; maxX: number }) {
  for (let i = 0; i < 120 && !townTraffic.request(owner, span, performance.now()); i++) await wait(0.5);
}

/** One side-on test ride of the design in the south lane. Returns the measured ride. */
async function testRide(g: Game, design: BikeDesign) {
  await waitForRoad("bike", { minX: TEST.startX - BIKE_RUN_DISTANCE - 3, maxX: TEST.startX + 2 });
  if (parked) parked.holder.visible = false;
  const bike = buildDrawnBike(design);
  const holder = new THREE.Group();
  holder.name = "test-bike";
  holder.add(bike.group);
  g.town.scene.add(holder);
  // Hana walks to the bike and gets on.
  const c = g.cast.hana;
  c.root.visible = true;
  await c.walkTo(TEST.startX + 0.3, TEST.z - 0.6);
  audio.pop(1.1);
  const riding = startRide(g, "test", design, bike, holder);
  // Side-on from above the low houses across the street (they stand between z 10.7 and 13.7).
  g.townView = { pos: new THREE.Vector3(TEST.startX, 4.6, TEST.z + 4.3), look: new THREE.Vector3(TEST.startX, 0.6, TEST.z) };
  await riding;
  const measured = sample(design);
  lastTest = { metrics: measured.metrics, feedback: measured.feedback };
  // Hana gets off beside the bike.
  c.place(holder.position.x, TEST.z - 0.7, 0);
  await wait(0.6);
  holder.removeFromParent();
  bike.dispose();
  if (parked) parked.holder.visible = true;
  return measured;
}

export async function run(g: Game, _index: number): Promise<void> {
  const pg = g.save.postgame.bike;
  g.townView = { pos: new THREE.Vector3(PARK_CENTRE.x, 3.4, PARK_CENTRE.z + 6.0), look: new THREE.Vector3(PARK_CENTRE.x, 0.8, PARK_CENTRE.z) };
  if (ride) return;
  if (!pg.design && !pg.restored) {
    await g.say("hana", "I need a bicycle!", "じてんしゃが ほしいな！");
    await g.say("hana", "Can you make one?", "つくってくれる？");
  } else if (pg.restored) {
    const pick = await shopMenu<"change">(g.ui, ["Change the bicycle?", "じてんしゃを なおす？"], [
      { value: "change", test: "bike-change", label: ["Change My Bicycle", "じてんしゃを なおす"] }
    ], { cancel: ["Not now", "またね"] });
    if (!pick) return;
  }
  let design = pg.design ?? undefined;
  let rode = false;
  for (;;) {
    const next = await openBikeDesigner(g.ui, { design, touchpadPen: g.save.settings.touchpadPen });
    if (!next) {
      if (!rode) return;
    } else {
      design = next;
      pg.design = next;
      saveTown(g);
      const measured = await testRide(g, next);
      rode = true;
      g.townView = { pos: new THREE.Vector3(TEST.startX - 6, 2.2, TEST.z + 6), look: new THREE.Vector3(TEST.startX - 8, 0.8, TEST.z) };
      g.hud.say(measured.feedback.en, measured.feedback.ja, 3200);
      await g.say("hana", measured.feedback.en, measured.feedback.ja);
    }
    const choice = await shopMenu<"again" | "change" | "finish">(g.ui, ["What next?", "つぎは どうする？"], [
      { value: "again", test: "bike-again", label: ["Ride Again", "もういちど のる"] },
      { value: "change", test: "bike-redesign", label: ["Change My Bicycle", "じてんしゃを なおす"] },
      { value: "finish", test: "bike-finish", label: ["Finish", "おわり"] }
    ], { cancel: false });
    if (choice === "again" && design) {
      const measured = await testRide(g, design);
      g.hud.say(measured.feedback.en, measured.feedback.ja, 3200);
      await g.say("hana", measured.feedback.en, measured.feedback.ja);
      continue;
    }
    if (choice === "change") continue;
    break;
  }
  // Finish: Hana thanks the child, colour spreads over the bike in its spot.
  placeHana(g);
  await g.say("hana", "Thank you! I like my bicycle!", "ありがとう！ この じてんしゃ だいすき！");
  const first = !pg.restored;
  pg.restored = true;
  showParked(g);
  g.townView = { pos: new THREE.Vector3(PARK_CENTRE.x, 2.6, PARK_CENTRE.z + 4.4), look: new THREE.Vector3(PARK_CENTRE.x, 0.6, PARK_CENTRE.z) };
  if (first) {
    g.town.setSpotRestored("bike", false);
    audio.magic();
    await g.town.restoreSpot("bike");
  }
  saveTown(g);
  rideIn = RIDE_MIN;
}

export function enterTown(g: Game): void {
  snap(g);
  placeHana(g);
  showParked(g);
  rideIn = RIDE_MIN * 0.5 + Math.random() * RIDE_SPAN * 0.5;
}

function snap(g: Game) {
  if (ride) {
    const r = ride;
    endRide(g);
    if (r.kind === "test") { r.holder.removeFromParent(); r.bike.dispose(); }
  }
  if (parked) parked.facing = 1;
  g.town.setBikeParked(true);
}

export function leaveTown(g: Game): void {
  snap(g);
}

export function townUpdate(g: Game, dt: number): void {
  if (ride) {
    const r = ride;
    if (!blocked(g, r)) {
      const slow = r.curve ? bendFactor(r.curve, r.sim.state.x, r.length) : 1;
      r.sim.step(dt * slow);
      r.heights.push(r.sim.state.frameY);
      if (r.heights.length > 600) r.heights.shift();
    }
    poseRide(r);
    if (r.kind === "test" && g.townView) {
      const x = r.holder.position.x;
      g.townView.pos.x = x - 0.5;
      g.townView.look.x = x - 0.5;
    }
    if (r.sim.state.done) {
      if (r.kind === "town") {
        parked!.facing = -1;
        endRide(g);
        showParked(g);
        placeHana(g);
      } else endRide(g);
    }
    return;
  }
  if (!parked || g.scripting || !g.save.postgame.bike.restored) return;
  if ((rideIn -= dt) > 0) return;
  void townRide(g);
}

async function townRide(g: Game) {
  if (!parked || ride) return;
  if (!townTraffic.request("bike", { minX: -60, maxX: 60 }, performance.now())) { rideIn = 6; return; }
  rideIn = RIDE_MIN + Math.random() * RIDE_SPAN;
  const p = parked;
  const c = g.cast.hana;
  // Turn the bike round by hand if it was left facing west, then get on.
  if (p.facing < 0) {
    const from = p.holder.rotation.y;
    for (let k = 0; k <= 1; k += 1 / 30) {
      p.holder.rotation.y = from + Math.PI * k;
      const hub = { x: PARK_CENTRE.x - Math.cos(p.holder.rotation.y) * bikeWheelbase(p.design) / 2, z: PARK_CENTRE.z + Math.sin(p.holder.rotation.y) * bikeWheelbase(p.design) / 2 };
      p.holder.position.set(hub.x, lift(p.design), hub.z);
      await wait(1 / 30);
      if (parked !== p) { townTraffic.release("bike"); return; }
    }
    p.facing = 1;
  }
  c.faceTo(PARK_CENTRE.x, PARK_CENTRE.z);
  await wait(0.5);
  if (parked !== p || ride) { townTraffic.release("bike"); return; }
  g.town.setBikeParked(false);
  for (const child of g.town.bike.children) child.visible = false;
  await startRide(g, "town", p.design, p.bike, p.holder);
}

export function townPickables(_g: Game): THREE.Object3D[] { return []; }
export async function townClick(_g: Game, _object: THREE.Object3D): Promise<void> {}

/** Debug/test surface. */
export const bikeDebug = {
  state: () => ({
    riding: ride?.kind ?? null,
    x: ride?.sim.state.x ?? 0,
    parked: !!parked?.holder.visible && !ride,
    facing: parked?.facing ?? 0,
    bikes: 0,
    lastTest: lastTest ? { bumpiness: lastTest.metrics.heightRms, pitch: lastTest.metrics.pitchRms, feedback: lastTest.feedback.en } : null
  }),
  rideSoon: () => { rideIn = 0; }
};
