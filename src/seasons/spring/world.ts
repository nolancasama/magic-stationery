import * as THREE from "three";
import type { Art } from "../../draw/art.ts";
import type { Game } from "../../game/game.ts";
import type { Capsule, NavMap } from "../../world/nav.ts";
import { animate } from "../../world/tween.ts";
import type { Season } from "../calendar.ts";
import { carveGround, repaintPaths } from "../gen/ground.ts";
import type { Subject } from "../gen/seeThrough.ts";
import * as L from "../layout.ts";
import type { HouseLots } from "../lots.ts";
import type { SeasonsSave } from "../save.ts";
import type { SceneAssets } from "../scenery.ts";
import type { View } from "../../world/areas/room.ts";
import type { Character } from "../../world/characters.ts";
import type { BridgeParams, FinaleViews, PicnicItem, RiverParams, Seat, SpringSpots, SpringViews, SpringWorld, XZ } from "./api.ts";
import { BridgeView, type BridgeSite } from "./bridge.ts";
import { Farm, farmSeats } from "./farm.ts";
import { grovePlan, SakuraGrove } from "./grove.ts";
import { JUNCTION, PATHS, type Path } from "./land.ts";
import { Picnic } from "./picnic.ts";
import { BANK, defaultRiverParams, RiverShape } from "./river.ts";
import { StrawberryBasket } from "./basket.ts";
import { BridgeDeck } from "./deck.ts";
import { designBridgeOnLand, drawRiverOnLand, type LandscapeHost } from "./landscape.ts";
import { RiverView } from "./water.ts";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** The spring finale's last frame (2026-12-13; tuned from rendered frames). */
const FINALE_PANORAMA: View = { pos: v(-11, 15.5, 9), look: v(3, 0.5, -12) };
const seat = (x: number, z: number, lx: number, lz: number): Seat => ({ x, z, look: { x: lx, z: lz } });

/** What the town gives the spring scenery. */
export interface SpringHost {
  root: THREE.Group;
  assets: SceneAssets;
  ground: THREE.Mesh;
  carve: { value: number };
  windTime: { value: number };
  windStrength: { value: number };
  lots: HouseLots;
  /** Rebuild navigation (river, bridge or houses changed). */
  rebuildNav(): void;
  /** The current navigation (for checking bridge crossings). */
  nav(): NavMap;
  /** Hold the camera on a view during a landscape activity; null returns it to the story's camera. */
  holdCamera(view: View | null, snap?: boolean): void;
}

/**
 * Spring geography and scenery (2026-12-12): the child's river, bridge and sakura grove, the farm and the picnic.
 * Stories drive it through `SpringWorld` (api.ts); the town restores it from the save through `sync`.
 */
export class SpringScenery implements SpringWorld {
  private shape: RiverShape | null = null;
  private river: RiverView | null = null;
  private bridge: BridgeView | BridgeDeck | null = null;
  private grove: SakuraGrove | null = null;
  private readonly farm: Farm;
  private picnic: Picnic | null = null;
  private picnicItems: PicnicItem[] | null = null;
  private riverArt: Art | null = null;
  private bridgeArt: Art | null = null;
  private groveArt: Art | null = null;
  private season: Season = "spring";
  private signs = false;
  private paths: Path[] = [...PATHS];
  private readonly flowTime = { value: 0 };
  private strawberries = { art: null as Art | null, growth: 0, picked: 0 };
  private irrigation = 0;
  private basket: { holder: "character" | "picnic" | null; count: number } = { holder: null, count: 0 };
  private basketView: StrawberryBasket | null = null;

  constructor(private readonly g: Game, private readonly host: SpringHost) {
    this.farm = new Farm(host.assets);
    host.root.add(this.farm.root);
  }

  get riverBuilt() { return !!this.shape; }
  get bridgeBuilt() { return !!this.bridge; }
  get groveBuilt() { return !!this.grove; }

  // ───────────── river ─────────────
  drawRiver() { return drawRiverOnLand(this.landscapeHost()); }

  private landscapeHost(): LandscapeHost {
    return { g: this.g, holdCamera: (view, snap) => this.host.holdCamera(view, snap) };
  }

  async buildRiver(art: Art, params: RiverParams, animate_: boolean) {
    this.clearRiver();
    const shape = this.shape = new RiverShape(params);
    this.riverArt = art;
    carveGround(this.host.ground.geometry, (x, z) => shape.carve(x, z), (x, z) => {
      const near = shape.nearest(x, z, 4);
      if (!near) return 0;
      const t = (near.distance - (near.point.width / 2 - 0.35)) / (BANK + 0.95);
      return THREE.MathUtils.clamp(1 - t, 0, 1);
    });
    this.river = new RiverView(shape, this.host.assets, this.flowTime, () => false);
    this.host.root.add(this.river.group);
    this.farm.setRiver(shape);
    // A walk along the west bank: from the bend up through the meadow.
    const walk = shape.bank(-22.4, -3.6, 1.55, 1.2).map((p) => [p.x, p.z] as const);
    if (walk.length > 1) this.addPath({ points: walk, width: 0.7 });
    this.host.rebuildNav();
    if (!animate_) { this.host.carve.value = 1; return; }
    const start = shape.points.find((p) => p.z > -40)?.s ?? 0;
    this.river.fill.value = start;
    this.river.reveal(0);
    this.host.carve.value = 0;
    await animate(1.4, (k) => { this.host.carve.value = k * k * (3 - 2 * k); });
    const end = shape.points.find((p) => p.x > L.LAND.maxX + 8)?.s ?? shape.length;
    await animate(2.8, (k) => { this.river!.fill.value = start + (end - start + 4) * k; });
    this.river.fill.value = 1e4;
    await animate(0.7, (k) => this.river?.reveal(k));
  }

  private clearRiver() {
    this.river?.group.removeFromParent();
    this.river = null;
    this.shape = null;
  }

  // ───────────── bridge ─────────────
  /** Choose a crossing along the river, then draw the bridge over it from above (landscape mode). */
  async designBridge(): Promise<{ art: Art; params: BridgeParams } | null> {
    if (!this.shape) return null;
    const start = this.shape.bridgeSite().s;
    return designBridgeOnLand(this.landscapeHost(), this.shape, this.host.nav(), start);
  }

  async buildBridge(art: Art, params: BridgeParams | null, animate_: boolean) {
    if (!this.shape) await this.buildRiver(this.riverArt ?? art, defaultRiverParams(), false);
    const shape = this.shape!;
    this.bridge?.group.removeFromParent();
    let site: BridgeSite;
    if (params?.v === 2) {
      // The child's crossing and their top-down drawing (2026-12-13).
      site = shape.siteAt(params.s);
      this.bridge = new BridgeDeck(art, site, this.host.assets);
      const nav = this.host.nav();
      const toTown = nav.route(site.community.x, site.community.z, JUNCTION[0], JUNCTION[1]);
      const toFarm = nav.route(site.farm.x, site.farm.z, L.FARM.minX + 0.6, L.FARM.maxZ - 0.5);
      if (toTown.length) this.addPath({ points: [[site.community.x, site.community.z], ...toTown], width: 0.85 });
      if (toFarm.length) this.addPath({ points: [[site.farm.x, site.farm.z], ...toFarm], width: 0.8 });
    } else {
      // v1 saves: side-view art at the fixed site, as built on 2026-12-12.
      site = shape.bridgeSite();
      this.bridge = new BridgeView(art, site, this.host.assets, params?.v === 1 ? params.rise : undefined);
      this.addPath({ points: [[0.4, -12], [(0.4 + site.community.x) / 2, (site.community.z - 12) / 2], [site.community.x, site.community.z]], width: 0.85 });
      this.addPath({ points: [[site.farm.x, site.farm.z], [L.FARM.minX + 0.6, L.FARM.maxZ - 0.5]], width: 0.8 });
    }
    this.bridgeArt = art;
    this.host.root.add(this.bridge.group);
    this.river?.clearAround(site.centre, site.span / 2 + 0.9);
    this.host.rebuildNav();
    if (animate_) {
      this.bridge.setProgress(0);
      const bridge = this.bridge;
      await animate(2.4, (k) => bridge.setProgress(k));
    }
  }

  /** Where the bridge stands (or would stand by default). */
  private site(): BridgeSite | null {
    return this.bridge?.site ?? this.shape?.bridgeSite() ?? null;
  }

  // ───────────── grove, farm, picnic, signs ─────────────
  async plantGrove(art: Art, animate_: boolean) {
    const shape = this.shape ?? new RiverShape(defaultRiverParams());
    if (!this.grove || this.grove.shape !== shape) {
      this.grove?.dispose();
      this.grove = new SakuraGrove(shape, this.host.assets, this.host.windTime, this.host.windStrength);
      this.host.root.add(this.grove.root);
      this.picnic?.root.removeFromParent();
      this.picnic?.dispose();
      this.picnic = new Picnic(this.grove.plan.blankets, this.host.assets);
      this.host.root.add(this.picnic.root);
      this.picnic.set(this.picnicItems);
    }
    this.groveArt = art;
    this.grove.setArt(art, this.season);
    if (animate_) {
      this.grove.grow();
      await animate(3.4, () => {});
    }
  }

  setStrawberries(art: Art | null, growth: number, picked: number) {
    this.strawberries = { art, growth, picked };
    this.farm.setStrawberries(this.season === "spring" ? art : null, growth, picked);
  }

  setIrrigation(t: number) {
    this.irrigation = THREE.MathUtils.clamp(t, 0, 1);
    this.farm.setIrrigation(this.irrigation);
  }

  setBasket(holder: Character | "picnic" | null, count: number, art: Art | null) {
    this.basket = { holder: holder === "picnic" ? "picnic" : holder ? "character" : null, count: count > 0 && art ? count : 0 };
    const basket = this.basketView ??= new StrawberryBasket(this.host.assets);
    basket.group.removeFromParent();
    basket.set(holder ? count : 0, art);
    if (!holder || !count || !art) return;
    if (holder === "picnic") {
      const plan = this.grove?.plan ?? grovePlan(this.shape ?? new RiverShape(defaultRiverParams()));
      const b = plan.blankets[0] ?? { x: -0.5, z: -16, angle: 0 };
      basket.group.position.set(b.x + 0.35, 0.02, b.z + 0.25);
      basket.group.rotation.set(0, 0, 0);
      basket.group.scale.setScalar(1.1);
      this.host.root.add(basket.group);
    } else {
      // Carried by the handle, hanging just below the right hand.
      basket.group.position.set(0, -0.17, 0.02);
      basket.group.rotation.set(0, 0, 0);
      basket.group.scale.setScalar(1);
      holder.hand.add(basket.group);
    }
  }

  /**
   * The finale (2026-12-13): a low orbit from the river side over the picnic clearing (trees behind the group),
   * then one pull back and up to the town panorama: grove and picnic in front, the river and the child's bridge,
   * the houses and the farm beyond, the hills behind. One continuous path, no cuts.
   */
  finaleViews(): FinaleViews {
    const shape = this.shape ?? new RiverShape(defaultRiverParams());
    const plan = this.grove?.plan ?? grovePlan(shape);
    const blankets = plan.blankets.length ? plan.blankets : [{ x: -0.5, z: -16 }];
    const centre = blankets.reduce((a, b) => ({ x: a.x + b.x / blankets.length, z: a.z + b.z / blankets.length }), { x: 0, z: 0 });
    const near = shape.nearest(centre.x, centre.z, 12);
    // From the centre toward the river (the open side of the clearing).
    const out = near ? { x: -near.point.nx, z: -near.point.nz } : { x: 1, z: 0 };
    const base = Math.atan2(out.x, out.z);
    const orbit = (t: number): View => {
      const a = base + 0.55 - t * 1.0, r = 5.4 - Math.sin(t * Math.PI) * 0.5;
      return { pos: v(centre.x + Math.sin(a) * r, 2.15 + t * 0.35, centre.z + Math.cos(a) * r), look: v(centre.x, 0.62, centre.z) };
    };
    const final = FINALE_PANORAMA;
    const from = orbit(1);
    const pos = new THREE.Vector3(), look = new THREE.Vector3();
    return {
      orbit,
      pull: (t) => {
        const k = t * t * (3 - 2 * t), lift = t * t;
        pos.lerpVectors(from.pos, final.pos, k);
        pos.y = from.pos.y + (final.pos.y - from.pos.y) * lift;
        look.lerpVectors(from.look, final.look, k);
        return { pos: pos.clone(), look: look.clone() };
      }
    };
  }

  setPicnic(items: PicnicItem[] | null) {
    this.picnicItems = items;
    this.picnic?.set(items);
  }

  setSigns(visible: boolean) {
    this.signs = visible;
    this.host.lots.setSignsVisible(visible);
    this.host.rebuildNav();
  }

  // ───────────── restore, season, nav ─────────────
  /** Rebuild permanent landforms from the save (load, reload, month change). Never animates. */
  sync(save: SeasonsSave, season: Season) {
    this.season = season;
    const river = save.creations["spring-river"], params = save.geography.river;
    if (river && params && (river !== this.riverArt || !this.shape)) void this.buildRiver(river, params, false);
    const bridge = save.creations["spring-bridge"];
    if (bridge && this.shape && bridge !== this.bridgeArt) void this.buildBridge(bridge, save.geography.bridge ?? null, false);
    const sakura = save.creations["spring-sakura"];
    if (sakura) void this.plantGrove(sakura, false);
    else if (this.grove) this.grove.setArt(this.groveArt!, season);
    this.farm.setStrawberries(season === "spring" ? this.strawberries.art : null, this.strawberries.growth, this.strawberries.picked);
    if (season !== "spring") this.picnic?.set(null);
    else this.picnic?.set(this.picnicItems);
  }

  /** Time-lapse look between seasons (the grove's colours, the petals); t = 1 is fully `to`. */
  blendSeason(to: Season, t: number) {
    this.grove?.blendTo(to, t);
  }

  setSeason(season: Season) {
    this.season = season;
    if (this.grove && this.groveArt) this.grove.setArt(this.groveArt, season);
    this.farm.setStrawberries(season === "spring" ? this.strawberries.art : null, this.strawberries.growth, this.strawberries.picked);
  }

  navExtras(): { capsules: Capsule[]; openings: Capsule[] } {
    const capsules = this.shape?.capsules() ?? [];
    const openings: Capsule[] = [];
    if (this.bridge) {
      const { community: a, farm: b } = this.bridge.site;
      openings.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, r: 0.55 });
    }
    return { capsules: [...capsules, ...this.host.lots.wallCapsules()], openings };
  }

  /** Walkers stand on the bridge deck; elsewhere the walkable land is level. */
  heightAt(x: number, z: number) { return this.bridge?.heightAt(x, z) ?? 0; }

  private addPath(path: Path) {
    this.paths.push(path);
    const xs = path.points.map((p) => p[0]), zs = path.points.map((p) => p[1]);
    repaintPaths(this.host.ground.geometry, this.paths, {
      minX: Math.min(...xs) - 1.5, maxX: Math.max(...xs) + 1.5, minZ: Math.min(...zs) - 1.5, maxZ: Math.max(...zs) + 1.5
    });
  }

  // ───────────── spots and views ─────────────
  spots(): SpringSpots {
    const shape = this.shape ?? new RiverShape(defaultRiverParams());
    const plan = this.grove?.plan ?? grovePlan(shape);
    const farm = farmSeats();
    const site = this.shape ? this.site() : null;
    return {
      farmerStart: seat(L.FARMER_START.x, L.FARMER_START.z, L.BUS_STOP.x, L.BUS_STOP.z),
      farmField: farm.field,
      harvest: farm.harvest,
      arrivals: [seat(JUNCTION[0] + 0.6, JUNCTION[1] - 0.4, 5, -10), seat(JUNCTION[0] - 0.6, JUNCTION[1] - 0.9, 5, -10), seat(JUNCTION[0] + 1.6, JUNCTION[1] - 1.2, 5, -10)],
      riverbank: plan.riverbank,
      picnic: plan.picnic,
      shelter: plan.shelter,
      benches: plan.benches,
      picnicPlay: plan.blankets.map((b) => ({ x: b.x + 2.2, z: b.z + 1.4 })),
      bridge: site ? { community: site.community, farm: site.farm } : null
    };
  }

  private postcardView(shape: RiverShape, site: BridgeSite) {
    // The river point ~6 m downstream of the bridge (the N-S leg), stood on its farm-side bank.
    let best = shape.points[0];
    for (const p of shape.points) if (Math.abs(p.z - (site.centre.z + 6)) < Math.abs(best.z - (site.centre.z + 6)) && p.x < 12) best = p;
    const out = best.width / 2 + 1.3;
    return { pos: v(best.x - best.nx * out, 2.5, best.z - best.nz * out), look: v(site.centre.x - 0.8, 1.15, site.centre.z - 3.5) };
  }

  get views(): SpringViews {
    const shape = this.shape ?? new RiverShape(defaultRiverParams());
    const site = this.site() ?? shape.bridgeSite();
    const plan = this.grove?.plan ?? grovePlan(shape);
    const lawn: XZ = plan.blankets[0] ?? { x: -0.5, z: -16 };
    return {
      river: { pos: v(-1, 24, 15), look: v(6, 0, -9) },
      bridge: { pos: v(site.centre.x - 1.2, 3.4, site.centre.z + 7.2), look: v(site.centre.x, 0.45, site.centre.z) },
      grove: { pos: v(lawn.x - 6.5, 5.2, lawn.z + 8.5), look: v(lawn.x + 1.2, 1.1, lawn.z - 1.2) },
      // From the farm bank downstream, back up the river: the child's bridge across the water, the sakura
      // grove behind it on the far bank, petals riding the current toward the viewer, the valley beyond.
      postcard: this.postcardView(shape, site),
      farm: { pos: v((L.FARM.minX + L.FARM.maxX) / 2 - 1, 6.5, L.FARM.maxZ + 6.5), look: v((L.FARM.minX + L.FARM.maxX) / 2, 0.3, -12.5) },
      panorama: L.PANORAMA_VIEW
    };
  }

  update(dt: number, wind: number) {
    this.flowTime.value += dt;
    this.grove?.update(dt, wind);
    this.basketView?.face(this.g.engine.camera);
  }

  /** Things the camera keeps in sight besides people: the picnic blankets and their food while set. */
  subjects(): { key: object; at: Subject }[] {
    if (!this.picnic || !this.picnicItems?.length || this.season !== "spring") return [];
    return this.picnicSubjects;
  }

  private get picnicSubjects() {
    const plan = this.grove?.plan;
    if (!plan) return [];
    if (this.picnicKeys.length !== plan.blankets.length) {
      this.picnicKeys = plan.blankets.map((b) => ({ key: b, at: { x: b.x, y: 0, z: b.z, height: 0.7 } }));
    }
    return this.picnicKeys;
  }
  private picnicKeys: { key: object; at: Subject }[] = [];

  state() {
    return {
      river: this.riverBuilt, bridge: this.bridgeBuilt, grove: this.groveBuilt, signs: this.signs,
      rise: this.bridge?.rise ?? null, farm: this.farm.state(), picnic: this.picnicItems?.length ?? 0,
      irrigation: this.irrigation, basket: this.basket,
      bridgeSite: this.shape ? this.site() : null
    };
  }

  dispose() {
    this.grove?.dispose();
    this.picnic?.dispose();
  }
}
