import * as THREE from "three";
import type { Art } from "../../draw/art.ts";
import type { Game } from "../../game/game.ts";
import { townDrawSpot } from "../../game/town/common.ts";
import * as L from "../layout.ts";
import type { BridgeParams, PicnicItem, Problem, RiverParams, SpringSpots, SpringViews, SpringWorld } from "./api.ts";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const seat = (x: number, z: number, lx: number, lz: number) => ({ x, z, look: { x: lx, z: lz } });

/**
 * Spring world. INTERFACE STUB (2026-12-12): behaviour is minimal so the story chain can run end to end;
 * the visual pass replaces the internals (not the API) with the river, bridge, grove, farm and picnic scenery.
 */
export class SpringScenery implements SpringWorld {
  riverBuilt = false;
  bridgeBuilt = false;
  groveBuilt = false;
  strawberries = { art: null as Art | null, growth: 0, picked: 0 };
  picnic: PicnicItem[] | null = null;
  signs = false;

  readonly views: SpringViews = {
    river: { pos: v(-2, 20, 16), look: v(6, 0, -10) },
    bridge: { pos: v(4.2, 4.2, 0.5), look: v(5.4, 0.6, -12) },
    grove: { pos: v(-4, 6.5, -6), look: v(1.5, 0.8, -16.5) },
    postcard: { pos: v(-6.5, 4.6, -6.5), look: v(4, 1.2, -15) },
    farm: { pos: v(12, 9, 0), look: v(14, 0, -12.5) },
    panorama: L.PANORAMA_VIEW
  };

  /** Called by the town when navigation must be rebuilt. */
  onChange: () => void = () => {};

  constructor(private readonly g: Game) {}

  async drawRiver(): Promise<{ art: Art; params: RiverParams } | null> {
    const { artFromDrawing } = await import("../../draw/art.ts");
    const out = await this.g.drawFree(townDrawSpot("seasons-river", L.FARMER_START, this.views.river), {
      title: "Draw a river!", ja: "かわを かこう！", say: "Draw a river!", validate: () => null
    });
    if (!out) return null;
    return { art: artFromDrawing(out.drawing), params: { v: 1, offsets: new Array(L.RIVER_OFFSETS).fill(0) } };
  }

  async buildRiver(_art: Art, _params: RiverParams, _animate: boolean) { this.riverBuilt = true; this.onChange(); }
  checkBridge(_art: Art): Problem | null { return null; }
  async buildBridge(_art: Art, _animate: boolean): Promise<BridgeParams> { this.bridgeBuilt = true; this.onChange(); return { v: 1, rise: 0.2 }; }
  async plantGrove(_art: Art, _animate: boolean) { this.groveBuilt = true; }
  setStrawberries(art: Art | null, growth: number, picked: number) { this.strawberries = { art, growth, picked }; }
  setPicnic(items: PicnicItem[] | null) { this.picnic = items; }
  setSigns(visible: boolean) { this.signs = visible; }

  spots(): SpringSpots {
    const m = L.HANAMI_MEADOW;
    const cx = (m.minX + m.maxX) / 2, cz = (m.minZ + m.maxZ) / 2;
    const look = { x: cx + 1, z: cz };
    return {
      farmerStart: seat(L.FARMER_START.x, L.FARMER_START.z, -5.45, 6),
      farmField: seat(14, -12.5, 14, -14),
      harvest: [seat(12.4, -11.2, 12.4, -12.4), seat(14, -11.2, 14, -12.4), seat(15.6, -11.2, 15.6, -12.4)],
      arrivals: [seat(-3.5, 2.2, 4, -6), seat(-2.2, 1.6, 4, -6), seat(-4.6, 1.4, 4, -6)],
      riverbank: [seat(2.2, -13.5, 6, -13.5), seat(2.4, -15.2, 6, -15.2), seat(1.8, -17, 6, -17)],
      picnic: [seat(0.4, -15.2, cx + 0.5, -15.9), seat(1.6, -15.4, cx + 0.5, -15.9), seat(0.9, -16.6, cx + 0.5, -15.9),
        seat(-0.6, -17.6, cx, -18.3), seat(0.6, -18.9, cx, -18.3)],
      shelter: [seat(-2, -14, look.x, look.z), seat(-2.4, -15.4, look.x, look.z), seat(-1.8, -16.8, look.x, look.z)],
      benches: [seat(2.6, -12.4, 6, -12.4), seat(2.2, -19.6, 6, -19.6)],
      bridge: this.riverBuilt ? { community: { x: 2.9, z: -12 }, farm: { x: 8, z: -12 } } : null
    };
  }

  state() {
    return { river: this.riverBuilt, bridge: this.bridgeBuilt, grove: this.groveBuilt,
      strawberries: { growth: this.strawberries.growth, picked: this.strawberries.picked, art: !!this.strawberries.art },
      picnic: this.picnic?.length ?? 0, signs: this.signs };
  }

  update(_dt: number) {}
  dispose() {}
}
