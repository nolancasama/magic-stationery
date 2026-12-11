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
import { PAVEMENT, STREET } from "../../world/areas/townLayout.ts";
import type { Character } from "../../world/characters.ts";
import { asideSpot, distToPath, samplePath, type P2 } from "../bike/clearance.ts";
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
  wheelbase: number;
  /** Who is in front of the front wheel now, and for how long (s). */
  blocker: Character | null;
  blockedFor: number;
  /** Seconds to the next look along the way ahead. */
  look: number;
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
    ride = { kind, bike, holder, sim, rider, curve, length, done, speed: 0, lift: lift(design), wheelbase: wb, blocker: null, blockedFor: 0, look: 0 };
    poseRide(ride);
    guardPeople(g);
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
  measureZone(r.holder);
}

/**
 * The moving bike and rider's footprint in the bike's own frame (an oriented box: a world box
 * round a bike on a bend takes in empty corners beside it), and the world-to-bike transform.
 * Updated each frame of a ride from the meshes' bounding boxes (a few dozen).
 */
const bikeZone = new THREE.Box3();
const zoneInverse = new THREE.Matrix4();
const zoneTmp = new THREE.Box3(), zoneMatrix = new THREE.Matrix4(), zonePoint = new THREE.Vector3();
function measureZone(holder: THREE.Object3D) {
  holder.updateMatrixWorld(true);
  zoneInverse.copy(holder.matrixWorld).invert();
  bikeZone.makeEmpty();
  holder.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    bikeZone.union(zoneTmp.copy(mesh.geometry.boundingBox!).applyMatrix4(zoneMatrix.multiplyMatrices(zoneInverse, mesh.matrixWorld)));
  });
}
/** People whose step check also refuses the bike while it rides: their own check, and the wrapper. */
const guarded = new Map<Character, { own: Character["collide"]; wrap: NonNullable<Character["collide"]> }>();

/** How far the world point (x, z) is from the bike's footprint (0 inside). */
function fromBike(x: number, z: number) {
  if (bikeZone.isEmpty()) return Infinity;
  const p = zonePoint.set(x, 0, z).applyMatrix4(zoneInverse);
  const cx = Math.max(bikeZone.min.x, Math.min(p.x, bikeZone.max.x)), cz = Math.max(bikeZone.min.z, Math.min(p.z, bikeZone.max.z));
  return Math.hypot(p.x - cx, p.z - cz);
}

/**
 * While a ride is on, nobody walks or steers into the bike (the bike only checks in front of
 * itself; people used to walk through its side): every person's own step check also refuses a
 * step that brings them closer than their radius to it. Steps away are always allowed.
 */
function guardPeople(g: Game) {
  for (const c of people(g)) {
    if (guarded.has(c)) continue;
    const own = c.collide;
    const wrap = (x: number, z: number, radius: number) => !!own?.(x, z, radius) ||
      (!!ride && fromBike(x, z) < radius && fromBike(x, z) < fromBike(c.position.x, c.position.z));
    guarded.set(c, { own, wrap });
    c.collide = wrap;
  }
}

function unguardPeople() {
  // A check someone else has replaced meanwhile is theirs now (a left-over wrapper is harmless: it asks `ride`).
  for (const [c, { own, wrap }] of guarded) if (c.collide === wrap) c.collide = own;
  guarded.clear();
}

function endRide(g: Game) {
  const r = ride;
  if (!r) return;
  ride = null;
  r.rider.dispose();
  townTraffic.release("bike");
  releaseAside(g);
  unguardPeople();
  g.cast.hana.root.visible = true;
  r.done();
}

// ------------------------------------------------------------ people on the way (2026-12-10)
// Before: anyone in front of the front wheel stopped the bike until they moved, and a stroller
// stopped by the activity (or a child standing still) never did, so the ride waited for ever.
// Now the bike still never rides through anyone, but whoever is on its way steps aside: the
// test lane is cleared before Hana gets on, people a few metres ahead are asked to move while
// she rides, and someone who has not moved after a few seconds is put beside the way.

/** Wait this long (s) behind someone before asking them to step aside. */
const STEP_ASIDE_AFTER = 0.35;
/** A walk aside that has not arrived by now ends where it should have. */
const WALK_ASIDE_LIMIT = 4;
/** Backstop (s): whoever still blocks is put aside at once. */
const PLACE_AFTER = 7;
/** The player steering in front of the bike is left to move first for this long (s). */
const PLAYER_PATIENCE = 6;
/** How far ahead of the front wheel the way is kept clear (m), and how wide (each side). */
const LOOK_AHEAD = 3.5, WAY_HALF = 0.75;

/** People standing aside, where they were sent, and whether they are still walking there. */
const aside = new Map<Character, { to: P2; walking: boolean }>();
/** Walks aside asked of each person this ride. */
const walks = new Map<Character, number>();
const recovery = { stepped: 0, placed: 0, log: [] as string[] };
/** The recovery log keeps its last 200 lines (a long class session never grows it further). */
function note(line: string) {
  recovery.log.push(line);
  if (recovery.log.length > 200) recovery.log.splice(0, recovery.log.length - 200);
}

/** Everyone the bike must not ride through: all but its rider. */
function people(g: Game): Character[] {
  return [g.player, ...Object.values(g.cast)].filter((c) => c !== g.cast.hana && c.root.parent === g.town.scene && c.root.visible);
}

function nameOf(g: Game, c: Character) {
  return c === g.player ? "player" : Object.entries(g.cast).find(([, o]) => o === c)?.[0] ?? "someone";
}

/**
 * Within 0.7 m of the next 1.4 m of the way ahead of the front wheel (from 0.2 m behind it).
 * On the straight test lane this is the box the bike always waited for. It follows the route
 * through bends (a straight box swept off the town loop's tight U-turn, onto spots that are
 * clear of the route, so someone sent there still blocked).
 */
function inFront(r: Ride, p: P2, ahead = frontWay(r)): boolean {
  return distToPath(p, ahead) < 0.7;
}
function frontWay(r: Ride): P2[] {
  const s = r.sim.state.x + r.wheelbase;
  return samplePath((d) => wayAt(r, d), s - 0.2, s + 1.4, 0.2);
}

/**
 * Someone just ahead of the front wheel, or right beside the bike (someone stepping aside
 * backwards along its side), or null: never ride through people. Nine route points a frame.
 */
function blocker(g: Game, r: Ride): Character | null {
  const ahead = frontWay(r);
  return people(g).find((c) => inFront(r, c.position, ahead) || fromBike(c.position.x, c.position.z) < c.radius + 0.05) ?? null;
}

/** The rear hub's point `d` metres along the ride. */
function wayAt(r: Ride, d: number): P2 {
  if (r.curve) {
    const p = r.curve.getPointAt(Math.min(1, Math.max(0, d / r.length)));
    return { x: p.x, z: p.z };
  }
  return { x: TEST_RIDE.startX + d, z: TEST_RIDE.z };
}

/**
 * The way still to ride (front wheel included), every 0.3 m: a spot 1 m from these points is
 * at least 0.98 m from the way, clear of `inFront` (0.7) and of the look ahead (0.75).
 */
function wayLeft(r: Ride): P2[] {
  return samplePath((d) => wayAt(r, d), Math.max(0, r.sim.state.x - 0.5), r.length + r.wheelbase + 0.6, 0.3);
}

/** The test ride's road strip: the lane and everything between it and the camera. */
const TEST_STRIP = { minX: TEST_RIDE.startX - 1.5, maxX: TEST_RIDE.startX + BIKE_RUN_DISTANCE + 3, minZ: STREET.minZ - 0.25, maxZ: PAVEMENT.south.maxZ };
const inTestStrip = (p: P2) => p.x > TEST_STRIP.minX && p.x < TEST_STRIP.maxX && p.z > TEST_STRIP.minZ && p.z < TEST_STRIP.maxZ;

/**
 * The pavement round the bike stall, where Hana waits beside the parked bike and the player
 * stands to use it: never a spot aside. Someone sent there was wedged between them and the
 * bike and, in about one run in fifteen, could not stroll on after the activity.
 */
const PARK_POCKET = { minX: PARK_CENTRE.x - 2.0, maxX: PARK_CENTRE.x + 1.6, minZ: 4.3, maxZ: STREET.minZ + 0.1 };
const inParkPocket = (p: P2) => p.x > PARK_POCKET.minX && p.x < PARK_POCKET.maxX && p.z > PARK_POCKET.minZ && p.z < PARK_POCKET.maxZ;

const free = (g: Game) => (p: P2) => !g.town.nav.collides(p.x, p.z, 0.34);

/** Where everyone else is, or is going to stand. */
function othersThan(g: Game, c: Character, extra: P2[] = []): P2[] {
  // Hana's own spot is kept free even while she rides (she goes back to it), or someone put
  // there is wedged between her and the parked bike and cannot stroll on afterwards.
  const out: P2[] = [...extra, HANA_SPOT, { x: HANA_SPOT.x + 0.5, z: HANA_SPOT.z }, { x: g.cast.hana.position.x, z: g.cast.hana.position.z }];
  for (const o of people(g)) if (o !== c) out.push(aside.get(o)?.to ?? { x: o.position.x, z: o.position.z });
  return out;
}

/** A spot beside `path` for `c`; failing that, the nearest walkable ground off the way. */
function spotFor(g: Game, c: Character, path: P2[], opts: { side?: 1 | -1; keepOut?: (p: P2) => boolean; extra?: P2[] } = {}): P2 {
  const from = { x: c.position.x, z: c.position.z };
  const keepOut = (p: P2) => inParkPocket(p) || !!opts.keepOut?.(p);
  const spot = asideSpot(from, path, free(g), othersThan(g, c, opts.extra), { side: opts.side, keepOut }) ??
    // Crowded: closer to others, and further off (up to 6 m).
    asideSpot(from, path, free(g), othersThan(g, c, opts.extra), { side: opts.side, keepOut, apart: 0.6, far: true });
  if (spot) return spot;
  // Nothing fits (never seen in the town): the nearest free ground 3 m off the way.
  const [x, z] = g.town.nav.nearestFree(from.x, from.z + (from.z < STREET.z ? -3 : 3));
  return { x, z };
}

/**
 * Send `c` to `to` by their own walk (the town's route planner). A walk that has not arrived in
 * time ends there only if they are still in the way (`inWay`): a player who walked off is left be.
 */
async function walkAside(g: Game, c: Character, to: P2, inWay: (p: P2) => boolean) {
  // Bounded: after two walks in one ride, someone still on the way is stood aside at once.
  const n = (walks.get(c) ?? 0) + 1;
  walks.set(c, n);
  if (n > 2) { putAside(g, c, to); return; }
  const entry = { to, walking: true };
  aside.set(c, entry);
  if (c !== g.player) g.bikeYield.add(c);
  if (c.benchSeat !== null) c.standUp();
  recovery.stepped++;
  note(`${nameOf(g, c)}: ${c.position.x.toFixed(1)},${c.position.z.toFixed(1)} -> ${to.x.toFixed(1)},${to.z.toFixed(1)}`);
  await Promise.race([c.go(to.x, to.z), wait(WALK_ASIDE_LIMIT)]);
  const short = Math.hypot(c.position.x - to.x, c.position.z - to.z) > 0.45;
  if (aside.get(c) !== entry) {
    // The ride is over (or left): nobody is held any more, but nobody is left stranded either.
    if (short && stranded(c)) { c.stop(); standAt(c, to); note(`${nameOf(g, c)}: settled at ${to.x.toFixed(1)},${to.z.toFixed(1)}`); }
    return;
  }
  entry.walking = false;
  if (short && (inWay({ x: c.position.x, z: c.position.z }) || stranded(c))) putAside(g, c, to);
}

/**
 * Stopped short somewhere they should not stay: in the bike-stall pocket, or touching scenery by
 * their own step check (seen: a walk aside stopped by a post in the pocket, then Hana, placed back
 * at her spot, pushed the child into the post's margin, and every later step was refused).
 */
function stranded(c: Character) {
  return inParkPocket(c.position) || !!c.collide?.(c.position.x, c.position.z, c.radius);
}

function standAt(c: Character, to: P2) {
  c.place(to.x, to.z, c.root.rotation.y);
  c.faceTo(to.x, to.z < STREET.z ? STREET.z : to.z + 1);
}

/** The bounded fallback: stand them at their spot now (only people still in the way). */
function putAside(g: Game, c: Character, to: P2) {
  c.stop();
  standAt(c, to);
  const entry = aside.get(c);
  if (entry) { entry.to = to; entry.walking = false; } else aside.set(c, { to, walking: false });
  if (c !== g.player) g.bikeYield.add(c);
  recovery.placed++;
  note(`${nameOf(g, c)}: placed at ${to.x.toFixed(1)},${to.z.toFixed(1)}`);
}

function releaseAside(g: Game) {
  aside.clear();
  walks.clear();
  g.bikeYield.clear();
}

/**
 * Before the test ride: nobody walking in, and everyone in the lane or between it and the camera
 * steps onto the north pavement (behind the bike, out of the camera's way). Returns when clear.
 */
async function clearTestStrip(g: Game) {
  // Stop walkers (an owner's outing, someone walking home) where they are; strollers already wait.
  for (const c of people(g)) if (c !== g.player && c.moving && !c.seated) c.stop();
  const lane = samplePath((d) => ({ x: TEST_RIDE.startX + d, z: TEST_RIDE.z }), TEST_STRIP.minX - TEST_RIDE.startX, TEST_STRIP.maxX - TEST_RIDE.startX);
  const hanaTo = { x: TEST_RIDE.startX + 0.3, z: TEST_RIDE.z - 0.6 };
  const pending: Promise<void>[] = [];
  for (const c of people(g)) {
    if (!inTestStrip(c.position)) continue;
    const to = spotFor(g, c, lane, { side: -1, keepOut: inTestStrip, extra: [hanaTo] });
    pending.push(walkAside(g, c, to, inTestStrip));
  }
  await Promise.all(pending);
}

/** While riding: whoever is in front, or on the next few metres of the way, steps aside. */
function keepWayClear(g: Game, r: Ride, who: Character | null, dt: number) {
  const idlePlayer = !g.player.moving && g.player.drive.lengthSq() === 0;
  const mayMove = (c: Character, waited: number) => c !== g.player || g.scripting || idlePlayer || waited > PLAYER_PATIENCE;
  const inWay = (p: P2) => distToPath(p, samplePath((d) => wayAt(r, d), r.sim.state.x + r.wheelbase - 0.3, r.sim.state.x + r.wheelbase + LOOK_AHEAD, 0.3)) < WAY_HALF;
  if (who) {
    if (r.blocker !== who) { r.blocker = who; r.blockedFor = 0; }
    r.blockedFor += dt;
    const entry = aside.get(who);
    if (r.blockedFor > PLACE_AFTER + (who === g.player && !g.scripting ? PLAYER_PATIENCE : 0)) {
      // A fresh spot, clear of the way still to ride (a walk's old target may not be).
      putAside(g, who, spotFor(g, who, wayLeft(r), { side: r.kind === "test" ? -1 : undefined, keepOut: r.kind === "test" ? inTestStrip : undefined }));
      r.blockedFor = 0;
    } else if (!entry?.walking && r.blockedFor > STEP_ASIDE_AFTER && mayMove(who, r.blockedFor)) {
      const keepOut = r.kind === "test" ? inTestStrip : undefined;
      void walkAside(g, who, spotFor(g, who, wayLeft(r), { side: r.kind === "test" ? -1 : undefined, keepOut }), (p) => inFront(r, p) || inWay(p));
    }
  } else {
    r.blocker = null;
    r.blockedFor = 0;
  }
  // A few times a second: the way ahead, and who can go back to what they were doing.
  if ((r.look -= dt) > 0) return;
  r.look = 0.25;
  const left = wayLeft(r);
  for (const c of people(g)) {
    const entry = aside.get(c);
    if (entry?.walking) continue;
    const at = { x: c.position.x, z: c.position.z };
    if (inWay(at)) {
      // The one in front is handled above; people on benches are never on the way.
      if (c === who || c.seated || !mayMove(c, 0)) continue;
      void walkAside(g, c, spotFor(g, c, left, { side: r.kind === "test" ? -1 : undefined, keepOut: r.kind === "test" ? inTestStrip : undefined }), inWay);
    } else if (entry && r.kind === "town" && distToPath(at, left) > 1.6) {
      // The bike has passed and will not come back near them: back to their stroll.
      aside.delete(c);
      g.bikeYield.delete(c);
    }
  }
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
  await clearTestStrip(g);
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
  // Bounded: someone she steps round could hold her up, never for ever.
  const getOn = { x: TEST_RIDE.startX + 0.3, z: TEST_RIDE.z - 0.6 };
  await Promise.race([c.walkTo(getOn.x, getOn.z), wait(8)]);
  if (Math.hypot(c.position.x - getOn.x, c.position.z - getOn.z) > 0.3) { c.stop(); c.place(getOn.x, getOn.z, c.root.rotation.y); }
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
    const who = blocker(g, r);
    if (!who) {
      const slow = r.curve ? bendFactor(r.curve, r.sim.state.x, r.length) : 1;
      const before = r.sim.state.x;
      r.sim.step(dt * slow);
      if (dt > 0) r.speed += ((r.sim.state.x - before) / dt - r.speed) * Math.min(1, dt * 4);
    } else r.speed -= r.speed * Math.min(1, dt * 4);
    keepWayClear(g, r, who, dt);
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
    /** The moving front wheel's ground point and the bike's heading (unit x, z). */
    front: ride ? (() => {
      const f = ride.bike.frontWheel.getWorldPosition(new THREE.Vector3());
      const a = new THREE.Vector3(1, 0, 0).applyQuaternion(ride.holder.quaternion);
      return { x: f.x, z: f.z, ax: a.x, az: a.z };
    })() : null,
    parked: !!parked?.holder.visible && !ride,
    facing: parked?.facing ?? 0,
    lastTest: lastTest ? { bumpiness: lastTest.metrics.heightRms, pitch: lastTest.metrics.pitchRms, feedback: lastTest.feedback.en } : null
  }),
  rideSoon: () => { rideIn = 0; },
  /** People stepping aside (2026-12-10): walks started, fallback placements, who is aside now and waiting. */
  recovery: (g: Game) => ({
    stepped: recovery.stepped, placed: recovery.placed, log: [...recovery.log],
    aside: aside.size, yielding: g.bikeYield.size,
    blocker: ride?.blocker ? nameOf(g, ride.blocker) : null, blockedFor: ride?.blockedFor ?? 0
  }),
  /**
   * Anyone inside the moving bike and its rider (their body circle overlapping the bike's oriented
   * footprint): the bike must never ride through people. Empty when no ride is on.
   */
  overlap: (g: Game): string[] => {
    if (!ride) return [];
    // Measured afresh from the meshes as they are now, in the bike's own frame.
    measureZone(ride.holder);
    return people(g).filter((c) => fromBike(c.position.x, c.position.z) < c.radius * 0.8).map((c) => nameOf(g, c));
  },
  /** The test strip that is cleared before a test ride, for checks. */
  testStrip: TEST_STRIP,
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
