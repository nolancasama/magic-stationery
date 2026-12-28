import * as THREE from "three";
import type { Art } from "../../draw/art.ts";
import type { Look } from "../../world/characters.ts";
import type { Rect } from "../../world/nav.ts";
import { Parts, type V3 } from "../../world/parts.ts";
import type { Season } from "../calendar.ts";
import { applySnowCover } from "../gen/snowCover.ts";
import { pathWear, type Path } from "../spring/land.ts";
import { cedarGeometry } from "../autumn/valley.ts";
import { RESORT_PARTS, type ResortHost, type ResortPart, type ResortSledder, type WinterResortApi } from "./api.ts";
import {
  DISTRICT_PATH, ROAD_PATH, LODGE, RENTAL, LIFT_BASE, LIFT_GATE, LIFT_TOP, PLAZA, PINE_BELTS,
  RESORT_FOOTPRINTS, SLED_LANE, SLED_START, SLED_TOP, SNOW_FIELD, type XZ
} from "./layout.ts";
import { ResortLift, station } from "./resortLift.ts";
import { beam, board, figure, gear, iron, lodge, rental, sled, timber, wood } from "./resortModels.ts";

export const DISTRICT_PATHS: Path[] = [DISTRICT_PATH, ROAD_PATH].map(points => ({
  points: points.map(({ x, z }) => [x, z]), width: 1.05
}));

const benches = [
  { x: -47, z: -17.8 }, { x: -39, z: -17.9 }, { x: -42, z: -7.7 }, { x: -31, z: -7.7 }
];
const lamps = [[-46.6, -19.8], [-40, -20], [-46.6, -9.5], [-36, -9.6], [-28, -11.3], [-49, -4]];
const lane = SLED_LANE.map(({ x, z }) => new THREE.Vector2(x, z));
const hill = new THREE.CatmullRomCurve3(lane.map(p => new THREE.Vector3(p.x, 0, p.y)));

function bounds(x: number, z: number, w: number, d: number): Rect {
  return { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 };
}

function inside(rect: Rect, x: number, z: number, margin: number) {
  return x >= rect.minX - margin && x <= rect.maxX + margin && z >= rect.minZ - margin && z <= rect.maxZ + margin;
}

function disposeTree(root: THREE.Object3D) {
  const materials = new Set<THREE.MeshLambertMaterial>();
  const geometries = new Set<THREE.BufferGeometry>();
  root.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    if (node instanceof THREE.InstancedMesh) node.dispose();
    geometries.add(node.geometry);
    materials.add(node.material);
  });
  geometries.forEach(geometry => geometry.dispose());
  materials.forEach(material => {
    material.map?.dispose();
    material.dispose();
  });
  root.removeFromParent();
}

export class WinterResort implements WinterResortApi {
  readonly root = new THREE.Group();
  readonly targets;
  private readonly parts = new Map<ResortPart, THREE.Group>();
  private readonly built = new Set<ResortPart>();
  private readonly snow = { value: 0 };
  private readonly surface = applySnowCover(new THREE.MeshLambertMaterial({ vertexColors: true }), { uniform: this.snow });
  private readonly glow = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: "#ffad54" });
  private readonly lights = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: "#ffbd62" });
  private readonly lift: ResortLift;
  /** Its slopes are too steep for the snow-cover shader, so the shoulder is painted per season instead. */
  private readonly shoulderPaint = new THREE.MeshLambertMaterial({ color: "#93ad72" });
  private readonly shutters: THREE.Mesh;
  private readonly meshFence: THREE.Mesh;
  private readonly plaza: THREE.Mesh;
  private readonly actors: { ride: THREE.Mesh; walk: THREE.Mesh }[] = [];
  private season: Season = "spring";
  private running = false;
  private evening = 0;
  private time = 0;

  constructor(private readonly host: ResortHost) {
    host.root.add(this.root);
    for (const part of RESORT_PARTS) {
      const group = new THREE.Group();
      group.name = part;
      this.parts.set(part, group);
      this.root.add(group);
    }
    this.lift = new ResortLift(host, this.surface);
    this.part("liftLine").add(this.lift.root);
    const house = this.place("lodge", LODGE);
    const model = lodge();
    const lodgeDoor = new THREE.Mesh(new THREE.BoxGeometry(1.36, 2.1, .12), new THREE.MeshLambertMaterial({ color: "#a15e38" }));
    lodgeDoor.position.set(0, 1.05, 2.97);
    house.add(model.frame.mesh(this.surface), model.windows.mesh(this.glow), lodgeDoor);
    const plaque = board("LODGE", "ロッジ");
    plaque.position.set(0, 3.03, 3.51);
    house.add(plaque);

    const hut = this.place("rental", RENTAL);
    const rentalSign = board("RENTAL", "レンタル");
    rentalSign.position.set(0, 2.86, 1.75);
    const slats = new Parts();
    for (let i = 0; i < 8; i++) slats.box(1.95, .14, .07, wood, { p: [0, 1.04 + i * .145, 1.39] });
    this.shutters = slats.mesh(this.surface);
    hut.add(rental().mesh(this.surface), rentalSign, this.shutters);

    this.place("liftBase", LIFT_BASE).add(station(false).mesh(this.surface));
    const top = this.place("liftTop", LIFT_TOP);
    top.position.y = LIFT_TOP.y;
    top.rotation.y = Math.atan2(LIFT_BASE.x - LIFT_TOP.x, LIFT_BASE.z - LIFT_TOP.z);
    top.add(station(true).mesh(this.surface), this.shoulder(LIFT_TOP.y - host.groundAt(LIFT_TOP.x, LIFT_TOP.z)));
    const gate = this.place("liftBase", LIFT_GATE);
    const posts = new Parts();
    for (const x of [-1.1, 1.1]) posts.box(.14, 2.55, .14, iron, { p: [x, 1.275, 0] });
    posts.box(2.3, .18, .15, "#cc513a", { p: [0, 2.5, 0] });
    const liftGate = posts.mesh(this.surface);
    gate.add(liftGate);
    const postsForSigns = new Parts();
    const sledStart = this.sign(postsForSigns, SLED_START, "SLED", "そり", 1.6);
    sledStart.rotation.y = Math.atan2(SLED_TOP.x - SLED_START.x, SLED_TOP.z - SLED_START.z);
    const rack = new Parts();
    for (let i = 0; i < 3; i++) sled(rack, -i * .72, 0, -.45, gear[i]);
    sledStart.add(rack.mesh(this.surface));
    // 2026-12-28 integration: the door sits under the porch roof and is often hidden from the follow camera, so the
    // whole lodge is the tap target (a child taps the building to go in).
    house.name = "winter-lodge";
    this.targets = { lodgeDoor: house, liftGate, sledStart };
    this.sign(postsForSigns, { x: -45.6, z: -18 }, "LIFT", "リフト", 1.6);
    this.sign(postsForSigns, { x: -40.5, z: -18 }, "Map", "ちず", 2.1);
    const courses = { x: -42.5, z: -18 };
    this.sign(null, courses, "● Easy", "かんたん", 1.25, "#19834a");
    this.sign(null, courses, "■ Normal", "ふつう", 2.13, "#2458ad");
    this.sign(postsForSigns, courses, "◆ Hard", "むずかしい", 3.01, "#bc3136");
    this.part("signs").add(postsForSigns.mesh(this.surface));

    this.meshFence = this.fences();
    this.furniture();
    this.pines();
    const ground = new Parts();
    for (let x = PLAZA.minX; x < PLAZA.maxX; x++) {
      for (let z = PLAZA.minZ; z < PLAZA.maxZ; z++) {
        ground.plane(1, 1, (x + z) % 3 ? "#d2b998" : "#cbb592", {
          p: [x + .5, host.groundAt(x + .5, z + .5) + .006, z + .5], r: [-Math.PI / 2, 0, 0]
        });
      }
    }
    this.plaza = ground.mesh(this.surface);
    this.root.add(this.plaza);
    this.setBuilt([]);
    this.setEvening(0);
  }

  private part(part: ResortPart) {
    return this.parts.get(part)!;
  }

  /** 2026-12-28 integration: a grassy (snow-covered in winter) shoulder of the mountain under the top station, so the
   * station stands on ground whatever shape the child drew; flat on top, its foot sinks below the ground. */
  private shoulder(height: number) {
    const flat = 2.6, reach = 3 + height * 2, profile: THREE.Vector2[] = [];
    for (let i = 0; i <= 14; i++) {
      const r = flat + (reach - flat) * i / 14;
      profile.push(new THREE.Vector2(r, -(height + .6) * (1 - Math.cos(Math.PI * i / 14)) / 2 - .02));
    }
    profile.unshift(new THREE.Vector2(0, -.02));
    const mesh = new THREE.Mesh(new THREE.LatheGeometry(profile, 28), this.shoulderPaint);
    mesh.name = "lift-shoulder";
    return mesh;
  }

  private place(part: ResortPart, point: XZ & { heading?: number }) {
    const group = new THREE.Group();
    group.position.set(point.x, this.host.groundAt(point.x, point.z), point.z);
    group.rotation.y = point.heading ?? 0;
    this.part(part).add(group);
    return group;
  }

  private sign(posts: Parts | null, point: XZ, title: string, ja: string, height: number, color?: string) {
    const group = this.place("signs", point);
    const panel = board(title, ja, color);
    panel.position.y = height;
    if (color) {
      panel.scale.setScalar(.86);
    }
    posts?.box(.14, height, .14, timber, { p: [point.x, group.position.y + height / 2, point.z - .09] });
    group.add(panel);
    return group;
  }

  private fences() {
    const rails = new Parts(), net = new Parts();
    const run = (a: XZ, b: XZ, mesh: boolean) => {
      const p = mesh ? net : rails;
      const segments = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 1.6);
      const point = (i: number, height: number): V3 => {
        const x = THREE.MathUtils.lerp(a.x, b.x, i / segments);
        const z = THREE.MathUtils.lerp(a.z, b.z, i / segments);
        return [x, this.host.groundAt(x, z) + height, z];
      };
      for (let i = 0; i <= segments; i++) {
        p.box(.1, 1.05, .1, mesh ? "#cd4923" : timber, { p: point(i, .525) });
        if (!i) continue;
        for (const h of mesh ? [.2, .35, .5, .65, .8, .95] : [.42, .85]) {
          beam(p, point(i - 1, h), point(i, h), mesh ? .028 : .1, mesh ? "#ff7924" : wood);
        }
        if (mesh) for (let j = 1; j < 9; j++) {
          beam(p, point(i - j / 9, .2), point(i - j / 9, .95), .025, "#ff7924");
        }
      }
    };
    for (const x of [-47, -41]) run({ x, z: -27 }, { x: x - 1, z: -35 }, true);
    run({ x: -57, z: -14 }, { x: -54, z: -10 }, true);
    run({ x: -29, z: -11.3 }, { x: -34, z: -12.3 }, false);
    run({ x: -25, z: -6.4 }, { x: -28, z: -7.4 }, false);
    const fence = net.mesh(this.surface);
    this.part("fences").add(rails.mesh(this.surface), fence);
    return fence;
  }

  private furniture() {
    const seat = new Parts();
    for (const x of [-.75, .75]) seat.box(.12, .45, .48, timber, { p: [x, .225, 0] });
    for (const z of [-.17, 0, .17]) seat.box(1.9, .09, .15, wood, { p: [0, .46, z] });
    seat.box(1.9, .35, .1, wood, { p: [0, .82, -.25] });
    const benchesMesh = new THREE.InstancedMesh(seat.build(), this.surface, benches.length);
    benches.forEach(({ x, z }, i) => benchesMesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, this.host.groundAt(x, z), z)));
    const poles = new Parts(), heads = new Parts();
    for (const [x, z] of lamps) {
      const y = this.host.groundAt(x, z);
      poles.box(.12, 2.65, .12, iron, { p: [x, y + 1.325, z] });
      poles.cyl(.12, .34, .23, iron, { p: [x, y + 2.78, z] }, 6);
      heads.box(.35, .41, .35, "#ffeaba", { p: [x, y + 2.45, z] });
    }
    this.part("benches").add(benchesMesh, poles.mesh(this.surface), heads.mesh(this.lights));
  }

  private pines() {
    const sites: THREE.Matrix4[] = [];
    const reserve = [...this.obstaclesFor(RESORT_PARTS), PLAZA, SNOW_FIELD];
    const buffers = DISTRICT_PATHS.map(p => ({ ...p, width: 3 }));
    const plant = (x: number, z: number) => {
      if (reserve.some(rect => inside(rect, x, z, 1.4)) || pathWear(x, z, buffers)) return;
      if (lane.some(point => point.distanceTo(new THREE.Vector2(x, z)) < 4)) return;
      const scale = .82 + .36 * Math.abs(Math.sin(x * 7 + z));
      sites.push(new THREE.Matrix4().makeScale(scale, scale, scale).setPosition(x, this.host.groundAt(x, z), z));
    };
    for (const belt of PINE_BELTS) {
      for (let x = belt.minX + 1; x < belt.maxX; x += 2.3) {
        for (let z = belt.minZ + 1; z < belt.maxZ; z += 2.4) plant(x, z + .38 * Math.sin(x));
      }
    }
    for (const [x, z] of [[-54, -29], [-51, -28], [-60, -16], [-63, -13], [-55, 1], [-50, 1], [-26, -14]]) plant(x, z);
    const trees = new THREE.InstancedMesh(cedarGeometry(), this.surface, sites.length);
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(.13, .23, 1.45, 6).translate(0, .72, 0), this.surface, sites.length);
    const colors = new Float32Array(trunks.geometry.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) new THREE.Color(timber).toArray(colors, i);
    trunks.geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    sites.forEach((matrix, i) => {
      trees.setMatrixAt(i, matrix);
      trees.setColorAt(i, new THREE.Color(i % 2 ? "#326758" : "#23594e"));
      trunks.setMatrixAt(i, matrix);
    });
    this.root.add(trees, trunks);
  }

  setSeason(season: Season, snow: number) {
    this.season = season;
    this.snow.value = snow;
    this.shoulderPaint.color.set(season === "winter" ? "#eef1f0" : season === "autumn" ? "#aaa06a" : "#93ad72")
      .lerp(new THREE.Color("#eef1f0"), season === "winter" ? 0 : snow);
    this.meshFence.visible = season === "winter";
    this.shutters.visible = season !== "winter";
    if (season !== "winter") this.running = false;
    this.update(0);
  }

  setBuilt(parts: readonly ResortPart[]) {
    for (const part of RESORT_PARTS) this.reveal(part, parts.includes(part) ? 1 : 0);
  }

  reveal(part: ResortPart, t: number) {
    const group = this.part(part);
    const progress = THREE.MathUtils.clamp(t, 0, 1);
    group.visible = progress > 0;
    group.position.y = part === "liftLine" ? 0 : -6 * (1 - progress) ** 2 * (1 - 1.6 * progress);
    if (part === "liftLine") this.lift.reveal(progress);
    if (progress === 1) this.built.add(part);
    else this.built.delete(part);
    this.plaza.visible = this.built.size > 0;
    if (!this.ready) this.running = false;
    if (part === "signs") this.update(0);
  }

  private get ready() {
    return this.season === "winter" && this.built.has("liftLine") && this.built.has("liftBase") && this.built.has("liftTop");
  }

  setLiftRunning(on: boolean) {
    this.running = on && this.ready;
  }

  setLiftChair(art: Art | null) {
    this.lift.setArt(art);
  }

  setLiftRiders(looks: readonly Look[]) {
    this.lift.setRiders(looks);
  }

  setSledders(people: readonly ResortSledder[]) {
    for (const actor of this.actors) {
      for (const mesh of [actor.ride, actor.walk]) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
      }
    }
    this.actors.length = 0;
    people.forEach(({ look }, i) => {
      const seated = figure(look, true);
      sled(seated, 0, -.215, 0, gear[i % gear.length]);
      const ride = seated.mesh(this.surface), walk = figure(look, false).mesh(this.surface);
      this.part("signs").add(ride, walk);
      this.actors.push({ ride, walk });
    });
    this.update(0);
  }

  setEvening(t: number) {
    this.evening = t;
    this.glow.emissiveIntensity = t;
    this.lights.emissiveIntensity = t;
  }

  update(dt: number) {
    this.time += dt;
    this.lights.emissiveIntensity = this.evening * (1 + .04 * Math.sin(this.time * 3));
    if (this.running) this.lift.update(dt);
    const active = this.season === "winter" && this.built.has("signs");
    this.actors.forEach(({ ride, walk }, i) => {
      const phase = (this.time / 10 + i / this.actors.length) % 1;
      const sliding = phase < .3;
      ride.visible = active && sliding;
      walk.visible = active && !sliding;
      if (!active) return;
      const t = sliding ? (phase / .3) ** 1.5 : (1 - phase) / .7;
      const point = hill.getPointAt(t);
      const tangent = hill.getTangentAt(t);
      if (!sliding) {
        point.x -= tangent.z * 1.45;
        point.z += tangent.x * 1.45;
      }
      const mesh = sliding ? ride : walk;
      const ground = this.host.groundAt(point.x, point.z);
      mesh.position.set(point.x, ground + (sliding ? .215 : .035 * Math.abs(Math.sin(this.time * 7))), point.z);
      mesh.rotation.y = Math.atan2(tangent.x, tangent.z) + (sliding ? 0 : Math.PI);
      if (sliding) {
        const ahead = this.host.groundAt(point.x + tangent.x * .2, point.z + tangent.z * .2);
        mesh.rotation.x = Math.atan2(ground - ahead, .2);
      }
    });
  }

  private obstaclesFor(parts: readonly ResortPart[]) {
    const result: Rect[] = [];
    RESORT_FOOTPRINTS.forEach(({ x, z, w, d, heading }, i) => {
      if (!parts.includes(RESORT_PARTS[i])) return;
      const c = Math.abs(Math.cos(heading)), s = Math.abs(Math.sin(heading));
      result.push(bounds(x, z, w * c + d * s, d * c + w * s));
    });
    if (parts.includes("liftLine")) {
      for (const { position: { x, z } } of this.lift.towers) {
        if (z >= -30) result.push(bounds(x, z, .95, .95));
      }
    }
    if (parts.includes("benches")) for (const { x, z } of benches) result.push(bounds(x, z, 1.9, .65));
    return result;
  }

  obstacles() {
    return this.obstaclesFor([...this.built]);
  }

  state() {
    return {
      built: RESORT_PARTS.filter(part => this.built.has(part)), running: this.running,
      chairs: this.built.has("liftLine") ? this.lift.count : 0, riders: this.lift.ridersVisible,
      sledders: this.season === "winter" && this.built.has("signs") ? this.actors.length : 0,
      evening: this.evening, season: this.season
    };
  }

  dispose() {
    disposeTree(this.root);
    this.root.clear();
  }
}
