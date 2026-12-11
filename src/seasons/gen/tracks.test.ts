import { describe, expect, it } from "vitest";
import { StepTracker, TrackBuffer } from "./tracks.ts";

describe("snow track buffer", () => {
  it("recycles the oldest records at capacity", () => {
    const tracks = new TrackBuffer(2);
    tracks.emit("foot", 1, 0, 0, 1, "left");
    tracks.emit("foot", 2, 0, 0, 1, "right");
    tracks.emit("tyre", 3, 0, 0, 1);
    expect(tracks.records).toHaveLength(2);
    expect(tracks.records.map((track) => track.x).sort()).toEqual([2, 3]);
  });

  it("fades with time, fills in faster in heavier snowfall, and fades as snow melts", () => {
    const calm = new TrackBuffer(2), light = new TrackBuffer(2), heavy = new TrackBuffer(2);
    for (const tracks of [calm, light, heavy]) tracks.emit("foot", 0, 0, 0, 1, "left");
    calm.update(10, 1, 0);
    light.update(10, 1, 0.3);
    heavy.update(10, 1, 1);
    expect(calm.records[0].opacity).toBeLessThan(1);
    expect(light.records[0].opacity).toBeLessThan(calm.records[0].opacity);
    expect(heavy.records[0].opacity).toBeLessThan(light.records[0].opacity);
    const beforeMelt = calm.records[0].opacity;
    calm.update(0, 0.2, 0);
    expect(calm.records[0]?.opacity ?? 0).toBeLessThan(beforeMelt);
    calm.update(0, 0, 0);
    expect(calm.records[0]?.opacity ?? 0).toBe(0);
  });

  it("clears all tracks when the season changes", () => {
    const tracks = new TrackBuffer(2);
    tracks.emit("foot", 0, 0, 0, 1, "left");
    tracks.emit("tyre", 0, 0, 0, 1);
    tracks.clear();
    expect(tracks.records).toHaveLength(0);
    tracks.emit("foot", 4, 0, 0, 1, "right");
    expect(tracks.records.map((track) => track.x)).toEqual([4]);
  });
});

describe("step tracking", () => {
  it("emits alternating feet aligned to the movement heading, never while stationary", () => {
    const steps = new StepTracker();
    const prints: { x: number; z: number; heading: number; side: string }[] = [];
    const emit = (x: number, z: number, heading: number, _scale: number, side: string) => prints.push({ x, z, heading, side });
    steps.sample(0, 0, 1, 1, emit);
    for (let i = 1; i <= 30; i++) steps.sample(i * 0.2, 0, 1, 1, emit);
    expect(prints.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < prints.length; i++) expect(prints[i].side).not.toBe(prints[i - 1].side);
    for (const print of prints) expect(Math.sin(print.heading)).toBeCloseTo(1);
    const count = prints.length;
    for (let i = 0; i < 180; i++) steps.sample(6, 0, 1, 1, emit);
    expect(prints).toHaveLength(count);
  });

  it("does not emit on bare ground", () => {
    const steps = new StepTracker();
    const prints: number[] = [];
    const emit = () => prints.push(1);
    steps.sample(0, 0, 1, 0, emit);
    for (let i = 1; i <= 30; i++) steps.sample(i * 0.2, 0, 1, 0, emit);
    expect(prints).toHaveLength(0);
  });
});
