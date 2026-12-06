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
import { TEST_RIDE, testRideView } from "../bike/testView.ts";
import { bendFactor, bikeRoute, PARK_CENTRE, parkingHub } from "../bike/townRoute.ts";
import { CAST } from "../cast.ts";
import type { Game } from "../game.ts";
import type { BikeDesign } from "../postgame.ts";
import { postGameOpen } from "../save.ts";
import { shopMenu } from "../toys/shopMenu.ts";
import { saveTown } from "./common.ts";
import { townTraffic } from "./traffic.ts";

/** Hana waits west of the bike, clear of its route (which leaves and returns on the east). */
const HANA_SPOT = { x: PARK_CENTRE.x - 1.3, z: 5.45 };
/** The seated rider's head above the saddle. */
const RIDER_ABOVE_SADDLE = 0.95;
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
  /** Forward speed, smoothed. */
  speed: number;
  lift: number;
};

let parked: { bike: DrawnBike; holder: THREE.Group; design: BikeDesign; facing: 1 | -1; rest: ReturnType<typeof createBikeSim>["state"] } | null = null;
let ride: Ride | null = null;
let rideIn = RIDE_MIN;
/** The test bike and the camera that follows it, from before the ride until the child chooses what next. */
let test: { bike: DrawnBike; holder: THREE.Group; height: number; length: number; centre: number } | null = null;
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
    ride = { kind, bike, holder, sim, rider, curve, length, done, speed: 0, lift: lift(design) };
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
    r.holder.position.set(TEST_RIDE.startX + s.x, r.lift, TEST_RIDE.z);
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

/** Keep the whole test bike in view; the same camera serves the start, the ride and the feedback. */
function followTest(g: Game) {
  if (!test || !g.townView) return;
  // The camera eases towards its goal: aim ahead by the distance it trails at this speed.
  const lead = ride?.kind === "test" ? ride.speed / g.engine.camEase : 0;
  const view = testRideView(test.holder.position.x + test.centre + lead, test.height, test.length);
  g.townView.pos.copy(view.pos);
  g.townView.look.copy(view.look);
}

function clearTest() {
  if (!test) return;
  test.holder.removeFromParent();
  test.bike.dispose();
  test = null;
  if (parked) parked.holder.visible = true;
}

/** One side-on test ride of the design. The bike stays where it stopped until `clearTest`. */
async function testRide(g: Game, design: BikeDesign) {
  clearTest();
  await waitForRoad("bike", { minX: TEST_RIDE.startX - 2, maxX: TEST_RIDE.startX + BIKE_RUN_DISTANCE + 3 });
  if (parked) parked.holder.visible = false;
  const bike = buildDrawnBike(design);
  const holder = new THREE.Group();
  holder.name = "test-bike";
  holder.add(bike.group);
  g.town.scene.add(holder);
  const sim = createBikeSim(design);
  bike.applyState(sim.state);
  holder.position.set(TEST_RIDE.startX, lift(design), TEST_RIDE.z);
  const measured = sample(design);
  // Room for the rider above the saddle and for the bounce of these wheels.
  const box = new THREE.Box3().setFromObject(holder);
  const saddle = bike.seatAnchor.getWorldPosition(new THREE.Vector3()).y;
  test = {
    bike, holder,
    height: Math.max(box.max.y, saddle + RIDER_ABOVE_SADDLE) + measured.metrics.heightPeakToPeak,
    length: box.max.x - box.min.x,
    centre: (box.max.x + box.min.x) / 2 - TEST_RIDE.startX
  };
  g.townView = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  followTest(g);
  // Hana walks to the bike and gets on.
  const c = g.cast.hana;
  c.root.visible = true;
  const walk = c.speed;
  c.speed = 2.8;
  await c.walkTo(TEST_RIDE.startX + 0.3, TEST_RIDE.z - 0.6);
  c.speed = walk;
  audio.pop(1.1);
  await startRide(g, "test", design, bike, holder);
  lastTest = { metrics: measured.metrics, feedback: measured.feedback };
  // Hana gets off and stands behind her bike.
  c.place(holder.position.x + test.centre, TEST_RIDE.z - 0.6, 0);
  await wait(0.6);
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
  const tryOut = async (design: BikeDesign) => {
    const { feedback } = await testRide(g, design);
    g.hud.say(feedback.en, feedback.ja, 3200);
    await g.say("hana", feedback.en, feedback.ja);
  };
  for (;;) {
    const next = await openBikeDesigner(g.ui, { design, touchpadPen: g.save.settings.touchpadPen });
    if (next) {
      design = next;
      pg.design = next;
      saveTown(g);
      await tryOut(next);
      rode = true;
    } else if (!rode) return;
    let choice: "again" | "change" | "finish" | null;
    do {
      choice = await shopMenu<"again" | "change" | "finish">(g.ui, ["What next?", "つぎは どうする？"], [
        { value: "again", test: "bike-again", label: ["Ride Again", "もういちど のる"] },
        { value: "change", test: "bike-redesign", label: ["Change My Bicycle", "じてんしゃを なおす"] },
        { value: "finish", test: "bike-finish", label: ["Finish", "おわり"] }
      ], { cancel: false });
      if (choice === "again" && design) await tryOut(design);
    } while (choice === "again");
    if (choice !== "change") break;
  }
  // Finish (2026-12-06): Hana thanks the child beside the bike she just rode, in the test camera's
  // shot, so she never speaks from off-screen. Then a short fade takes the scene to the parking
  // spot, where colour spreads over the bike. (Before, she was put back at her spot while the
  // camera still looked at the test lane: she vanished just before her line.)
  await thankBesideBike(g);
  const first = !pg.restored;
  pg.restored = true;
  const parkView = { pos: new THREE.Vector3(PARK_CENTRE.x - 0.6, 2.6, PARK_CENTRE.z + 4.4), look: new THREE.Vector3(PARK_CENTRE.x - 0.6, 0.6, PARK_CENTRE.z) };
  await g.fadeTo(() => {
    clearTest();
    placeHana(g);
    showParked(g);
    g.townView = parkView;
    g.engine.focus(parkView.pos, parkView.look, true);
  });
  g.cast.hana.faceTo(parkView.pos.x, parkView.pos.z);
  if (first) {
    g.town.setSpotRestored("bike", false);
    audio.magic();
    await g.town.restoreSpot("bike");
  }
  saveTown(g);
  rideIn = RIDE_MIN;
}

/** West of the stopped test bike, clear of it, both in one side-on shot; she faces the camera. */
export function thankSpot(t: { x: number; centre: number; length: number }) {
  return { x: t.x + t.centre - t.length / 2 - 0.5, z: TEST_RIDE.z + 0.15 };
}

async function thankBesideBike(g: Game) {
  const c = g.cast.hana;
  if (!test) {
    placeHana(g);
    await g.say("hana", "Thank you! I like my bicycle!", "ありがとう！ この じてんしゃ だいすき！");
    return;
  }
  const spot = thankSpot({ x: test.holder.position.x, centre: test.centre, length: test.length });
  // Frame the bike and the space beside it where she will stand (about 0.9 m more to the west).
  const span = test.length + 1.0;
  const view = testRideView(spot.x + span / 2 - 0.4, test.height, span);
  g.townView = { pos: new THREE.Vector3(view.pos.x, view.pos.y, view.pos.z), look: new THREE.Vector3(view.look.x, view.look.y, view.look.z) };
  c.root.visible = true;
  c.collide = null;
  // She got off behind the bike: go round its back wheel, never through it.
  await c.walkTo(spot.x, c.position.z);
  await c.walkTo(spot.x, spot.z);
  c.faceTo(view.pos.x, view.pos.z);
  await wait(0.25);
  await g.say("hana", "Thank you! I like my bicycle!", "ありがとう！ この じてんしゃ だいすき！");
  c.emote("cheer", 1.4);
  audio.pop(1.3);
  await wait(1.2);
}

export function enterTown(g: Game): void {
  snap(g);
  placeHana(g);
  showParked(g);
  rideIn = RIDE_MIN * 0.5 + Math.random() * RIDE_SPAN * 0.5;
}

function snap(g: Game) {
  if (ride) {
    endRide(g);
  }
  clearTest();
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
      const before = r.sim.state.x;
      r.sim.step(dt * slow);
      if (dt > 0) r.speed += ((r.sim.state.x - before) / dt - r.speed) * Math.min(1, dt * 4);
    }
    poseRide(r);
    if (r.kind === "test") followTest(g);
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
    lastTest: lastTest ? { bumpiness: lastTest.metrics.heightRms, pitch: lastTest.metrics.pitchRms, feedback: lastTest.feedback.en } : null
  }),
  rideSoon: () => { rideIn = 0; },
  /**
   * Hana and the bike she thanks the child for, as the camera sees them now (2026-12-06): her
   * feet and head and the bike's ends in frame, her visible, and her clear of the bike.
   */
  thankSight: (g: Game) => {
    const { camera } = g.engine;
    camera.updateMatrixWorld();
    const c = g.cast.hana;
    const inFrame = (p: THREE.Vector3) => { const n = p.clone().project(camera); return Math.abs(n.x) <= 1 && Math.abs(n.y) <= 1 && n.z < 1; };
    const s = c.look.scale ?? 1;
    const hana = [new THREE.Vector3(c.position.x, 0.05, c.position.z), new THREE.Vector3(c.position.x, 1.05 * s, c.position.z)];
    const bikeObject = test?.holder ?? parked?.holder ?? null;
    const box = bikeObject ? new THREE.Box3().setFromObject(bikeObject) : null;
    const bikeEnds = box ? [new THREE.Vector3(box.min.x, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2), new THREE.Vector3(box.max.x, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2)] : [];
    const clear = !box || !box.clone().expandByScalar(0.05).containsPoint(new THREE.Vector3(c.position.x, 0.6, c.position.z));
    return {
      hanaVisible: c.root.visible && c.root.parent === g.town.scene,
      hanaInFrame: hana.every(inFrame),
      bikeInFrame: bikeEnds.length > 0 && bikeEnds.every(inFrame),
      clear
    };
  },
  /**
   * What the camera really sees of the test bike: rays from the camera to its corners, wheels'
   * ground contacts and the rider's head. `blocked` names anything in between.
   */
  testSight: (g: Game) => {
    if (!test) return null;
    const { camera } = g.engine;
    camera.updateMatrixWorld();
    const { holder, centre, length, height } = test;
    const x = holder.position.x + centre, z = holder.position.z;
    const own = new Set<THREE.Object3D>();
    holder.traverse((o) => own.add(o));
    g.cast.hana.root.traverse((o) => own.add(o));
    const shown = (o: THREE.Object3D | null): boolean => !o || (o.visible && shown(o.parent));
    const ray = new THREE.Raycaster();
    ray.camera = camera;
    let inFrame = true;
    const blocked: string[] = [];
    for (const dx of [-length / 2, 0, length / 2]) for (const y of [0.06, height / 2, height]) {
      const p = new THREE.Vector3(x + dx, y, z);
      const ndc = p.clone().project(camera);
      if (Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1) inFrame = false;
      const to = p.clone().sub(camera.position);
      ray.set(camera.position, to.clone().normalize());
      ray.far = to.length() - 0.05;
      const hit = ray.intersectObjects(g.town.scene.children, true).find((h) => h.object instanceof THREE.Mesh && shown(h.object) && !own.has(h.object) &&
        (h.object.material as THREE.Material).visible !== false);
      if (hit) blocked.push(`${hit.object.name || hit.object.parent?.name || "mesh"} at ${hit.point.toArray().map((n) => n.toFixed(1)).join(",")}`);
    }
    return { x, inFrame, blocked };
  }
};
