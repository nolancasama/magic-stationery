import { describe, expect, it } from "vitest";
import { RIVER_STATIONS_V2 } from "../layout.ts";
import { BED_Y, RiverShape, shapeV2, WATER_Y } from "./river.ts";
import {
  FRONT_ACROSS, FRONT_LIFT, FRONT_ROWS, FRONT_WAKE, FRONT_WALL_OVERLAP,
  riverFrontIndices, riverFrontOffset, riverFrontProfile, riverWaveProfile,
  writeRiverFront, writeRiverFrontNormals
} from "./waterFront.ts";

const shaped = shapeV2(
  Array.from({ length: RIVER_STATIONS_V2 }, (_, i) => Math.sin(i * 0.19) * 1.6),
  Array.from({ length: RIVER_STATIONS_V2 }, (_, i) => 2.7 + Math.sin(i * 0.12) * 0.9)
);
const river = new RiverShape({ v: 2, ...shaped });
const vertexCount = FRONT_ROWS * (FRONT_ACROSS + 1);
const profile = riverFrontProfile();
const indices = riverFrontIndices();
const buffers = () => ({
  positions: new Float32Array(vertexCount * 3),
  colours: new Float32Array(vertexCount * 3),
  normals: new Float32Array(vertexCount * 3)
});

describe("temporary rushing river geometry", () => {
  it("has a raised crest, an overhanging curl and a face reaching toward the bed", () => {
    const sample = new Float32Array(3);
    let crest = -Infinity, turnsBack = false, previousAlong = -Infinity;
    for (let i = 0; i <= 1000; i++) {
      riverWaveProfile(i / 1000, sample);
      expect(Array.from(sample).every(Number.isFinite)).toBe(true);
      crest = Math.max(crest, WATER_Y + sample[1]);
      if (sample[0] < previousAlong - 1e-5 && sample[1] > 0.1) turnsBack = true;
      previousAlong = sample[0];
    }
    expect(crest).toBeGreaterThan(WATER_Y + 0.35);
    expect(crest).toBeLessThanOrEqual(WATER_Y + 0.5);
    expect(turnsBack).toBe(true);
    riverWaveProfile(0, sample);
    expect(sample[0]).toBeCloseTo(-FRONT_WAKE);
    expect(sample[1]).toBe(0);
    riverWaveProfile(1, sample);
    expect(sample[0]).toBeCloseTo(0);
    expect(WATER_Y + sample[1]).toBeCloseTo(BED_Y + 0.035, 6);
  });

  it("advances on a curved, irregular front whose offsets also change with time", () => {
    const across = Array.from({ length: 25 }, (_, i) => i / 12 - 1);
    const offsets = across.map((v) => riverFrontOffset(v, 0.7));
    expect(Math.max(...offsets) - Math.min(...offsets)).toBeGreaterThan(0.2);
    // A straight skew across the channel must not satisfy the front shape.
    const left = offsets[0], right = offsets[offsets.length - 1];
    expect(Math.abs(offsets[12] - (left + right) / 2)).toBeGreaterThan(0.15);
    expect(Math.abs(riverFrontOffset(0.5, 0.7) - riverFrontOffset(0.5, 1.3))).toBeGreaterThan(0.03);
  });

  it("follows stored arc lengths and local variable width through a real curved v2 river", () => {
    // Select a curved segment with an actual width slope, away from the fixed run-out.
    let segment = 1, bestTurn = 0;
    for (let i = 2; i < river.points.length - 2; i++) {
      const a = river.points[i], b = river.points[i + 1];
      const turn = Math.hypot(a.tx - b.tx, a.tz - b.tz);
      if (Math.abs(a.width - b.width) > 0.001 && turn > bestTurn) { bestTurn = turn; segment = i; }
    }
    expect(bestTurn).toBeGreaterThan(0.001);
    expect(Math.max(...river.points.map((p) => p.width)) - Math.min(...river.points.map((p) => p.width)))
      .toBeGreaterThan(1);
    const a = river.points[segment], b = river.points[segment + 1];
    const s = a.s + (b.s - a.s) * 0.37, time = 0.43;
    const { positions, colours } = buffers();
    // The final profile row is the bottom of the leading face (along = 0).
    const row = FRONT_ROWS - 1;
    for (const j of [0, 4, 12, 20, FRONT_ACROSS]) {
      const v = j / FRONT_ACROSS * 2 - 1;
      writeRiverFront(river, s - riverFrontOffset(v, time), time, 1, profile, positions, colours);
      const k = (row * (FRONT_ACROSS + 1) + j) * 3;
      const x = a.x + (b.x - a.x) * 0.37, z = a.z + (b.z - a.z) * 0.37;
      const nx = a.nx + (b.nx - a.nx) * 0.37, nz = a.nz + (b.nz - a.nz) * 0.37;
      const halfWidth = (a.width + (b.width - a.width) * 0.37) / 2;
      const lateral = (halfWidth + FRONT_WALL_OVERLAP) * v;
      expect(positions[k]).toBeCloseTo(x + nx * lateral, 5);
      expect(positions[k + 2]).toBeCloseTo(z + nz * lateral, 5);
      expect(Math.hypot(positions[k] - x, positions[k + 2] - z))
        .toBeCloseTo(Math.abs(lateral) * Math.hypot(nx, nz), 5);
      if (j === 0 || j === FRONT_ACROSS) expect(positions[k + 1]).toBeCloseTo(WATER_Y + FRONT_LIFT, 6);
    }
  });

  it("keeps the entire animated front inside the local walls and varies its capped crest", () => {
    const { positions, colours } = buffers();
    const front = river.points[Math.floor(river.points.length * 0.57)].s;
    const crestAt = (time: number) => {
      writeRiverFront(river, front, time, 1, profile, positions, colours);
      const peaks = new Array<number>(FRONT_ACROSS + 1).fill(-Infinity);
      for (let row = 0; row < FRONT_ROWS; row++) for (let j = 0; j <= FRONT_ACROSS; j++) {
        const k = (row * (FRONT_ACROSS + 1) + j) * 3;
        const nearest = river.nearest(positions[k], positions[k + 2], 6)!;
        // nearest() uses 0.35 m samples; allow their interpolation error on a curved channel.
        expect(nearest.distance).toBeLessThanOrEqual(nearest.point.width / 2 + FRONT_WALL_OVERLAP + 0.2);
        expect(positions[k + 1]).toBeLessThanOrEqual(WATER_Y + 0.5);
        peaks[j] = Math.max(peaks[j], positions[k + 1]);
      }
      return peaks;
    };
    const first = crestAt(0.4), next = crestAt(0.9);
    const middle = first.slice(5, -5);
    expect(Math.max(...middle) - Math.min(...middle)).toBeGreaterThan(0.06);
    expect(Math.max(...middle)).toBeGreaterThan(WATER_Y + 0.25);
    expect(first.some((height, i) => Math.abs(height - next[i]) > 0.025)).toBe(true);
  });

  it("keeps the face mostly teal with a broken bright lip", () => {
    const { positions, colours } = buffers();
    writeRiverFront(river, river.length * 0.5, 0.7, 1, profile, positions, colours);
    let bright = 0, teal = 0;
    for (let k = 0; k < colours.length; k += 3) {
      if (colours[k] > 0.55) bright++;
      if (colours[k + 1] > colours[k] * 1.5 && colours[k + 2] > colours[k]) teal++;
    }
    expect(bright).toBeGreaterThan(0);
    expect(bright).toBeLessThan(vertexCount * 0.1);
    expect(teal).toBeGreaterThan(vertexCount * 0.8);
  });

  it("keeps positions, colours and normals finite at both ends and collapses during settling", () => {
    const { positions, colours, normals } = buffers();
    for (const front of [0, 0.1, river.length * 0.53, river.length, river.length + FRONT_WAKE]) {
      for (const strength of [1, 0.35, 0]) {
        writeRiverFront(river, front, 1.7, strength, profile, positions, colours);
        writeRiverFrontNormals(positions, indices, normals);
        expect(Array.from(positions).every(Number.isFinite)).toBe(true);
        expect(Array.from(colours).every((c) => Number.isFinite(c) && c >= 0 && c <= 1)).toBe(true);
        expect(Array.from(normals).every(Number.isFinite)).toBe(true);
        let largestNormalError = 0, largestHeight = 0;
        for (let k = 0; k < positions.length; k += 3) {
          largestNormalError = Math.max(largestNormalError, Math.abs(Math.hypot(normals[k], normals[k + 1], normals[k + 2]) - 1));
          largestHeight = Math.max(largestHeight, Math.abs(positions[k + 1] - WATER_Y - FRONT_LIFT));
        }
        expect(largestNormalError).toBeLessThan(1e-6);
        if (strength === 0) expect(largestHeight).toBeLessThan(1e-6);
      }
    }
  });

  it("uses a modest shared mesh with valid triangle indices", () => {
    expect(vertexCount).toBeLessThanOrEqual(3000);
    expect(indices.length).toBe((FRONT_ROWS - 1) * FRONT_ACROSS * 6);
    expect(Math.max(...indices)).toBe(vertexCount - 1);
    expect(Array.from(indices).every((i) => i >= 0 && i < vertexCount)).toBe(true);
    expect(profile.length).toBe(FRONT_ROWS * 3);
  });
});
