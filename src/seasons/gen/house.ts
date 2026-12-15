import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { mainColour, renderArt, type Art } from "../../draw/art.ts";
import { artTexture } from "../../draw/artTexture.ts";
import { softTint } from "../../draw/fill.ts";
import type { Point } from "../../recognition/strokes.ts";
import { bounds, houseProfile, strictlyInside, type DoorFit, type HouseCheckOptions, type HouseParts, type ProfileBounds, type WindowFit } from "./houseFit.ts";
import type { Season } from "./season.ts";

export { checkHouse } from "./houseFit.ts";
export type { DoorFit, HouseCheck, HouseCheckOptions, HouseParts, HouseProblem, WindowFit } from "./houseFit.ts";

export interface DoorRig {
  mesh: THREE.Mesh<THREE.ExtrudeGeometry, THREE.MeshLambertMaterial[]>;
  mechanism: DoorFit["mechanism"];
  /** House-local x/z metres and bearings, matching the fitted animated leaf. */
  clearanceGeometry: {
    hingeX: number; hingeZ: number; width: number; thickness: number; height: number;
    closedAngle: number; openAngle: number;
    left: number; right: number; front: number; mechanism: DoorFit["mechanism"];
  };
  open(t: number): void;
}

export interface WindowRig {
  mesh: THREE.Group;
  glass: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial>;
  setOpen(t: number): void;
  setGlow(on: boolean): void;
  setFrost(t: number): void;
}

export interface HouseOptions extends HouseCheckOptions {
  depthRatio?: number;
}

export interface HouseModel {
  group: THREE.Group;
  door?: DoorRig;
  doorClearance?: ProfileBounds;
  windows: WindowRig[];
  /** Wall footprint and total height including the roof. */
  size: { w: number; h: number; d: number };
  navFront: THREE.Vector3;
  navInside: THREE.Vector3;
  dispose(): void;
  setSeason(s: Season, snow: number): void;
  setNight(lit: boolean): void;
}

type Disposable = { dispose(): void };
type WorldToCanvas = (x: number, y: number) => Point;
const clamp01 = (t: number) => THREE.MathUtils.clamp(t, 0, 1);
const paint = (art: Art) => art.fills?.[0]?.c ?? softTint(mainColour(art));

function path(outline: Point[]) {
  return new THREE.Path(outline.map(([x, y]) => new THREE.Vector2(x, y)));
}

function shape(outline: Point[], holes: Point[][] = []) {
  const profile = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  profile.holes = holes.map(path);
  return profile;
}

function setUV(geometry: THREE.BufferGeometry, art: Art, toCanvas: WorldToCanvas) {
  const position = geometry.getAttribute("position"), uv = geometry.getAttribute("uv");
  for (let i = 0; i < position.count; i++) {
    const [x, y] = toCanvas(position.getX(i), position.getY(i));
    uv.setXY(i, x / art.w, 1 - y / art.h);
  }
}

function faceMaterial(art: Art, resources: Disposable[], extras?: Art | null) {
  const color = paint(art);
  // The same geometry and UVs are useful in Node, where there is no canvas to paint into.
  if (typeof document === "undefined") return new THREE.MeshLambertMaterial({ color });
  const map = artTexture(art, art.w / art.h, 384, { bg: color, pad: 0 });
  if (extras) {
    const canvas = map.image as HTMLCanvasElement;
    const decoration = renderArt(extras, 384).canvas;
    canvas.getContext("2d")!.drawImage(decoration, 0, 0, canvas.width, canvas.height);
  }
  resources.push(map);
  return new THREE.MeshLambertMaterial({ map });
}

/** An extrusion's edge ring without its end faces. Traced outlines run clockwise. */
function edgeRing(outline: Point[], front: number, back: number, upwardOffset = 0, groundFloorLift = 0) {
  const vertices: number[] = [];
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [x0, y0] = outline[j], [x1, y1] = outline[i];
    if (upwardOffset && x1 - x0 <= Math.hypot(x1 - x0, y1 - y0) * 0.14) continue;
    // The wall extrusion's bottom cap doubles as the floor. Keep this one surface
    // just above the terrain; the facade and upright edges still meet y=0.
    // Raster tracing can turn a flat drawn base into shallow, sloping segments.
    // Include those near-ground floor segments without lifting upright wall ends.
    const lift = Math.min(y0, y1) < 0.05 && Math.abs(x1 - x0) > Math.abs(y1 - y0) * 4 ? groundFloorLift : 0;
    const a = y0 + upwardOffset + lift, b = y1 + upwardOffset + lift;
    vertices.push(x0, a, front, x1, b, front, x1, b, back, x0, a, front, x1, b, back, x0, a, back);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Bake solid side, interior and frame colours into a single static draw. */
function addStatic(parts: THREE.BufferGeometry[], geometry: THREE.BufferGeometry, color: string | THREE.Color) {
  if (geometry.index) {
    const flat = geometry.toNonIndexed();
    geometry.dispose();
    geometry = flat;
  }
  geometry.deleteAttribute("uv");
  const tint = new THREE.Color(color);
  const count = geometry.getAttribute("position").count;
  const rgb = new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3);
  for (let i = 0; i < count; i++) rgb.setXYZ(i, tint.r, tint.g, tint.b);
  geometry.setAttribute("color", rgb);
  parts.push(geometry);
}

function makeDoor(art: Art, fit: DoorFit, front: number, resources: Disposable[]): DoorRig {
  const thickness = 0.085;
  const anchor = fit.hinge === "left" ? fit.left : fit.right;
  const profile = shape(fit.outline.map(([x, y]) => [x - anchor, y]));
  const geometry = new THREE.ExtrudeGeometry(profile, { depth: thickness, bevelEnabled: false, curveSegments: 1 });
  geometry.translate(0, 0, -thickness);
  setUV(geometry, art, (x, y) => fit.toCanvas(x + anchor, y));
  const face = faceMaterial(art, resources);
  const rim = new THREE.MeshLambertMaterial({ color: mainColour(art) });
  const mesh = new THREE.Mesh(geometry, [face, rim]);
  const closedZ = front + 0.009;
  mesh.name = "house-door";
  mesh.position.set(anchor, 0, closedZ);
  resources.push(geometry, face, rim);
  const direction = fit.hinge === "left" ? -1 : 1;
  return {
    mesh,
    mechanism: fit.mechanism,
    clearanceGeometry: {
      hingeX: anchor, hingeZ: closedZ, width: fit.right - fit.left, thickness,
      height: fit.top - fit.bottom,
      closedAngle: fit.hinge === "left" ? 0 : Math.PI,
      openAngle: fit.hinge === "left" ? Math.PI * 0.55 : Math.PI * 0.45,
      left: fit.clearance.left, right: fit.clearance.right, front,
      mechanism: fit.mechanism
    },
    open(t) {
      const amount = clamp01(t);
      if (fit.mechanism === "hinge") {
        mesh.rotation.y = direction * amount * Math.PI * 0.55;
      } else {
        mesh.position.z = closedZ + Math.min(1, amount * 5) * thickness;
        if (fit.mechanism === "slide") mesh.position.x = anchor - direction * amount * (fit.right - fit.left + 0.06);
        else mesh.position.y = amount * (fit.top - fit.bottom + 0.05);
      }
    }
  };
}

function insetWindow(fit: WindowFit) {
  const x = (fit.left + fit.right) / 2, y = (fit.bottom + fit.top) / 2;
  const ratio = 1 - Math.min(0.3, 0.1 / Math.min(fit.right - fit.left, fit.top - fit.bottom));
  const inset: Point[] = fit.outline.map(([px, py]) => [x + (px - x) * ratio, y + (py - y) * ratio]);
  return strictlyInside(inset, fit.outline) ? inset : undefined;
}

/** A fully open window's swing about its top hinge (radians): the pane's bottom comes out towards the street. */
export const WINDOW_SWING = Math.PI * 0.32;

function makeWindow(art: Art, fit: WindowFit, front: number, map: THREE.Texture | null, statics: THREE.BufferGeometry[], resources: Disposable[]): WindowRig {
  const inset = insetWindow(fit);
  const frameColor = mainColour(art);
  if (inset) addStatic(statics, new THREE.ShapeGeometry(shape(fit.outline, [inset])).translate(0, 0, front - 0.006), frameColor);
  addStatic(statics, edgeRing(fit.outline.slice().reverse(), front, front - 0.11), frameColor);

  // Hinged along the top edge (2026-12-15 §5): the bottom swings out and up, an awning window.
  const x = (fit.left + fit.right) / 2, y = fit.top;
  const geometry = new THREE.ShapeGeometry(shape(inset ?? fit.outline));
  setUV(geometry, art, fit.toCanvas);
  geometry.translate(-x, -y, 0);
  const day = new THREE.Color("#86c9dc"), night = new THREE.Color("#ffcb6c"), ice = new THREE.Color("#f3faff");
  const material = new THREE.MeshBasicMaterial({ color: day, map, side: THREE.DoubleSide });
  const glass = new THREE.Mesh(geometry, material);
  const mesh = new THREE.Group();
  mesh.position.set(x, y, front - 0.025);
  mesh.name = "house-window";
  glass.name = "house-window-glass";
  mesh.add(glass);
  resources.push(geometry, material);
  let glow = false, frost = 0;
  const update = () => material.color.copy(glow ? night : day).lerp(ice, frost * (glow ? 0.45 : 1));
  return {
    mesh, glass,
    setOpen(t) { glass.rotation.x = -clamp01(t) * WINDOW_SWING; },
    setGlow(on) { glow = on; update(); },
    setFrost(t) { frost = clamp01(t); update(); }
  };
}

/** Builds a house in metres, centred on x, resting on y=0 and facing +z. */
export function buildHouse(parts: HouseParts, opts: HouseOptions = {}): HouseModel {
  const profile = houseProfile(parts, opts);
  const group = new THREE.Group();
  group.name = "drawn-house";
  const size = { w: 0, h: 0, d: 0 };
  const navFront = new THREE.Vector3(), navInside = new THREE.Vector3();
  const windows: WindowRig[] = [];
  const resources: Disposable[] = [];
  let roofSnow: THREE.Mesh | undefined;
  let door: DoorRig | undefined;
  if (profile) {
    const wall = bounds(profile.walls);
    size.w = wall.right - wall.left;
    size.h = wall.top;
    size.d = THREE.MathUtils.clamp(size.w * (opts.depthRatio ?? 0.8), 1.2, 7);
    const front = size.d / 2, back = -front;
    const { toCanvas, check } = profile;
    const statics: THREE.BufferGeometry[] = [];
    const wallColor = paint(parts.walls);
    const wallShapes = profile.walls.map((outline) => {
      const holes = check.windows.map((window) => window.outline);
      if (check.door) holes.push(check.door.outline);
      addStatic(statics, edgeRing(outline, front, back, 0, 0.012), wallColor);
      if (check.door) addStatic(statics, edgeRing(check.door.outline.slice().reverse(), front, front - 0.14), wallColor);
      return shape(outline, holes);
    });
    const wallFront = new THREE.ShapeGeometry(wallShapes).translate(0, 0, front);
    setUV(wallFront, parts.walls, toCanvas);
    const wallFace = faceMaterial(parts.walls, resources, parts.extras);
    wallFace.side = THREE.DoubleSide;
    const facade = new THREE.Mesh(wallFront, wallFace);
    facade.name = "house-wall-front";
    group.add(facade);
    resources.push(wallFront, wallFace);
    addStatic(statics, new THREE.ShapeGeometry(profile.walls.map((outline) => shape(outline))).translate(0, 0, back), wallColor);

    if (parts.roof && profile.roof) {
      const roofArt = parts.roof;
      const roof = profile.roof;
      const overhang = front + 0.18;
      const roofShape = shape(roof.outline);
      const roofFront = new THREE.ShapeGeometry(roofShape).translate(0, 0, overhang);
      setUV(roofFront, roofArt, roof.toCanvas);
      const roofFace = faceMaterial(roofArt, resources);
      const roofMesh = new THREE.Mesh(roofFront, roofFace);
      roofMesh.name = "house-roof-front";
      group.add(roofMesh);
      resources.push(roofFront, roofFace);
      addStatic(statics, edgeRing(roof.outline, overhang, -overhang), paint(roofArt));
      addStatic(statics, new THREE.ShapeGeometry(roofShape).translate(0, 0, -overhang), paint(roofArt));
      const capGeometry = edgeRing(roof.outline, overhang + 0.013, -overhang - 0.013, 0.027);
      const capMaterial = new THREE.MeshLambertMaterial({ color: "#ffffff", side: THREE.DoubleSide });
      roofSnow = new THREE.Mesh(capGeometry, capMaterial);
      roofSnow.name = "house-roof-snow";
      roofSnow.visible = false;
      group.add(roofSnow);
      resources.push(capGeometry, capMaterial);
      size.h = roof.top;
    }

    if (parts.door && check.door) {
      door = makeDoor(parts.door, check.door, front, resources);
      group.add(door.mesh);
    }
    if (parts.windows && check.windows.length) {
      const map = typeof document === "undefined" ? null : artTexture(parts.windows, parts.windows.w / parts.windows.h, 384,
        { bg: "#ffffff", autoFill: false, pad: 0 });
      if (map) resources.push(map);
      for (const fit of check.windows) {
        const window = makeWindow(parts.windows, fit, front, map, statics, resources);
        windows.push(window);
        group.add(window.mesh);
      }
    }
    const solid = mergeGeometries(statics)!;
    for (const geometry of statics) geometry.dispose();
    const solidMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const shell = new THREE.Mesh(solid, solidMaterial);
    shell.name = "house-shell";
    group.add(shell);
    resources.push(solid, solidMaterial);

    const clear = check.door?.clearance;
    const navX = clear ? (clear.left + clear.right) / 2 : 0;
    navFront.set(navX, 0, front + 0.65);
    navInside.set(navX, 0, front - Math.min(0.65, size.d / 2));
  }

  return {
    group, door, doorClearance: profile?.check.door?.clearance, windows, size, navFront, navInside,
    dispose() {
      for (const item of resources) item.dispose();
      resources.length = 0;
    },
    setSeason(s, snow) {
      const amount = clamp01(snow);
      if (roofSnow) {
        roofSnow.visible = amount > 0;
        roofSnow.scale.z = amount;
      }
      for (const window of windows) window.setFrost(s === "winter" ? amount * 0.65 : 0);
    },
    setNight(lit) { for (const window of windows) window.setGlow(lit); }
  };
}
