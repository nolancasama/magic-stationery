import * as THREE from "three";
import type { SceneAssets } from "../../scenery.ts";
import type { Course, Rider } from "./simulation.ts";

const SEGMENTS = 400;
const FLAKES = 300;

interface Contact { x: number; z: number; heading: number }

/** One ring of independent quads. A jump or a wrap never joins unrelated ends. */
export class Trails {
  private readonly ribbon = new THREE.BufferGeometry();
  private readonly tracks: THREE.BufferAttribute;
  private readonly snow = new THREE.BufferAttribute(new Float32Array(FLAKES * 3), 3);
  private readonly velocity = Array.from({ length: FLAKES }, () => new THREE.Vector3());
  private readonly life = new Float32Array(FLAKES);
  private previous: Contact | null = null;
  private segment = 0;
  private flake = 0;
  private emission = 0;
  private falls = 0;

  constructor(scene: THREE.Scene, assets: SceneAssets, private readonly course: Course) {
    const strips = course.sled ? 1 : 2;
    this.tracks = new THREE.BufferAttribute(new Float32Array(SEGMENTS * strips * 12), 3);
    this.ribbon.setAttribute("position", this.tracks.setUsage(THREE.DynamicDrawUsage));
    const indices: number[] = [];
    for (let i = 0; i < SEGMENTS * strips * 4; i += 4) {
      indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
    }
    this.ribbon.setIndex(indices);
    this.ribbon.setDrawRange(0, 0);
    const ribbon = new THREE.Mesh(assets.own(this.ribbon), assets.own(new THREE.MeshBasicMaterial({
      color: "#7094b6", transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide,
      forceSinglePass: true
    })));
    ribbon.frustumCulled = false;
    scene.add(ribbon);

    const spray = assets.own(new THREE.BufferGeometry());
    this.snow.array.fill(-1000);
    spray.setAttribute("position", this.snow.setUsage(THREE.DynamicDrawUsage));
    const points = new THREE.Points(spray, assets.own(new THREE.PointsMaterial({
      color: "#ffffff", size: 0.065, transparent: true, opacity: 0.9, depthWrite: false
    })));
    points.frustumCulled = false;
    scene.add(points);
  }

  private edge(vertex: number, point: Contact, offset: number) {
    const x = point.x + Math.cos(point.heading) * offset;
    const z = point.z - Math.sin(point.heading) * offset;
    this.tracks.setXYZ(vertex, x, this.course.height(z) + 0.018, z);
  }

  private mark(point: Contact) {
    const start = this.previous;
    if (!start || point.z <= start.z) return;
    const strips = this.course.sled ? 1 : 2;
    const width = this.course.sled ? 0.29 : 0.065;
    let vertex = (this.segment % SEGMENTS) * strips * 4;
    for (let i = 0; i < strips; i++) {
      const offset = this.course.sled ? 0 : (i === 0 ? -0.14 : 0.14);
      this.edge(vertex++, start, offset - width);
      this.edge(vertex++, start, offset + width);
      this.edge(vertex++, point, offset - width);
      this.edge(vertex++, point, offset + width);
    }
    this.ribbon.setDrawRange(0, Math.min(++this.segment, SEGMENTS) * strips * 6);
    this.tracks.needsUpdate = true;
  }

  update(dt: number, rider: Rider) {
    const { z, lateral, heading, speed, air, fallen, falls } = rider;
    const x = this.course.center(z) + lateral;
    const contact = air <= 0 && fallen <= 0;
    if (contact) {
      const point = { x, z, heading: heading + Math.atan(this.course.center(z + 0.5) - this.course.center(z - 0.5)) };
      this.mark(point);
      this.previous = point;
    } else {
      this.previous = null;
    }

    for (let i = 0; i < FLAKES; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const v = this.velocity[i];
      v.y -= 9.8 * dt;
      const nextZ = this.snow.getZ(i) + v.z * dt;
      const y = this.snow.getY(i) + v.y * dt;
      if (this.life[i] <= 0 || y < this.course.height(nextZ)) {
        this.life[i] = 0;
        this.snow.setXYZ(i, -1000, -1000, -1000);
      } else {
        this.snow.setXYZ(i, this.snow.getX(i) + v.x * dt, y, nextZ);
      }
    }

    const puff = falls > this.falls;
    this.falls = falls;
    if (puff) this.emission += 75;
    if (contact && speed > 1) {
      this.emission += dt * (Math.abs(heading) * 140 + Math.max(0, speed - 4) * 9);
    }
    while (this.emission >= 1) {
      this.emission--;
      const i = this.flake++ % FLAKES;
      const side = Math.random() < 0.5 ? -1 : 1;
      const tail = z - (puff ? 0 : 0.65);
      this.snow.setXYZ(i, x + side * 0.2, this.course.height(tail) + 0.08, tail);
      this.velocity[i].set(side * (0.5 + Math.random() * 2), 0.6 + Math.random() * (puff ? 3.2 : 1.6),
        Math.random() * 2 - 1);
      this.life[i] = 0.25 + Math.random() * 0.4;
    }
    this.snow.needsUpdate = true;
  }
}
