import { describe, expect, it } from "vitest";
import { RIVER_SOURCE_Z } from "../layout.ts";
import { defaultRiverParams, RiverShape } from "./river.ts";
import { frontPassed, riverBends, riverFillKeys, riverFrontCurve, RiverView } from "./water.ts";
import { SceneAssets } from "../scenery.ts";

describe("river fill beats (2026-12-15 second pass)", () => {
  // The default river's real numbers (head on the valley floor, rush camera 9 m above the two, east exit).
  const start = 21.8, rushAt = 48.5, at = 57.5, end = 98.9;
  const keys = riverFillKeys(start, rushAt, at, end);
  const front = riverFrontCurve(keys);
  const when = (s: number) => { let t = 0; while (front(t) < s && t < 20) t += 0.01; return t; };

  it("reaches the low camera, then the two on the bank, then the exit, in order and never running back", () => {
    let last = -Infinity;
    for (let t = 0; t <= keys[keys.length - 1][0]; t += 0.02) { expect(front(t)).toBeGreaterThanOrEqual(last - 1e-9); last = front(t); }
    expect(when(rushAt)).toBeLessThan(when(at));
    expect(front(keys[keys.length - 1][0])).toBeCloseTo(end);
  });

  it("is brisker than the 12-14 fill: no slow crawl past the two and a shorter whole", () => {
    // 12-14: 8.6 s, and 3.75 m/s from 7 m before the two to 5 m past them.
    expect(keys[keys.length - 1][0]).toBeLessThan(8);
    expect(12 / (when(at + 5) - when(at - 7))).toBeGreaterThan(5.5);
    // The cut at the camera finds the front about a second short of the two (time for the cut to read).
    expect(when(at - 1) - when(rushAt)).toBeGreaterThan(0.7);
    expect(when(at - 1) - when(rushAt)).toBeLessThan(1.8);
  });
});

describe("river creation front (2026-12-15)", () => {
  const keys: [number, number][] = [[0, 10], [1.6, 33], [3.2, 38], [6.4, 50], [8.6, 110]];
  const front = riverFrontCurve(keys);

  it("passes through every key and never runs back", () => {
    for (const [t, s] of keys) expect(front(t)).toBeCloseTo(s);
    let last = -Infinity;
    for (let t = 0; t <= 8.6; t += 0.01) {
      const s = front(t);
      expect(s).toBeGreaterThanOrEqual(last - 1e-9);
      last = s;
    }
  });

  it("is slow where the two watch and changes speed smoothly", () => {
    const speed = (t: number) => (front(t + 0.01) - front(t)) / 0.01;
    expect(speed(4.8)).toBeLessThan(5);
    expect(speed(0.5)).toBeGreaterThan(speed(4.8) * 2);
    for (let t = 0.02; t < 8.5; t += 0.02) expect(Math.abs(speed(t + 0.02) - speed(t))).toBeLessThan(2.5);
  });
});

describe("river source and bends (2026-12-15)", () => {
  it("bends are bounded and the north-south leg's turn to the east registers", () => {
    const shape = new RiverShape(defaultRiverParams());
    const bends = riverBends(shape);
    expect(bends).toHaveLength(shape.points.length);
    for (const b of bends) expect(Math.abs(b)).toBeLessThanOrEqual(1);
    expect(Math.max(...bends.map(Math.abs))).toBeGreaterThan(0.3);
    // The source is on the valley floor south of the northern hill.
    expect(RIVER_SOURCE_Z).toBeGreaterThan(-51);
  });
});

describe("river cinematic wait (2026-12-15 third pass)", () => {
  // The rush shot waited with `front == null || front >= s`: during the 1.4 s carve the front is null, so shot 1
  // ended at once, before any water. The old rule is kept here to show the regression it allowed.
  const oldRule = (front: number | null, s: number) => front == null || front >= s;
  it("keeps waiting while the dry trench is carved (no front yet is not 'finished')", () => {
    expect(oldRule(null, 50)).toBe(true);
    expect(frontPassed("carving", null, 50)).toBe(false);
  });
  it("waits for the front to reach the lens while filling, then lets go", () => {
    expect(frontPassed("filling", 40, 50)).toBe(false);
    expect(frontPassed("filling", 50.2, 50)).toBe(true);
  });
  it("lets go once the fill is over or when nothing is building", () => {
    expect(frontPassed("settling", null, 50)).toBe(true);
    expect(frontPassed("idle", null, 50)).toBe(true);
  });
  it("the rush shot holds through the carve and then about 3 s of rushing water before the cut", () => {
    const start = 21.8, rushAt = 48.5, at = 57.5, end = 98.9;
    const front = riverFrontCurve(riverFillKeys(start, rushAt, at, end));
    const lens = rushAt + 1.5 - 0.3;
    let t = 0;
    while (!frontPassed("filling", front(t), lens) && t < 20) t += 0.01;
    // Carve (1.4 s) + this: long enough to see the empty bed and the water coming, short enough to stay brisk.
    expect(t).toBeGreaterThan(2.2);
    expect(t).toBeLessThan(4.5);
  });
});

describe("temporary river front lifecycle", () => {
  it("allocates only for filling, reuses buffers and disposes both GPU resources at the end", () => {
    const assets = new SceneAssets();
    const view = new RiverView(new RiverShape(defaultRiverParams()), assets, { value: 0 }, () => false);
    const name = "seasons-river-rolling-front";
    try {
      // Loading saved scenery constructs a RiverView without ever asking for an animated front.
      expect(view.group.getObjectByName(name)).toBeUndefined();
      view.fill.value = view.head + 8;
      view.beginFront(0);
      const mesh = view.group.getObjectByName(name) as import("three").Mesh;
      const positions = mesh.geometry.getAttribute("position").array;
      const first = Array.from(positions);
      let geometriesDisposed = 0, materialsDisposed = 0;
      mesh.geometry.addEventListener("dispose", () => geometriesDisposed++);
      expect(Array.isArray(mesh.material)).toBe(false);
      const material = mesh.material as import("three").Material;
      material.addEventListener("dispose", () => materialsDisposed++);
      view.fill.value += 3;
      view.updateFront(1, 0.5);
      expect(mesh.geometry.getAttribute("position").array).toBe(positions);
      expect(Array.from(positions)).not.toEqual(first);
      view.endFront();
      view.endFront();
      view.updateFront(2, 1);
      expect(view.group.getObjectByName(name)).toBeUndefined();
      expect(geometriesDisposed).toBe(1);
      expect(materialsDisposed).toBe(1);
    } finally { view.dispose(); assets.dispose(); }
  });

  it("cannot create a front after teardown during the dry carve", () => {
    const assets = new SceneAssets();
    const view = new RiverView(new RiverShape(defaultRiverParams()), assets, { value: 0 }, () => false);
    try {
      view.dispose();
      // A pending carving tween may finish after the scenery has been cleared.
      view.beginFront(1);
      view.updateFront(2, 1);
      expect(view.group.getObjectByName("seasons-river-rolling-front")).toBeUndefined();
    } finally { assets.dispose(); }
  });
});
