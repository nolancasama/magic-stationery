import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { renderArt, type Art } from "../draw/art.ts";
import { canvasTexture } from "../draw/artTexture.ts";
import { bikeCrank, bikeHeading, bikeScale } from "../game/bike/layout.ts";
import type { BikeState } from "../game/bike/physics.ts";
import { BIKE_RIDER } from "../game/bike/riderFit.ts";
import type { BikeDesign, P } from "../game/postgame.ts";
import { worldBasicMaterial, type RestoreUniforms } from "../world/materials.ts";
import { Parts, type V3 } from "../world/parts.ts";

export interface DrawnBike {
  design: BikeDesign;
  group: THREE.Group;
  rearWheel: THREE.Group;
  frontWheel: THREE.Group;
  frame: THREE.Group;
  seatAnchor: THREE.Object3D;
  barsAnchor: THREE.Object3D;
  crankAnchor: THREE.Object3D;
  /** Near (+Z) pedal, then far (−Z) pedal. */
  pedalAnchors: readonly [THREE.Object3D, THREE.Object3D];
  applyState(state: Readonly<BikeState>): void;
  dispose(): void;
}

interface ArtTexture {
  map: THREE.CanvasTexture;
  /** Rectangle of the raster in the design's canvas coordinates. */
  x: number;
  y: number;
  w: number;
  h: number;
}

interface BikeTextures {
  rear: ArtTexture;
  front: ArtTexture;
  frame: ArtTexture;
  uses: number;
}

const MAX_TEXTURE_SIZE = 384;
const METRES_PER_CRANK_TURN = 2.5;
const { crankArm: CRANK_ARM, gripHalf, pedalHalf } = BIKE_RIDER;
const TYRE_DETAIL = "#33354c";
const METAL = "#74819a";
const GRIP = "#42455f";
const AXLE_ROTATION: V3 = [Math.PI / 2, 0, 0];
const texturesByDesign = new WeakMap<BikeDesign, BikeTextures>();

function rasterArt(art: Art): ArtTexture {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  let widest = art.lw;
  for (const stroke of art.strokes) {
    widest = Math.max(widest, stroke.w ?? art.lw);
    for (let i = 0; i + 1 < stroke.p.length; i += 2) {
      const x = stroke.p[i], y = stroke.p[i + 1];
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  const padding = widest / 2 + 4;
  const x = Number.isFinite(x0) ? Math.floor(x0 - padding) : 0;
  const y = Number.isFinite(y0) ? Math.floor(y0 - padding) : 0;
  const crop: Art = {
    w: Number.isFinite(x1) ? Math.ceil(x1 + padding) - x : art.w,
    h: Number.isFinite(y1) ? Math.ceil(y1 + padding) - y : art.h,
    lw: art.lw,
    strokes: art.strokes.map((stroke) => ({ ...stroke, p: stroke.p.map((p, i) => p - (i % 2 ? y : x)) })),
    fills: art.fills?.map((fill) => ({ ...fill, x: fill.x - x, y: fill.y - y }))
  };
  const { canvas } = renderArt(crop, MAX_TEXTURE_SIZE, { autoFill: false });
  // renderArt rounds the bitmap dimensions up. Put the fractional pixels in
  // the plane too, so the artwork stays registered to the hub and hull.
  const scale = Math.min(4, MAX_TEXTURE_SIZE / Math.max(crop.w, crop.h));
  return { map: canvasTexture(canvas), x, y, w: canvas.width / scale, h: canvas.height / scale };
}

function acquireTextures(design: BikeDesign): BikeTextures {
  let textures = texturesByDesign.get(design);
  if (!textures) {
    textures = {
      rear: rasterArt(design.rear.art),
      front: rasterArt(design.front.art),
      frame: rasterArt(design.frame),
      uses: 0
    };
    texturesByDesign.set(design, textures);
  }
  textures.uses++;
  return textures;
}

function basicMaterial(options: THREE.MeshBasicMaterialParameters, restore?: RestoreUniforms) {
  return restore ? worldBasicMaterial(options, restore) : new THREE.MeshBasicMaterial(options);
}

function artMesh(art: ArtTexture, pivot: P, scale: number, depth: number, restore?: RestoreUniforms): THREE.Mesh {
  const w = art.w * scale, h = art.h * scale;
  const cx = (art.x + art.w / 2 - pivot.x) * scale;
  const cy = (pivot.y - art.y - art.h / 2) * scale;
  const front = new THREE.PlaneGeometry(w, h).translate(cx, cy, depth);
  const back = new THREE.PlaneGeometry(w, h).rotateY(Math.PI).translate(cx, cy, -depth);
  const uv = back.getAttribute("uv");
  // Flip the back plane's local U to put every bit of ink at the same
  // physical x/y from both sides, including an asymmetric wheel outline.
  for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
  const geometry = mergeGeometries([front, back])!;
  front.dispose();
  back.dispose();
  const material = basicMaterial({
    map: art.map,
    transparent: true,
    alphaTest: 0.22,
    premultipliedAlpha: true,
    toneMapped: false
  }, restore);
  return new THREE.Mesh(geometry, material);
}

function at(parent: THREE.Group, x: number, y: number, z = 0): THREE.Group {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  parent.add(group);
  return group;
}

function addWheel(mesh: THREE.Mesh, material: THREE.Material): THREE.Group {
  const wheel = new THREE.Group();
  const axle = new Parts().cyl(0.027, 0.027, 0.058, METAL, { r: AXLE_ROTATION }, 10);
  wheel.add(mesh, axle.mesh(material));
  return wheel;
}

/** Chain over two sprockets in the frame plane. */
function addChain(parts: Parts, x: number, y: number) {
  const rearRadius = 0.032, frontRadius = 0.057, chainZ = 0.046;
  parts.cyl(rearRadius, rearRadius, 0.013, GRIP, { p: [0, 0, chainZ], r: AXLE_ROTATION }, 12);
  parts.cyl(frontRadius, frontRadius, 0.015, GRIP, { p: [x, y, chainZ], r: AXLE_ROTATION }, 16);
  const span = Math.hypot(x, y);
  if (span <= frontRadius - rearRadius) return;
  const angle = Math.atan2(y, x);
  const tangent = Math.acos((frontRadius - rearRadius) / span);
  for (const sign of [-1, 1]) {
    const nx = -Math.cos(angle + sign * tangent), ny = -Math.sin(angle + sign * tangent);
    const dx = x + nx * (frontRadius - rearRadius), dy = y + ny * (frontRadius - rearRadius);
    parts.box(Math.hypot(dx, dy), 0.009, 0.016, TYRE_DETAIL, {
      p: [(x + nx * (frontRadius + rearRadius)) / 2, (y + ny * (frontRadius + rearRadius)) / 2, chainZ],
      r: [0, 0, Math.atan2(dy, dx)]
    });
  }
}

/** Build one side-view bicycle from immutable, shared-canvas artwork. */
export function buildDrawnBike(design: BikeDesign, restore?: RestoreUniforms): DrawnBike {
  const textures = acquireTextures(design);
  const scale = bikeScale(design);
  const heading = bikeHeading(design);
  const rear = design.rear.hub, front = design.front.hub;
  const localX = (p: P) => (p.x - rear.x) * scale;
  const localY = (p: P) => (rear.y - p.y) * scale;
  const hardware = basicMaterial({ vertexColors: true, toneMapped: false }, restore);
  const rearWheel = addWheel(artMesh(textures.rear, rear, scale, 0.001, restore), hardware);
  const frontWheel = addWheel(artMesh(textures.front, front, scale, 0.001, restore), hardware);
  const group = new THREE.Group();
  group.add(rearWheel, frontWheel);
  const frame = at(group, 0, (design.frame.h - rear.y) * scale);
  rearWheel.position.copy(frame.position);
  frontWheel.position.set(localX(front), frame.position.y + localY(front), 0);
  frame.add(artMesh(textures.frame, rear, scale, 0.014, restore));

  const seatAnchor = at(frame, localX(design.seat), localY(design.seat));
  const barsAnchor = at(frame, localX(design.bars), localY(design.bars));
  const crankAt = bikeCrank(rear, front);
  const crank = at(frame, localX(crankAt), localY(crankAt));
  const parts = new Parts();
  parts.rbox(0.24, 0.036, 0.135, 0.016, TYRE_DETAIL, { p: [seatAnchor.position.x, seatAnchor.position.y - 0.018, 0] }, 1);
  parts.cyl(0.012, 0.012, 0.29, METAL, { p: [barsAnchor.position.x, barsAnchor.position.y, 0], r: AXLE_ROTATION }, 8);
  for (const side of [-1, 1]) {
    parts.cyl(0.02, 0.02, 0.074, GRIP, { p: [barsAnchor.position.x, barsAnchor.position.y, side * gripHalf], r: AXLE_ROTATION }, 8);
  }
  addChain(parts, crank.position.x, crank.position.y);
  frame.add(parts.mesh(hardware));

  const crankParts = new Parts();
  crankParts.cyl(0.019, 0.019, 0.21, METAL, { r: AXLE_ROTATION }, 10);
  for (const side of [-1, 1]) {
    crankParts.box(CRANK_ARM + 0.016, 0.023, 0.021, METAL, { p: [side * CRANK_ARM / 2, 0, side * 0.099] });
  }
  crank.add(crankParts.mesh(hardware));
  const pedalAnchors = [at(crank, CRANK_ARM, 0, pedalHalf), at(crank, -CRANK_ARM, 0, -pedalHalf)] as const;
  const pedalGeometry = new Parts().box(0.082, 0.019, 0.102, TYRE_DETAIL).build();
  for (const pedal of pedalAnchors) pedal.add(new THREE.Mesh(pedalGeometry, hardware));

  // Record ownership before a caller attaches a rider or prop to the anchors.
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  group.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    geometries.add(node.geometry);
    materials.add(node.material);
  });

  let disposed = false;
  return {
    design, group, rearWheel, frontWheel, frame, seatAnchor, barsAnchor, crankAnchor: crank, pedalAnchors,
    applyState(state) {
      rearWheel.position.set(state.x, state.hR, 0);
      frontWheel.position.set(state.frontX, state.hF, 0);
      rearWheel.rotation.z = -state.thetaR;
      frontWheel.rotation.z = -state.thetaF;
      frame.position.set(state.x, state.frameY, 0);
      frame.rotation.z = state.pitch - heading;
      crank.rotation.z = -(state.x % METRES_PER_CRANK_TURN) * Math.PI * 2 / METRES_PER_CRANK_TURN;
      pedalAnchors[0].rotation.z = pedalAnchors[1].rotation.z = -crank.rotation.z;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      // Other live objects built from this design still use these maps.
      if (--textures.uses === 0) {
        textures.rear.map.dispose();
        textures.front.map.dispose();
        textures.frame.map.dispose();
        texturesByDesign.delete(design);
      }
    }
  };
}
