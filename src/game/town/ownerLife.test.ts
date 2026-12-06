import { describe, expect, it } from "vitest";
import { OWNER_STATIONS, SHRINE } from "../../world/areas/townLayout.ts";
import { TOWN_SEATS } from "../../world/town/seats.ts";
import { awayCount, chooseOuting, meetPoint, OWNER_LIFE, shouldReturn, type OutingContext } from "./ownerLife.ts";

const seq = (...values: number[]) => { let i = 0; return () => values[i++ % values.length]; };
const ctx = (over: Partial<OutingContext> = {}): OutingContext => ({
  home: OWNER_STATIONS.store,
  away: 0,
  partners: [{ id: "mori", at: OWNER_STATIONS.books }],
  seats: TOWN_SEATS.filter((s) => s.id !== "busStop"),
  shrine: { x: SHRINE.x, z: SHRINE.z + 1.4 },
  spots: [{ x: -6.6, z: 5.5 }],
  ...over
});

describe("owner outings", () => {
  it("never sends a third owner out", () => {
    expect(chooseOuting(ctx({ away: OWNER_LIFE.maxAway }), () => 0)).toBeNull();
    expect(chooseOuting(ctx({ away: 1 }), () => 0)).not.toBeNull();
  });

  it("often stays home (the roll decides)", () => {
    expect(chooseOuting(ctx(), seq(0.99))).toBeNull();
  });

  it("offers all four kinds when they are near, and only near ones", () => {
    const kinds = new Set<string>();
    for (let i = 0; i < 40; i++) kinds.add(chooseOuting(ctx(), seq(0, i / 40, i / 40))!.kind);
    expect([...kinds].sort()).toEqual(["bench", "meet", "shrine", "stroll"]);
    // The gym owner is far from the Toy Store: never chosen as a chat partner from there.
    const far = ctx({ home: OWNER_STATIONS.toys, partners: [{ id: "kato", at: OWNER_STATIONS.gym }], seats: [], spots: [] });
    for (let i = 0; i < 20; i++) expect(chooseOuting(far, seq(0, i / 20))?.kind).not.toBe("meet");
  });

  it("stops at a conversational distance on the visitor's side", () => {
    const a = { x: 0, z: 0 }, b = { x: 5, z: 0 };
    const p = meetPoint(a, b);
    expect(Math.hypot(p.x - b.x, p.z - b.z)).toBeCloseTo(OWNER_LIFE.chatGap, 6);
    expect(p.x).toBeLessThan(b.x);
  });

  it("sends an away owner home when the player walks up to the shop, but not one already home or returning", () => {
    const home = { x: 0, z: 0 }, near = { x: 1, z: 1 }, far = { x: 9, z: 0 };
    expect(shouldReturn("sitting", home, near)).toBe(true);
    expect(shouldReturn("walking", home, far)).toBe(false);
    expect(shouldReturn("atStore", home, near)).toBe(false);
    expect(shouldReturn("returning", home, near)).toBe(false);
    expect(awayCount(["atStore", "sitting", "returning"])).toBe(2);
  });
});
