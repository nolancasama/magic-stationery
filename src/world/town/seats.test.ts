import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CAST } from "../../game/cast.ts";
import { BENCHES, BUS_STOP } from "../areas/townLayout.ts";
import { Character } from "../characters.ts";

vi.mock("../materials.ts", async (importOriginal) => ({
  ...await importOriginal<typeof import("../materials.ts")>(),
  blobShadow: () => new THREE.Mesh()
}));
import { BENCH_SEAT_Y, HIP_RADIUS, TOWN_SEATS, clearSeats, freeSeats, releaseSeat, reserveSeat, seatById, seatHolder, sitPoint } from "./seats.ts";

afterEach(() => clearSeats());

describe("town seating anchors", () => {
  it("has the bus-stop bench and every park bench, all facing away from their backrests", () => {
    expect(TOWN_SEATS.map((s) => s.id)).toEqual(["busStop", ...BENCHES.map((_, i) => `bench${i}`)]);
    const bus = seatById("busStop")!;
    expect({ x: bus.x, z: bus.z }).toEqual(BUS_STOP);
    // The bus-stop backrest is south (+z) of the seat, so the sitter faces north to the road.
    expect(bus.facing).toEqual({ x: 0, z: -1 });
    for (const s of TOWN_SEATS) expect(Math.hypot(s.facing.x, s.facing.z)).toBeCloseTo(1, 6);
  });

  it("puts the hips on the seat and the torso clear of the backrest, for children and big adults", () => {
    for (const seat of TOWN_SEATS) {
      for (const scale of [0.9, 1, 1.18, 1.36]) {
        const p = sitPoint(seat, scale);
        expect(p.forward, `${seat.id} @${scale}: hips on the seat`).toBeLessThanOrEqual(seat.seatFront);
        expect(p.forward).toBeGreaterThan(0);
        // Torso back = centre - radius, measured from the seat centre along the facing.
        expect(p.forward - HIP_RADIUS * scale, `${seat.id} @${scale}: torso vs backrest`).toBeGreaterThan(-seat.backFront);
        expect(p.seatY).toBe(BENCH_SEAT_Y);
      }
    }
  });

  it("seats a character with the waist on the seat (not sunk in, not hovering) and stands them up again", () => {
    const seat = seatById("busStop")!;
    const c = new Character(CAST.sato.look);
    const p = sitPoint(seat, 1.36);
    c.sitAt(p.x, p.z, p.faceX, p.faceZ, p.seatY);
    for (let i = 0; i < 120; i++) c.update(1 / 60);
    expect(c.seated).toBe(true);
    expect(c.benchSeat).toBe(BENCH_SEAT_Y);
    expect(c.seatContactY).toBeGreaterThan(BENCH_SEAT_Y - 0.005);
    expect(c.seatContactY).toBeLessThan(BENCH_SEAT_Y + 0.03);
    // Facing north (heading pi): his front is towards the road.
    expect(Math.cos(c.heading)).toBeCloseTo(-1, 3);
    // A gesture keeps him on the seat.
    c.emote("wave", 1);
    for (let i = 0; i < 30; i++) c.update(1 / 60);
    expect(c.seatContactY).toBeGreaterThan(BENCH_SEAT_Y - 0.005);
    c.standUp();
    for (let i = 0; i < 120; i++) c.update(1 / 60);
    expect(c.seated).toBe(false);
    expect(c.benchSeat).toBeNull();
    expect(c.seatContactY).toBeLessThan(BENCH_SEAT_Y);
  });

  it("lets only one sitter hold a seat, and moving to another seat frees the first", () => {
    expect(reserveSeat("bench0", "tomo")).toBe(true);
    expect(reserveSeat("bench0", "iro")).toBe(false);
    expect(reserveSeat("bench0", "tomo")).toBe(true);
    expect(seatHolder("bench0")).toBe("tomo");
    expect(reserveSeat("bench1", "tomo")).toBe(true);
    expect(seatHolder("bench0")).toBeNull();
    expect(freeSeats().map((s) => s.id)).not.toContain("bench1");
    expect(freeSeats().map((s) => s.id)).not.toContain("busStop");
    releaseSeat("tomo");
    expect(seatHolder("bench1")).toBeNull();
  });
});
