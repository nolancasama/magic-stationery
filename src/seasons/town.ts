import * as THREE from "three";
import { renderArt, type Art } from "../draw/art.ts";
import { makeRestoreUniforms, worldMaterial, type RestoreUniforms } from "../world/materials.ts";
import { Parts, type Col } from "../world/parts.ts";
import { signTexture } from "../world/signs.ts";
import { NavMap, type Rect } from "../world/nav.ts";
import type { Season } from "./calendar.ts";
import { buildHouse, checkHouse, type HouseModel, type HouseParts } from "./gen/house.ts";
import { buildRidge, type Ridge } from "./gen/mountain.ts";
import { SEASON_PALETTE } from "./gen/season.ts";
import { applySnowCover, snowUniform } from "./gen/snowCover.ts";
import * as L from "./layout.ts";
import { treePrompt } from "./tree.ts";
import type { HouseDesign, SeasonsSave } from "./save.ts";
import { addSky, countryScene, SceneAssets } from "./scenery.ts";
import { TownWeather } from "./weather.ts";

export type CreatorKind = "mountain" | "house" | "tree";

export interface Creator {
  kind: CreatorKind;
  index: number;
  outline: THREE.Group;
  sign: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  stand: { x: number; z: number };
}

interface LandRidge { art: Art; model: Ridge }
interface LandTree { art: Art; group: THREE.Group; assets: SceneAssets }
interface LandHouse {
  design: HouseDesign;
  model: HouseModel;
  front: THREE.Vector3;
  inside: THREE.Vector3;
  obstacles: Rect[];
  door: number;
  nearDoor: boolean;
}

const DRY_SPECULAR = new THREE.Color("#101010");
const WET_SPECULAR = new THREE.Color("#777e89");

function center({ minX, maxX, minZ, maxZ }: Rect) {
  return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
}

/** Low horizontal panels keep the navigation plane at y = 0. */
function patch(parts: Parts, r: Rect, top: number, color: Col) {
  const { x, z } = center(r);
  parts.box(r.maxX - r.minX, 0.04, r.maxZ - r.minZ, color, { p: [x, top - 0.02, z] });
}

function beam(parts: Parts, a: THREE.Vector3, b: THREE.Vector3, width: number, color: Col) {
  const delta = b.clone().sub(a);
  const middle = a.clone().addScaledVector(delta, 0.5);
  const rotation = new THREE.Euler().setFromQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.clone().normalize())
  );
  parts.box(width, delta.length() + width, width, color, { p: middle.toArray(), r: [rotation.x, rotation.y, rotation.z] });
}

function trace(parts: Parts, points: [number, number, number][], width: number, color: Col) {
  for (let i = 1; i < points.length; i++) {
    beam(parts, new THREE.Vector3(...points[i - 1]), new THREE.Vector3(...points[i]), width, color);
  }
}

interface Instance {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

export class SeasonsTown {
  readonly scene = countryScene();
  readonly root = new THREE.Group();
  nav = L.seasonsNav();
  readonly ground: THREE.Mesh;
  readonly sunny: THREE.Group;
  readonly busStop = new THREE.Group();
  readonly restoreUniforms = new Map<string, RestoreUniforms>();
  readonly weather: TownWeather;
  private readonly assets = new SceneAssets();
  private readonly civicMaterial = this.assets.own(new THREE.MeshLambertMaterial({ vertexColors: true }));
  private readonly groundPaint = this.assets.own(applySnowCover(new THREE.MeshPhongMaterial()));
  private readonly parkPaint = applySnowCover(this.unrestored("park"));
  private readonly fieldPaints: THREE.MeshLambertMaterial[] = [];
  private readonly orchardPaint = applySnowCover(this.unrestored("orchard", { vertexColors: false }));
  private readonly signMaterials = new Map<string, THREE.MeshBasicMaterial>();
  private readonly creators: Creator[] = [];
  private readonly ridges: (LandRidge | undefined)[] = [];
  private readonly houses: (LandHouse | undefined)[] = [];
  private readonly trees = L.TREE_SPOTS.map(() => new Map<Season, LandTree>());
  private season: Season = "spring";
  private generatorSnow = 0;

  constructor() {
    this.root.name = "four-seasons-town";
    this.scene.add(this.root);
    addSky(this.root, this.assets, [
      [-57, 20, -86, 38], [-24, 22, -94, 23], [16, 28, -107, 36], [51, 19, -77, 30]
    ]);
    this.weather = new TownWeather(this.scene, this.root);
    this.ground = this.parts(this.root, new Parts().box(
      L.TERRAIN.maxX - L.TERRAIN.minX, 0.1, L.TERRAIN.maxZ - L.TERRAIN.minZ, "#ffffff",
      { p: [0, -0.05, center(L.TERRAIN).z] }
    ), this.groundPaint);
    this.ground.name = "seasons-ground";
    this.buildRidges();
    this.buildStreets();
    this.buildRiver();
    this.buildHouseLots();
    this.buildPark();
    this.buildAgriculture();
    this.buildVendor();
    this.buildStation();
    this.sunny = this.buildSunny();
    this.setSeason("spring");
  }

  setSeason(season: Season) {
    this.season = season;
    const palette = SEASON_PALETTE[season];
    this.groundPaint.color.set(palette.ground);
    this.parkPaint.color.set(palette.grass);
    this.orchardPaint.color.set(palette.blossom ?? palette.foliage[0]);
    for (const paint of this.fieldPaints) paint.color.set(palette.grass);
    for (const creator of this.creators) {
      if (creator.kind === "tree") creator.sign.material = this.signMaterial(treePrompt(season));
    }
    this.weather.setSeason(season);
    this.updateGeneratorSeason(snowUniform.value);
  }

  openCreators() { return this.creators.filter((target) => target.outline.parent === this.root); }

  private updateGeneratorSeason(snow: number) {
    this.generatorSnow = snow;
    for (const ridge of this.ridges) ridge?.model.setSeason(this.season, snow);
    for (const house of this.houses) house?.model.setSeason(this.season, snow);
  }

  update(dt: number, player: THREE.Vector3) {
    this.weather.update(dt);
    const wetness = this.weather.wetness;
    this.groundPaint.color.set(SEASON_PALETTE[this.season].ground).multiplyScalar(1 - wetness * 0.33);
    this.groundPaint.specular.copy(DRY_SPECULAR).lerp(WET_SPECULAR, wetness);
    this.groundPaint.shininess = 18 + wetness * 35;
    const snow = Math.floor(snowUniform.value * 32) / 32;
    if (snow !== this.generatorSnow) this.updateGeneratorSeason(snow);
    for (const house of this.houses) {
      if (!house?.model.door) continue;
      const distance = Math.hypot(player.x - house.front.x, player.z - (house.front.z + house.inside.z) / 2);
      house.nearDoor = distance < (house.nearDoor ? 1.67 : 1.3);
      const next = THREE.MathUtils.clamp(house.door + (house.nearDoor ? 1 : -1) * dt * 2.4, 0, 1);
      if (next === house.door) continue;
      house.door = next;
      house.model.door.open(next * next * (3 - 2 * next));
    }
  }

  syncDrawings(save: SeasonsSave, preview?: { index: number; model: HouseModel }) {
    let housesChanged = false;
    for (const creator of this.creators) {
      const { kind, index, outline } = creator;
      let drawn = false;
      if (kind === "mountain") drawn = this.syncRidge(index, save.mountains[index]);
      if (kind === "house") {
        const previous = this.houses[index];
        const model = preview?.index === index ? preview.model : undefined;
        drawn = this.syncHouse(index, save.houses[index], model);
        housesChanged ||= previous !== this.houses[index];
      }
      if (kind === "tree") drawn = this.syncTree(index, save.trees[index]);
      if (drawn) outline.removeFromParent();
      else if (!outline.parent) this.root.add(outline);
    }
    if (housesChanged) {
      const obstacles = this.houses.flatMap((house) => house?.obstacles ?? []);
      this.nav = new NavMap(L.BOUNDS, [...L.FIXED_OBSTACLES, ...obstacles], 0.28, this.nav.ovals);
    }
    const trees = L.TREE_SPOTS.filter((_, index) => this.trees[index].has(this.season)).map((spot) => ({ ...spot, y: 2 }));
    this.weather.setSeasonalTrees(trees);
    this.restore("station", save.missions.includes("weather"));
    this.restore("sunny", save.missions.includes("weather"));
    this.restore("orchard", save.missions.includes("tree"));
    this.restore("park", trees.length > 0);
  }

  private restore(id: string, restored: boolean) {
    const uniforms = this.restoreUniforms.get(id);
    if (uniforms) uniforms.uRestore.value = restored ? 1 : 0.12;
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

  private syncHouse(index: number, design: HouseDesign | null, preview?: HouseModel) {
    const active = this.houses[index];
    if (active && active.design === design && !preview) return true;
    active?.model.group.removeFromParent();
    active?.model.dispose();
    this.houses[index] = undefined;
    const saved = design?.parts;
    if (!design || !saved?.walls) return false;
    const parts: HouseParts = { walls: saved.walls, roof: saved.roof ?? null, door: saved.door ?? null, windows: saved.windows ?? null };
    const fit = checkHouse(parts).door;
    if (!fit) {
      preview?.dispose();
      return false;
    }
    const model = preview ?? buildHouse(parts);
    const { x, z } = center(L.HOUSE_LOTS[index]);
    model.group.name = `seasons-house-${index}`;
    model.group.position.set(x, 0, z);
    model.setSeason(this.season, this.generatorSnow);
    const roof = model.group.getObjectByName("house-roof-front");
    if (roof instanceof THREE.Mesh) applySnowCover(roof.material);
    this.root.add(model.group);
    const front = model.group.localToWorld(model.navFront.clone());
    const inside = model.group.localToWorld(model.navInside.clone());
    const { w, d } = model.size;
    const left = x - w / 2, right = x + w / 2, back = z - d / 2, face = z + d / 2;
    const wall = 0.1;
    const obstacles = [
      { minX: left, maxX: left + wall, minZ: back, maxZ: face },
      { minX: right - wall, maxX: right, minZ: back, maxZ: face },
      { minX: left, maxX: right, minZ: back, maxZ: back + wall },
      { minX: left, maxX: x + fit.clearance.left, minZ: face - wall, maxZ: face },
      { minX: x + fit.clearance.right, maxX: right, minZ: face - wall, maxZ: face }
    ];
    this.houses[index] = { design, model, front, inside, obstacles, door: 0, nearDoor: false };
    return true;
  }

  houseApproaches() { return L.HOUSE_LOTS.map((_, index) => this.houses[index]?.front ?? null); }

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
      const material = assets.own(applySnowCover(new THREE.MeshLambertMaterial({ map, color, alphaTest: 0.22, side: THREE.DoubleSide })));
      const face = new THREE.Mesh(geometry, material);
      face.rotation.x = -0.29;
      face.position.set(0, height * 0.48, side * 0.034);
      group.add(face);
    }
    return { art, group, assets };
  }

  state() {
    const outline = (kind: CreatorKind, index: number) => this.creators.some((creator) =>
      creator.kind === kind && creator.index === index && creator.outline.parent === this.root);
    const palette = SEASON_PALETTE[this.season];
    return {
      season: this.season, ground: palette.ground,
      ridges: L.RIDGES.map((_, index) => ({ built: !!this.ridges[index], outline: outline("mountain", index), season: this.season, palette: palette.mountainLow })),
      houses: L.HOUSE_LOTS.map((_, index) => {
        const house = this.houses[index];
        return { built: !!house, outline: outline("house", index), door: house?.door ?? 0,
          navFront: house?.front.toArray() ?? null, navInside: house?.inside.toArray() ?? null };
      }),
      trees: this.trees.map((variants, index) => ({ built: variants.has(this.season), outline: outline("tree", index), season: this.season }))
    };
  }

  dispose() {
    this.weather.dispose();
    for (const ridge of this.ridges) ridge?.model.dispose();
    for (const house of this.houses) house?.model.dispose();
    for (const variants of this.trees) for (const tree of variants.values()) tree.assets.dispose();
    this.root.removeFromParent();
    this.root.clear();
    this.assets.dispose();
  }

  private unrestored(id: string, opts: THREE.MeshLambertMaterialParameters = {}) {
    const uniforms = makeRestoreUniforms(0.12);
    this.restoreUniforms.set(id, uniforms);
    return this.assets.own(worldMaterial(opts, uniforms));
  }

  private parts(parent: THREE.Group, parts: Parts, material: THREE.Material = this.civicMaterial) {
    const mesh = parts.mesh(material);
    this.assets.own(mesh.geometry);
    parent.add(mesh);
    return mesh;
  }

  private instances(geometry: THREE.BufferGeometry, material: THREE.Material, items: readonly Instance[]) {
    const mesh = this.assets.own(new THREE.InstancedMesh(this.assets.own(geometry), material, items.length));
    const transform = new THREE.Object3D();
    for (const [index, item] of items.entries()) {
      transform.position.set(item.x, item.y, item.z);
      transform.scale.set(item.w, item.h, item.d);
      transform.updateMatrix();
      mesh.setMatrixAt(index, transform.matrix);
    }
    mesh.computeBoundingSphere();
    this.root.add(mesh);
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

  private buildRidges() {
    const colours = ["#8eadd0", "#90b4bc", "#83b2ac"];
    for (const [index, { z, profile }] of L.RIDGES.entries()) {
      const shape = new THREE.Shape();
      shape.moveTo(profile[0][0], -0.08);
      for (const [x, y] of profile) shape.lineTo(x, y);
      shape.lineTo(profile[profile.length - 1][0], -0.08);
      shape.closePath();
      const fill = new THREE.Mesh(this.assets.own(new THREE.ShapeGeometry(shape)), this.assets.own(
        new THREE.MeshBasicMaterial({ color: colours[index], transparent: true, opacity: 0.22, depthWrite: false })
      ));
      fill.position.z = z;
      fill.renderOrder = -3 + index;
      fill.name = `seasons-mountain-outline-${index}`;
      const creator = new THREE.Group();
      creator.add(fill);
      const outline = new THREE.Line(
        this.assets.own(new THREE.BufferGeometry().setFromPoints(profile.map(([x, y]) => new THREE.Vector3(x, y, z + 0.02)))),
        this.assets.own(new THREE.LineBasicMaterial({ color: colours[index], transparent: true, opacity: 0.53, depthWrite: false }))
      );
      outline.renderOrder = -3 + index;
      creator.add(outline);
      const sx = [-44, 0, 34][index];
      const sy = [11.4, 10.3, 8][index];
      const sign = this.sign(sx, sy, z + 1, "Draw a mountain!", 10.8, "#647a8e", creator);
      sign.name = `seasons-mountain-sign-${index}`;
      this.root.add(creator);
      this.creators.push({ kind: "mountain", index, outline: creator, sign, stand: { x: [-13, 0, 9][index], z: -6.4 } });
    }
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

    this.parts(this.root, street);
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

  private buildRiver() {
    const river = new Parts();
    const { minX, maxX, minZ, maxZ } = L.RIVER;
    patch(river, { minX: minX - 0.35, maxX: maxX + 0.35, minZ, maxZ }, 0.021, "#a0b5a3");
    patch(river, L.RIVER, 0.025, "#83b8c2");
    for (let i = 0; i < 26; i++) {
      const x = minX + 0.34 + (i * 0.53) % 1.7;
      patch(river, L.rect(x, -28 + i * 1.62, 0.065, 0.57 + (i % 3) * 0.2), 0.029, "#b7d5d4");
    }
    const posts: Instance[] = [];
    for (const bridge of L.BRIDGES) {
      patch(river, bridge, 0.046, "#a8aaa1");
      const { x } = center(bridge);
      for (const z of [bridge.minZ + 0.06, bridge.maxZ - 0.06]) {
        river.box(bridge.maxX - bridge.minX, 0.09, 0.14, "#c6bdab", { p: [x, 0.41, z] });
        river.box(bridge.maxX - bridge.minX, 0.055, 0.11, "#d3cabb", { p: [x, 0.23, z] });
        for (const offset of [-1.58, -0.78, 0, 0.78, 1.58]) posts.push({ x: x + offset, z, y: 0.22, w: 0.1, h: 0.44, d: 0.11 });
      }
    }
    this.parts(this.root, river).name = "seasons-river-and-bridges";
    this.instances(new THREE.BoxGeometry(1, 1, 1), this.assets.own(new THREE.MeshLambertMaterial({ color: "#afa68f" })), posts);
  }

  private buildHouseLots() {
    const outlineMaterial = this.assets.own(new THREE.MeshBasicMaterial({
      color: "#fff7d9", transparent: true, opacity: 0.67, depthWrite: false
    }));
    for (const [i, lot] of L.HOUSE_LOTS.entries()) {
      const creator = new THREE.Group();
      const { x, z } = center(lot);
      const pad = new Parts();
      patch(pad, lot, 0.043, "#c9b794");
      patch(pad, L.rect(x, z, 3.48, 3.01), 0.049, "#aca48a");
      this.parts(creator, pad, this.unrestored(`house${i}`));

      const outline = new Parts();
      const tint = "#ffffff";
      trace(outline, [[-1.72, 0.08, -1.47], [1.72, 0.08, -1.47], [1.72, 0.08, 1.47], [-1.72, 0.08, 1.47], [-1.72, 0.08, -1.47]], 0.037, tint);
      for (const side of [-1, 1]) {
        const end = side * 1.47;
        trace(outline, [[-1.67, 0.08, end], [-1.67, 1.53, end], [0, 2.59, end], [1.67, 1.53, end], [1.67, 0.08, end]], 0.052, tint);
        trace(outline, [[-1.67, 1.53, end], [1.67, 1.53, end]], 0.052, tint);
      }
      for (const [a, y] of [[-1.67, 1.53], [0, 2.59], [1.67, 1.53]]) {
        trace(outline, [[a, y, -1.47], [a, y, 1.47]], 0.052, tint);
      }
      trace(outline, [[-0.42, 0.08, 1.48], [-0.42, 1.03, 1.48], [0.42, 1.03, 1.48], [0.42, 0.08, 1.48]], 0.038, tint);
      const preview = this.parts(creator, outline, outlineMaterial);
      preview.position.set(x, 0, z);
      preview.name = `seasons-house-outline-${i}`;

      const sx = lot.maxX - 1.03;
      const sz = lot.maxZ - 0.17;
      const wood = new Parts();
      wood.box(0.09, 0.79, 0.09, "#876c54", { p: [sx, 0.41, sz] });
      this.parts(creator, wood);
      const sign = this.sign(sx, 0.78, sz + 0.064, "Build a house!", 1.92, undefined, creator);
      sign.name = `seasons-house-sign-${i}`;
      this.root.add(creator);
      this.creators.push({ kind: "house", index: i, outline: creator, sign, stand: { x, z: lot.maxZ + 0.52 } });
    }
  }

  private buildPark() {
    const lawn = new Parts();
    patch(lawn, L.PARK, 0.03, "#ffffff");
    this.parts(this.root, lawn, this.parkPaint);
    const path = new Parts();
    patch(path, L.rect(5.6, -11.64, 1.13, 8.9), 0.037, "#d5c9ae");
    patch(path, L.rect(5.6, -10.2, 6.32, 0.75), 0.039, "#d5c9ae");
    const crown = new Parts();
    trace(crown, [[0.04, 0.02, 0], [0.066, 0.53, 0], [0.22, 0.53, 0], [0.25, 0.02, 0], [0.04, 0.02, 0]], 0.044, "#ffffff");
    const solid = new THREE.IcosahedronGeometry(0.83, 0);
    const ring = new THREE.EdgesGeometry(solid);
    solid.dispose();
    const ends = ring.getAttribute("position");
    for (let i = 0; i < ends.count; i += 2) {
      const a = new THREE.Vector3().fromBufferAttribute(ends, i).add(new THREE.Vector3(0.15, 1.29, 0));
      const b = new THREE.Vector3().fromBufferAttribute(ends, i + 1).add(new THREE.Vector3(0.15, 1.29, 0));
      beam(crown, a, b, 0.032, "#ffffff");
    }
    ring.dispose();
    const outline = this.assets.own(new THREE.MeshBasicMaterial({ color: "#f8f2e5", opacity: 0.58, transparent: true, depthWrite: false }));
    const treeGeometry = this.assets.own(crown.build());
    for (const [index, { x, z }] of L.TREE_SPOTS.entries()) {
      const creator = new THREE.Group();
      const mesh = new THREE.Mesh(treeGeometry, outline);
      mesh.position.set(x - 0.15, 0.04, z);
      mesh.scale.set(0.96, 1.33, 0.96);
      mesh.name = `seasons-tree-outline-${index}`;
      creator.add(mesh);
      const sign = this.sign(x, 0.46, z + 0.62, treePrompt(this.season), 2.03, undefined, creator);
      sign.name = `seasons-tree-sign-${index}`;
      this.root.add(creator);
      this.creators.push({ kind: "tree", index, outline: creator, sign, stand: { x, z: z + 1.25 } });
      path.disc(0.66, "#b0a38a", { p: [x, 0.043, z] }, 14);
    }
    this.parts(this.root, path);
  }

  private buildAgriculture() {
    for (const [i, field] of L.FIELDS.entries()) {
      const p = new Parts();
      patch(p, field, 0.046, "#d7c4a8");
      for (let x = field.minX + 0.32; x < field.maxX - 0.23; x += 0.52) {
        patch(p, L.rect(x, center(field).z, 0.27, field.maxZ - field.minZ - 0.48), 0.062, "#dedec9");
      }
      const paint = applySnowCover(this.unrestored(`field${i}`));
      this.fieldPaints.push(paint);
      this.parts(this.root, p, paint);
    }
    const orchard = new Parts();
    patch(orchard, L.ORCHARD, 0.034, "#cab991");
    this.parts(this.root, orchard, applySnowCover(this.unrestored("orchard-bed")));
    const trunks: Instance[] = [];
    const crowns: Instance[] = [];
    for (let z = L.ORCHARD.minZ + 0.67; z < L.ORCHARD.maxZ - 0.35; z += 1.42) {
      for (let x = L.ORCHARD.minX + 0.63; x < L.ORCHARD.maxX - 0.4; x += 1.27) {
        trunks.push({ x, z, y: 0.36, w: 0.12, h: 0.72, d: 0.12 });
        crowns.push({ x, z, y: 0.99, w: 0.53, h: 0.59, d: 0.51 });
      }
    }
    this.instances(new THREE.CylinderGeometry(0.42, 0.5, 1, 5), this.unrestored("orchard-trunks", { color: "#977357", vertexColors: false }), trunks);
    this.instances(new THREE.IcosahedronGeometry(1, 0), this.orchardPaint, crowns);

    const { x, z } = center(L.GREENHOUSE);
    const greenhouse = new Parts();
    greenhouse.box(4.55, 0.12, 2.9, "#d2c1aa", { p: [x, 0.06, z] });
    greenhouse.box(4.35, 0.95, 2.69, "#acc6bd", { p: [x, 0.58, z] });
    const roof = new THREE.Shape([new THREE.Vector2(-2.18, 0), new THREE.Vector2(0, 0.85), new THREE.Vector2(2.18, 0)]);
    greenhouse.extrude(roof, 2.69, "#c6d9c8", { p: [x, 1.055, z] });
    for (const offset of [-2.11, -1.05, 0, 1.05, 2.11]) {
      greenhouse.box(0.065, 1.01, 0.075, "#819e96", { p: [x + offset, 0.56, z + 1.36] });
    }
    this.parts(this.root, greenhouse, applySnowCover(this.unrestored("greenhouse")));
  }

  private buildVendor() {
    const p = new Parts();
    const { x, z } = center(L.VENDOR);
    patch(p, L.VENDOR, 0.027, "#d5c6aa");
    for (const offset of [-1.3, 1.3]) {
      p.box(2.13, 0.69, 0.8, "#b29475", { p: [x + offset, 0.365, z] });
      p.box(2.19, 0.08, 0.98, "#d7c7a7", { p: [x + offset, 0.75, z] });
      for (const side of [-0.92, 0.92]) p.box(0.075, 1.9, 0.07, "#a19883", { p: [x + offset + side, 0.95, z - 0.36] });
      for (let i = 0; i < 6; i++) {
        p.box(0.35, 0.09, 1.06, i % 2 ? "#ebe2c9" : "#b99a80", { p: [x + offset - 0.875 + i * 0.35, 1.76, z - 0.02], r: [0.16, 0, 0] });
      }
    }
    this.parts(this.root, p, this.unrestored("vendor"));
  }

  private buildStation() {
    const { x, z } = center(L.STATION);
    const p = new Parts();
    p.cyl(0.84, 1.0, 0.44, "#afb99d", {
      p: [x, 0.22, z], s: [(L.STATION.maxX - L.STATION.minX) / 2, 1, (L.STATION.maxZ - L.STATION.minZ) / 2]
    }, 8);
    for (const [i, depth] of [0.36, 0.65, 0.94].entries()) {
      p.box(1.26, 0.43 - i * 0.14, depth, "#c3c0a7", { p: [L.SUNNY.x, (0.43 - i * 0.14) / 2, z + 1.11 + i * 0.12] });
    }
    p.box(1.38, 0.95, 0.72, "#adbdbb", { p: [x - 0.35, 0.85, z - 0.62] });
    const trim = "#b5acad";
    p.box(1.56, 0.08, 0.88, trim, { p: [x - 0.35, 1.36, z - 0.62] });
    for (const h of [0.75, 0.91, 1.07]) p.box(1.03, 0.045, 0.03, "#e1e5dd", { p: [x - 0.35, h, z - 0.242] });
    p.cyl(0.045, 0.055, 2.5, "#92a6a9", { p: [x + 1.03, 1.64, z - 0.51] }, 8);
    p.box(0.83, 0.09, 0.1, "#b0bdc0", { p: [x + 1.03, 2.8, z - 0.51] });
    p.sphere(0.14, "#dbe6e2", { p: [x + 1.46, 2.83, z - 0.51], s: [1, 0.7, 1] }, 9, 6);
    p.sphere(0.14, "#dbe6e2", { p: [x + 0.6, 2.83, z - 0.51], s: [1, 0.7, 1] }, 9, 6);
    p.box(0.08, 0.74, 0.08, "#8f755c", { p: [x + 1.58, 0.37, z + 1.15] });
    this.parts(this.root, p, this.unrestored("station")).name = "seasons-weather-station";
  }

  private buildSunny() {
    const sunny = new THREE.Group();
    sunny.name = "seasons-sunny";
    sunny.position.set(L.SUNNY.x, L.SUNNY.y, L.SUNNY.z);
    const p = new Parts();
    for (const x of [-0.18, 0.18]) {
      p.box(0.26, 0.16, 0.3, "#abb2b0", { p: [x, 0.08, 0.04] });
      p.box(0.12, 0.27, 0.13, "#b9beba", { p: [x, 0.25, 0] });
      p.box(0.14, 0.39, 0.15, "#b9beba", { p: [x * 2.04, 0.55, 0], r: [0, 0, x * 2] });
    }
    p.rbox(0.61, 0.52, 0.37, 0.07, "#dfc07b", { p: [0, 0.58, 0] }, 1);
    p.rbox(0.66, 0.4, 0.38, 0.09, "#e7ce8d", { p: [0, 1.065, 0] }, 1);
    p.box(0.46, 0.22, 0.015, "#7c9493", { p: [0, 1.073, 0.19] });
    for (const x of [-0.12, 0.12]) p.box(0.057, 0.075, 0.012, "#f9f4dc", { p: [x, 1.09, 0.203] });
    p.box(0.085, 0.021, 0.012, "#f9f4dc", { p: [0, 1.02, 0.204] });
    p.cyl(0.028, 0.028, 0.2, "#a1a4a0", { p: [0, 1.35, 0] }, 8);
    p.sphere(0.076, "#ecc879", { p: [0, 1.47, 0] }, 8, 5);
    p.cyl(0.098, 0.098, 0.018, "#e8a856", { p: [0, 0.61, 0.191], r: [Math.PI / 2, 0, 0] }, 12);
    this.parts(sunny, p, this.unrestored("sunny", { emissive: "#4d3d23", emissiveIntensity: 0.12 }));
    const station = center(L.STATION);
    this.sign(station.x + 1.58 - L.SUNNY.x, 0.76 - L.SUNNY.y, station.z + 1.206 - L.SUNNY.z,
      "Make the weather!", 2.26, "#845f49", sunny).name = "seasons-sunny-sign";
    this.root.add(sunny);
    return sunny;
  }
}
