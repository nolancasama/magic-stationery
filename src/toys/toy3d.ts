/**
 * The shop's 2.5D car (2026-12-05): on its shelf the toy car stands as a
 * shallow solid cut from the child's own picture. The outline is traced from the picture's alpha
 * and extruded; the picture lies on the front and back, the edges take the toy's colour. The car's
 * wheels stay separate short cylinders. A picture too broken up
 * to extrude becomes a few stacked cards instead. The 2D minigames never see any of this.
 * Built once per display sync; nothing here runs per frame.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { canvasVolume } from "../objects/drawnVolume.ts";
import { canvasTexture } from "../draw/artTexture.ts";
import { polygonArea, simplify, trace } from "../draw/silhouette.ts";
import type { Design } from "../game/save.ts";
import type { Point } from "../recognition/strokes.ts";
import { carSprite, kendamaSprite, topSprite, tone, TOY_COLOURS } from "./toyArt.ts";

/** Grid cells across the picture's longer side when tracing its outline. */
const GRID = 96;
/** Detached bits smaller than this share of the biggest piece are left flat (on the picture). */
const MIN_PIECE = 0.04;
/** More outline points than this: too intricate to extrude, so the layered card is used. */
export const MAX_POINTS = 700;

/** RGBA pixels, as from getImageData. */
export interface Pixels { data: ArrayLike<number>; width: number; height: number }

/** Outer outlines of the opaque part (alpha >= 128) in picture pixels, y down, largest first. */
export function alphaOutlines(img: Pixels, grid = GRID): Point[][] {
  const { width: W, height: H, data } = img;
  const cell = Math.max(W, H) / grid;
  const pad = 1;
  const gw = Math.ceil(W / cell) + pad * 2, gh = Math.ceil(H / cell) + pad * 2;
  const mask = new Uint8Array(gw * gh);
  for (let gy = pad; gy < gh - pad; gy++) {
    const py = Math.min(H - 1, Math.floor((gy - pad + 0.5) * cell));
    for (let gx = pad; gx < gw - pad; gx++) {
      const px = Math.min(W - 1, Math.floor((gx - pad + 0.5) * cell));
      if (data[(py * W + px) * 4 + 3] >= 128) mask[gy * gw + gx] = 1;
    }
  }
  const loops = trace(mask, gw, gh).map((loop) => ({ loop, area: polygonArea(loop) })).sort((a, b) => b.area - a.area);
  if (!loops.length) return [];
  return loops.filter((l) => l.area >= loops[0].area * MIN_PIECE && l.area > 2)
    .map((l) => simplify(l.loop).map(([x, y]) => [(x - pad) * cell, (y - pad) * cell] as Point))
    .filter((l) => l.length >= 3);
}

export interface BodyOptions {
  /** Picture size in pixels; the body is centred on its middle, +y up, the front face towards +z. */
  width: number;
  height: number;
  outlines: Point[][];
  /** Whole thickness in pixels, front face to back face. */
  depth: number;
  /** Rounded edge in pixels (0: crisp). The silhouette keeps its size; the faces shrink inside it. */
  bevel?: number;
}

/** The extruded body (group 0 = the two faces, group 1 = the edges), or null when it cannot be built. */
export function bodyGeometry(o: BodyOptions): THREE.ExtrudeGeometry | null {
  if (!o.outlines.length || o.outlines.reduce((n, l) => n + l.length, 0) > MAX_POINTS) return null;
  const shapes = o.outlines.map((l) => new THREE.Shape(l.map(([x, y]) => new THREE.Vector2(x - o.width / 2, o.height / 2 - y))));
  const bevel = o.bevel ?? 0;
  const core = Math.max(0.5, o.depth - bevel * 2);
  let geometry: THREE.ExtrudeGeometry;
  try {
    geometry = new THREE.ExtrudeGeometry(shapes, {
      depth: core, curveSegments: 1,
      bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelOffset: -bevel * 0.8, bevelSegments: 3
    });
  } catch {
    return null;
  }
  const pos = geometry.getAttribute("position");
  if (!pos || pos.count < 3 || !geometry.groups.length) {
    geometry.dispose();
    return null;
  }
  geometry.translate(0, 0, -core / 2);
  // The picture lies flat on both faces, exactly where it is drawn.
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / o.width + 0.5, pos.getY(i) / o.height + 0.5);
  return geometry;
}

export interface WheelOptions {
  /** Wheel centres in the body's centred pixel frame (+y up). */
  centres: { x: number; y: number }[];
  r: number;
  thickness: number;
  /** Distance from the body's middle plane to each wheel's middle, both sides. */
  offset: number;
}

/** Tyres (open cylinders) and hub faces (discs) for wheels on both sides, each merged into one geometry. */
export function wheelGeometries(o: WheelOptions): { tyres: THREE.BufferGeometry; faces: THREE.BufferGeometry } {
  const tyres: THREE.BufferGeometry[] = [], faces: THREE.BufferGeometry[] = [];
  for (const { x, y } of o.centres) for (const side of [1, -1]) {
    const z = side * o.offset;
    tyres.push(new THREE.CylinderGeometry(o.r, o.r, o.thickness, 20, 1, true).rotateX(Math.PI / 2).translate(x, y, z));
    const disc = new THREE.CircleGeometry(o.r, 20);
    if (side < 0) disc.rotateY(Math.PI);
    faces.push(disc.translate(x, y, z + side * o.thickness / 2));
  }
  const merged = { tyres: mergeGeometries(tyres)!, faces: mergeGeometries(faces)! };
  for (const g of [...tyres, ...faces]) g.dispose();
  return merged;
}

/** Thickness of a car body, from the height of its outline. */
export const carDepth = (outlineHeight: number) => outlineHeight * 0.42;
export function outlineHeight(outlines: Point[][]): number {
  let min = Infinity, max = -Infinity;
  for (const l of outlines) for (const [, y] of l) { min = Math.min(min, y); max = Math.max(max, y); }
  return max > min ? max - min : 0;
}

// ------------------------------------------------------------------ built in the page

/** A built shelf toy: `root` is in picture pixels about the picture's centre (the caller scales it). */
export interface ToyModel {
  root: THREE.Group;
  /** True when the outline could not be extruded and stacked cards stand in. */
  layered: boolean;
  dispose(): void;
}

function pixels(c: HTMLCanvasElement): Pixels {
  return c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
}

/** The picture on the toy's own colour, so the faces need no transparency and their rim matches the edge. */
function solidFace(c: HTMLCanvasElement, colour: string): THREE.CanvasTexture {
  const out = document.createElement("canvas");
  out.width = c.width;
  out.height = c.height;
  const g = out.getContext("2d")!;
  g.fillStyle = colour;
  g.fillRect(0, 0, out.width, out.height);
  g.drawImage(c, 0, 0);
  return canvasTexture(out);
}

class Owner {
  readonly items: { dispose(): void }[] = [];
  own<T extends { dispose(): void }>(o: T): T {
    this.items.push(o);
    return o;
  }
  dispose() {
    for (const o of this.items) o.dispose();
  }
}

/** Two or three offset copies of the picture with the edge colour behind: the fallback for intricate shapes. */
function layered(picture: HTMLCanvasElement, depth: number, owner: Owner): THREE.Group {
  const group = new THREE.Group();
  const map = owner.own(canvasTexture(picture));
  const front = owner.own(new THREE.MeshLambertMaterial({ map, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide }));
  const plane = owner.own(new THREE.PlaneGeometry(picture.width, picture.height));
  for (const z of [-depth / 2, 0, depth / 2]) {
    const m = new THREE.Mesh(plane, front);
    m.position.z = z;
    group.add(m);
  }
  return group;
}

/** Preserve the original image's coordinate frame, so drawn body and fixed
 * wheel/cup/handle anchors continue to line up after reconstruction. */
function positionedVolume(picture: HTMLCanvasElement, category: string) {
  const outlines = alphaOutlines(pixels(picture));
  if (!outlines.length) return null;
  const points = outlines.flat();
  const left = Math.min(...points.map(p => p[0])), right = Math.max(...points.map(p => p[0]));
  const top = Math.min(...points.map(p => p[1])), bottom = Math.max(...points.map(p => p[1]));
  const volume = canvasVolume(picture, category, { w: right-left, h: bottom-top }, true);
  if (!volume) return null;
  volume.mesh.position.set((left+right-picture.width)/2, (picture.height-top-bottom)/2, 0);
  return volume;
}

export function shelfVolume(kind: "top" | "kendama" | "plush", d: Design, picture: HTMLCanvasElement): ToyModel {
  const owner = new Owner(), root = new THREE.Group();
  root.name = `toy-${kind}-3d`;
  const size = picture.width;
  if (kind === "plush") {
    const volume = positionedVolume(picture, "plush");
    if (volume) { owner.own(volume); root.add(volume.mesh); return { root, layered: false, dispose: () => owner.dispose() }; }
  } else if (kind === "top") {
    // The art is the top face, NOT its side profile. Preserve the physical cone, handle and tip.
    const top = topSprite(d), diameter = size * 0.62, height = diameter * 0.62;
    const disc = canvasVolume(top.disc, "toy-car", { w: diameter, h: diameter }, true);
    if (disc) {
      owner.own(disc);
      const tipY = picture.height / 2 - size * 0.92, rimY = tipY + height;
      disc.mesh.geometry.scale(1,1, diameter * 0.055 / disc.d);
      disc.mesh.rotation.x = -Math.PI / 2;
      disc.mesh.position.y = rimY;
      const body = new THREE.Mesh(owner.own(new THREE.ConeGeometry(diameter/2, height, 24)), owner.own(new THREE.MeshLambertMaterial({color: tone(top.colour, 0.78)})));
      body.rotation.z = Math.PI; body.position.y = tipY + height/2;
      const handle = new THREE.Mesh(owner.own(new THREE.CylinderGeometry(diameter*0.05,diameter*0.05,diameter*0.22,12)), owner.own(new THREE.MeshLambertMaterial({color: "#b08048"})));
      handle.position.y = rimY + diameter*0.11;
      root.add(body, disc.mesh, handle);
      return { root, layered: false, dispose: () => owner.dispose() };
    }
  } else {
    // The ball and decorated handle are independent, as in the 2D kendama.
    const k = kendamaSprite(d), s = size*0.92/k.ken.height, ballSize = k.ball.width*s;
    const ken = positionedVolume(k.ken, "toy-car");
    const ball = canvasVolume(k.ball, "baseball", { w: ballSize, h: ballSize }, true);
    if (ken && ball) {
      owner.own(ken); owner.own(ball);
      ken.mesh.position.multiplyScalar(s);
      ken.mesh.scale.set(s,s,s * (k.ken.width * 0.17 / ken.d));
      ken.mesh.position.y += picture.height/2-size*0.04-k.ken.height*s/2;
      ball.mesh.position.set(size*0.3,picture.height/2-size*0.72,0);
      const a = new THREE.Vector3((k.points.tie.x-k.ken.width/2)*s, picture.height/2-size*0.04-k.points.tie.y*s, 0);
      const b = ball.mesh.position.clone().add(new THREE.Vector3(0,ball.h/2,0));
      const curve = new THREE.QuadraticBezierCurve3(a,new THREE.Vector3(size*0.2,picture.height/2-size*0.62,0),b);
      const string = new THREE.Line(owner.own(new THREE.BufferGeometry().setFromPoints(curve.getPoints(16))),owner.own(new THREE.LineBasicMaterial({color: "#493424"})));
      root.add(ken.mesh,ball.mesh,string);
      return { root, layered: false, dispose: () => owner.dispose() };
    }
    ken?.dispose(); ball?.dispose();
  }
  // The original picture remains visible if these drawings aren't reconstructable.
  const mesh = new THREE.Mesh(owner.own(new THREE.PlaneGeometry(picture.width,picture.height)), owner.own(new THREE.MeshLambertMaterial({map: owner.own(canvasTexture(picture)), transparent: true, alphaTest: 0.3, side: THREE.DoubleSide})));
  root.add(mesh);
  return { root, layered: true, dispose: () => owner.dispose() };
}

/** The toy car on its shelf: the child's body (as carSprite draws it) extruded, four real wheels. */
export function carModel(d: Design, picture: HTMLCanvasElement): ToyModel {
  const owner = new Owner();
  const root = new THREE.Group();
  root.name = "toy-car-25d";
  const car = carSprite(d);
  const { body } = car;
  const colour = d.color ?? TOY_COLOURS.car;
  // Where toyPicture draws the body inside the picture (drawCar: left end at x 0, bottom 2 px up).
  const s = picture.width / body.width;
  const top = picture.height - 2 - body.height * s;
  const outlines = alphaOutlines(pixels(body));
  const depth = carDepth(outlineHeight(outlines));
  const volume = depth > 0 ? positionedVolume(body, "toy-car") : null;
  const geometry = depth > 0 && !volume ? bodyGeometry({ width: body.width, height: body.height, outlines, depth }) : null;
  if (!geometry && !volume) {
    root.add(layered(picture, picture.height * 0.18, owner));
    return { root, layered: true, dispose: () => owner.dispose() };
  }
  const inner = new THREE.Group();
  inner.scale.setScalar(s);
  // The body canvas's centre in the picture's centred, +y-up frame.
  inner.position.set(body.width * s / 2 - picture.width / 2, picture.height / 2 - (top + body.height * s / 2), 0);
  root.add(inner);
  let mesh: THREE.Mesh;
  if (volume) {
    owner.own(volume);
    volume.mesh.scale.z = depth / volume.d;
    mesh = volume.mesh;
  } else {
    const face = owner.own(new THREE.MeshLambertMaterial({ map: owner.own(solidFace(body, tone(colour, 0.8))) }));
    const edge = owner.own(new THREE.MeshLambertMaterial({ color: tone(colour, 0.8) }));
    mesh = new THREE.Mesh(owner.own(geometry!), [face, edge]);
  }
  mesh.name = "toy-car-body";
  inner.add(mesh);
  const r = car.wheelR;
  const thickness = r * 0.5;
  const wheels = wheelGeometries({
    centres: car.wheels.map((w) => ({ x: w.x - body.width / 2, y: body.height / 2 - w.y })),
    r, thickness, offset: depth / 2 + thickness / 2 - r * 0.08
  });
  const rubber = owner.own(new THREE.MeshLambertMaterial({ color: "#263238", side: THREE.DoubleSide }));
  const hub = owner.own(new THREE.MeshLambertMaterial({ map: owner.own(canvasTexture(car.wheel)), transparent: true, alphaTest: 0.3 }));
  const tyres = new THREE.Mesh(owner.own(wheels.tyres), rubber);
  tyres.name = "toy-car-tyres";
  const faces = new THREE.Mesh(owner.own(wheels.faces), hub);
  faces.name = "toy-car-wheel-faces";
  inner.add(tyres, faces);
  return { root, layered: false, dispose: () => owner.dispose() };
}

