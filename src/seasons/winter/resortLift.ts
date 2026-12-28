import * as THREE from "three";
import { renderArt, type Art } from "../../draw/art.ts";
import type { Look } from "../../world/characters.ts";
import { Parts } from "../../world/parts.ts";
import type { ResortHost } from "./api.ts";
import { LIFT_BASE, LIFT_TOP, LIFT_TOWERS, LIFT_CHAIR_SPACING, LIFT_SPEED } from "./layout.ts";
import { beam, figure, iron, timber, wood } from "./resortModels.ts";

const radius = 1.35;
const arc = Math.PI * radius;
const height = 3.75;

export function station(top: boolean) {
  const p = new Parts();
  p.box(4.4, .28, 3.4, wood, { p: [0, .14, 0] });
  for (const x of [-2, 2]) {
    for (const z of [-1.48, 1.48]) {
      p.box(.18, 4.35, .18, timber, { p: [x, 2.18, z] });
      if (top) p.box(.24, 2.6, .24, iron, { p: [x, -1.3, z] });
    }
  }
  p.box(4.75, .23, 3.85, "#415d69", { p: [0, 4.4, 0] });
  p.cyl(.16, .16, .65, iron, { p: [0, 4, 0] });
  p.cyl(radius, radius, .19, "#cd5341", { p: [0, height, 0] }, 24);
  p.torus(radius, .045, iron, { p: [0, height, 0], r: [Math.PI / 2, 0, 0] }, Math.PI * 2, 5, 24);
  return p;
}

function chair() {
  const p = new Parts();
  p.box(1.12, .12, .56, "#d64d36", { p: [0, -2.38, 0] });
  p.box(.07, 1.42, .07, iron, { p: [0, -.71, 0] });
  p.box(1.15, .07, .08, iron, { p: [0, -1.41, 0] });
  for (const x of [-.54, .54]) {
    p.box(.055, 1, .055, iron, { p: [x, -1.9, 0] });
    p.box(.05, .06, .53, iron, { p: [x, -2.05, .24] });
  }
  p.box(1.12, .055, .055, iron, { p: [0, -2.05, .5] });
  return p;
}

export class ResortLift {
  readonly root = new THREE.Group();
  readonly base: THREE.Vector3;
  readonly top = new THREE.Vector3(LIFT_TOP.x, LIFT_TOP.y + height, LIFT_TOP.z);
  readonly length: number;
  readonly count: number;
  readonly towers: THREE.Mesh[];
  private readonly cables: THREE.Mesh;
  private readonly chairs: THREE.InstancedMesh;
  private readonly panels: THREE.InstancedMesh;
  private readonly paint = new THREE.MeshLambertMaterial({ color: "#ffc34e", side: THREE.DoubleSide });
  private readonly riders: THREE.Mesh[] = [];
  private readonly side: THREE.Vector3;
  private readonly slope: THREE.Vector3;
  private distance = 0;

  constructor(host: ResortHost, private readonly material: THREE.Material) {
    this.base = new THREE.Vector3(LIFT_BASE.x, host.groundAt(LIFT_BASE.x, LIFT_BASE.z) + height, LIFT_BASE.z);
    this.slope = this.top.clone().sub(this.base);
    this.side = new THREE.Vector3(-this.slope.z, 0, this.slope.x).normalize();
    this.length = 2 * (this.slope.length() + arc);
    this.count = Math.round(this.length / LIFT_CHAIR_SPACING);
    this.towers = LIFT_TOWERS.map(f => {
      const point = this.base.clone().addScaledVector(this.slope, f);
      const h = point.y - host.groundAt(point.x, point.z);
      const p = new Parts();
      p.box(.34, h, .34, iron, { p: [0, -h / 2, 0] });
      p.box(.86, .44, .86, "#8c999d", { p: [0, -h + .22, 0] });
      p.box(3.2, .18, .28, iron, { p: [0, -.22, 0] });
      for (const x of [-radius, radius]) p.cyl(.18, .18, .2, "#de6336", { p: [x, -.14, 0], r: [0, 0, Math.PI / 2] }, 10);
      const tower = p.mesh(material);
      tower.position.copy(point);
      tower.rotation.y = Math.atan2(-this.side.z, this.side.x);
      return tower;
    });
    const wires = new Parts();
    for (const sign of [-1, 1]) {
      const offset = this.side.clone().multiplyScalar(sign * radius);
      beam(wires, offset.toArray(), offset.add(this.slope).toArray(), .056, iron);
    }
    this.cables = wires.mesh(material);
    this.cables.position.copy(this.base);
    this.chairs = new THREE.InstancedMesh(chair().build(), material, this.count);
    this.panels = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.04, .61), this.paint, this.count);
    this.root.add(...this.towers, this.cables, this.chairs, this.panels);
    this.update(0);
  }

  setArt(art: Art | null) {
    const map = art ? new THREE.CanvasTexture(renderArt(art).canvas) : null;
    if (map) map.colorSpace = THREE.SRGBColorSpace;
    this.paint.map?.dispose();
    this.paint.map = map;
    this.paint.color.set(map ? "#ffffff" : "#ffc34e");
    this.paint.needsUpdate = true;
  }

  setRiders(looks: readonly Look[]) {
    for (const rider of this.riders) {
      rider.removeFromParent();
      rider.geometry.dispose();
    }
    this.riders.length = 0;
    for (const look of looks.slice(0, Math.ceil(this.count / 2))) {
      const rider = figure(look, true).mesh(this.material);
      this.riders.push(rider);
      this.root.add(rider);
    }
    this.update(0);
  }

  get ridersVisible() {
    return this.riders.filter(rider => rider.visible && this.chairs.visible).length;
  }

  reveal(t: number) {
    const stage = t * 5;
    this.towers.forEach((tower, i) => {
      const progress = THREE.MathUtils.clamp(stage - i, 0, 1);
      tower.visible = progress > 0;
      tower.position.y = this.base.y + this.slope.y * LIFT_TOWERS[i] - (1 - progress) ** 2 * 3;
    });
    const extent = THREE.MathUtils.clamp(stage - 3, 0, 1);
    this.cables.visible = extent > 0;
    this.cables.scale.setScalar(extent);
    this.chairs.visible = this.panels.visible = stage > 4;
    this.chairs.count = this.panels.count = Math.ceil(this.count * Math.max(0, stage - 4));
    this.update(0);
  }

  update(dt: number) {
    this.distance = (this.distance + dt * LIFT_SPEED) % this.length;
    const span = this.slope.length();
    const forward = new THREE.Vector3(this.slope.x, 0, this.slope.z).normalize();
    const pose = new THREE.Object3D();
    const panelOffset = new THREE.Matrix4().makeTranslation(0, -1.98, -.25);
    let occupied = 0;
    for (let i = 0; i < this.chairs.count; i++) {
      const s = (this.distance + i * this.length / this.count) % this.length;
      const up = s < span + arc;
      const local = s % (span + arc);
      const sign = up ? 1 : -1;
      const angle = Math.max(0, local - span) / radius;
      pose.position.copy(up ? this.base : this.top)
        .addScaledVector(this.slope, sign * Math.min(1, local / span))
        .addScaledVector(this.side, sign * radius * Math.cos(angle))
        .addScaledVector(forward, sign * radius * Math.sin(angle));
      pose.rotation.y = Math.atan2(forward.x, forward.z) + (up ? 0 : Math.PI) + angle;
      pose.updateMatrix();
      this.chairs.setMatrixAt(i, pose.matrix);
      this.panels.setMatrixAt(i, pose.matrix.clone().multiply(panelOffset));
      if (up && local < span && occupied < this.riders.length) {
        const rider = this.riders[occupied++];
        rider.visible = true;
        rider.position.copy(pose.position);
        rider.position.y -= 2.32;
        rider.rotation.copy(pose.rotation);
      }
    }
    for (let i = occupied; i < this.riders.length; i++) this.riders[i].visible = false;
    this.chairs.instanceMatrix.needsUpdate = this.panels.instanceMatrix.needsUpdate = true;
    this.chairs.frustumCulled = this.panels.frustumCulled = false;
  }
}
