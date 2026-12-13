/**
 * Summer scenery (2026-12-13): the child's lake, the matsuri ground, lanterns, evening light and fireworks.
 * Stories drive it through `SummerWorld` (api.ts); the town restores it from the save through `sync`.
 *
 * INTERIM (frozen API, state only): the visuals are being built in parallel. Everything here keeps the documented
 * behaviour (promises resolve, state is kept, spots are valid) so the story can run against it.
 */
import * as THREE from "three";
import type { Art } from "../../draw/art.ts";
import type { Game } from "../../game/game.ts";
import type { View } from "../../world/areas/room.ts";
import type { Character } from "../../world/characters.ts";
import type { Capsule } from "../../world/nav.ts";
import { wait } from "../../world/tween.ts";
import type { Season } from "../calendar.ts";
import type { SeasonsSave } from "../save.ts";
import type { FireworkOptions, FireworkViews, LakeParams, Seat, StallItem, SummerSpots, SummerViews, SummerWorld, XZ, YukataDesign } from "./api.ts";
import { FESTIVAL_ENTRY, festivalSeats, STALLS, stallFront, stallKeeper } from "./festivalPlan.ts";
import { decodeLake, defaultLakeParams, lakeSeats, type LakeMask } from "./lake.ts";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export interface SummerHost {
  root: THREE.Group;
  rebuildNav(): void;
  holdCamera(view: View | null, snap?: boolean): void;
}

export class SummerScenery implements SummerWorld {
  private mask: LakeMask | null = null;
  private stalls: { items: StallItem[]; open: boolean } | null = null;
  private lanterns = false;
  private evening = 0;
  private readonly swimmers = new Map<Character, { spot: XZ; ring: boolean }>();
  private readonly yukata = new Set<Character>();
  private readonly carrying = new Map<Character, string>();
  private fireworks = 0;

  readonly views: SummerViews = {
    lake: { pos: v(27, 17, 2), look: v(27.5, 0, -16) },
    stalls: { pos: v(26, 4.6, 2.5), look: v(26, 1.2, -7.5) },
    festival: { pos: v(25.5, 2.6, 0.5), look: v(27, 4, -16) }
  };

  constructor(readonly g: Game, readonly host: SummerHost) {}

  get lakeBuilt() { return !!this.mask; }

  async drawLake(): Promise<{ art: Art; params: LakeParams } | null> {
    // Interim: the default lake (the landscape tool replaces this).
    const art: Art = { w: 40, h: 30, lw: 9, strokes: [{ c: "#3d8ea0", p: [4, 15, 20, 6, 36, 15, 20, 25, 4, 15] }] };
    return { art, params: defaultLakeParams() };
  }

  async buildLake(params: LakeParams, animate: boolean) {
    this.mask = decodeLake(params);
    this.host.rebuildNav();
    if (animate) await wait(1);
  }

  setSwimmer(c: Character, spot: XZ | false, ring: Art | null) {
    if (spot === false) { this.swimmers.delete(c); return; }
    this.swimmers.set(c, { spot, ring: !!ring });
    c.root.position.set(spot.x, 0, spot.z);
  }

  setRingDisplay(_art: Art | null) {}

  setStalls(items: StallItem[] | null, open: boolean) {
    this.stalls = items ? { items: items.slice(0, 3), open } : null;
    this.host.rebuildNav();
  }

  setLanterns(visible: boolean) { this.lanterns = visible; }
  setEvening(t: number) { this.evening = Math.max(0, Math.min(1, t)); }
  carryFood(c: Character, item: StallItem | null) { if (item) this.carrying.set(c, item.label); else this.carrying.delete(c); }
  setYukata(c: Character, design: YukataDesign | null) { if (design) this.yukata.add(c); else this.yukata.delete(c); }

  async launchFirework(_art: Art, _options?: FireworkOptions) {
    this.fireworks++;
    await wait(1.5);
  }

  get fireworkSky() {
    const c = this.mask?.centroid() ?? { x: 27.5, z: -17 };
    return { x: c.x, y: 14, z: c.z - 2 };
  }

  fireworkViews(): FireworkViews {
    const crowd0: View = { pos: v(26, 1.6, -2.2), look: v(26, 1.5, -6.5) };
    const crowd1: View = { pos: v(26, 1.4, -2.6), look: v(27, 8, -16) };
    const pull1: View = { pos: v(14, 15, 8), look: v(27, 6, -15) };
    const lerp = (a: View, b: View, t: number): View => ({ pos: a.pos.clone().lerp(b.pos, t), look: a.look.clone().lerp(b.look, t) });
    return { crowd: (t) => lerp(crowd0, crowd1, t), pull: (t) => lerp(crowd1, pull1, t) };
  }

  spots(): SummerSpots {
    const lake = this.mask ? lakeSeats(this.mask) : lakeSeats(decodeLake(defaultLakeParams()));
    const festival = festivalSeats();
    const sky = this.fireworkSky;
    const lookSky = (p: XZ): Seat => ({ x: p.x, z: p.z, look: { x: sky.x, z: sky.z } });
    const southShore = lake.lakeShore.filter((s) => s.z > lake.centre.z).slice(0, 6);
    return {
      lakeShore: lake.lakeShore, lakeSit: lake.lakeSit, lakeWalk: lake.lakeWalk, swim: lake.swim, entry: lake.entry,
      stallFront: STALLS.map((_, i) => stallFront(i)), stallKeeper: STALLS.map((_, i) => stallKeeper(i)),
      festival,
      viewing: [...southShore, ...festival].map(lookSky),
      playerViewing: lookSky({ x: 26.1, z: -5.4 }),
      festivalEntry: FESTIVAL_ENTRY
    };
  }

  /** Lake (as row runs) and stalls block walking. */
  navExtras(): { capsules: Capsule[] } {
    const capsules: Capsule[] = [];
    const m = this.mask;
    if (m) {
      for (let r = 0; r < m.rows; r++) {
        let start = -1;
        for (let c = 0; c <= m.cols; c++) {
          const wet = c < m.cols && m.at(c, r);
          if (wet && start < 0) start = c;
          if (!wet && start >= 0) {
            const a = m.centre(start, r), b = m.centre(c - 1, r);
            capsules.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, r: m.cell * 0.5 });
            start = -1;
          }
        }
      }
    }
    if (this.stalls) for (const s of STALLS) capsules.push({ ax: s.x - 0.9, az: s.z, bx: s.x + 0.9, bz: s.z, r: 0.55 });
    return { capsules };
  }

  /** Restores permanent summer creations (the lake stays in every season once made). */
  sync(save: SeasonsSave, _season: Season) {
    const lake = save.geography.lake;
    if (lake && !this.mask) this.mask = decodeLake(lake);
    if (!lake) this.mask = null;
  }

  setSeason(season: Season) {
    if (season !== "summer") this.setEvening(0);
  }

  update(_dt: number) {}

  state() {
    return {
      lake: this.mask ? { built: true, area: this.mask.area } : { built: false, area: 0 },
      stalls: this.stalls ? { count: this.stalls.items.length, open: this.stalls.open, labels: this.stalls.items.map((i) => i.label) } : null,
      lanterns: this.lanterns, evening: this.evening, swimmers: this.swimmers.size, yukata: this.yukata.size,
      carrying: this.carrying.size, fireworks: this.fireworks
    };
  }

  dispose() {}
}
