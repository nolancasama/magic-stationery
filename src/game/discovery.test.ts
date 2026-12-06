import { describe, expect, it } from "vitest";
import type { Art } from "../draw/art.ts";
import { discoveries } from "./discovery.ts";
import { STORY_ID, storyProgressDefaults } from "./postgame.ts";
import { defaults, PRODUCT_KINDS, TOY_KINDS, type SaveData } from "./save.ts";

const art: Art = { w: 40, h: 45, lw: 9, strokes: [{ c: "#ff0044", p: [10, 10, 20, 20] }] };
const states = (save: SaveData) => Object.fromEntries(discoveries(save).map(({ id, state }) => [id, state]));

describe("postgame discoveries", () => {
  it("omits fresh saves and pre-festival progress, including older shop progress", () => {
    const save = defaults();
    expect(discoveries(save)).toEqual([]);
    save.toys.steps.push("top");
    save.postgame.bus.art = art;
    expect(discoveries(save)).toEqual([]);
  });

  it("lists seven available activities after the festival", () => {
    const save = defaults();
    save.gym.steps.push("festival");
    expect(states(save)).toEqual({
      toys: "not-started", graphics: "not-started", books: "not-started", flowers: "not-started",
      bus: "not-started", cat: "not-started", bike: "not-started"
    });
  });

  it("uses saved drawings and completion independently, and moves the grouped flower marker", () => {
    const save = defaults();
    save.gym.steps.push("festival");
    const firstFlower = discoveries(save).find(({ id }) => id === "flowers")?.at;
    save.toys.steps.push("top");
    save.graphics.steps.push("sign", ...PRODUCT_KINDS);
    const book = storyProgressDefaults();
    book.pages[0].deco = art;
    save.postgame.bookstore.stories["hungryPanda.v1"] = book;
    save.postgame.flowers = { beds: [0, null, null, null, null, null], designs: [art] };
    save.postgame.bus.art = art;
    save.postgame.cat = { restored: true, art };
    expect(states(save)).toEqual({
      toys: "started", graphics: "done", books: "started", flowers: "started",
      bus: "started", cat: "done", bike: "not-started"
    });
    expect(discoveries(save).find(({ id }) => id === "flowers")?.at).not.toEqual(firstFlower);
  });

  it("keeps every restored activity in the journal", () => {
    const save = defaults();
    save.gym.steps.push("festival");
    save.toys.steps.push(...TOY_KINDS);
    save.graphics.steps.push("sign", ...PRODUCT_KINDS);
    const pg = save.postgame;
    pg.flowers = { beds: [0, 0, 0, 0, 0, 0], designs: [art] };
    pg.bus = { art, restored: true, passenger: "bench" };
    pg.cat = { art, restored: true };
    const wheel = { art, hub: { x: 20, y: 20 } };
    pg.bike = { restored: true, design: { rear: wheel, front: wheel, frame: art, seat: wheel.hub, bars: wheel.hub } };
    const book = storyProgressDefaults();
    book.pages.forEach((page) => { page.done = true; });
    book.finished = pg.bookstore.restored = true;
    pg.bookstore.stories[STORY_ID] = book;
    expect(Object.values(states(save))).toEqual(Array(7).fill("done"));
  });
});
