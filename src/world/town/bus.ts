/**
 * The child's bus (2026-12-04). The drawing is the bus: its own outline is cut out and given
 * some depth, and both faces carry the child's lines and colours, so nothing but the drawing
 * gives the body its shape. The game only adds what makes it run: wheels on a low chassis, a
 * working front door cut into the drawing on the kerb (south) side, small lights. An open
 * sketch without a body of its own rides as a thin paper cut-out. The front is the -x end.
 */
import * as THREE from "three";
import { mainColour, renderArt, type Art } from "../../draw/art.ts";
import { softTint } from "../../draw/fill.ts";
import { silhouette, type Silhouette } from "../../draw/silhouette.ts";
import { BUS_LENGTH, BUS_WIDTH, DOOR_FROM_CENTRE } from "../../game/town/busCycle.ts";
import { Parts } from "../parts.ts";

const MAX_HEIGHT = 2.9;
/** The body's lowest point above the road. */
const BODY_Y = 0.3;
const DEPTH = 0.95, CARD_DEPTH = 0.4;
/** The kerb-side face stays where the kerb and the stop expect it. */
const SOUTH = BUS_WIDTH / 2;
const PAPER = "#fffaf0";

/** Where the parts go for this drawing, in metres: x along the bus (front = -x), y above the road. */
export interface BusFit {
  scale: number;
  width: number;
  height: number;
  depth: number;
  door: { x: number; w: number; h: number; bottom: number };
  wheels: { x: number[]; r: number };
}

export function fitBus(art: Art, shape: Silhouette): BusFit {
  const scale = Math.min(BUS_LENGTH / art.w, MAX_HEIGHT / art.h);
  const width = art.w * scale, height = art.h * scale;
  const covered = (x: number, y: number) => shape.covers((x + width / 2) / scale, art.h - (y - BODY_Y) / scale);
  const r = Math.min(0.4, Math.max(0.2, width * 0.075));
  const w = Math.min(0.9, width * 0.3);
  // The door goes as far forward as the drawn body leaves room for a person to step through.
  let door: BusFit["door"] | null = null;
  for (let x = -width / 2 + w / 2 + 0.12; x <= w / 2; x += 0.05) {
    const column = (y: number) => [-w / 2, 0, w / 2].every((dx) => covered(x + dx, y));
    let bottom = BODY_Y + 0.06;
    while (bottom < BODY_Y + height * 0.4 && !column(bottom)) bottom += 0.04;
    let top = bottom;
    while (top < bottom + 1.7 && column(top + 0.12)) top += 0.04;
    if (!door || top - bottom > door.h + 0.15) door = { x, w, h: top - bottom, bottom };
    if (top - bottom >= Math.min(1.55, height * 0.75)) break;
  }
  door!.h = Math.max(door!.h, Math.min(0.9, height * 0.6));
  const behindDoor = door!.x + w / 2 + r + 0.1, rear = width / 2 - Math.max(r * 1.1, width * 0.16);
  const wheels = rear - behindDoor > r * 2.4 ? [behindDoor, rear] : [-width / 2 + r, width / 2 - r];
  return { scale, width, height, depth: shape.closed ? DEPTH : CARD_DEPTH, door: door!, wheels: { x: wheels, r } };
}

/** The drawing on the body's own colour: opaque, so the faces need no blending. */
function skin(art: Art, paper: string): THREE.CanvasTexture {
  const drawn = renderArt(art, 1024).canvas;
  const canvas = document.createElement("canvas");
  canvas.width = drawn.width;
  canvas.height = drawn.height;
  const g = canvas.getContext("2d")!;
  g.fillStyle = paper;
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(drawn, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** The pen colour with the longest lines: the body's outline, not its small details. */
function lineColour(art: Art): string {
  const ink = new Map<string, number>();
  for (const { c, p } of art.strokes) {
    let n = 1;
    for (let i = 2; i + 1 < p.length; i += 2) n += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
    ink.set(c, (ink.get(c) ?? 0) + n);
  }
  return [...ink].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}

export class DrawnBus {
  readonly root = new THREE.Group();
  private wheels: THREE.Mesh[] = [];
  private leaves: THREE.Mesh[] = [];
  private opening: THREE.Mesh | null = null;
  private owned: { dispose(): void }[] = [];
  private spin = 0;
  fit!: BusFit;
  closed = true;
  art!: Art;

  constructor(art: Art) {
    this.root.name = "drawn-bus";
    this.setArt(art);
  }

  private own<T extends { dispose(): void }>(o: T): T {
    this.owned.push(o);
    return o;
  }

  /** Build the bus from this drawing. */
  setArt(art: Art) {
    this.clear();
    this.art = art;
    const shape = silhouette(art);
    if (!shape) return;
    const fit = this.fit = fitBus(art, shape);
    this.closed = shape.closed;
    const { scale, width, height, depth, door } = fit;
    const colour = lineColour(art);
    const paper = shape.closed ? softTint(mainColour(art)) : PAPER;
    const map = this.own(skin(art, paper));
    const face = this.own(new THREE.MeshBasicMaterial({ map }));
    const edge = this.own(new THREE.MeshLambertMaterial({ color: shape.closed ? colour : "#e6dcc8" }));
    const north = SOUTH - depth;
    const u = (x: number) => x / width + 0.5, v = (y: number) => (y - BODY_Y) / height;

    const shapes = shape.outlines.map((o) => new THREE.Shape(o.map(([x, y]) => new THREE.Vector2(x * scale - width / 2, BODY_Y + (art.h - y) * scale))));
    const body = this.own(new THREE.ExtrudeGeometry(shapes, { depth, bevelEnabled: false }));
    const at = body.getAttribute("position"), uv = body.getAttribute("uv");
    for (let i = 0; i < at.count; i++) uv.setXY(i, u(at.getX(i)), v(at.getY(i)));
    const mesh = new THREE.Mesh(body, [face, edge]);
    mesh.name = "bus-body";
    mesh.position.z = north;
    this.root.add(mesh);

    // Chassis and lights.
    const p = new Parts();
    const [front, back] = fit.wheels.x;
    const { r } = fit.wheels;
    const inner = depth - 0.16;
    p.box(back - front + r * 1.4, 0.16, inner, "#37474f", { p: [(front + back) / 2, r, SOUTH - depth / 2] });
    for (const x of fit.wheels.x) {
      // Up to wherever the drawn body starts above this axle.
      let top = BODY_Y;
      while (top < BODY_Y + height && !shape.covers((x + width / 2) / scale, art.h - (top - BODY_Y) / scale)) top += 0.03;
      top = Math.max(top + 0.12, r + 0.1);
      p.box(0.14, top - r, inner, "#37474f", { p: [x, (top + r) / 2, SOUTH - depth / 2] });
    }
    for (const [s, lamp] of [[-1, "#fff59d"], [1, "#e57373"]] as const) {
      const y = BODY_Y + Math.min(0.5, height * 0.25);
      let x = s * width / 2;
      while (Math.abs(x) > 0.1 && !shape.covers((x + width / 2) / scale, art.h - (y - BODY_Y) / scale)) x -= s * 0.02;
      for (const z of [north + depth * 0.2, SOUTH - depth * 0.2]) p.box(0.08, 0.13, depth * 0.2, lamp, { p: [x, y, z] });
    }
    const metal = p.mesh(this.own(new THREE.MeshLambertMaterial({ vertexColors: true })));
    this.own(metal.geometry);
    this.root.add(metal);

    const tyre = this.own(new THREE.CylinderGeometry(r, r, 0.2, 20).rotateX(Math.PI / 2));
    const hub = new Parts().cyl(r * 0.5, r * 0.5, 0.22, "#cfd8dc", { p: [0, 0, 0], r: [Math.PI / 2, 0, 0] }, 12)
      .box(r * 0.8, r * 0.14, 0.23, "#78909c", { p: [0, 0, 0] }).mesh(metal.material as THREE.Material);
    this.own(hub.geometry);
    const rubber = this.own(new THREE.MeshLambertMaterial({ color: "#263238" }));
    for (const x of fit.wheels.x) for (const z of [north + 0.06, SOUTH - 0.06]) {
      const wheel = new THREE.Mesh(tyre, rubber);
      wheel.position.set(x, r, z);
      wheel.add(new THREE.Mesh(hub.geometry, hub.material));
      this.wheels.push(wheel);
      this.root.add(wheel);
    }

    // The door is part of the drawing: shut, its leaves show the same lines as the body behind them.
    const frame = this.own(new THREE.MeshBasicMaterial({ color: "#455a64" }));
    const middle = door.bottom + door.h / 2;
    const bar = (w: number, h: number, x: number, y: number) => {
      const m = new THREE.Mesh(this.own(new THREE.BoxGeometry(w, h, 0.05)), frame);
      m.position.set(x, y, SOUTH + 0.025);
      this.root.add(m);
    };
    for (const s of [-1, 1]) bar(0.04, door.h + 0.04, door.x + s * (door.w / 2 + 0.02), middle);
    bar(door.w + 0.08, 0.04, door.x, door.bottom + door.h + 0.02);
    bar(door.w + 0.08, 0.05, door.x, door.bottom - 0.025);
    this.opening = new THREE.Mesh(this.own(new THREE.PlaneGeometry(1, door.h)), this.own(new THREE.MeshBasicMaterial({ color: "#2b3a42" })));
    this.opening.position.set(door.x, middle, SOUTH + 0.01);
    this.root.add(this.opening);
    for (const s of [-1, 1]) {
      const w = door.w / 2 - 0.008, x = door.x + s * door.w / 4;
      const plane = this.own(new THREE.PlaneGeometry(w, door.h));
      const pos = plane.getAttribute("position"), map2 = plane.getAttribute("uv");
      for (let i = 0; i < pos.count; i++) map2.setXY(i, u(x + pos.getX(i)), v(middle + pos.getY(i)));
      const leaf = new THREE.Mesh(plane, face);
      leaf.position.set(x, middle, SOUTH + 0.03);
      leaf.userData = { closedX: x, side: s };
      this.leaves.push(leaf);
      this.root.add(leaf);
    }
    this.setDoor(0);
  }

  private setDoor(open: number) {
    if (!this.opening) return;
    const { door } = this.fit;
    this.opening.visible = true;
    // Shut, a thin dark seam shows between the leaves.
    this.opening.scale.x = 0.016 + (door.w - 0.016) * open;
    // The leaves fold flat against the sides of the opening.
    for (const leaf of this.leaves) {
      leaf.scale.x = 1 - 0.82 * open;
      leaf.position.x = leaf.userData.closedX + leaf.userData.side * (door.w / 4) * 0.82 * open;
    }
  }

  /** Place for a visit at cycle position x (the door always stops at the same place); wheels roll with distance. */
  pose(x: number, z: number, door: number, moved: number) {
    if (!this.fit) return;
    this.root.position.set(x + DOOR_FROM_CENTRE - this.fit.door.x, 0, z);
    this.spin += moved / this.fit.wheels.r;
    for (const w of this.wheels) w.rotation.z = this.spin;
    this.setDoor(door);
  }

  /** World position of the door threshold (on the kerb side). */
  doorWorld(): THREE.Vector3 {
    return new THREE.Vector3(this.root.position.x + this.fit.door.x, 0, this.root.position.z + SOUTH);
  }

  private clear() {
    this.root.clear();
    for (const o of this.owned) o.dispose();
    this.owned = [];
    this.wheels = [];
    this.leaves = [];
    this.opening = null;
  }

  dispose() {
    this.root.removeFromParent();
    this.clear();
  }
}

/** The design paper: a faint body outline, the wheels the game adds, and which end is the front. */
export function drawBusGuide(g: CanvasRenderingContext2D, Wd: number, Hd: number) {
  const x0 = Wd * 0.08, x1 = Wd * 0.92, y0 = Hd * 0.22, y1 = Hd * 0.76;
  g.save();
  // Finished wheels, so nobody has to draw them.
  for (const x of [x0 + (x1 - x0) * 0.3, x1 - (x1 - x0) * 0.16]) {
    g.fillStyle = "rgba(55, 71, 79, 0.45)";
    g.beginPath();
    g.arc(x, y1 + Hd * 0.02, Hd * 0.075, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "rgba(255, 255, 255, 0.8)";
    g.beginPath();
    g.arc(x, y1 + Hd * 0.02, Hd * 0.032, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = "rgba(80, 110, 140, 0.35)";
  g.lineWidth = Math.max(2, Wd * 0.006);
  g.setLineDash([Wd * 0.02, Wd * 0.015]);
  g.beginPath();
  g.roundRect(x0, y0, x1 - x0, y1 - y0, Hd * 0.05);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = "rgba(60, 90, 120, 0.6)";
  g.font = `700 ${Math.round(Hd * 0.045)}px sans-serif`;
  g.textBaseline = "middle";
  g.textAlign = "left";
  g.fillText("⬅ Front・まえ", x0 - Hd * 0.07, y1 + Hd * 0.06);
  g.restore();
}
