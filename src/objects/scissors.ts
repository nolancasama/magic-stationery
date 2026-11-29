/** The two rigid arms of a pair of scissors share one pivot and one entrance. */
import * as THREE from "three";
import { audio } from "../audio/audio.ts";
import type { Art } from "../draw/art.ts";
import { animate, ease } from "../world/tween.ts";
import type { Made } from "./made.ts";

interface Point {
  x: number;
  y: number;
}

interface Quadrant {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

// Downsample the strokes, excluding painted fills, to measure local ink coverage.
const GRID = 51;
const LAST = GRID - 1;
const MIDDLE = LAST / 2;
const SEARCH = Math.floor(LAST * 0.15);
const RADIUS = 3;

function findPivot(art: Art): Point {
  const ink = new Uint8Array(GRID * GRID);
  const dx = art.w / LAST;
  const dy = art.h / LAST;
  const lo = MIDDLE - SEARCH - RADIUS;
  const hi = MIDDLE + SEARCH + RADIUS;
  for (const stroke of art.strokes) {
    const r = (stroke.w ?? art.lw) / 2;
    for (let i = 0; i + 1 < stroke.p.length; i += 2) {
      const ax = stroke.p[Math.max(0, i - 2)];
      const ay = stroke.p[Math.max(0, i - 2) + 1];
      const bx = stroke.p[i];
      const by = stroke.p[i + 1];
      const sx = bx - ax;
      const sy = by - ay;
      const lenSq = sx * sx + sy * sy;
      const minX = Math.max(lo, Math.ceil((Math.min(ax, bx) - r) / dx));
      const maxX = Math.min(hi, Math.floor((Math.max(ax, bx) + r) / dx));
      const minY = Math.max(lo, Math.ceil((Math.min(ay, by) - r) / dy));
      const maxY = Math.min(hi, Math.floor((Math.max(ay, by) + r) / dy));
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const px = x * dx - ax;
          const py = y * dy - ay;
          const t = lenSq ? Math.min(1, Math.max(0, (px * sx + py * sy) / lenSq)) : 0;
          if ((px - t * sx) ** 2 + (py - t * sy) ** 2 <= r * r) ink[y * GRID + x] = 1;
        }
      }
    }
  }

  let best = { x: MIDDLE, y: MIDDLE };
  let coverage = 0;
  let nearest = 0;
  for (let y = MIDDLE - SEARCH; y <= MIDDLE + SEARCH; y++) {
    for (let x = MIDDLE - SEARCH; x <= MIDDLE + SEARCH; x++) {
      let count = 0;
      for (let row = y - RADIUS; row <= y + RADIUS; row++) {
        for (let col = x - RADIUS; col <= x + RADIUS; col++) {
          if ((row - y) ** 2 + (col - x) ** 2 <= RADIUS ** 2) count += ink[row * GRID + col];
        }
      }
      const distance = (x - MIDDLE) ** 2 + (y - MIDDLE) ** 2;
      if (count > coverage || (count === coverage && distance < nearest)) {
        best = { x, y };
        coverage = count;
        nearest = distance;
      }
    }
  }
  return { x: best.x / LAST, y: best.y / LAST };
}

/** Normalized canvas coordinates (y goes down), with each blade opposite its handle. */
export function splitScissorArt(art: Art) {
  const pivot = findPivot(art);
  const { x, y } = pivot;
  return {
    pivot,
    arms: [
      [{ left: 0, top: 0, right: x, bottom: y }, { left: x, top: y, right: 1, bottom: 1 }],
      [{ left: x, top: 0, right: 1, bottom: y }, { left: 0, top: y, right: x, bottom: 1 }]
    ] as const
  };
}

export function buildDrawnScissorArms(m: Made, art: Art, w: number, h: number, material: THREE.Material) {
  const { pivot, arms } = splitScissorArt(art);
  const mesh = (quadrants: readonly Quadrant[]) => {
    const position: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    for (const { left, top, right, bottom } of quadrants) {
      const start = position.length / 3;
      for (const [x, y] of [[left, top], [left, bottom], [right, bottom], [right, top]]) {
        position.push((x - pivot.x) * w, (pivot.y - y) * h, 0);
        uv.push(x, 1 - y);
      }
      index.push(start, start + 1, start + 2, start, start + 2, start + 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(index);
    return new THREE.Mesh(geometry, material);
  };
  setScissorArms(m, { x: (pivot.x - 0.5) * w, y: (1 - pivot.y) * h, z: 0 }, mesh(arms[0]), mesh(arms[1]));
}

const MAX_ANGLE = Math.PI / 15;
const KEYS = [
  [0, 0.6, "closing"],
  [0.16, 0, "closed"],
  [0.22, 0, "opening"],
  [0.42, 1, "closing"],
  [0.58, 0, "closed"],
  [0.64, 0, "opening"],
  [0.84, 1, "closing"],
  [1, 0, "closed"],
  [1.06, 0, "opening"],
  [1.26, 0.8, "settling"],
  [1.52, 0, "rest"]
] as const;

export const SNIP_DURATION = KEYS[KEYS.length - 1][0];
const closes = KEYS.filter((key) => key[2] === "closed").map((key) => key[0]);
const currentProgress = new WeakMap<Made, number>();

/** Sample the same timing in both modes. Opening is the fraction of 12° per arm. */
export function snipPose(progress: number | null) {
  const time = THREE.MathUtils.clamp(progress ?? 1, 0, 1) * SNIP_DURATION;
  const next = KEYS.findIndex(([at]) => at > time + 1e-8);
  if (next < 0) return { progress, opening: 0, phase: "rest" as const };
  const [start, from, phase] = KEYS[next - 1];
  const [end, to] = KEYS[next];
  const opening = THREE.MathUtils.lerp(from, to, ease.inOut(Math.max(0, (time - start) / (end - start))));
  return { progress, opening, phase };
}

/** Both meshes are already expressed in pivot-local space. */
export function setScissorArms(m: Made, pivot: THREE.Vector3Like, meshA: THREE.Mesh, meshB: THREE.Mesh) {
  const armA = new THREE.Group();
  const armB = new THREE.Group();
  armA.name = "scissors-arm-a";
  armB.name = "scissors-arm-b";
  armA.position.copy(pivot);
  armB.position.copy(pivot);
  armA.add(meshA);
  armB.add(meshB);
  m.inner.add(armA, armB);
  m.parts.armA = armA;
  m.parts.armB = armB;
  Object.defineProperty(m.root.userData, "snipState", { get: () => snipPose(currentProgress.get(m) ?? null) });
}

export async function snip(m: Made) {
  const { armA, armB } = m.parts;
  const pose = (progress: number) => {
    currentProgress.set(m, progress);
    const angle = snipPose(progress).opening * MAX_ANGLE;
    armA.rotation.z = angle;
    armB.rotation.z = -angle;
  };
  pose(0);
  let close = 0;
  await animate(SNIP_DURATION, (progress) => {
    pose(progress);
    while (close < closes.length && progress * SNIP_DURATION >= closes[close]) {
      close++;
      audio.snip();
    }
  });
  armA.rotation.z = armB.rotation.z = 0;
  currentProgress.delete(m);
}
