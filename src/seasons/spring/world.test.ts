import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import type { Art, ArtStroke } from "../../draw/art.ts";
import { NavMap } from "../../world/nav.ts";
import { HouseLot } from "../lots.ts";
import { BOUNDS, BUS_SHELTER, rect } from "../layout.ts";
import { HOUSE_STORY_IDS } from "../stories/ids.ts";
import { spring } from "../stories/spring/index.ts";
import type { StoryContext } from "../stories/types.ts";
import { seasonsDefaults } from "../save.ts";
import { routeReaches } from "../stories/spring/world.ts";
import { farmObstacles, farmSeats } from "./farm.ts";
import { grovePlan } from "./grove.ts";
import { JUNCTION } from "./land.ts";
import { defaultRiverParams, RiverShape } from "./river.ts";
import { createBridgeSupport } from "./support.ts";
import { SpringScenery } from "./world.ts";

/** Exercise scenery navigation without constructing its canvas-backed render objects. */
function crossing(irregular: boolean) {
  const shape = new RiverShape(defaultRiverParams()), site = shape.bridgeSite();
  const stroke = (points: number[], width: number): ArtStroke => ({ c: "#83542e", w: width * 64, p: points });
  const px = (along: number) => (along + 0.8) * 64;
  const py = (side: number) => (side + 1.7) * 64;
  const art: Art = {
    w: Math.round((site.span + 1.6) * 64), h: Math.round(3.4 * 64), lw: 12,
    strokes: [irregular
      ? stroke([px(0), py(0), px(site.span * 0.3), py(-0.8), px(site.span * 0.55), py(0.8), px(site.span * 0.8), py(-0.7), px(site.span), py(0)], 0.3)
      : stroke([px(0), py(0), px(site.span), py(0)], 1.5)]
  };
  const support = createBridgeSupport(art, site, (x, z) => {
    const near = shape.nearest(x, z);
    return !!near && near.distance < near.point.width / 2;
  });
  const lots = HOUSE_STORY_IDS.map((id, index) => new HouseLot(index, id));
  let nav: NavMap;
  const scenery: SpringScenery = Object.assign(Object.create(SpringScenery.prototype), {
    shape, support, bridge: { site }, bridgeParams: { v: 3, s: site.s, verified: true },
    host: { nav: () => nav, lots: { wallCapsules: () => [] } }
  });
  nav = new NavMap(BOUNDS, [rect(BUS_SHELTER.x, BUS_SHELTER.z + 0.47, 2.85, 0.63),
    ...farmObstacles(), ...lots.map((lot) => lot.signObstacle)], 0.28, [], scenery.navExtras());
  return { nav, site, support, lots, shape };
}

describe("verified spring bridge navigation", () => {
  for (const irregular of [false, true]) {
    it(`connects both banks and the house request across a ${irregular ? "bent diagonal" : "solid"} v3 deck`, () => {
      const { nav, site, support, lots, shape } = crossing(irregular);
      expect(support.route()).not.toBeNull();
      const farmBank = { x: site.farm.x - site.across.z, z: site.farm.z + site.across.x };
      const emi = { x: lots[0].approach.x - 0.94, z: lots[0].approach.z + 0.42 };
      for (const [a, b] of [[site.community, site.farm], [site.farm, site.community],
        [farmBank, emi], [emi, farmBank], [site.community, farmSeats().field]]) {
        expect(routeReaches(nav, a, b, 0.26), `route ${JSON.stringify(a)} -> ${JSON.stringify(b)}`).toBe(true);
      }
      const riverbank = grovePlan(shape).riverbank;
      for (const [index, lot] of lots.slice(0, 2).entries()) {
        const arrival = index === 0 ? { x: JUNCTION[0] + 0.6, z: JUNCTION[1] - 0.4 }
          : { x: JUNCTION[0] - 0.6, z: JUNCTION[1] - 0.9 };
        expect(routeReaches(nav, arrival, riverbank[index], 0.26)).toBe(true);
        expect(routeReaches(nav, riverbank[index], { x: lot.approach.x - 0.94, z: lot.approach.z + 0.42 }, 0.26)).toBe(true);
      }
      // Verified navigation may never open unsupported water beside the proven route.
      for (let x = site.centre.x - 2; x < site.centre.x + 2; x += 0.1) {
        for (let z = site.centre.z - 1.5; z < site.centre.z + 1.5; z += 0.1) {
          if (!support.supportedAt(x, z)) expect(nav.collides(x, z, 0.26)).toBe(true);
        }
      }
    });
  }

  it("offers Emi's house request with the player beside the farm landing after arrivals", () => {
    const { nav, site, lots } = crossing(false);
    const noop = () => {};
    const person = (x: number, z: number) => ({
      position: new Vector3(x, 0, z), radius: 0.26, root: { visible: true },
      stop: noop, standUp: noop, place(x: number, z: number) { this.position.set(x, 0, z); }
    });
    const residents = lots.map((lot) => person(lot.approach.x - 0.94, lot.approach.z + 0.42));
    const farmer = person(farmSeats().field.x, farmSeats().field.z);
    const save = seasonsDefaults(3);
    const progress = save.stories.spring = { stage: "houses", done: false };
    const ctx = {
      g: { player: person(site.farm.x - site.across.z, site.farm.z + site.across.x) },
      season: "spring", weather: "sun", save, progress,
      resident: (id: string) => residents[HOUSE_STORY_IDS.indexOf(id as typeof HOUSE_STORY_IDS[number])] ?? farmer,
      town: { nav, lots: { slots: lots }, spring: {
        setSigns: noop, setStrawberries: noop, setIrrigation: noop, setBasket: noop,
        spots: () => ({ farmerStart: farmSeats().field, farmField: farmSeats().field })
      } }
    } as unknown as StoryContext;
    spring.sync!(ctx);
    expect(spring.marker(ctx)).toBe("house-lot-1");
  });
});
