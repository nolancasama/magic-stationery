/**
 * The child's bus (2026-12-04). The drawing is the bus: its own outline is cut out and given
 * some depth, and both faces carry the child's lines and colours, so nothing but the drawing
 * gives the body its shape. Short struts connect the wheels to the silhouette; old saves can
 * retain their drawn chassis or legacy platform. The game adds small lights and a working
 * front door cut into the drawing on the kerb (south) side. Legacy
 * open sketches still ride as thin paper cut-outs. The front is the -x end.
 */
import * as THREE from "three";
import { artToDrawing, mainColour, renderArt, type Art } from "../../draw/art.ts";
import type { Drawing } from "../../draw/drawing.ts";
import { softTint } from "../../draw/fill.ts";
import type { Silhouette } from "../../draw/silhouette.ts";
import { BUS_WIDTH, busRootX } from "../../game/town/busCycle.ts";
import { BODY_Y, DOOR_MAX_SILL, DOOR_MIN_HEIGHT, DOOR_MIN_WIDTH, busHubs, busScale, wheelRadius, type BusFit } from "../../game/town/busFit.ts";
import { Parts } from "../parts.ts";

/** The kerb-side face stays where the kerb and the stop expect it. */
const SOUTH = BUS_WIDTH / 2;
const PAPER = "#fffaf0";
const STRUT_WIDTH = 0.07;
const STRUT_OFFSETS = [-0.035, 0.035];
const STRUT_COLOUR = "#37474f";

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

/** The body's side profile in metres (x along the bus, y up from the road) with the door cut out of the main piece. */
export function busBodyShapes(art: Art, shape: Silhouette, fit: BusFit): THREE.Shape[] {
  const { scale, width, door } = fit;
  const shapes = shape.outlines.map((o) => new THREE.Shape(o.map(([x, y]) => new THREE.Vector2(x * scale - width / 2, BODY_Y + (art.h - y) * scale))));
  if (door.w > 0 && door.h > 0) {
    const left = door.x - door.w / 2, right = door.x + door.w / 2, top = door.bottom + door.h;
    const hole = new THREE.Path();
    hole.moveTo(left, door.bottom);
    hole.lineTo(right, door.bottom);
    hole.lineTo(right, top);
    hole.lineTo(left, top);
    hole.closePath();
    shapes[0].holes.push(hole);
  }
  return shapes;
}

export class DrawnBus {
  readonly root = new THREE.Group();
  private wheels: THREE.Mesh[] = [];
  private leaves: THREE.Mesh[] = [];
  private owned: { dispose(): void }[] = [];
  private spin = 0;
  readonly closed: boolean;

  constructor(readonly art: Art, shape: Silhouette, readonly fit: BusFit, readonly legacy: boolean, readonly chassis: Art | null = null) {
    this.root.name = "drawn-bus";
    this.closed = shape.closed;
    try { this.build(shape); }
    catch (error) {
      this.clear();
      throw error;
    }
  }

  private own<T extends { dispose(): void }>(o: T): T {
    this.owned.push(o);
    return o;
  }

  /** Build the bus from this drawing. */
  private build(shape: Silhouette) {
    const { art, fit } = this;
    const { scale, width, height, depth, door } = fit;
    const colour = lineColour(art);
    const paper = shape.closed ? softTint(mainColour(art)) : PAPER;
    const map = this.own(skin(art, paper));
    const face = this.own(new THREE.MeshBasicMaterial({ map }));
    const edge = this.own(new THREE.MeshLambertMaterial({ color: shape.closed ? colour : "#e6dcc8" }));
    const north = SOUTH - depth;
    const u = (x: number) => x / width + 0.5, v = (y: number) => (y - BODY_Y) / height;

    const left = door.x - door.w / 2, right = door.x + door.w / 2;
    const top = door.bottom + door.h;
    const body = this.own(new THREE.ExtrudeGeometry(busBodyShapes(art, shape, fit), { depth, bevelEnabled: false }));
    const at = body.getAttribute("position"), uv = body.getAttribute("uv");
    for (let i = 0; i < at.count; i++) uv.setXY(i, u(at.getX(i)), v(at.getY(i)));
    const mesh = new THREE.Mesh(body, [face, edge]);
    mesh.name = "bus-body";
    mesh.position.z = north;
    this.root.add(mesh);

    // Axles, supports and lights share one mesh.
    const p = new Parts();
    const [front, back] = fit.wheels.x;
    const { r } = fit.wheels;
    const chassis = fit.chassis;
    const midZ = SOUTH - depth / 2;
    if (this.legacy && !this.chassis) {
      p.box(chassis.width, chassis.top - chassis.bottom, chassis.depth, "#37474f", { p: [(front + back) / 2, (chassis.top + chassis.bottom) / 2, midZ] });
      for (const support of fit.supports) {
        const bottom = chassis.top - 0.035;
        p.box(support.width, support.top - bottom, chassis.depth, "#546e7a", { p: [support.x, (support.top + bottom) / 2, midZ] });
      }
    }
    for (const [i, x] of fit.wheels.x.entries()) {
      p.cyl(0.06, 0.06, depth - 0.07, "#90a4ae", { p: [x, r, midZ], r: [Math.PI / 2, 0, 0] }, 10);
      if (!this.legacy && !this.chassis) {
        const mount = fit.wheels.mounts[i];
        for (const z of [north + 0.19, SOUTH - 0.19]) for (const offset of STRUT_OFFSETS) {
          p.box(STRUT_WIDTH, Math.abs(mount - r), 0.06, STRUT_COLOUR, { p: [x + offset, (mount + r) / 2, z] });
        }
      }
    }
    for (const [s, lamp] of [[-1, "#fff59d"], [1, "#e57373"]] as const) {
      const y = BODY_Y + Math.min(0.5, height * 0.25);
      let x = s * width / 2;
      while (Math.abs(x) > 0.1 && !shape.covers((x + width / 2) / scale, art.h - (y - BODY_Y) / scale)) x -= s * 0.02;
      for (const z of [north + depth * 0.2, SOUTH - depth * 0.2]) p.box(0.08, 0.13, depth * 0.2, lamp, { p: [x, y, z] });
    }
    const metal = p.mesh(this.own(new THREE.MeshLambertMaterial({ vertexColors: true })));
    metal.name = this.legacy && !this.chassis ? "bus-default-platform" : "bus-hardware";
    this.own(metal.geometry);
    this.root.add(metal);
    if (this.chassis) this.buildChassis(this.chassis, metal.material as THREE.Material, midZ);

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

    if (!door.w || !door.h) return;
    // Line the well at the cut edges. The back surface retains the drawing viewed from the north.
    const lining = new Parts();
    const linerDepth = depth - 0.025, linerZ = SOUTH - linerDepth / 2;
    const middle = door.bottom + door.h / 2;
    lining.box(door.w, 0.025, linerDepth, "#52646e", { p: [door.x, door.bottom - 0.0125, linerZ] });
    lining.box(door.w, 0.025, linerDepth, "#263238", { p: [door.x, top + 0.0125, linerZ] });
    for (const x of [left - 0.0125, right + 0.0125]) {
      lining.box(0.025, door.h, linerDepth, "#35454f", { p: [x, middle, linerZ] });
    }
    lining.box(door.w, door.h, 0.025, "#263238", { p: [door.x, middle, north + 0.0375] });
    const liningMaterial = this.own(new THREE.MeshLambertMaterial({
      vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
    }));
    const well = lining.mesh(liningMaterial);
    this.own(well.geometry);
    well.name = "bus-door-interior";
    this.root.add(well);
    const cap = this.own(new THREE.PlaneGeometry(door.w, door.h).rotateY(Math.PI));
    const capPos = cap.getAttribute("position"), capUv = cap.getAttribute("uv");
    for (let i = 0; i < capPos.count; i++) capUv.setXY(i, u(door.x + capPos.getX(i)), v(middle + capPos.getY(i)));
    const backSkin = new THREE.Mesh(cap, face);
    backSkin.position.set(door.x, middle, north);
    this.root.add(backSkin);

    // Shut, the leaves carry the same lines as the surrounding body.
    const frame = this.own(new THREE.MeshBasicMaterial({ color: "#455a64" }));
    const bar = (w: number, h: number, x: number, y: number) => {
      const m = new THREE.Mesh(this.own(new THREE.BoxGeometry(w, h, 0.05)), frame);
      m.position.set(x, y, SOUTH + 0.025);
      this.root.add(m);
    };
    const trim = Math.min(0.02, door.w * 0.03, door.h * 0.03);
    for (const s of [-1, 1]) bar(trim, door.h, door.x + s * (door.w + trim) / 2, middle);
    bar(door.w + 2 * trim, trim, door.x, top + trim / 2);
    bar(door.w + 2 * trim, trim, door.x, door.bottom - trim / 2);
    for (const s of [-1, 1]) {
      const w = door.w * 0.49, x = door.x + s * door.w / 4;
      const plane = this.own(new THREE.PlaneGeometry(w, door.h));
      const pos = plane.getAttribute("position"), map2 = plane.getAttribute("uv");
      for (let i = 0; i < pos.count; i++) map2.setXY(i, u(x + pos.getX(i)), v(middle + pos.getY(i)));
      const leaf = new THREE.Mesh(plane, face);
      leaf.position.set(x, middle, SOUTH + 0.03);
      leaf.name = "bus-door-leaf";
      leaf.userData = { side: s };
      this.leaves.push(leaf);
      this.root.add(leaf);
    }
    this.setDoor(0);
  }

  /** One merged, coloured strip mesh per design; posing never rebuilds its geometry. */
  private buildChassis(art: Art, material: THREE.Material, midZ: number) {
    const p = new Parts();
    const { scale, width, depth } = this.fit;
    // Modest extrusion across the bus, with the pen's actual width in the side profile.
    const thickness = Math.max(0.06, depth - 0.16);
    for (const stroke of art.strokes) {
      const line = Math.max(0.018, (stroke.w ?? art.lw) * scale);
      for (let i = 0; i + 1 < stroke.p.length; i += 2) {
        const x = stroke.p[i] * scale - width / 2;
        const y = BODY_Y + (this.art.h - stroke.p[i + 1]) * scale;
        // Round joins and end caps match the drawing panel's round pen.
        p.cyl(line / 2, line / 2, thickness, stroke.c, { p: [x, y, midZ], r: [Math.PI / 2, 0, 0] }, 8);
        if (!i) continue;
        const px = stroke.p[i - 2] * scale - width / 2;
        const py = BODY_Y + (this.art.h - stroke.p[i - 1]) * scale;
        const length = Math.hypot(x - px, y - py);
        if (length > 0) p.box(length, line, thickness, stroke.c, {
          p: [(x + px) / 2, (y + py) / 2, midZ], r: [0, 0, Math.atan2(y - py, x - px)]
        });
      }
    }
    if (p.empty) return;
    const mesh = p.mesh(material);
    mesh.name = "bus-drawn-chassis";
    this.own(mesh.geometry);
    this.root.add(mesh);
  }

  private setDoor(open: number) {
    const { door } = this.fit;
    // Fold at the jambs, leaving the full width clear when the bus is stopped.
    const angle = open * Math.PI / 2;
    for (const leaf of this.leaves) {
      const side = leaf.userData.side as number;
      leaf.rotation.y = side * angle;
      leaf.position.x = door.x + side * (door.w / 2 - door.w / 4 * Math.cos(angle));
      leaf.position.z = SOUTH + 0.03 + door.w / 4 * Math.sin(angle);
    }
  }

  /** Place for a visit at cycle position x (the door always stops at the same place); wheels roll with distance. */
  pose(x: number, z: number, door: number, moved: number) {
    this.root.position.set(busRootX(x, this.fit.door.x), 0, z);
    this.spin += moved / this.fit.wheels.r;
    for (const w of this.wheels) w.rotation.z = this.spin;
    this.setDoor(door);
  }

  /** World position of the door threshold (on the kerb side). */
  doorWorld(): THREE.Vector3 {
    return new THREE.Vector3(this.root.position.x + this.fit.door.x, this.fit.door.bottom, this.root.position.z + SOUTH);
  }

  private clear() {
    this.root.clear();
    for (const o of this.owned) o.dispose();
    this.owned = [];
    this.wheels = [];
    this.leaves = [];
  }

  dispose() {
    this.root.removeFromParent();
    this.clear();
  }
}

/** The body guide rectangle, shared by the stencil and the editable saved drawing. */
function busGuideArea(width: number, height: number) {
  return { x: width * 0.08, y: height * 0.22, w: width * 0.84, h: height * 0.54 };
}

export function busDrawingOnGuide(art: Art, width: number, height: number): Drawing {
  const box = busGuideArea(width, height);
  const scale = Math.min(box.w / art.w, box.h / art.h);
  const x0 = box.x + (box.w - art.w * scale) / 2;
  const y0 = box.y + (box.h - art.h * scale) / 2;
  const drawing = artToDrawing(art);
  return {
    strokes: drawing.strokes.map((s) => ({
      color: s.color,
      width: (s.width ?? art.lw) * scale,
      points: s.points.map(([x, y]) => [x0 + x * scale, y0 + y * scale])
    })),
    fills: drawing.fills?.map((f) => ({ ...f, x: x0 + f.x * scale, y: y0 + f.y * scale }))
  };
}

/** Static side view using the same door, mounting points and tyres as the arriving bus. */
export function busPreview(art: Art, shape: Silhouette, fit: BusFit): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.dataset.test = "bus-preview";
  canvas.width = 432;
  canvas.height = 224;
  const g = canvas.getContext("2d")!;
  const artY = (y: number) => art.h - (y - BODY_Y) / fit.scale;
  const road = artY(0);
  const scale = Math.min((canvas.width - 54) / art.w, (canvas.height - 24) / road);
  const x0 = (canvas.width - art.w * scale) / 2;
  const y0 = (canvas.height - road * scale) / 2;

  g.strokeStyle = "#a49a89";
  g.lineWidth = 2;
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(12, y0 + road * scale);
  g.lineTo(canvas.width - 12, y0 + road * scale);
  g.stroke();
  g.translate(x0, y0);
  g.scale(scale, scale);

  const hubs = busHubs(art, fit);
  g.fillStyle = STRUT_COLOUR;
  for (const [i, [x, y]] of hubs.entries()) {
    const mount = artY(fit.wheels.mounts[i]);
    for (const offset of STRUT_OFFSETS) {
      g.fillRect(x + (offset - STRUT_WIDTH / 2) / fit.scale, Math.min(y, mount),
        STRUT_WIDTH / fit.scale, Math.abs(y - mount));
    }
  }

  g.save();
  g.beginPath();
  for (const outline of shape.outlines) {
    const [[x, y], ...rest] = outline;
    g.moveTo(x, y);
    for (const [px, py] of rest) g.lineTo(px, py);
    g.closePath();
  }
  g.clip();
  g.fillStyle = softTint(mainColour(art));
  g.fillRect(0, 0, art.w, art.h);
  g.drawImage(renderArt(art, canvas.width).canvas, 0, 0, art.w, art.h);
  g.restore();

  const radius = fit.wheels.r / fit.scale;
  for (const [x, y] of hubs) {
    for (const [r, colour] of [[radius, "#263238"], [radius * 0.5, "#cfd8dc"], [radius * 0.19, "#78909c"]] as const) {
      g.fillStyle = colour;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
  }
  // The frame and the seam between the closed leaves sit on top of the same art.
  const { door } = fit;
  const centre = (door.x + fit.width / 2) / fit.scale;
  const width = door.w / fit.scale;
  const top = artY(door.bottom + door.h);
  const bottom = artY(door.bottom);
  g.strokeStyle = "#455a64";
  g.lineWidth = 1.75 / scale;
  g.strokeRect(centre - width / 2, top, width, bottom - top);
  g.beginPath();
  g.moveTo(centre, top);
  g.lineTo(centre, bottom);
  g.stroke();

  return canvas;
}

/** The design paper: a faint body outline, the wheels the game adds, and which end is the front. */
/** The guide's finished wheels in paper pixels (the game supplies them; the child never draws wheels). */
export function busGuideWheels(Wd: number, Hd: number) {
  const { x: x0, y: y0, w, h } = busGuideArea(Wd, Hd);
  const x1 = x0 + w, y1 = y0 + h, scale = busScale(w, h);
  const r = wheelRadius(w * scale) / scale, road = y1 + BODY_Y / scale;
  return { bodyBottom: y1, wheels: [x0 + w * 0.38, x1 - w * 0.16].map((x) => ({ x, y: road - r, r })) };
}

/** True when ink sits in a guide wheel below the body line: the child drew wheels (2026-12-15: not allowed). */
export function drewBusWheels(drawing: Drawing, Wd: number, Hd: number): [number, number] | null {
  const { bodyBottom, wheels } = busGuideWheels(Wd, Hd);
  for (const stroke of drawing.strokes) for (const [x, y] of stroke.points) {
    if (y <= bodyBottom + 2) continue;
    const wheel = wheels.find((c) => Math.hypot(x - c.x, y - c.y) <= c.r * 1.15);
    if (wheel) return [wheel.x, wheel.y];
  }
  return null;
}

export function drawBusGuide(g: CanvasRenderingContext2D, Wd: number, Hd: number) {
  const { x: x0, y: y0, w, h } = busGuideArea(Wd, Hd);
  const x1 = x0 + w, y1 = y0 + h, scale = busScale(w, h);
  const radius = wheelRadius(w * scale) / scale, road = y1 + BODY_Y / scale;
  const sill = road - DOOR_MAX_SILL / scale;
  const lintel = sill - DOOR_MIN_HEIGHT / scale;
  const front = x0 + w * 0.16;
  g.save();
  // Finished wheels, so nobody has to draw them.
  for (const x of [x0 + w * 0.38, x1 - w * 0.16]) {
    const y = road - radius;
    g.fillStyle = "rgba(55, 71, 79, 0.25)";
    g.beginPath();
    g.arc(x, y, radius, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "rgba(255, 255, 255, 0.8)";
    g.beginPath();
    g.arc(x, y, radius * 0.43, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "rgba(50, 112, 105, 0.35)";
    g.strokeRect(x - radius, road - 2 * radius, radius * 2, y1 - (road - 2 * radius));
  }
  g.strokeStyle = "rgba(80, 110, 140, 0.35)";
  g.lineWidth = Math.max(2, Wd * 0.006);
  g.setLineDash([Wd * 0.02, Wd * 0.015]);
  g.beginPath();
  g.roundRect(x0, y0, x1 - x0, y1 - y0, Hd * 0.05);
  g.stroke();
  g.strokeStyle = "rgba(50, 112, 105, 0.4)";
  g.strokeRect(x0, lintel, w, sill - lintel);
  g.setLineDash([]);
  g.strokeRect(front, lintel, DOOR_MIN_WIDTH / scale, sill - lintel);
  g.fillStyle = "rgba(60, 90, 120, 0.6)";
  g.font = `700 ${Math.round(Hd * 0.045)}px sans-serif`;
  g.textBaseline = "middle";
  g.textAlign = "left";
  g.fillText("⬅ Front・まえ", x0 - Hd * 0.07, y1 + Hd * 0.06);
  // Advisory (2026-12-15): the wheels are supplied, so nobody draws them.
  g.textAlign = "right";
  g.fillText("Wheels are ready! Don't draw wheels.・タイヤは もう あるよ", x1, y1 + Hd * 0.13);
  g.restore();
}
