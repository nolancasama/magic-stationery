/**
 * Bus front regression (2026-12-08): the drawn nose must survive every stage from the drawing to
 * the extruded body. The door used to be cut 2.5 cm behind the nose, through the child's front
 * outline and windscreen; detached details floated as separate solids.
 */
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { Art } from "../../draw/art.ts";
import { polygonArea, silhouette } from "../../draw/silhouette.ts";
import type { Point } from "../../recognition/strokes.ts";
import {
  BODY_Y, DOOR_FRONT_PILLAR, DOOR_MIN_HEIGHT, DOOR_MIN_WIDTH,
  busSilhouette, checkBus, savedBusFit, type BusFit
} from "../../game/town/busFit.ts";
import { busBodyShapes } from "./bus.ts";

const pen = (c: string, p: number[], w?: number) => ({ c, p, ...(w ? { w } : {}) });
const loop = (...pts: number[]) => [...pts, pts[0], pts[1]];
const ring = (cx: number, cy: number, r: number, n = 16) => Array.from({ length: n + 1 }, (_, i) => [cx + r * Math.cos(i / n * 2 * Math.PI), cy + r * Math.sin(i / n * 2 * Math.PI)]).flat();
/** A windscreen and headlight in the front 90 units, like a child's bus. */
const front = (x: number, top: number, bottom: number) => [
  pen("#1565c0", loop(x + 14, top + 20, x + 74, top + 20, x + 74, top + 90, x + 14, top + 90), 5),
  pen("#f9a825", ring(x + 24, bottom - 30, 9), 6)
];
const bus = (w: number, h: number, outline: number[], ...extra: ReturnType<typeof pen>[]): Art =>
  ({ w, h, lw: 8, strokes: [pen("#c62828", outline), ...extra] });

const shapes: Record<string, Art> = {
  rectangle: bus(520, 250, loop(10, 10, 510, 10, 510, 240, 10, 240), ...front(10, 10, 240)),
  "rounded front": bus(520, 250, loop(70, 10, 510, 10, 510, 240, 40, 240, 18, 210, 10, 130, 20, 60, 40, 25), ...front(20, 20, 240)),
  wedge: bus(520, 250, loop(10, 225, 150, 30, 510, 10, 510, 240, 10, 240)),
  "extended bumper": bus(540, 250, loop(50, 10, 530, 10, 530, 240, 10, 240, 10, 200, 50, 200), ...front(50, 10, 240)),
  asymmetric: bus(540, 250, loop(10, 40, 160, 10, 370, 35, 530, 80, 520, 240, 10, 230), ...front(10, 30, 230)),
  "sloping front": bus(520, 250, loop(100, 10, 510, 10, 510, 240, 10, 240, 20, 130)),
  "connected protrusion": bus(520, 270, loop(10, 40, 30, 40, 30, 10, 50, 10, 50, 40, 510, 40, 510, 260, 10, 260), ...front(10, 40, 260)),
  "detached detail": bus(560, 250, loop(50, 10, 550, 10, 550, 240, 50, 240), ...front(50, 10, 240), pen("#f9a825", ring(24, 200, 10), 7))
};

/** Points of a profile in metres, as the renderer builds it. */
const metres = (art: Art, fit: BusFit, o: Point[]) => o.map(([x, y]): Point => [x * fit.scale - fit.width / 2, BODY_Y + (art.h - y) * fit.scale]);
function inside(p: Point[], x: number, y: number) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [a, b] = p[j], [d, e] = p[i];
    if ((b > y) !== (e > y) && x < a + (d - a) * (y - b) / (e - b)) c = !c;
  }
  return c;
}

/** The extruded body's front cap (z = 0) as triangles. */
function frontCap(art: Art, fit: BusFit) {
  const shape = busSilhouette(art)!;
  const geometry = new THREE.ExtrudeGeometry(busBodyShapes(art, shape, fit), { depth: fit.depth, bevelEnabled: false });
  const pos = geometry.getAttribute("position");
  const tris: [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [];
  for (let i = 0; i < pos.count; i += 3) {
    const t = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(pos, i + k)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    if (t.every((v) => Math.abs(v.z) < 1e-6)) tris.push(t);
  }
  geometry.dispose();
  return tris;
}

describe("bus front survives every stage", () => {
  it.each(Object.entries(shapes))("%s", (_, art) => {
    // Drawing -> silhouette: every inked point is on the body, as one piece.
    const shape = busSilhouette(art)!;
    expect(shape.closed).toBe(true);
    expect(shape.outlines).toHaveLength(1);
    for (const s of art.strokes) for (let i = 0; i < s.p.length; i += 2) {
      expect(shape.covers(s.p[i], s.p[i + 1]), `ink at ${s.p[i]}, ${s.p[i + 1]}`).toBe(true);
    }

    // Silhouette -> fit: a passable door with a solid front pillar over its whole height.
    const checked = checkBus(art, shape);
    expect(checked.ok, JSON.stringify(checked.problems)).toBe(true);
    const fit = checked.fit!;
    const { door } = fit;
    expect(door.w).toBeGreaterThanOrEqual(DOOR_MIN_WIDTH);
    expect(door.h).toBeGreaterThanOrEqual(DOOR_MIN_HEIGHT);
    const profile = metres(art, fit, shape.outlines[0]);
    const doorLeft = door.x - door.w / 2;
    for (let j = 0; j <= 20; j++) {
      const y = door.bottom + door.h * j / 20;
      for (let i = 0; i <= 10; i++) {
        const x = doorLeft - DOOR_FRONT_PILLAR * i / 10;
        expect(inside(profile, x, y), `pillar at ${x.toFixed(2)}, ${y.toFixed(2)}`).toBe(true);
      }
    }

    // Fit -> 3D: the front cap covers the profile except the doorway, nose included.
    const cap = frontCap(art, fit);
    const area = cap.reduce((sum, [a, b, c]) => sum + Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2, 0);
    expect(area).toBeCloseTo(polygonArea(profile) - door.w * door.h, 1);
    // Consistent winding: every front-cap triangle faces the same way.
    // (Earcut may emit zero-area slivers on collinear outline points; they show nothing either way.)
    const twice = cap.map(([a, b, c]) => (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)).filter((t) => Math.abs(t) > 1e-9);
    expect(new Set(twice.map(Math.sign)), JSON.stringify(twice)).toHaveProperty("size", 1);
    const xs = profile.map(([x]) => x), ys = profile.map(([, y]) => y);
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const covered = (x: number, y: number) => cap.some(([a, b, c]) => {
      const t = new THREE.Triangle(a, b, c);
      return t.containsPoint(new THREE.Vector3(x, y, 0));
    });
    let checkedPoints = 0;
    for (let i = 0; i <= 60; i++) for (let j = 0; j <= 24; j++) {
      const x = minX + (maxX - minX) * i / 60, y = minY + (maxY - minY) * j / 24;
      // Away from the outline's edge (the cap follows the polygon exactly) and the doorway.
      const nearEdge = profile.some(([px, py], k) => {
        const [qx, qy] = profile[(k + 1) % profile.length];
        const len2 = (qx - px) ** 2 + (qy - py) ** 2 || 1;
        const t = Math.max(0, Math.min(1, ((x - px) * (qx - px) + (y - py) * (qy - py)) / len2));
        return Math.hypot(x - px - t * (qx - px), y - py - t * (qy - py)) < 0.02;
      });
      const inDoor = x > doorLeft - 0.02 && x < doorLeft + door.w + 0.02 && y > door.bottom - 0.02 && y < door.bottom + door.h + 0.02;
      if (nearEdge || inDoor || !inside(profile, x, y)) continue;
      checkedPoints++;
      expect(covered(x, y), `front cap at ${x.toFixed(2)}, ${y.toFixed(2)}`).toBe(true);
    }
    expect(checkedPoints).toBeGreaterThan(300);
    // The nose itself: the cap reaches the frontmost point of the drawing.
    const nose = Math.min(...cap.flat().map((v) => v.x));
    expect(nose).toBeCloseTo(minX, 3);
  });

  it("puts the door where the paper's door guide is, not against the nose", () => {
    const fit = checkBus(shapes.rectangle, busSilhouette(shapes.rectangle)).fit!;
    const left = -fit.width / 2;
    expect(fit.door.x - fit.door.w / 2 - left).toBeGreaterThan(0.6);
    expect(fit.door.x - fit.door.w / 2 - left).toBeLessThan(1.0);
  });

  it("refuses with door feedback when only a door against the nose would fit", () => {
    // A tall cab too short for a door and a front pillar; the rest is too low for a door.
    const art = bus(520, 250, loop(10, 10, 100, 10, 100, 120, 510, 120, 510, 240, 10, 240));
    const result = checkBus(art, busSilhouette(art));
    expect(result.ok).toBe(false);
    expect(result.problems[0]?.code).toBe("door");
    // A bus saved under the old rule keeps its body (old door placement), not the legacy platform.
    expect(savedBusFit(art, busSilhouette(art)!).ok).toBe(true);
  });

  it("leaves a far-away decoration as its own piece; plain silhouettes do not attach anything", () => {
    const far = bus(560, 400, loop(10, 150, 550, 150, 550, 390, 10, 390), pen("#f9a825", ring(280, 30, 20), 7));
    expect(busSilhouette(far)!.outlines).toHaveLength(2);
    expect(silhouette(shapes["detached detail"])!.outlines).toHaveLength(2);
  });
});
