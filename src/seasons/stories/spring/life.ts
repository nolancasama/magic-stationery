import { artVolume, foodVolumeCategory } from "../../../objects/drawnVolume.ts";
import { CanvasTexture, CylinderGeometry, DoubleSide, Mesh, MeshLambertMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3, type Object3D } from "three";
import type { Art } from "../../../draw/art.ts";
import type { Character } from "../../../world/characters.ts";
import type { Seat, SpringWorld, XZ } from "../../spring/api.ts";
import { picnicLayout, PICNIC_BLANKET_TOP_Y } from "../../spring/picnic.ts";
import { HanamiScenery } from "../hanami/scenery.ts";
import { picnicWeather } from "../hanami/flow.ts";
import { leaveHouseForSpring } from "../houses.ts";
import { HOUSE_STORY_IDS } from "../ids.ts";
import type { SceneCamera, StoryContext } from "../types.ts";
import { goWithin } from "./direct.ts";
import { animate, wait } from "../../../world/tween.ts";
import { itemPicture } from "../../minigame/pictures.ts";
import { atLeast, savedStrawberryCount, springStage, type SpringStage } from "./progress.ts";
import { foodForSpring, fraction, moveTo, reachableSpot, routeReaches, walkTo } from "./world.ts";

export const FARMER = "spring-farmer";
/** Longest the residents' walk to the river after the second house may take before it is finished for them (s). */
export const GATHER_LIMIT = 18;
/** Index in ARRIVING_RESIDENTS of the one resident who gathers at the river (Emi; 2026-12-15 sixth pass). */
const GATHERER = 0;
/** How close to her riverbank place Emi must be for the sakura quest (m); generous, not a precise mark. */
export const GATHER_REACH = 1.5;
/** Failed gather retries before a resident is placed at their riverbank place even while on screen. */
export const GATHER_PLACE_AFTER = 5;
/** Failed pin recoveries (about one a second) before the required resident is placed somewhere the child can reach. */
export const PIN_PLACE_AFTER = 3;
export const [EMI, REN] = HOUSE_STORY_IDS;
export const ARRIVING_RESIDENTS = [EMI, REN] as const;
const lives = new WeakMap<SpringWorld, SpringLife>();

export function springSceneryState(world: SpringWorld) {
  return lives.get(world)?.state() ?? {
    signs: false, picnic: 0, strawberries: { art: false, growth: 0, picked: 0 }, basket: { holder: null, count: 0 }
  };
}

export function springResidentState(world: SpringWorld, id: string) {
  return lives.get(world)?.residentState(id);
}

export class SpringLife {
  readonly farmer: Character;
  readonly residents: Character[];
  readonly people: Character[];
  get picnicPeople() { return [...this.people, this.ctx.g.player]; }
  private props?: HanamiScenery;
  private readonly umbrellas: Object3D[] = [];
  private stage?: SpringStage;
  private inSpring = false;
  private picnicCount = 0;
  private strawberries = { art: false, growth: 0, picked: 0 };
  private basket = { holder: null as "farmer" | "player" | "picnic" | null, count: 0 };
  private hasSigns = false;
  private weatherDry?: boolean;
  private strollTime = 0;
  private stroll = 0;
  private walking = false;
  private generation = 0;
  private pinned: string | null = null;
  private pinReady = false;
  private pinRetry = 0;
  private pinFailures = 0;
  private recoveringPin = false;
  private gatherStates = ARRIVING_RESIDENTS.map(() => ({ state: "walking" as "walking" | "arrived" | "retrying", failures: 0, timer: 1.5, active: false }));
  private gatherActive = false;
  private gatherGeneration = 0;
  private readonly picnicBites = new Set<() => void>();
  private readonly picnicPaint = new Map<string, MeshLambertMaterial>();
  private picnicQuad?: PlaneGeometry;
  private picnicCup?: CylinderGeometry;

  constructor(private readonly ctx: StoryContext) {
    this.farmer = ctx.resident(FARMER);
    this.residents = ARRIVING_RESIDENTS.map(ctx.resident);
    this.people = [...this.residents, this.farmer];
    lives.set(ctx.town.spring, this);
  }

  sync(required: string | null) {
    const { ctx } = this;
    const world = ctx.town.spring;
    const stage = springStage(ctx.progress);
    const inSpring = ctx.season === "spring";
    const firstInSpring = inSpring && !this.inSpring;
    if (firstInSpring && atLeast(stage, "picnic")) this.releasePlayer();
    const changed = stage !== this.stage || inSpring !== this.inSpring;
    this.inSpring = inSpring;
    if (changed && (!inSpring || atLeast(stage, "strawberries")) && this.gatherActive) {
      this.gatherActive = false;
      this.gatherGeneration++;
      this.residents.forEach((person) => { person.stop(); person.holdPosition = false; });
    }

    const signs = atLeast(stage, "houses");
    if (this.hasSigns !== signs || this.stage === undefined) {
      world.setSigns(signs);
      this.hasSigns = signs;
    }
    const picnic = inSpring && atLeast(stage, "picnic");
    if (picnic !== (this.picnicCount > 0)) {
      const items = picnic ? foodForSpring(ctx.save, ctx.g.storage ?? undefined).picnic : null;
      world.setPicnic(items);
      world.setPicnicSetup(this.picnicLaid(stage) ? null : { unfold: 0, dishes: 0 });
      this.picnicCount = items?.length ?? 0;
    }
    if (changed) {
      const art = inSpring ? ctx.save.creations["spring-strawberry"] ?? null : null;
      this.setStrawberries(art, art ? fraction(ctx.progress.data?.growth) || 0.2 : 0,
        art ? fraction(ctx.progress.data?.picked) : 0);
      world.setIrrigation(art && (ctx.progress.data?.irrigated || fraction(ctx.progress.data?.growth) === 1) ? 1 : 0);
      const count = art ? savedStrawberryCount(ctx.progress.data?.harvestCount) : 0;
      this.setBasket(picnic && this.picnicLaid(stage) ? "picnic" : ctx.progress.data?.handedOver ? "player" : null, count, art);
    }

    if (!inSpring && changed) {
      this.generation++;
      this.walking = false;
      this.weatherDry = undefined;
      this.cover(false);
      // Return the two residents to house life when another season takes over.
      this.residents.forEach((person, index) => {
        const home = ctx.town.lots.slots[index].home;
        person.stop();
        person.standUp();
        person.setBase("idle");
        person.holdPosition = false;
        if (home) person.place(home.idle.x, home.idle.z);
      });
    }
    if (firstInSpring || (changed && stage === "arrival" && inSpring)) this.restorePositions(stage);
    if (firstInSpring && stage === "sakura") this.gatherActive = true;
    if (inSpring && changed && stage === "complete") {
      this.strollTime = 0;
      this.weatherDry = undefined;
    }
    this.stage = stage;
    this.pin(inSpring ? required : null, changed);
  }

  setStrawberries(art: Art | null, growth: number, picked: number) {
    this.ctx.town.spring.setStrawberries(art, growth, picked);
    this.strawberries = { art: !!art, growth, picked };
  }

  /** The blanket is out (§2): set by the arrival cinematic, or implied by any later stage. */
  picnicLaid(stage = springStage(this.ctx.progress)) {
    return atLeast(stage, "minigame") || (stage === "picnic" && !!this.ctx.progress.data?.picnicLaid);
  }

  state() {
    return { signs: this.hasSigns, picnic: this.picnicCount, picnicLaid: this.picnicLaid(), strawberries: { ...this.strawberries }, basket: { ...this.basket } };
  }

  setBasket(holder: "farmer" | "player" | "picnic" | null, count: number, art: Art | null) {
    const shown = art && holder ? count : 0;
    this.basket = { holder: shown ? holder : null, count: shown };
    const character = holder === "farmer" ? this.farmer : holder === "player" ? this.ctx.g.player : holder;
    this.ctx.town.spring.setBasket(character, shown, art);
  }

  private restorePositions(stage: SpringStage) {
    const { ctx } = this;
    const spots = ctx.town.spring.spots();
    moveTo(this.farmer, atLeast(stage, "arrivals") ? spots.farmField : spots.farmerStart);
    if (!atLeast(stage, "sakura")) return;
    this.residents.forEach((person, index) => {
      // Ren keeps to house life until the picnic set-up brings him (2026-12-15 sixth pass).
      if (index !== GATHERER && !atLeast(stage, "picnic")) return;
      person.root.visible = true;
      const seat = spots.riverbank[index];
      const p = reachableSpot(ctx.town.nav, seat, ctx.g.player.position, person.radius) ?? seat;
      moveTo(person, { ...seat, x: p.x, z: p.z });
    });
    if (atLeast(stage, "picnic") && this.picnicLaid(stage)) {
      const people = stage === "complete" ? this.residents : this.people;
      people.forEach((person, index) => this.sitOnBlanket(person, spots.picnic[index]));
    }
  }

  private pin(id: string | null, changed: boolean) {
    if (id === this.pinned && !changed) {
      if (id) this.ctx.resident(id).holdPosition = true;
      return;
    }
    if (this.pinned) this.ctx.resident(this.pinned).holdPosition = false;
    this.pinned = id;
    this.pinReady = !!id && this.reachable(id);
    this.pinRetry = 0;
    this.pinFailures = 0;
    if (id) this.ctx.resident(id).holdPosition = true;
  }

  private reachable(id: string) {
    const { ctx } = this, person = ctx.resident(id);
    const lot = ctx.town.lots.slots.find((entry) => entry.storyId === id);
    return person.root.visible && (!lot?.home || lot.phase === "outside")
      && routeReaches(ctx.town.nav, ctx.g.player.position, person.position, person.radius);
  }

  ready(id: string) { return !this.gathering && this.pinned === id && this.pinReady; }

  castReady(ids: readonly string[]) {
    return ids.every((id) => {
      const index = ARRIVING_RESIDENTS.findIndex((entry) => entry === id);
      if (index < 0) return false;
      const person = this.residents[index], seat = this.ctx.town.spring.spots().riverbank[index];
      const lot = this.ctx.town.lots.slots.find((entry) => entry.storyId === id);
      return !!seat && !!lot && lot.phase === "outside" && person.root.visible &&
        Math.hypot(person.position.x - seat.x, person.position.z - seat.z) <= GATHER_REACH;
    });
  }

  placeMissingCast(ids: readonly string[]) {
    for (const id of ids) {
      if (this.castReady([id])) continue;
      const index = ARRIVING_RESIDENTS.findIndex((entry) => entry === id);
      if (index < 0) continue;
      const person = this.residents[index], seat = this.ctx.town.spring.spots().riverbank[index];
      if (!seat) continue;
      const lot = this.ctx.town.lots.slots.find((entry) => entry.storyId === id);
      if (lot) lot.phase = "outside";
      person.root.visible = true;
      moveTo(person, seat);
      this.gatherStates[index].state = "arrived";
    }
  }

  private gathering: Promise<void> | null = null;

  /**
   * After the second house (§6): Emi comes out of her house (bounded) and walks to her riverbank place while the
   * child plays on. 2026-12-15 sixth pass: only Emi (the sakura quest's one speaker); Ren keeps to house life until
   * the picnic set-up brings him with the blanket. Nothing here holds the input lock or moves the camera.
   */
  gather() {
    if (this.gathering) return this.gathering;
    const { ctx } = this, generation = ++this.gatherGeneration;
    this.gatherActive = true;
    this.gatherStates = ARRIVING_RESIDENTS.map(() => ({ state: "walking", failures: 0, timer: 1.5, active: false }));
    const run = (async () => {
      await leaveHouseForSpring(ctx, GATHERER);
      if (generation !== this.gatherGeneration) return;
      await this.gatherAttempt(GATHERER, false, generation);
    })();
    this.gathering = run.finally(() => {
      this.gathering = null;
      this.pinRetry = 0;
      if (this.pinned) this.pinReady = this.reachable(this.pinned);
    });
    return this.gathering;
  }

  residentState(id: string) {
    const index = ARRIVING_RESIDENTS.findIndex((entry) => entry === id);
    return { pinned: this.pinned === id, reachable: this.reachable(id),
      ...(index >= 0 ? { gather: { ...this.gatherStates[index] } } : {}) };
  }

  private async gatherAttempt(index: number, retry: boolean, generation: number) {
    const { ctx } = this, person = this.residents[index], id = ARRIVING_RESIDENTS[index];
    const seat = ctx.town.spring.spots().riverbank[index], state = this.gatherStates[index];
    if (!seat || state.active) return;
    state.active = true;
    state.state = retry ? "retrying" : "walking";
    person.root.visible = true;
    person.holdPosition = false;
    const free = (p: XZ) => this.people.every((other) => other === person || !other.root.visible ||
      Math.hypot(other.position.x - p.x, other.position.z - p.z) > person.radius + other.radius);
    const attempt = async (target: XZ, step: string) => {
      const route = routeReaches(ctx.town.nav, person.position, target, person.radius);
      const arrived = route && await walkTo(person, target);
      if (!arrived && open && generation === this.gatherGeneration) console.warn("spring:gather-short", {
        id, position: { x: person.position.x, z: person.position.z }, seat: { x: seat.x, z: seat.z }, step, routeReaches: route
      });
      return arrived;
    };
    let open = true, timedOut = false, currentStep = retry ? "alternate" : "seat";
    const work = async () => {
      if (retry) {
        const alternate = reachableSpot(ctx.town.nav, seat, ctx.g.player.position, person.radius, person.position,
          (p) => free(p) && Math.hypot(p.x - seat.x, p.z - seat.z) <= GATHER_REACH && Math.hypot(p.x - seat.x, p.z - seat.z) > 0.01);
        if (alternate && await attempt(alternate, "alternate")) return true;
        if (!open) return false;
      }
      currentStep = retry ? "fresh-route" : "seat";
      return attempt(seat, retry ? "fresh-route" : "seat");
    };
    const arrived = await Promise.race([work(), wait(GATHER_LIMIT).then(() => { timedOut = true; return false; })]);
    open = false;
    if (generation !== this.gatherGeneration) { person.holdPosition = false; return; }
    if (!arrived) person.stop();
    if (!this.castReady([id])) {
      if (retry) state.failures++;
      if (timedOut) console.warn("spring:gather-short", { id, position: { x: person.position.x, z: person.position.z },
        seat: { x: seat.x, z: seat.z }, step: `${currentStep}:timeout`, routeReaches: routeReaches(ctx.town.nav, person.position, seat, person.radius) });
      if (state.failures >= 3 && this.offscreen(person.position) && this.offscreen(seat) && free(seat)) moveTo(person, seat);
      // 2026-12-15 stabilization §5: the sakura quest never waits on the child looking away. After a fifth failed
      // attempt (well over a minute of trying) the resident is placed at their riverbank place even in view.
      else if (state.failures >= GATHER_PLACE_AFTER) {
        console.warn("spring:gather-placed", { id, position: { x: person.position.x, z: person.position.z }, seat: { x: seat.x, z: seat.z } });
        moveTo(person, seat);
      }
    }
    state.state = this.castReady([id]) ? "arrived" : "retrying";
    state.timer = 1.5;
    state.active = false;
    person.holdPosition = state.state === "arrived";
  }

  /** `alive` ends the attempt between steps (a caller that gave up must not have the walker start a new walk). */
  private async reach(person: Character, target: Seat, alive: () => boolean = () => true): Promise<boolean> {
    const { ctx } = this, nav = ctx.town.nav, player = ctx.g.player.position;
    // Try the story spot first, then another free point near it reachable by both walkers.
    if (routeReaches(nav, player, target, person.radius) && await walkTo(person, target)) return true;
    if (!alive()) return false;
    const free = (p: XZ) =>
      this.people.every((other) => other === person || !other.root.visible
        || Math.hypot(other.position.x - p.x, other.position.z - p.z) > person.radius + other.radius);
    const alternate = reachableSpot(nav, target, player, person.radius, person.position, free);
    if (alternate && await walkTo(person, { ...target, ...alternate })) return true;
    if (!alive()) return false;
    const offscreen = (p: XZ) => this.offscreen(p);
    if (offscreen(person.position)) {
      const fallback = reachableSpot(nav, target, player, person.radius, undefined, (p) => free(p) && offscreen(p));
      if (fallback) {
        // The unseen snap only frees a stuck walker; they still walk the rest of the way in (2026-12-13 fs7:
        // returning here left a resident 4.2 m short, off screen, after a doorway or a person blocked a walk).
        moveTo(person, { ...target, ...fallback });
        if (routeReaches(nav, fallback, target, person.radius) && await walkTo(person, target)) return true;
        if (!alive()) return false;
        const near = reachableSpot(nav, target, player, person.radius, person.position, free);
        if (near) await walkTo(person, { ...target, ...near });
        return true;
      }
    }
    return false;
  }

  private readonly screenPoint = new Vector3();
  /** True when a person standing at `p` would be out of the camera's view (with a margin). */
  private offscreen(p: XZ) {
    const projected = this.ctx.g.engine.toScreen(this.screenPoint.set(p.x, 0.85, p.z));
    return !projected || projected.x < -44 || projected.y < -44
      || projected.x > window.innerWidth + 44 || projected.y > window.innerHeight + 44;
  }

  private async recoverPin(id: string) {
    const { ctx } = this, person = ctx.resident(id);
    const index = ARRIVING_RESIDENTS.findIndex((entry) => entry === id);
    const spots = ctx.town.spring.spots();
    if (index >= 0) await leaveHouseForSpring(ctx, index);
    if (this.pinned !== id) return;
    person.root.visible = true;
    const wanted = this.stage === "houses" ? ctx.town.lots.slots[index].approach
      : index >= 0 ? spots.riverbank[index] : atLeast(this.stage!, "arrivals") ? spots.farmField : spots.farmerStart;
    const target = "look" in wanted ? wanted as Seat : { x: wanted.x, z: wanted.z, look: person.position };
    await this.reach(person, target);
    if (this.pinned !== id) return;
    this.pinReady = this.reachable(id);
    if (this.pinReady) { this.pinFailures = 0; return; }
    // 2026-12-15 stabilization §6: a required resident the child cannot reach is never a silent dead end, and the
    // fix never waits for the camera to look away: after a few failed walks they are placed at the nearest point
    // near their story place that the child can walk to (logged, so a report says why).
    if (++this.pinFailures < PIN_PLACE_AFTER) return;
    const spot = reachableSpot(ctx.town.nav, target, ctx.g.player.position, person.radius);
    console.warn("spring:pin-placed", { id, stage: this.stage, position: { x: person.position.x, z: person.position.z },
      target: { x: target.x, z: target.z }, spot, visible: person.root.visible });
    if (spot) {
      person.stop();
      person.standUp();
      moveTo(person, { ...target, x: spot.x, z: spot.z });
    }
    this.pinFailures = 0;
    this.pinReady = this.reachable(id);
  }

  cover(open: boolean) {
    (this.ctx.busy ? this.picnicPeople : this.people).forEach((person, index) => {
      let umbrella = this.umbrellas[index];
      if (open && !umbrella) {
        this.props ??= new HanamiScenery(this.ctx.town.scene);
        umbrella = this.umbrellas[index] = this.props.umbrella();
        umbrella.position.set(0, 0.3, 0);
      }
      if (open) person.hand.add(umbrella);
      else umbrella?.removeFromParent();
    });
  }

  async walk(people: Character[], destinations: Seat[], sad = false) {
    await Promise.all(people.map(async (person, index) => {
      const destination = destinations[index];
      if (!destination) return;
      person.root.visible = true;
      person.standUp();
      person.setBase("idle");
      await walkTo(person, destination);
      person.setBase(sad ? "sad" : "idle");
    }));
  }

  /** Everyone onto their blanket place; anyone already sitting there is left alone (no re-seating pop). */
  sitForPicnic() {
    const { picnic } = this.ctx.town.spring.spots();
    this.picnicPeople.forEach((person, index) => {
      const spot = picnic[index];
      if (spot && !this.seatedAt(person, spot)) this.sitOnBlanket(person, spot);
    });
  }

  /** The finale's rain and sun (§13): nobody stands; only someone moved off their place is seated again. */
  keepPicnicSeats() { this.sitForPicnic(); }

  private seatedAt(person: Character, spot: XZ) {
    return person.benchSeat === PICNIC_BLANKET_TOP_Y && person.seated && person.root.visible
      && Math.hypot(person.position.x - spot.x, person.position.z - spot.z) < 0.1;
  }

  /** Walk under the conversation camera; failed walks are placed only while a cut hides the child. */
  async arriveForPicnic(camera: SceneCamera) {
    const { ctx } = this, player = ctx.g.player;
    const spot = ctx.town.spring.spots().picnic[this.people.length];
    // Already on the blanket (the finale straight after the game, §13): stay seated, just frame the picnic.
    if (spot && this.seatedAt(player, spot)) {
      camera.set(ctx.town.spring.views.postcard, true);
      this.sitForPicnic();
      return;
    }
    player.standUp();
    const arrived = await goWithin(player, spot, 7);
    // A walk that did not arrive is finished by the cut to the picnic shot itself (placed in the same frame as
    // the cut, never inside a shot; 2026-12-13 acceptance replaced an interim cut to empty sky).
    if (!arrived || Math.hypot(player.position.x - spot.x, player.position.z - spot.z) > 0.12) {
      player.stop();
      player.place(spot.x, spot.z);
    }
    camera.set(ctx.town.spring.views.postcard, true);
    this.sitForPicnic();
  }

  releasePlayer() {
    const player = this.ctx.g.player;
    player.stop();
    player.standUp();
    player.setBase("idle");
    this.umbrellas[this.people.length]?.removeFromParent();
  }

  /** A hand-to-mouth bite or sip; reaching changes only the arm, retaining blanket seating. */
  picnicBite(person: Character, kind: "berry" | "food" | "cup"): () => void {
    let material = this.picnicPaint.get(kind);
    if (!material) {
      if (kind === "cup") material = new MeshLambertMaterial({ color: "#fff4d7" });
      else {
        const art = this.ctx.save.creations[kind === "berry" ? "spring-strawberry" : "spring-food"] ?? null;
        const label = kind === "berry" ? "strawberry" : String(this.ctx.progress.data?.foodLabel ?? "sandwich");
        const map = new CanvasTexture(itemPicture({ art, label, kind: label, edible: true }));
        map.colorSpace = SRGBColorSpace;
        material = new MeshLambertMaterial({ map, alphaTest: 0.2, side: DoubleSide });
      }
      this.picnicPaint.set(kind, material);
    }
    const geometry = kind === "cup"
      ? this.picnicCup ??= new CylinderGeometry(0.065, 0.045, 0.13, 10, 1, true)
      : this.picnicQuad ??= new PlaneGeometry(1, 1);
    const art = kind !== "cup" ? this.ctx.save.creations[kind === "berry" ? "spring-strawberry" : "spring-food"] : null;
    const size = kind === "berry" ? 0.16 : 0.24;
    const volume = art && artVolume(art, foodVolumeCategory(kind === "berry" ? "strawberry" : String(this.ctx.progress.data?.foodLabel ?? "food")), { w: size, h: size }, true);
    const prop = volume ? volume.mesh : new Mesh(geometry, material);
    prop.name = `seasons-picnic-held-${kind}`;
    if (!volume && kind !== "cup") prop.scale.setScalar(kind === "berry" ? 0.16 : 0.24);
    prop.position.z = 0.035;
    person.hand.add(prop);
    const before = person.reachTarget;
    const start = person.hand.getWorldPosition(new Vector3());
    const layout = picnicLayout(this.ctx.town.spring.spots().picnicBlanket);
    // Each eater uses the nearby serving place, rather than stretching across the larger cloth. The prop
    // and the character's ordinary arm reach retain their existing size.
    const plate = layout.slots.reduce((nearest, slot) =>
      Math.hypot(slot.x - start.x, slot.z - start.z)
        < Math.hypot(nearest.x - start.x, nearest.z - start.z) ? slot : nearest);
    const pickup = new Vector3(plate.x, PICNIC_BLANKET_TOP_Y + 0.2, plate.z);
    const target = new Vector3(), reach = start.clone();
    const handTurn = new Quaternion(), facing = new Quaternion();
    person.reachTarget = reach;
    let active = true;
    const motion = animate(2.1, (t) => {
      // Follow head motion, including the ground-seat support during nods and laughter.
      person.head.updateWorldMatrix(true, false);
      // Head geometry is centred 0.27 m above its pivot; the smile is 0.085 m below that.
      target.set(0.04, 0.185, 0.31);
      person.head.localToWorld(target);
      const raised = t < 0.18 ? 0 : t < 0.42 ? (t - 0.18) / 0.24 : t < 0.72 ? 1 : (1 - t) / 0.28;
      const smooth = raised * raised * (3 - 2 * raised);
      if (t < 0.18) {
        const down = t / 0.18;
        reach.lerpVectors(start, pickup, down * down * (3 - 2 * down));
      } else if (t < 0.72) reach.lerpVectors(pickup, target, smooth);
      else reach.lerpVectors(start, target, smooth);
      person.hand.getWorldQuaternion(handTurn);
      person.head.getWorldQuaternion(facing);
      prop.quaternion.copy(handTurn.invert().multiply(facing));
      if (kind === "cup") prop.rotateX(-0.25 * smooth);
    });
    const clear = () => {
      if (!active) return;
      active = false;
      motion.cancel();
      prop.removeFromParent();
      if (volume) volume.dispose();
      if (person.reachTarget === reach) person.reachTarget = before;
      this.picnicBites.delete(clear);
    };
    this.picnicBites.add(clear);
    void motion.then(clear);
    return clear;
  }

  private sitOnBlanket(person: Character, spot: Seat) {
    person.sitAt(spot.x, spot.z, spot.look.x, spot.look.z, PICNIC_BLANKET_TOP_Y, "ground");
  }

  update(dt: number) {
    const { ctx } = this;
    if (this.gatherActive && this.inSpring && this.stage === "sakura" && !this.gathering && !ctx.busy) {
      this.gatherStates.forEach((state, index) => {
        if (index !== GATHERER || state.active) return;
        if (this.castReady([ARRIVING_RESIDENTS[index]])) { state.state = "arrived"; return; }
        state.state = "retrying";
        if ((state.timer -= dt) <= 0) void this.gatherAttempt(index, true, this.gatherGeneration);
      });
    }
    if (!(this.gatherActive && this.stage === "sakura") && this.pinned && !this.pinReady && !this.recoveringPin && !this.gathering && !ctx.busy && (this.pinRetry -= dt) <= 0) {
      this.recoveringPin = true;
      const id = this.pinned;
      void this.recoverPin(id).finally(() => {
        this.recoveringPin = false;
        this.pinRetry = 1;
      });
    }
    if (!this.inSpring || this.stage !== "complete" || ctx.busy || this.walking) return;
    const dry = picnicWeather(ctx.weather);
    const changed = dry !== this.weatherDry;
    this.weatherDry = dry;
    this.strollTime += dt;
    if (this.strollTime < 9 && !(changed && !dry) && !(changed && this.stroll > 0)) return;
    this.strollTime = 0;
    this.stroll++;
    const spots = ctx.town.spring.spots();
    const generation = this.generation;
    this.walking = true;
    this.cover(!dry);
    this.umbrellas[2]?.removeFromParent();
    const farm = spots.harvest[(this.stroll - 1) % spots.harvest.length] ?? spots.farmField;
    const farmer = walkTo(this.farmer, farm).then((reached) => {
      if (reached && generation === this.generation) this.farmer.emote("bow");
    });
    const residents = this.residents.map(async (person, index) => {
      // 2026-12-15 second pass: no grove benches. In fine weather they alternate between the water's edge and a
      // stand under the blossoms (the shelter spots); in rain they keep under the trees. Nobody sits on air.
      const underTrees = !dry || (this.stroll + index) % 2 === 1;
      const destination = (underTrees ? spots.shelter[index] : undefined) ?? spots.riverbank[index];
      if (!destination) return;
      person.setBase("idle");
      await walkTo(person, destination);
    });
    void Promise.all([farmer, ...residents]).finally(() => {
      if (generation === this.generation) this.walking = false;
    });
  }

  dispose() {
    this.releasePlayer();
    this.generation++;
    this.gatherGeneration++;
    this.residents.forEach((person) => { person.holdPosition = false; });
    for (const clear of this.picnicBites) clear();
    for (const material of this.picnicPaint.values()) { material.map?.dispose(); material.dispose(); }
    this.picnicQuad?.dispose();
    this.picnicCup?.dispose();
    for (const person of this.people) person.stop();
    this.props?.dispose();
  }
}
