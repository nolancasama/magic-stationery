import * as THREE from "three";
import { renderArt, type Art } from "../draw/art.ts";
import type { Game } from "../game/game.ts";
import { Parts, type Col } from "../world/parts.ts";
import { signTexture } from "../world/signs.ts";
import { NavMap, type Rect } from "../world/nav.ts";
import { animSpeed } from "../world/tween.ts";
import type { Season } from "./calendar.ts";
import { buildAgriculture, buildFestival, buildPark, buildVendor, NOREN_TOP } from "./gen/districts.ts";
import type { HouseModel } from "./gen/house.ts";
import { buildMountain, buildRidge, type Ridge } from "./gen/mountain.ts";
import { buildRiver } from "./gen/river.ts";
import { SEASON_PALETTE } from "./gen/season.ts";
import { applySnowCover, snowUniform } from "./gen/snowCover.ts";
import * as L from "./layout.ts";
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
import { addGroundDecor } from "./gen/decor.ts";
import { buildGroundGeometry } from "./gen/ground.ts";

interface LandRidge { art: Art; model: Ridge }
interface LandTree { art: Art; group: THREE.Group; assets: SceneAssets }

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

export class SeasonsTown {
  readonly scene = countryScene();
  readonly root = new THREE.Group();
  nav = L.seasonsNav();
  readonly ground: THREE.Mesh;
  readonly busStop = new THREE.Group();
  readonly weather: TownWeather;
  readonly lots: HouseLots;
  /** Spring geography and scenery the story chain drives (`spring/api.ts`). */
  readonly spring: SpringScenery;
  private readonly assets = new SceneAssets();
  private readonly shadows: ContactShadows;
  private readonly lighting = seasonLighting(this.scene);
  private readonly setHills: (season: Season) => void;
  private readonly decor: ReturnType<typeof addSeasonDecor>;
  private readonly civicMaterial = this.assets.own(applySnowCover(new THREE.MeshLambertMaterial({ vertexColors: true })));
  private readonly groundPaint = this.assets.own(applySnowCover(new THREE.MeshPhongMaterial()));
  private readonly parkPaint = applySnowCover(this.colored());
  private readonly windTime = { value: 0 };
  private readonly windStrength = { value: 0 };
  private readonly foliagePaint = this.sway(applySnowCover(this.colored()));
  private readonly seedlingPaint = applySnowCover(this.colored());
  private readonly signMaterials = new Map<string, THREE.MeshBasicMaterial>();
  private readonly ridges: (LandRidge | undefined)[] = [];
  private winterMountain?: { art: Art; model: ReturnType<typeof buildMountain>; rise: number };
  private readonly trees = L.TREE_SPOTS.map(() => new Map<Season, LandTree>());
  private season: Season = "spring";
  private generatorSnow = 0;
  private festivalDecor: string | null = null;

  constructor(g: Game) {
    this.root.name = "four-seasons-town";
    this.scene.add(this.root);
    addSky(this.root, this.assets, [
      [-57, 20, -86, 38], [-24, 22, -94, 23], [16, 28, -107, 36], [51, 19, -77, 30]
    ]);
    this.weather = new TownWeather(this.scene, this.root);
    this.lots = new HouseLots(g, this.root, this.assets);
    this.spring = new SpringScenery(g);
    // One varied surface (2026-12-11 aesthetic pass): vertex-colour grass shades, worn paths, rolling fields outside.
    this.groundPaint.vertexColors = true;
    this.ground = new THREE.Mesh(this.assets.own(buildGroundGeometry(7)), this.groundPaint);
    this.root.add(this.ground);
    this.ground.name = "seasons-ground";
    addGroundDecor(this.root, this.assets);
    this.shadows = new ContactShadows(this.root, this.assets);
    this.setHills = addDistantHills(this.root, this.assets);
    this.buildStreets();
    this.buildDistricts();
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
    this.updateGeneratorSeason(snowUniform.value);
  }

  get wind() { return this.weather.wind; }

  /** Soft contact shadows under the people and the bus, plus the built houses (once a frame, one draw call). */
  updateShadows(characters: readonly Character[], bus: DrawnBus | null) {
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
  }

  update(dt: number, player: THREE.Vector3) {
    this.weather.update(dt);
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
    this.groundPaint.color.set(SEASON_PALETTE[this.season].ground).multiplyScalar(1 - wetness * 0.33);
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
    for (let index = 0; index < L.TREE_SPOTS.length; index++) this.syncTree(index, save.trees[index]);
    const trees = L.TREE_SPOTS.filter((_, index) => this.trees[index].has(this.season)).map((spot) => ({ ...spot, y: 2 }));
    const obstacles = this.lots.obstacles();
    this.nav = new NavMap(L.BOUNDS, [...L.FIXED_OBSTACLES, ...obstacles], 0.28,
      trees.map(({ x, z }) => ({ x, z, rx: 0.33, rz: 0.33 })));
    this.weather.setSeasonalTrees(trees);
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

  private syncTree(index: number, appearances: SeasonsSave["trees"][number]) {
    const variants = this.trees[index];
    for (const [season, variant] of variants) {
      variant.group.removeFromParent();
      if (variant.art === appearances[season]) continue;
      variant.assets.dispose();
      variants.delete(season);
    }
    const art = appearances[this.season];
    if (!art) return false;
    let tree = variants.get(this.season);
    if (!tree) {
      tree = this.makeTree(index, art);
      variants.set(this.season, tree);
    }
    this.root.add(tree.group);
    return true;
  }

  private makeTree(index: number, art: Art): LandTree {
    const assets = new SceneAssets();
    const { canvas, aspect } = renderArt(art);
    const map = assets.own(new THREE.CanvasTexture(canvas));
    map.colorSpace = THREE.SRGBColorSpace;
    const height = Math.min(2.95, 3.1 / aspect);
    const geometry = assets.own(new THREE.PlaneGeometry(height * aspect, height));
    const group = new THREE.Group();
    group.name = `seasons-tree-${index}`;
    const { x, z } = L.TREE_SPOTS[index];
    group.position.set(x, 0.02, z);
    group.rotation.y = Math.atan2(L.WIDE_VIEW.pos.x - L.WIDE_VIEW.look.x, L.WIDE_VIEW.pos.z - L.WIDE_VIEW.look.z);
    for (const [side, color] of [[1, "#ffffff"], [-1, "#c9c2b8"]] as const) {
      const material = assets.own(this.sway(applySnowCover(new THREE.MeshLambertMaterial({ map, color, alphaTest: 0.22, side: THREE.DoubleSide }))));
      const face = new THREE.Mesh(geometry, material);
      face.rotation.x = -0.29;
      face.position.set(0, height * 0.48, side * 0.034);
      group.add(face);
    }
    return { art, group, assets };
  }

  state() {
    const palette = SEASON_PALETTE[this.season];
    return {
      season: this.season, ground: palette.ground, wind: this.wind, festivalDecor: this.festivalDecor,
      mountain: this.winterMountain ? { built: true, rise: this.winterMountain.rise,
        ...this.winterMountain.model.validation } : { built: false, rise: 0 },
      ridges: L.RIDGES.map((_, index) => ({ built: !!this.ridges[index], season: this.season, palette: palette.mountainLow })),
      houses: this.lots.state(),
      trees: this.trees.map((variants) => ({ built: variants.has(this.season), season: this.season }))
    };
  }

  dispose() {
    this.weather.dispose();
    for (const ridge of this.ridges) ridge?.model.dispose();
    this.winterMountain?.model.dispose();
    this.lots.dispose();
    for (const variants of this.trees) for (const tree of variants.values()) tree.assets.dispose();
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

  private signMaterial(text: string, bg = "#845f49") {
    let material = this.signMaterials.get(text);
    if (!material) {
      const map = this.assets.own(signTexture(text, { w: 512, h: 138, bg, fg: "#fff7dd", border: "#a9916e" }));
      material = this.assets.own(new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.12 }));
      this.signMaterials.set(text, material);
    }
    return material;
  }

  private sign(x: number, y: number, z: number, text: string, width: number, bg = "#845f49", parent = this.root) {
    const sign = new THREE.Mesh(
      this.assets.own(new THREE.PlaneGeometry(width, width * 138 / 512)),
      this.signMaterial(text, bg)
    );
    sign.position.set(x, y, z);
    parent.add(sign);
    return sign;
  }

  private buildStreets() {
    const street = new Parts();
    L.ROADS.forEach((road, i) => patch(street, road, 0.014 + i * 0.002, i === 0 ? "#919a9b" : "#a4aaa6"));
    patch(street, L.PAVEMENT, 0.027, "#d5cbbb");
    for (let x = -46; x <= 46; x += 2.7) {
      patch(street, L.rect(x, 5.26, 1.1, 0.055), 0.035, "#e7e3cd");
    }
    for (let x = -1.05; x <= 1.05; x += 0.42) {
      patch(street, L.rect(x, 6.56, 0.22, 1.14), 0.038, "#e8e5d9");
    }
    patch(street, L.FESTIVAL_SQUARE, 0.03, "#d6cbb1");
    const plaza = L.FESTIVAL_SQUARE;
    for (const x of [plaza.minX + 0.18, plaza.maxX - 0.18]) {
      patch(street, L.rect(x, center(plaza).z, 0.055, plaza.maxZ - plaza.minZ - 0.35), 0.033, "#e5dbc3");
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
    stop.box(0.07, 1.43, 0.07, "#6a6e63", { p: [L.BUS_SIGN.x, 0.72, L.BUS_SIGN.z] });
    this.parts(this.busStop, stop);
    this.sign(L.BUS_SIGN.x, 1.46, L.BUS_SIGN.z + 0.053, "BUS STOP", 1.17, "#52746f", this.busStop);
    this.busStop.name = "seasons-bus-stop";
    this.root.add(this.busStop);
  }

  private buildDistricts() {
    const civic = new Parts(), lawn = new Parts(), foliage = new Parts();
    const seedlings = new Parts(), cloth = new Parts();
    buildRiver(civic, this.root, this.assets, this.windTime);
    buildPark(civic, lawn, foliage);
    buildAgriculture(civic, seedlings);
    buildVendor(civic, cloth);
    buildFestival(civic);
    this.parts(this.root, civic).name = "seasons-district-props";
    this.parts(this.root, lawn, this.parkPaint).name = "seasons-park-lawn";
    this.parts(this.root, foliage, this.foliagePaint).name = "seasons-park-foliage";
    this.parts(this.root, seedlings, this.seedlingPaint).name = "seasons-seedlings";
    const clothPaint = this.sway(applySnowCover(this.colored({ side: THREE.DoubleSide })), NOREN_TOP);
    this.parts(this.root, cloth, clothPaint).name = "seasons-vendor-noren";
  }
}
