import * as THREE from "three";
import type { Art } from "../draw/art.ts";
import type { Game } from "../game/game.ts";
import type { View } from "../world/areas/room.ts";
import { Parts, type Col } from "../world/parts.ts";
import { NavMap, type Rect } from "../world/nav.ts";
import { animSpeed } from "../world/tween.ts";
import type { Season } from "./calendar.ts";
import type { HouseModel } from "./gen/house.ts";
import { buildMountain, buildRidge, type Ridge } from "./gen/mountain.ts";
import { SEASON_PALETTE } from "./gen/season.ts";
import { applySeeThrough, SeeThroughDiscs, type Subject } from "./gen/seeThrough.ts";
import { applySnowCover, snowUniform } from "./gen/snowCover.ts";
import * as L from "./layout.ts";
import { SLED_HILL } from "./winter/layout.ts";
import { WinterScenery } from "./winter/world.ts";
import { DISTRICT_PATHS } from "./winter/resort.ts";
import type { ScarfLook } from "./winter/api.ts";
import { HouseLots } from "./lots.ts";
import type { SeasonsSave } from "./save.ts";
import { addDistantHills, addSky, countryScene, SceneAssets } from "./scenery.ts";
import { seasonLighting } from "./gen/season.ts";
import { addSeasonDecor } from "./gen/seasonDecor.ts";
import { TownWeather } from "./weather.ts";
import type { Character } from "../world/characters.ts";
import type { DrawnBus } from "../world/town/bus.ts";
import { ContactShadows } from "./gen/contactShadows.ts";
import { SpringScenery } from "./spring/world.ts";
import { SummerScenery } from "./summer/world.ts";
import { addGroundDecor } from "./gen/decor.ts";
import { applyCarve, buildGroundGeometry } from "./gen/ground.ts";
import { farmObstacles } from "./spring/farm.ts";
import { TownTrail, TRAIL_PATHS } from "./autumn/trail.ts";
import { trailShapes } from "./autumn/valley.ts";
import { outerHillHeight } from "./scenery.ts";

interface LandRidge { art: Art; model: Ridge }

const DRY_SPECULAR = new THREE.Color("#101010");
const WET_SPECULAR = new THREE.Color("#777e89");
const SEEDLING_TINT: Record<Season, string> = {
  spring: "#94bc66", summer: "#70a558", autumn: "#a6aa65", winter: "#849978"
};

function center({ minX, maxX, minZ, maxZ }: Rect) {
  return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
}

/** Low horizontal panels keep the navigation plane at y = 0. */
function patch(parts: Parts, r: Rect, top: number, color: Col) {
  const { x, z } = center(r);
  parts.box(r.maxX - r.minX, 0.04, r.maxZ - r.minZ, color, { p: [x, top - 0.02, z] });
}

const BLEND_COLOUR = new THREE.Color();

export class SeasonsTown {
  readonly scene = countryScene();
  readonly root = new THREE.Group();
  nav: NavMap;
  readonly ground: THREE.Mesh;
  readonly busStop = new THREE.Group();
  readonly weather: TownWeather;
  readonly lots: HouseLots;
  /** Spring geography and scenery the story chain drives (`spring/api.ts`). */
  readonly spring: SpringScenery;
  /** Summer lake, matsuri and fireworks the summer story drives (`summer/api.ts`). */
  readonly summer: SummerScenery;
  /** The mountain trail into Waterfall Valley and its creek (2026-12-28 autumn). */
  readonly trail: TownTrail;
  /** The winter district: ski resort, snowmen and the snow festival (2026-12-28 winter). */
  readonly winter: WinterScenery;
  private readonly assets = new SceneAssets();
  private readonly shadows: ContactShadows;
  private readonly lighting = seasonLighting(this.scene);
  private readonly setHills: (season: Season) => void;
  private readonly decor: ReturnType<typeof addSeasonDecor>;
  private readonly civicMaterial = this.assets.own(applySnowCover(new THREE.MeshLambertMaterial({ vertexColors: true })));
  /** 0 before the river's channel sinks, 1 once it has (animated by the river cinematic). */
  private readonly carve = { value: 1 };
  private readonly groundPaint = this.assets.own(applyCarve(applySnowCover(new THREE.MeshPhongMaterial()), this.carve));
  private readonly parkPaint = applySnowCover(this.colored());
  private readonly windTime = { value: 0 };
  private readonly windStrength = { value: 0 };
  private readonly foliagePaint = applySeeThrough(this.sway(applySnowCover(this.colored())), 1);
  private readonly seedlingPaint = applySnowCover(this.colored());
  private readonly ridges: (LandRidge | undefined)[] = [];
  private winterMountain?: { art: Art; model: ReturnType<typeof buildMountain>; rise: number };
  private season: Season = "spring";
  private generatorSnow = 0;
  private festivalDecor: string | null = null;
  private groundDecor?: ReturnType<typeof addGroundDecor>;

  private readonly people: THREE.Vector3[] = [];
  private readonly onDeck = new Set<Character>();
  private lastFrame = performance.now();

  private readonly engine: Game["engine"];

  constructor(g: Game) {
    this.engine = g.engine;
    this.root.name = "four-seasons-town";
    this.scene.add(this.root);
    addSky(this.root, this.assets, [
      [-57, 20, -86, 38], [-24, 22, -94, 23], [16, 28, -107, 36], [51, 19, -77, 30]
    ]);
    this.weather = new TownWeather(this.scene, this.root);
    this.lots = new HouseLots(g, this.root, this.assets);
    // One varied surface (2026-12-11 aesthetic pass): vertex-colour grass shades, worn paths, rolling fields outside.
    this.groundPaint.vertexColors = true;
    this.ground = new THREE.Mesh(this.assets.own(buildGroundGeometry(7)), this.groundPaint);
    this.root.add(this.ground);
    this.ground.name = "seasons-ground";
    this.spring = new SpringScenery(g, {
      root: this.root, assets: this.assets, ground: this.ground, carve: this.carve,
      windTime: this.windTime, windStrength: this.windStrength, lots: this.lots, rebuildNav: () => this.rebuildNav(),
      nav: () => this.nav,
      pathNav: () => this.makeNav(true),
      extraPaths: () => [...(this.summer?.currentPaths ?? []), ...TRAIL_PATHS, ...DISTRICT_PATHS],
      pathsChanged: () => this.pathsChanged(),
      setPlantOverrides: (overrides) => this.decor?.setPlantOverrides(overrides),
      holdCamera: (view, snap) => {
        this.cameraHold = view;
        if (view) g.focus(view, snap);
      }
    });
    this.summer = new SummerScenery(g, {
      root: this.root, assets: this.assets, ground: this.ground, weather: this.weather, rebuildNav: () => this.rebuildNav(),
      springPaths: () => this.spring.paintedPaths,
      pathsChanged: () => this.pathsChanged(false),
      swimNav: () => this.swimNav,
      holdCamera: (view, snap) => {
        this.cameraHold = view;
        if (view) g.focus(view, snap);
      }
    });
    this.trail = new TownTrail(this.assets, outerHillHeight, trailShapes(this.assets));
    this.root.add(this.trail.root);
    this.winter = new WinterScenery(this.root);
    this.nav = this.makeNav();
    this.groundDecor = addGroundDecor(this.root, this.assets);
    this.pathsChanged();
    this.shadows = new ContactShadows(this.root, this.assets);
    this.setHills = addDistantHills(this.root, this.assets);
    this.buildStreets();
    this.decor = addSeasonDecor(this.root, this.assets, this.windTime, this.windStrength);
    this.setSeason("spring");
  }

  setSeason(season: Season) {
    this.season = season;
    const palette = SEASON_PALETTE[season];
    this.groundPaint.color.set(palette.ground);
    this.parkPaint.color.set(palette.grass);
    this.seedlingPaint.color.set(SEEDLING_TINT[season]);
    this.foliagePaint.color.set(palette.grass);
    this.weather.setSeason(season);
    this.lighting.setSeason(season);
    this.setHills(season);
    this.decor.setSeason(season);
    this.spring.setSeason(season);
    this.summer.setSeason(season);
    this.trail.setSeason(season);
    this.winter.setSeason(season, snowUniform.value);
    this.updateGeneratorSeason(snowUniform.value);
  }

  private readonly seeThrough = new SeeThroughDiscs();
  private readonly subjects: { key: object; at: Subject }[] = [];
  private readonly viewport = new THREE.Vector2();

  /** A landscape activity holds the camera here (the controller's follow camera yields to it). */
  cameraHold: View | null = null;
  private blend: { from: Season; to: Season; t: number } | null = null;
  private lapse: number | null = null;

  /**
   * The seasonal time-lapse (2026-12-13): the land eases from one season's look to the next (`t` 0…1) without
   * changing the saved month. At t = 1 the town is fully in `to`; the story then saves the month as usual.
   */
  blendSeason(from: Season, to: Season, t: number) {
    if (t >= 1) {
      this.blend = null;
      if (this.season !== to) this.setSeason(to);
      return;
    }
    if (this.season !== from) this.setSeason(from);
    this.blend = { from, to, t: Math.max(0, t) };
    const a = SEASON_PALETTE[from], b = SEASON_PALETTE[to];
    this.parkPaint.color.set(a.grass).lerp(BLEND_COLOUR.set(b.grass), t);
    this.foliagePaint.color.set(a.grass).lerp(BLEND_COLOUR.set(b.grass), t);
    this.spring.blendSeason(to, t);
  }

  /**
   * Fast days during the time-lapse (2026-12-13 fs8): `clock` is the day clock (0 midnight, 0.5 noon; whole numbers
   * count days). Sky, light, lit windows, sun, moon and cloud speed follow it; null restores the ordinary sky.
   */
  timeLapse(clock: number | null) {
    this.lapse = clock;
    this.weather.setDayClock(clock);
  }

  get lapsePhase() { return this.lapse; }

  get wind() { return this.weather.wind; }

  /** Soft contact shadows under the people and the bus, plus the built houses (once a frame, one draw call). */
  updateShadows(characters: readonly Character[], bus: DrawnBus | null) {
    // Spring scenery and walkers' height (the bridge deck) ride on this once-a-frame call (2026-12-12).
    this.people.length = 0;
    for (const c of characters) {
      if (!c.root.parent || !c.root.visible) continue;
      // Only walkers on the deck (or just off it) are lifted; bus boarding owns the height elsewhere.
      const deck = this.spring.heightAt(c.root.position.x, c.root.position.z);
      if (deck > 0) { c.root.position.y = deck; this.onDeck.add(c); }
      else if (this.onDeck.delete(c)) c.root.position.y = 0;
      this.people.push(c.root.position);
    }
    const dt = Math.min(0.1, (performance.now() - this.lastFrame) / 1000);
    this.lastFrame = performance.now();
    this.spring.update(dt, this.wind);
    this.summer.update(dt);
    // Camera see-through: everyone in view, plus the picnic while it is laid out.
    this.subjects.length = 0;
    for (const c of characters) {
      if (c.root.parent && c.root.visible) this.subjects.push({ key: c, at: { x: c.root.position.x, y: c.root.position.y, z: c.root.position.z, height: 1.3 * (c.look.scale ?? 1) } });
    }
    this.subjects.push(...this.spring.subjects());
    this.seeThrough.update(dt, this.engine.camera, this.engine.renderer.getDrawingBufferSize(this.viewport), this.subjects);
    for (const c of characters) this.shadows.character(c.root, 0.62 * (c.look.scale ?? 1), 0.5 * (c.look.scale ?? 1));
    this.shadows.bus(this.scene, bus);
    for (const { home, x, z } of this.lots.slots) if (home) this.shadows.add(x, z, home.model.size.w * 1.18, home.model.size.d * 1.25);
    this.shadows.flush();
  }

  private updateGeneratorSeason(snow: number) {
    this.generatorSnow = snow;
    for (const ridge of this.ridges) ridge?.model.setSeason(this.season, snow);
    this.winterMountain?.model.setSeason(this.season, snow);
    this.lots.setSeason(this.season, snow);
    this.winter?.resort.setSeason(this.season, snow);
  }

  update(dt: number, player: THREE.Vector3) {
    this.weather.update(dt);
    this.trail.update(dt);
    this.winter.update(dt);
    this.lighting.applyWeather();
    this.decor.update();
    const mountain = this.winterMountain;
    if (mountain && mountain.rise < 1) {
      mountain.rise = Math.min(1, mountain.rise + dt * animSpeed() / 2.5);
      const eased = mountain.rise * mountain.rise * (3 - 2 * mountain.rise);
      mountain.model.group.position.y = -(1 - eased) * mountain.model.validation.height;
    }
    this.windTime.value += dt;
    this.windStrength.value = this.wind;
    const wetness = this.weather.wetness;
    this.groundPaint.color.set(SEASON_PALETTE[this.season].ground);
    if (this.blend) this.groundPaint.color.lerp(BLEND_COLOUR.set(SEASON_PALETTE[this.blend.to].ground), this.blend.t);
    this.groundPaint.color.multiplyScalar(1 - wetness * 0.33);
    this.groundPaint.specular.copy(DRY_SPECULAR).lerp(WET_SPECULAR, wetness);
    this.groundPaint.shininess = 18 + wetness * 35;
    const snow = Math.floor(snowUniform.value * 32) / 32;
    if (snow !== this.generatorSnow) this.updateGeneratorSeason(snow);
    this.lots.update(dt, player, this.weather.currentKind, wetness);
  }

  syncDrawings(save: SeasonsSave, preview?: { index: number; model: HouseModel }) {
    this.decor.setCreations(save.creations);
    for (let index = 0; index < L.RIDGES.length; index++) this.syncRidge(index, save.mountains[index]);
    const mountain = save.creations["winter-mountain"];
    if (mountain) this.installWinterMountain(mountain);
    else if (this.winterMountain) {
      this.winterMountain.model.group.removeFromParent();
      this.winterMountain.model.dispose();
      this.winterMountain = undefined;
      this.weather.setMountainSnowArea(null);
    }
    this.lots.sync(save.houses, preview);
    this.spring.sync(save, this.season, !!preview);
    this.summer.sync(save, this.season);
    this.winter.sync(save, this.season, savedScarfLook(save));
    this.rebuildNav();
    this.weather.setSeasonalTrees([]);
  }

  /** Walls, the bus shelter, the farm, visible signs; the river as capsules with the bridge as an opening. */
  private makeNav(forPaths = false, swimming = false) {
    const fixed = [L.rect(L.BUS_SHELTER.x, L.BUS_SHELTER.z + 0.47, 2.85, 0.63), ...farmObstacles(), ...L.NORTH_EDGE_BLOCKS,
      // 2026-12-28 winter: the sledding hill is ridden in the sled run, not walked on.
      L.rect(SLED_HILL.x, SLED_HILL.z, SLED_HILL.radiusX * 1.3, SLED_HILL.radiusZ * 1.3)];
    // The summer scenery exists only after the spring scenery's first nav build (constructor order).
    // Spring branches terminate on their own banks and at the farm gate. Their reconstruction must not
    // depend on whether later summer scenery or temporary sale signs have been restored yet.
    const spring = this.spring.navExtras(forPaths), summer = forPaths ? [] : this.summer?.navExtras(!swimming).capsules ?? [];
    return new NavMap(L.BOUNDS, [...fixed, ...(forPaths ? [] : [...this.lots.obstacles(), ...this.storyObstacles, ...(this.winter?.obstacles() ?? [])])], 0.28, [], { ...spring, capsules: [...(spring.capsules ?? []), ...summer] });
  }

  /** Seasonal story furniture that blocks walking (the autumn clothes stall, 2026-12-28); call rebuildNav after. */
  storyObstacles: Rect[] = [];

  /** The nav with the lake walkable, for the swimming player (2026-12-16); null without a lake. */
  swimNav: NavMap | null = null;

  rebuildNav() {
    this.nav = this.makeNav();
    this.swimNav = this.summer?.lakeBuilt ? this.makeNav(false, true) : null;
  }

  private pathsChanged(repaintSummer = true) {
    // Construction callbacks may arrive before SummerScenery or ground decor exists.
    const paths = [...this.spring?.currentPaths ?? [], ...this.summer?.currentPaths ?? []];
    this.groundDecor?.setPaths(paths);
    this.weather.setPaths(paths);
    if (this.spring?.groveBuilt) this.spring.refreshVegetation();
    if (this.lots.setPaths(paths) && this.spring) this.rebuildNav();
    if (repaintSummer && this.summer?.currentPaths.length) this.summer.repaintSpringPaths();
  }

  mountainView() { return L.MOUNTAIN_VIEW; }

  /** Selects a seasonal decoration set when the festival story is ready to provide one. */
  setFestivalDecor(kind: string | null) {
    this.festivalDecor = kind;
  }

  /** Validate before publishing or saving; a bad drawing leaves the current mountain intact. */
  installWinterMountain(art: Art, rising = false): boolean {
    if (this.winterMountain?.art === art) return true;
    const model = buildMountain(art, { ...L.WINTER_MOUNTAIN, seed: 81 });
    if (!model.validation.ok) { model.dispose(); return false; }
    this.winterMountain?.model.group.removeFromParent();
    this.winterMountain?.model.dispose();
    model.group.position.set(L.WINTER_MOUNTAIN.x, rising ? -model.validation.height : 0, L.WINTER_MOUNTAIN.z);
    model.setSeason(this.season, this.generatorSnow);
    this.root.add(model.group);
    this.winterMountain = { art, model, rise: rising ? 0 : 1 };
    this.weather.setMountainSnowArea(new THREE.Box3(
      new THREE.Vector3(L.WINTER_MOUNTAIN.x - model.validation.width / 2, 0, L.WINTER_MOUNTAIN.z - L.WINTER_MOUNTAIN.depth / 2),
      new THREE.Vector3(L.WINTER_MOUNTAIN.x + model.validation.width / 2, model.validation.height, L.WINTER_MOUNTAIN.z + L.WINTER_MOUNTAIN.depth / 2)
    ));
    return true;
  }

  private syncRidge(index: number, art: Art | null) {
    const active = this.ridges[index];
    if (active && active.art === art) return true;
    active?.model.group.removeFromParent();
    active?.model.dispose();
    this.ridges[index] = undefined;
    if (!art) return false;
    const { z, profile } = L.RIDGES[index];
    const model = buildRidge(art, {
      width: profile[profile.length - 1][0] - profile[0][0], height: Math.max(...profile.map(([, y]) => y)),
      depth: 13 - index * 2, seed: index + 1
    });
    model.group.name = `seasons-mountain-${index}`;
    model.group.position.z = z;
    model.setSeason(this.season, this.generatorSnow);
    model.group.traverse((object) => {
      if (object instanceof THREE.Mesh) applySnowCover(object.material);
    });
    this.ridges[index] = { art, model };
    this.root.add(model.group);
    return true;
  }

  state() {
    const palette = SEASON_PALETTE[this.season];
    return {
      season: this.season, ground: palette.ground, wind: this.wind, festivalDecor: this.festivalDecor,
      mountain: this.winterMountain ? { built: true, rise: this.winterMountain.rise,
        ...this.winterMountain.model.validation } : { built: false, rise: 0 },
      ridges: L.RIDGES.map((_, index) => ({ built: !!this.ridges[index], season: this.season, palette: palette.mountainLow })),
      houses: this.lots.state(),
      spring: this.spring.state(),
      summer: this.summer.state(),
      winter: this.winter.state()
    };
  }

  dispose() {
    this.weather.dispose();
    for (const ridge of this.ridges) ridge?.model.dispose();
    this.winterMountain?.model.dispose();
    this.lots.dispose();
    this.spring.dispose();
    this.summer.dispose();
    this.winter.dispose();
    this.root.removeFromParent();
    this.root.clear();
    this.assets.dispose();
  }

  private colored(opts: THREE.MeshLambertMaterialParameters = {}) {
    return this.assets.own(new THREE.MeshLambertMaterial({ vertexColors: true, ...opts }));
  }

  /** Shared wind uniforms move foliage and cloth on the GPU. */
  private sway<M extends THREE.Material>(material: M, clothTop?: number): M {
    const compile = material.onBeforeCompile;
    const cacheKey = material.customProgramCacheKey;
    const offset = clothTop === undefined
      ? `transformed.x += uSeasonsWind * 0.085 * max(0.0, windPoint.y) *
          sin(uSeasonsWindTime * 3.4 + windPoint.x * 1.3 + windPoint.z * 0.6);`
      : `float hem = max(0.0, ${clothTop.toFixed(3)} - windPoint.y);
        float flutter = uSeasonsWind * hem * sin(uSeasonsWindTime * 4.0 + windPoint.x * 3.2);
        transformed.x += flutter * 0.06;
        transformed.z += flutter * 0.23;`;
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer);
      shader.uniforms.uSeasonsWindTime = this.windTime;
      shader.uniforms.uSeasonsWind = this.windStrength;
      shader.vertexShader = `uniform float uSeasonsWindTime; uniform float uSeasonsWind;\n${shader.vertexShader}`
        .replace("#include <project_vertex>", `
          vec3 windPoint = (modelMatrix * vec4(transformed, 1.0)).xyz;
          ${offset}
          #include <project_vertex>
        `);
    };
    material.customProgramCacheKey = () => `${cacheKey.call(material)}|seasons-wind${clothTop ?? ""}`;
    return material;
  }

  private parts(parent: THREE.Group, parts: Parts, material: THREE.Material = this.civicMaterial) {
    const mesh = parts.mesh(material);
    this.assets.own(mesh.geometry);
    parent.add(mesh);
    return mesh;
  }

  private buildStreets() {
    const street = new Parts();
    patch(street, L.MAIN_ROAD, 0.014, "#919a9b");
    patch(street, L.PAVEMENT, 0.027, "#d5cbbb");
    for (let x = -64; x <= 64; x += 2.7) {
      patch(street, L.rect(x, 5.26, 1.1, 0.055), 0.035, "#e7e3cd");
    }
    // Zebra crossing where the footpath from the bus stop meets the road.
    for (let x = -5.3; x <= -3.2; x += 0.42) {
      patch(street, L.rect(x, 5.56, 0.22, 3.0), 0.038, "#e8e5d9");
    }
    this.parts(this.root, street, applySnowCover(this.colored())).name = "seasons-streets";
    const stop = new Parts();
    const { x, z } = L.BUS_SHELTER;
    stop.box(3.2, 0.15, 1.2, "#607a79", { p: [x, 1.82, z] });
    stop.box(3.03, 0.035, 0.08, "#e3c29a", { p: [x, 1.76, z + 0.59] });
    for (const offset of [-1.35, 1.35]) {
      stop.box(0.1, 1.8, 0.1, "#766352", { p: [x + offset, 0.9, z + 0.48] });
      stop.box(0.1, 0.38, 0.28, "#766352", { p: [x + offset * 0.68, 0.19, z + 0.22] });
    }
    stop.box(2.4, 0.115, 0.37, "#bfa284", { p: [x, 0.4, z + 0.22] });
    stop.box(2.4, 0.25, 0.08, "#bfa284", { p: [x, 0.66, z + 0.43] });
    stop.cyl(0.04, 0.04, 2.07, "#90a4ae", { p: [L.BUS_SIGN.x, 1.035, L.BUS_SIGN.z] }, 6);
    stop.cyl(0.25, 0.25, 0.05, "#1e88e5", { p: [L.BUS_SIGN.x, 2.3, L.BUS_SIGN.z], r: [Math.PI / 2, 0, 0] }, 16);
    this.parts(this.busStop, stop);
    this.busStop.name = "seasons-bus-stop";
    this.root.add(this.busStop);
    // Low, irregular verge groups carry the arrival road east without enclosing the bus or enlarging LAND.
    const verge = new Parts();
    for (const [vx, vz, scale] of [[12.8, 10, 0.7], [16.2, 9.7, 0.9], [21.1, 10.1, 0.65],
      [25, 9.8, 0.85], [14.8, 2.8, 0.55], [19.5, 2.7, 0.75], [24.6, 2.9, 0.6]] as const) {
      verge.sphere(0.55, "#7c9d64", { p: [vx, 0.2, vz], s: [scale * 1.5, scale * 0.65, scale] }, 7, 5);
      verge.sphere(0.36, "#9bad70", { p: [vx + 0.55, 0.12, vz + 0.12], s: [scale, scale * 0.7, scale] }, 7, 5);
    }
    this.parts(this.root, verge, this.foliagePaint).name = "seasons-arrival-verge";
  }

}

/** The child's autumn scarf as the winter pieces wear it (colour + drawn pattern), or null before autumn's scarf. */
export function savedScarfLook(save: SeasonsSave): ScarfLook | null {
  const art = save.creations["autumn-scarf"];
  const colour = save.stories.autumn?.data?.scarfColour;
  return art ? { colour: typeof colour === "string" && /^#[0-9a-f]{6}$/i.test(colour) ? colour : "#c0392b", art } : null;
}
