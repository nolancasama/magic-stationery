import * as THREE from "three";
import { renderArt, type Art } from "../../../draw/art.ts";
import { Character, type Look } from "../../../world/characters.ts";
import { Parts } from "../../../world/parts.ts";
import { buildMountain } from "../../gen/mountain.ts";
import { seasonPalette } from "../../gen/season.ts";
import { countryScene, SceneAssets } from "../../scenery.ts";
import type { SlopeRunOptions, SlopeRunState } from "../api.ts";
import { FALL_TIME, makeCourse, Run, type Rider } from "./simulation.ts";
import { buildTerrain } from "./terrain.ts";
import { Trails } from "./trails.ts";

const placeholder: Art = {
  w: 200, h: 100, lw: 2,
  strokes: [{ c: "#72889e", p: [0, 99, 60, 35, 96, 0, 144, 60, 200, 99] }]
};
const winter = seasonPalette("winter");

function skis(colour: string) {
  const parts = new Parts();
  for (const x of [-0.14, 0.14]) {
    parts.box(0.19, 0.055, 1.85, colour, { p: [x, 0.065, 0] })
      .box(0.19, 0.055, 0.24, colour, { p: [x, 0.11, 1.03], r: [-0.4, 0, 0] })
      .box(0.2, 0.06, 0.38, "#394e66", { p: [x, 0.1, 0] });
  }
  return parts;
}

function sled(colour: string) {
  const parts = new Parts().box(0.78, 0.08, 1.46, colour, { p: [0, 0.2, 0] })
    .box(0.78, 0.17, 0.09, colour, { p: [0, 0.3, 0.69] });
  for (const x of [-0.32, 0.32]) {
    parts.box(0.08, 0.08, 1.6, "#334d68", { p: [x, 0.05, 0] })
      .box(0.08, 0.08, 0.29, "#334d68", { p: [x, 0.14, 0.88], r: [-0.75, 0, 0] })
      .box(0.09, 0.14, 1.2, "#ffcb65", { p: [x, 0.13, 0] });
  }
  return parts;
}

function chair() {
  const parts = new Parts().box(2.1, 0.14, 0.62, "#d54142", { p: [0, -0.07, 0] })
    .box(2.1, 0.83, 0.09, "#ec624f", { p: [0, 0.39, 0.29] })
    .box(0.09, 2.25, 0.09, "#324c64", { p: [0, 1.92, 0.29] })
    .box(0.12, 0.1, 0.4, "#324c64", { p: [0, 3.05, 0.15] });
  for (const x of [-0.98, 0.98]) {
    parts.box(0.08, 0.43, 0.08, "#324c64", { p: [x, 0.21, -0.25] })
      .box(0.09, 0.08, 0.62, "#324c64", { p: [x, 0.43, 0] });
  }
  return parts;
}

export class SlopeView {
  readonly scene = countryScene();
  private readonly assets = new SceneAssets();
  private readonly paint = this.assets.own(new THREE.MeshLambertMaterial({ vertexColors: true }));
  private readonly pos = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly trails: Trails;
  private readonly chair?: THREE.Mesh;
  private readonly racers: ReturnType<SlopeView["figure"]>[];
  readonly run: Run;

  constructor(opts: SlopeRunOptions) {
    this.scene.background = new THREE.Color(winter.sky);
    this.scene.fog = new THREE.Fog(winter.fog, 32, 148);
    const peak = this.assets.own(buildMountain(opts.mountain ?? placeholder, { width: 54, depth: 24, height: 23 }));
    peak.setSeason("winter", 1);
    peak.group.position.set(-55, -13, 10);
    peak.group.rotation.y = Math.PI / 2;
    this.scene.add(peak.group);
    const course = makeCourse(opts.kind, opts.level, peak.profile);
    this.run = new Run(course, opts.companions.length);
    const lift = !course.sled && opts.lift;
    buildTerrain(this.scene, this.assets, course, lift);
    this.trails = new Trails(this.scene, this.assets, course);
    const plain = this.mesh(course.sled ? sled("#2d85b3") : skis("#2d85b3"));
    const gear = this.mesh(course.sled ? sled("#ffac37") : skis("#f55f42"));
    if (opts.gear) {
      const art = this.artMaterial(opts.gear);
      for (const x of course.sled ? [0] : [-0.14, 0.14]) {
        const top = this.panel(art, course.sled ? 0.74 : 0.18, course.sled ? 1.32 : 1.8);
        top.rotation.x = -Math.PI / 2;
        top.position.set(x, course.sled ? 0.245 : 0.098, 0);
        gear.add(top);
      }
    }
    const scarf = opts.scarf && this.mesh(new Parts()
      .cyl(0.215, 0.22, 0.1, opts.scarf.colour, { p: [0, 0.715, 0] })
      .box(0.13, 0.32, 0.035, opts.scarf.colour, { p: [0.08, 0.52, -0.22], r: [0.23, 0, 0.18] }));
    if (scarf && opts.scarf?.art) {
      const strip = this.panel(this.artMaterial(opts.scarf.art), 0.12, 0.3);
      strip.position.set(0.08, 0.52, -0.24);
      strip.rotation.set(0.23, Math.PI, -0.18);
      scarf.add(strip);
    }
    this.racers = [this.figure(opts.player, gear, scarf)];
    this.run.companions.forEach((_, i) => this.racers.push(this.figure(opts.companions[i].look, plain.clone(), scarf)));
    if (lift) {
      this.chair = this.mesh(chair());
      if (opts.liftChair) {
        const back = this.panel(this.artMaterial(opts.liftChair), 1.98, 0.76);
        back.position.set(0, 0.39, 0.34);
        this.chair.add(back);
      }
      this.scene.add(this.chair);
      this.racers.forEach(({ figure, gear }, i) => {
        gear.visible = false;
        const x = this.racers.length === 1 ? 0 : i ? -0.46 : 0.46;
        figure.sitAt(x, 0, x, -1, 0);
        figure.update(1);
      });
    }
  }

  private mesh(parts: Parts) {
    return new THREE.Mesh(this.assets.own(parts.build()), this.paint);
  }

  private artMaterial(art: Art) {
    const texture = this.assets.own(new THREE.CanvasTexture(renderArt(art, 384).canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    return this.assets.own(new THREE.MeshLambertMaterial({ map: texture, alphaTest: 0.1 }));
  }

  private panel(material: THREE.Material, width: number, height: number) {
    return new THREE.Mesh(this.assets.own(new THREE.PlaneGeometry(width, height)), material);
  }

  private figure(look: Look, gear: THREE.Mesh, scarf: THREE.Mesh | null) {
    const figure = new Character(look);
    // Character owns the six body geometries. Its materials and blob shadow are shared.
    figure.model.traverse(child => {
      if (child instanceof THREE.Mesh) this.assets.own(child.geometry);
    });
    if (scarf) figure.model.add(scarf.clone());
    const root = new THREE.Group();
    root.add(gear, figure.root);
    this.scene.add(root);
    if (this.run.course.sled) {
      figure.sitAt(0, 0, 0, 1, 0.24);
      figure.update(1);
    }
    return { root, figure, gear };
  }

  private ride(dt: number, r: Rider, i: number) {
    const { root, figure, gear } = this.racers[i];
    const { course } = this.run;
    const yaw = r.heading + Math.atan(course.center(r.z + 0.5) - course.center(r.z - 0.5));
    const wobble = course.sled ? Math.sin(r.z * 1.7) * 0.09 : 0;
    root.position.set(course.center(r.z) + r.lateral, course.height(r.z) + r.air, r.z);
    root.rotation.set(Math.atan(course.grade(r.z)), yaw + wobble + r.air * 0.5 * Math.sin(r.z), 0, "YXZ");
    if (!gear.visible) {
      gear.visible = true;
      figure.place(0, 0);
    }
    figure.update(dt);
    const tumble = r.fallen / FALL_TIME;
    const tip = Math.min(1, tumble * 3, (1 - tumble) * 5);
    const lean = r.heading * 0.48 + wobble;
    figure.root.rotation.z = tip * 1.45 - lean;
    figure.root.rotation.x = tip * 0.35 + (course.sled ? -0.1 : 0.12 * r.speed / course.speed);
    figure.root.position.y = course.sled ? 0 : 0.1 + tip * 0.3;
    figure.root.position.x = -tip * 0.45;
    if (!course.sled) {
      figure.armL.rotation.set(0.22, 0, -0.5 - tip);
      figure.armR.rotation.set(0.22, 0, 0.5 + tip);
    }
  }

  private lift(dt: number, t: number) {
    const chair = this.chair!;
    const z = 90 * (1 - Math.min(1, t / 0.88));
    const y = 0.55 + this.run.course.height(90) * z / 90;
    chair.position.set(-7, y, z);
    const exit = THREE.MathUtils.smoothstep(t, 0.88, 1);
    this.racers.forEach(({ root, figure, gear }, i) => {
      const seat = this.racers.length === 1 ? 0 : i ? -0.46 : 0.46;
      const lane = i ? this.run.companions[i - 1].lateral : 0;
      root.position.set(THREE.MathUtils.lerp(-7 + seat, lane, exit), y * (1 - exit), z);
      gear.visible = false;
      if (exit > 0) {
        if (figure.pose === "sit") figure.place(0, 0, Math.PI);
        figure.faceHeading(Math.PI * (1 - exit));
      } else {
        figure.root.position.x = 0;
      }
      figure.update(dt);
    });
    const angle = 0.78 - 0.92 * t;
    this.pos.set(-7 + 4.4 * Math.cos(angle), y + 1.25, z + 4.4 * Math.sin(angle));
    this.look.set(-7 + 4 * exit, y + 1.23 - 0.5 * exit, z);
  }

  update(dt: number, phase: SlopeRunState["phase"], lift: number, countdown: number) {
    if (this.chair) this.chair.visible = phase === "lift";
    if (phase === "lift") {
      this.lift(dt, lift);
      return;
    }
    const { course, player, companions } = this.run;
    this.ride(dt, player, 0);
    companions.forEach((r, i) => this.ride(dt, r, i + 1));
    if (phase === "running" || phase === "fallen" || phase === "finished") this.trails.update(dt, player);
    const { z, lateral } = player;
    const x = course.center(z) + lateral;
    const y = course.height(z);
    const start = phase === "ready" ? 1 : THREE.MathUtils.smoothstep(countdown, 1, 3);
    const angle = start * 1.33;
    const distance = course.sled ? 5.7 : 4.6;
    this.pos.set(x + distance * Math.sin(angle), y + 3.25 - 1.75 * start, z - distance * Math.cos(angle));
    this.look.set(x + (course.center(z + 8) - course.center(z)) * 0.45, y + 0.34 + 1.04 * start, z + 2.2 - start * 1.1);
  }

  focus(engine: { focus(pos: THREE.Vector3, look: THREE.Vector3, snap: boolean): void; setLensShift(n: number): void }) {
    engine.setLensShift(0);
    engine.focus(this.pos, this.look, true);
  }

  dispose() {
    for (const { figure } of this.racers) figure.root.removeFromParent();
    this.scene.clear();
    this.assets.dispose();
  }
}
