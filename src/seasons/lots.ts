import * as THREE from "three";
import { applySeeThroughTree } from "./gen/seeThrough.ts";
import type { Game } from "../game/game.ts";
import { animSpeed, ease } from "../world/tween.ts";
import { buildHouse, type HouseModel } from "./gen/house.ts";
import type { Season } from "./gen/season.ts";
import { applySnowCover } from "./gen/snowCover.ts";
import { LOTS_V2, rect } from "./layout.ts";
import type { Capsule } from "../world/nav.ts";
import type { HouseDesign, Weather } from "./save.ts";
import type { SceneAssets } from "./scenery.ts";
import { HOUSE_STORY_IDS } from "./stories/ids.ts";
import { HouseDesigner } from "./ui/houseDesigner.ts";
import type { Character, Collide } from "../world/characters.ts";
import { circleInDoorSector, circleInDoorway, circleTouchesDoor, doorAllowsPassage, doorDetour, doorOccupied, easedDoorAmount, stepDoor, type DoorCircle } from "./doorClearance.ts";
import { buildVehicle, LOT_VEHICLES, placeVehicle, type VehiclePlacement } from "./vehicles.ts";
import { FARM_PATHS, type Path } from "./spring/land.ts";

export type ResidentPhase = "waiting" | "move-in" | "approaching" | "at-door" | "entering" | "inside" | "exiting" | "outside";

interface Home {
  design: HouseDesign;
  model: HouseModel;
  front: THREE.Vector3;
  inside: THREE.Vector3;
  idle: THREE.Vector3;
  obstacles: ReturnType<typeof rect>[];
  rise: number;
  door: number;
  nearDoor: boolean;
  residentDoor: boolean;
  glow: boolean;
  windowsOpen: boolean;
  /** Eased 0..1 progress of the windows towards `windowsOpen` (2026-12-15 §5: they swing, never snap). */
  windowOpen: number;
  passage: Character | null;
  blocked: boolean;
  /** The resident's car or bicycle; shown once the house has finished rising. */
  vehicle: (ReturnType<typeof buildVehicle> & { placement: VehiclePlacement; shown: number }) | null;
}

/** Seconds for the windows to swing fully open or shut. */
const WINDOW_SECONDS = 1.4;
/** How far a spring window opens (of WINDOW_SWING). */
const WINDOW_OPEN = 0.68;

export class HouseLot {
  readonly x: number;
  readonly z: number;
  readonly signPosition: THREE.Vector3;
  readonly signObstacle: ReturnType<typeof rect>;
  readonly sign = new THREE.Group();
  home: Home | null = null;
  phase: ResidentPhase = "waiting";
  entries = 0;
  exits = 0;

  /** Rotation about y (0 = door faces south, toward the usual camera). */
  readonly heading: number;
  /** Walls of the built house as thin capsules (rotated lots cannot use axis-aligned rects). */
  walls: Capsule[] = [];

  constructor(readonly index: number, readonly storyId: typeof HOUSE_STORY_IDS[number]) {
    const lot = LOTS_V2[index];
    this.x = lot.x;
    this.z = lot.z;
    this.heading = lot.heading;
    const reach = lot.d / 2 - 0.06;
    this.signPosition = new THREE.Vector3(this.x + Math.sin(lot.heading) * reach, 0.87, this.z + Math.cos(lot.heading) * reach);
    this.signObstacle = rect(this.signPosition.x, this.signPosition.z, 0.9, 0.3);
    this.sign.name = `seasons-land-for-sale-${index}`;
    this.sign.position.copy(this.signPosition).setY(0);
    // Signs face the camera a little more than the lot does, so they stay legible.
    this.sign.rotation.y = lot.heading * 0.5;
  }

  get approach() { return this.home?.front ?? this.signPosition; }
  get target() { return this.home?.model.group ?? this.sign; }

  pickPoint() {
    const { home } = this;
    return home ? home.model.group.localToWorld(new THREE.Vector3(0, 0.95, home.model.size.d / 2 + 0.01)) : this.signPosition;
  }
}

const GARDEN_COLOURS = {
  spring: ["#72a451", "#91b96b", "#f5a0bd", "#f6dd8a"],
  summer: ["#437939", "#56a144", "#669e3a", "#30844f"],
  autumn: ["#b7672f", "#ca9039", "#db6942", "#edb043"],
  winter: ["#687b5d", "#849271", "#687b5d", "#849271"]
};

function saleSignMaterial(assets: SceneAssets) {
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 224;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#fdf6e9";
  g.fillRect(0, 0, 384, 224);
  g.fillStyle = "#a33233";
  g.fillRect(8, 8, 368, 143);
  g.fillStyle = "#fffaf0";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = 'bold 105px "Hiragino Sans", "Yu Gothic", "Noto Sans CJK JP", sans-serif';
  g.fillText("売地", 192, 81);
  g.fillStyle = "#5c3027";
  g.font = "bold 46px sans-serif";
  g.fillText("Land for Sale", 192, 187);
  const map = assets.own(new THREE.CanvasTexture(canvas));
  map.colorSpace = THREE.SRGBColorSpace;
  return assets.own(new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }));
}

export class HouseLots {
  readonly slots = HOUSE_STORY_IDS.map((id, index) => new HouseLot(index, id));
  readonly designer: HouseDesigner;
  private readonly garden: THREE.InstancedMesh;
  private season: Season = "spring";
  private snow = 0;
  private paths: readonly Path[] = FARM_PATHS;
  /** Land-for-sale signs appear only when the story reaches the houses (2026-12-12). */
  private signsVisible = false;
  private people: () => Character[];
  private readonly collisionHooks = new Map<Character, { previous: Collide | null; hook: Collide }>();

  constructor(private readonly g: Game, private readonly root: THREE.Group, assets: SceneAssets) {
    this.people = () => [g.player];
    this.designer = new HouseDesigner(g);
    const board = assets.own(new THREE.PlaneGeometry(1.18, 0.69));
    const post = assets.own(new THREE.BoxGeometry(0.065, 1, 0.075));
    const wood = assets.own(new THREE.MeshLambertMaterial({ color: "#746356" }));
    const label = saleSignMaterial(assets);
    for (const { sign } of this.slots) {
      for (const x of [-0.46, 0.46]) {
        const leg = new THREE.Mesh(post, wood);
        leg.position.set(x, 0.5, -0.04);
        sign.add(leg);
      }
      const face = new THREE.Mesh(board, label);
      face.position.y = 0.87;
      sign.add(face);
      root.add(sign);
    }
    this.garden = assets.own(new THREE.InstancedMesh(assets.own(new THREE.IcosahedronGeometry(1, 0)),
      assets.own(applySnowCover(new THREE.MeshLambertMaterial())), this.slots.length * 20));
    this.garden.name = "seasons-house-gardens";
    this.garden.count = 0;
    root.add(this.garden);
  }

  roots() { return this.slots.filter((lot) => lot.home || this.signsVisible).map((lot) => lot.target); }

  setSignsVisible(visible: boolean) {
    this.signsVisible = visible;
    for (const lot of this.slots) lot.sign.visible = visible && !lot.home;
  }

  wallCapsules(ignoreVehicles = false): Capsule[] {
    return this.slots.flatMap((lot) => ignoreVehicles
      ? lot.walls.filter((wall) => wall !== lot.home?.vehicle?.placement.capsule) : lot.walls);
  }

  /** Story contexts resolve every resident in this scene, including visitors to another house. */
  trackResidents(resolve: () => Character[]) { this.people = () => [this.g.player, ...resolve()]; }

  private localCircle(home: Home, character: Character, x = character.position.x, z = character.position.z): DoorCircle {
    const p = home.model.group.worldToLocal(new THREE.Vector3(x, 0, z));
    return { x: p.x, z: p.z, radius: character.radius };
  }

  waitingSpot(lot: HouseLot, character: Character, inside = false) {
    const home = lot.home!, d = home.model.door!.clearanceGeometry;
    // Outside the full swept sector, even for the widest fitted leaf and largest resident.
    const reach = d.width + character.radius + 0.12;
    return home.model.group.localToWorld(new THREE.Vector3((d.left + d.right) / 2, 0,
      d.front + (inside ? -reach : reach)));
  }

  doorDetour(lot: HouseLot, character: Character, start: { x: number; z: number }, end: { x: number; z: number }) {
    const home = lot.home, d = home?.model.door?.clearanceGeometry;
    if (!home || !d) return null;
    const localEnd = home.model.group.worldToLocal(new THREE.Vector3(end.x, 0, end.z));
    const point = doorDetour(d, this.localCircle(home, character, start.x, start.z), localEnd, this.doorAmount(home));
    return point ? home.model.group.localToWorld(new THREE.Vector3(point.x, 0, point.z)) : null;
  }

  beginPassage(lot: HouseLot, character: Character) {
    const home = lot.home!, d = home.model.door!.clearanceGeometry;
    if (home.passage && home.passage !== character) return false;
    if (!doorAllowsPassage(d, this.doorAmount(home), character.radius)) return false;
    if (this.people().some((other) => other !== character && other.root.visible && other.root.parent === character.root.parent &&
      doorOccupied(d, this.localCircle(home, other)))) return false;
    home.passage = character;
    return true;
  }

  endPassage(lot: HouseLot, character: Character) {
    if (lot.home?.passage === character) lot.home.passage = null;
  }

  private doorAmount(home: Home) { return easedDoorAmount(home.door); }

  private blocks(character: Character, x: number, z: number) {
    for (const { home } of this.slots) {
      const d = home?.model.door?.clearanceGeometry;
      if (!home || !d) continue;
      const circle = this.localCircle(home, character, x, z);
      if (circleTouchesDoor(d, circle, this.doorAmount(home))) return true;
      if (home.passage && home.passage !== character && circleInDoorway(d, circle)) return true;
      // The child, whose approach opens the door, waits beyond the sweep while it opens; a person already there can
      // retreat. 2026-12-15 (second-house obstruction): only the child. A resident walking past a door left part
      // open (the child near it) was refused the whole swing sector on a route that never changed, and stood stuck
      // by the door. Residents cross a doorway only after beginPassage finds it open; the leaf itself (above)
      // stays solid for everyone, and the door never sweeps through anyone (stepDoor).
      if (character === this.g.player && !doorAllowsPassage(d, this.doorAmount(home), character.radius) &&
        circleInDoorSector(d, circle) && !circleInDoorSector(d, this.localCircle(home, character))) return true;
    }
    return false;
  }

  hit(object: THREE.Object3D) {
    for (let node: THREE.Object3D | null = object; node; node = node.parent) {
      const lot = this.slots.find((slot) => slot.target === node);
      if (lot) return lot;
    }
    return null;
  }

  /** Rect obstacles: the visible signs only (built houses use wall capsules). */
  obstacles() { return this.slots.flatMap((lot) => !lot.home && this.signsVisible ? [lot.signObstacle] : []); }

  sync(designs: readonly (HouseDesign | null)[], preview?: { index: number; model: HouseModel }) {
    let changed = false;
    for (const lot of this.slots) {
      const design = designs[lot.index];
      const saved = design?.parts;
      const provided = preview?.index === lot.index ? preview.model : undefined;
      if (!provided && (lot.home?.design ?? null) === design) continue;
      const model = provided ?? (saved?.walls ? buildHouse({ walls: saved.walls, roof: saved.roof ?? null,
        door: saved.door ?? null, windows: saved.windows ?? null, floors: design?.floors }) : null);
      const clearance = model?.doorClearance;
      changed = true;
      lot.home?.model.group.removeFromParent();
      lot.home?.model.dispose();
      lot.home?.vehicle?.group.removeFromParent();
      lot.home?.vehicle?.dispose();
      const grow = !lot.home && !!provided;
      lot.home = null;
      lot.walls = [];
      lot.sign.visible = this.signsVisible;
      lot.phase = "waiting";
      lot.entries = lot.exits = 0;
      if (!design || !model || !clearance) { model?.dispose(); continue; }

      const { x, z } = lot;
      model.group.name = `seasons-house-${lot.index}`;
      model.group.position.set(x, 0, z);
      model.group.rotation.y = lot.heading;
      model.group.updateMatrixWorld(true);
      model.group.scale.y = grow ? 0.02 : 1;
      model.setSeason(this.season, this.snow);
      model.group.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          for (const material of Array.isArray(object.material) ? object.material : [object.material]) applySnowCover(material);
        }
      });
      // A house hiding someone opens around them, keeping a fifth of its fragments so its shape still reads.
      applySeeThroughTree(model.group, 0.8);
      this.root.add(model.group);
      const front = model.group.localToWorld(model.navFront.clone());
      const inside = model.group.localToWorld(model.navInside.clone());
      const { w, d } = model.size;
      // Walls in the house's own frame, turned into world capsules; the doorway gap stays open.
      const corner = (lx: number, lz: number) => model.group.localToWorld(new THREE.Vector3(lx, 0, lz));
      const wall = (ax: number, az: number, bx: number, bz: number): Capsule => {
        const a = corner(ax, az), b = corner(bx, bz);
        return { ax: a.x, az: a.z, bx: b.x, bz: b.z, r: 0.06 };
      };
      lot.walls = [
        wall(-w / 2, -d / 2, -w / 2, d / 2), wall(w / 2, -d / 2, w / 2, d / 2), wall(-w / 2, -d / 2, w / 2, -d / 2),
        wall(-w / 2, d / 2, clearance.left, d / 2), wall(clearance.right, d / 2, w / 2, d / 2)
      ];
      const obstacles: ReturnType<typeof rect>[] = [];
      // Where the resident lingers outside: beside the door, away from it, just in front of the wall.
      const idle = corner((model.navFront.x < 0 ? 1 : -1) * (w / 2 + 0.25), d / 2 + 0.35);
      // The resident's vehicle beside the house, kept clear of the other houses and their vehicles (§5).
      const spec = LOT_VEHICLES[lot.index];
      let vehicle: Home["vehicle"] = null;
      if (spec) {
        const others = this.slots.filter((other) => other !== lot)
          .flatMap((other) => [...other.walls, ...(other.home?.vehicle ? [other.home.vehicle.placement.capsule] : [])]);
        const placement = placeVehicle(spec.kind, lot.index, w, d, others, this.paths);
        vehicle = { ...buildVehicle(spec.kind, spec.colour), placement, shown: grow ? 0 : 1 };
        vehicle.group.position.set(placement.x, 0, placement.z);
        vehicle.group.rotation.y = placement.heading;
        vehicle.group.visible = !grow;
        this.root.add(vehicle.group);
        lot.walls.push(placement.capsule);
      }
      lot.home = { design, model, front, inside, idle, obstacles, rise: grow ? 0 : 1,
        door: 0, nearDoor: false, residentDoor: false, glow: false, windowsOpen: false, windowOpen: 0, passage: null, blocked: false,
        vehicle };
      lot.sign.visible = false;
    }
    if (changed) this.refreshGarden();
  }

  /** Geography changes can move a route past an existing parking place. */
  setPaths(paths: readonly Path[]) {
    this.paths = paths;
    let changed = false;
    for (const lot of this.slots) {
      const home = lot.home, vehicle = home?.vehicle;
      if (!home || !vehicle) continue;
      const others = this.slots.filter((other) => other !== lot).flatMap((other) => other.walls);
      const placement = placeVehicle(vehicle.placement.kind, lot.index, home.model.size.w, home.model.size.d, others, paths);
      if (placement.x === vehicle.placement.x && placement.z === vehicle.placement.z) continue;
      lot.walls = lot.walls.filter((wall) => wall !== vehicle.placement.capsule);
      vehicle.placement = placement;
      vehicle.group.position.set(placement.x, 0, placement.z);
      vehicle.group.rotation.y = placement.heading;
      lot.walls.push(placement.capsule);
      changed = true;
    }
    return changed;
  }

  setSeason(season: Season, snow: number) {
    const changed = this.season !== season;
    this.season = season;
    this.snow = snow;
    for (const { home } of this.slots) home?.model.setSeason(season, snow);
    if (changed) this.refreshGarden();
  }

  update(dt: number, player: THREE.Vector3, weather: Weather, wetness: number) {
    const people = this.people().filter((c) => c.root.parent === this.root.parent && c.root.visible);
    for (const character of people) {
      const installed = this.collisionHooks.get(character);
      if (installed?.hook === character.obstacleCollide) continue;
      const previous = character.obstacleCollide;
      const hook: Collide = (x, z, r) => !!previous?.(x, z, r) ||
        (character.root.parent === this.root.parent && this.blocks(character, x, z));
      character.obstacleCollide = hook;
      this.collisionHooks.set(character, { previous, hook });
    }
    const glow = this.season === "winter" || wetness > 0.65 || weather === "snowflake";
    const windowsOpen = this.season === "spring" && weather === "sun" && wetness < 0.08;
    for (const { home } of this.slots) {
      if (!home) continue;
      if (home.rise < 1) {
        home.rise = Math.min(1, home.rise + dt * animSpeed() / 0.85);
        home.model.group.scale.y = 0.02 + 0.98 * ease.out(home.rise);
      }
      const d = home.model.door?.clearanceGeometry;
      const distance = Math.hypot(player.x - home.front.x, player.z - home.front.z);
      const trigger = d ? d.width + this.g.player.radius + 0.65 : 1.3;
      home.nearDoor = distance < trigger + (home.nearDoor ? 0.37 : 0);
      const circles = people.map((person) => this.localCircle(home, person));
      const opening = home.nearDoor || home.residentDoor || !!home.passage;
      // Never sweep through a person. Closing pauses immediately; opening can resume once clear.
      const step = d ? stepDoor(d, home.door, opening, dt, circles) : { progress: home.door, blocked: false };
      const next = step.progress;
      home.blocked = step.blocked;
      if (next !== home.door) {
        home.door = next;
        home.model.door?.open(next * next * (3 - 2 * next));
      }
      if (glow !== home.glow) {
        home.glow = glow;
        home.model.setNight(glow);
      }
      home.windowsOpen = windowsOpen;
      const goal = windowsOpen ? 1 : 0;
      if (home.windowOpen !== goal) {
        home.windowOpen = goal > home.windowOpen ? Math.min(1, home.windowOpen + dt / WINDOW_SECONDS)
          : Math.max(0, home.windowOpen - dt / WINDOW_SECONDS);
        const swing = WINDOW_OPEN * ease.inOut(home.windowOpen);
        for (const window of home.model.windows) window.setOpen(swing);
      }
      // The vehicle arrives with the finished house: a short settle-in once the walls have risen.
      const vehicle = home.vehicle;
      if (vehicle && vehicle.shown < 1 && home.rise >= 1) {
        vehicle.shown = Math.min(1, vehicle.shown + dt / 0.45);
        vehicle.group.visible = true;
        vehicle.group.scale.setScalar(0.6 + 0.4 * ease.out(vehicle.shown));
      }
    }
  }

  state() {
    return this.slots.map(({ home, sign, phase, entries, exits }) => ({
      built: !!home, sign: sign.visible, door: home?.door ?? 0, rise: home?.rise ?? 0,
      size: home?.model.size ?? null,
      snow: home ? this.snow : 0, glow: !!home?.glow, windowsOpen: !!home?.windowsOpen,
      resident: { phase, entries, exits },
      clearance: home ? { blocked: home.blocked, passage: home.passage?.root.name ?? null,
        requestOpen: home.nearDoor || home.residentDoor } : null,
      navFront: home?.front.toArray() ?? null, navInside: home?.inside.toArray() ?? null,
      windowOpen: home?.windowOpen ?? 0,
      vehicle: home?.vehicle ? { kind: home.vehicle.placement.kind, x: home.vehicle.placement.x, z: home.vehicle.placement.z,
        side: home.vehicle.placement.side, visible: home.vehicle.group.visible, capsule: { ...home.vehicle.placement.capsule } } : null
    }));
  }

  dispose() {
    for (const { home } of this.slots) home?.vehicle?.dispose();
    for (const [character, { previous, hook }] of this.collisionHooks) {
      if (character.obstacleCollide === hook) character.obstacleCollide = previous;
    }
    this.collisionHooks.clear();
    for (const { home } of this.slots) home?.model.dispose();
  }

  private refreshGarden() {
    let count = 0;
    const transform = new THREE.Object3D(), colour = new THREE.Color();
    const palette = GARDEN_COLOURS[this.season];
    const autumn = this.season === "autumn", spring = this.season === "spring";
    for (const { home, x, z } of this.slots) {
      if (!home) continue;
      const { w, d } = home.model.size;
      for (const side of [-1, 1]) {
        const bushX = x + side * (w / 2 + 0.18), bushZ = z + d / 2 - 0.08;
        for (let i = 0; i < 10; i++) {
          const blossom = spring && i >= 3, leaf = autumn && i >= 3;
          if (i >= 3 && !blossom && !leaf) continue;
          transform.position.set(bushX + Math.sin(i * 2.4) * (leaf ? 0.44 : 0.2),
            leaf ? 0.022 : blossom ? 0.3 + (i % 3) * 0.035 : 0.14,
            bushZ + Math.cos(i * 2.4) * (leaf ? 0.56 : 0.21));
          transform.scale.set(leaf ? 0.096 : blossom ? 0.064 : 0.23, leaf ? 0.014 : blossom ? 0.055 : 0.19,
            leaf ? 0.047 : blossom ? 0.065 : 0.22);
          transform.rotation.y = i * 1.7;
          transform.updateMatrix();
          this.garden.setMatrixAt(count, transform.matrix);
          this.garden.setColorAt(count++, colour.set(palette[blossom || leaf ? 2 + i % 2 : i % 2]));
        }
      }
    }
    this.garden.count = count;
    this.garden.visible = count > 0;
    this.garden.instanceMatrix.needsUpdate = true;
    if (this.garden.instanceColor) this.garden.instanceColor.needsUpdate = true;
    if (count) this.garden.computeBoundingSphere();
  }
}
