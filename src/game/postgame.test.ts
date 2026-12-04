import { describe, expect, it } from "vitest";
import type { Art } from "../draw/art.ts";
import { postgameDefaults, sanitizePostgame, spotRestored, SPOT_IDS, STORY_ID } from "./postgame.ts";
import { defaults, sanitize } from "./save.ts";

const art: Art = { w: 100, h: 100, lw: 9, strokes: [{ c: "#222222", p: [10, 10, 90, 90] }] };

describe("postgame save", () => {
  it("an old save without the section gets every spot unrestored, other progress kept", () => {
    const old = { ...defaults(), gym: { steps: ["festival"], slots: {} } } as Record<string, unknown>;
    delete old.postgame;
    const s = sanitize(JSON.parse(JSON.stringify(old)));
    expect(s.gym.steps).toContain("festival");
    expect(s.postgame).toEqual(postgameDefaults());
    for (const id of SPOT_IDS) expect(spotRestored(s.postgame, id)).toBe(false);
  });

  it("round-trips every activity and keeps them independent", () => {
    const pg = postgameDefaults();
    pg.flowers.designs = [art];
    pg.flowers.beds[2] = 0;
    pg.cat = { art, restored: true };
    const back = sanitizePostgame(JSON.parse(JSON.stringify(pg)));
    expect(back).toEqual(pg);
    expect(SPOT_IDS.filter((id) => spotRestored(back, id))).toEqual(["bed2", "catHouse"]);
  });

  it("drops bed references to missing designs and restored flags without art", () => {
    const back = sanitizePostgame({ flowers: { beds: [5, 0, null], designs: [] }, bus: { restored: true }, cat: { restored: true, art: null } });
    expect(back.flowers.beds.every((b) => b === null)).toBe(true);
    expect(back.bus.restored).toBe(false);
    expect(back.cat.restored).toBe(false);
  });

  it("keeps a redesigned bike restored and book pages by reference, not copies", () => {
    const pg = postgameDefaults();
    const wheel = { art, hub: { x: 50, y: 50 } };
    pg.bike = { design: { rear: wheel, front: wheel, frame: art, seat: { x: 40, y: 20 }, bars: { x: 80, y: 20 } }, restored: true };
    pg.bookstore.art.rabbit = art;
    pg.bookstore.pages[0] = { done: true, items: [{ ref: "rabbit", x: 0.5, y: 0.5, s: 0.6 }], deco: null };
    pg.bookstore.pages[1] = { done: true, items: [{ ref: "rabbit", x: 0.3, y: 0.6, s: 0.5 }, { ref: "nope" as never, x: 0, y: 0, s: 1 }], deco: art };
    const back = sanitizePostgame(JSON.parse(JSON.stringify(pg)));
    expect(back.bike.restored).toBe(true);
    expect(back.bookstore.pages[1].items.map((i) => i.ref)).toEqual(["rabbit"]);
    expect(back.bookstore.finished).toBe(false);
    expect(sanitizePostgame({ bookstore: { ...pg.bookstore, story: "other" } }).bookstore.story).toBe(STORY_ID);
  });
});
