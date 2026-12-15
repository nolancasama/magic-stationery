/**
 * Summer scenery (2026-12-13; DESIGN_DECISIONS "Plan review: Four Seasons summer"): the child's lake, the matsuri
 * ground, lanterns, evening light, fireworks, swimmers, food in hand and the yukata. Stories drive it through
 * `SummerWorld` (api.ts); the town restores the lake from the save through `sync`.
 */
import * as THREE from "three";
import type { Art } from "../../draw/art.ts";
import { artTexture } from "../../draw/artTexture.ts";
import type { Game } from "../../game/game.ts";
import type { View } from "../../world/areas/room.ts";
import type { Character } from "../../world/characters.ts";
import type { Capsule } from "../../world/nav.ts";
import { animate } from "../../world/tween.ts";
import type { Season } from "../calendar.ts";
import { repaintPaths } from "../gen/ground.ts";
import { eveningBlend } from "../gen/timeOfDay.ts";
import { BOUNDS, FARM, FESTIVAL_ZONE, LAKE_ZONE } from "../layout.ts";
import type { SeasonsSave } from "../save.ts";
import type { SceneAssets } from "../scenery.ts";
import type { Path } from "../spring/land.ts";
import type { TownWeather } from "../weather.ts";
import type { FireworkOptions, FireworkViews, LakeParams, Seat, StallItem, SummerSpots, SummerViews, SummerWorld, XZ, YukataDesign } from "./api.ts";
import { fallbackFood, Lanterns, Stalls } from "./festival.ts";
import { FESTIVAL_ENTRY, festivalSeats, LANTERN_POLES, STALLS, stallCapsule, stallFront, stallKeeper } from "./festivalPlan.ts";
import { Fireworks } from "./fireworks.ts";
import { decodeLake, defaultLakeParams, lakeSeats, shoreRing, type LakeMask } from "./lake.ts";
import { drawLakeOnLand } from "./landscapeLake.ts";
import { LAKE_Y, LakeView } from "./water.ts";
import { wearYukata } from "./yukataWear.ts";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const SWIM_Y = -0.66;

export interface SummerHost {
  root: THREE.Group;
  assets: SceneAssets;
  ground: THREE.Mesh;
  weather: TownWeather;
  rebuildNav(): void;
  springPaths(): readonly Path[];
  pathsChanged(): void;
  holdCamera(view: View | null, snap?: boolean): void;
}

interface Swimmer { spot: XZ; ring: THREE.Mesh | null; phase: number }

export class SummerScenery implements SummerWorld {
  private mask: LakeMask | null = null;
  private lake: LakeView | null = null;
  private lakeParams: LakeParams | null = null;
  private stalls: Stalls | null = null;
  private stallItems: { items: StallItem[]; open: boolean } | null = null;
  private lanterns: Lanterns | null = null;
  private evening = 0;
  private season: Season = "spring";
  private readonly swimmers = new Map<Character, Swimmer>();
  private readonly yukata = new Set<Character>();
  private readonly carrying = new Map<Character, THREE.Sprite>();
  private ringDisplay: THREE.Mesh | null = null;
  private readonly time = { value: 0 };
  private readonly fireworks: Fireworks;
  private launched = 0;
  private readonly textures = new WeakMap<Art, THREE.Texture>();
  private readonly fallbackArt = new Map<string, Art>();
  private paths: Path[] = [];

  get currentPaths(): readonly Path[] { return this.paths; }

  constructor(readonly g: Game, readonly host: SummerHost) {
    const engine = g.engine;
    const size = new THREE.Vector2();
    this.fireworks = new Fireworks(() => engine.camera, () => {
      engine.renderer.getDrawingBufferSize(size);
      return size.y / (2 * Math.tan(THREE.MathUtils.degToRad(engine.camera.fov) / 2)) / 100;
    });
    host.root.add(this.fireworks.group);
  }

  get lakeBuilt() { return !!this.mask; }

  // ───────────── lake ─────────────
  drawLake() {
    return drawLakeOnLand({ g: this.g, holdCamera: (view, snap) => this.host.holdCamera(view, snap) });
  }

  async buildLake(params: LakeParams, animate_: boolean) {
    this.clearLake();
    const mask = this.mask = decodeLake(params);
    this.lakeParams = params;
    const lake = this.lake = new LakeView(mask, this.host.assets, this.time, (x, z) => this.nearFestival(x, z));
    this.host.root.add(lake.group);
    this.paintPaths();
    this.host.rebuildNav();
    if (!animate_) { lake.carve(this.host.ground.geometry, 1); return; }
    lake.fill.value = 0;
    lake.showShore(false);
    // The bowl sinks (a few steps; each recomputes the ground's normals), then the water rises from the middle.
    for (let k = 1; k <= 8; k++) {
      lake.carve(this.host.ground.geometry, k / 8);
      await animate(0.14, () => {});
    }
    await animate(2.6, (t) => { lake.fill.value = t * t * (3 - 2 * t); });
    lake.fill.value = 1;
    lake.showShore(true);
  }

  private clearLake() {
    if (!this.lake) return;
    this.lake.group.removeFromParent();
    this.lake = null;
    this.mask = null;
    this.paths = [];
    this.repaintSpringPaths();
    this.host.pathsChanged();
  }

  private nearFestival(x: number, z: number) {
    const f = FESTIVAL_ZONE;
    return x > f.minX - 0.6 && x < f.maxX + 0.6 && z > f.minZ - 1.4 && z < f.maxZ + 0.6;
  }

  /** Worn paths: round the lake, from the farm lane to the festival, and through the stall gaps to the shore. */
  private paintPaths() {
    if (!this.mask) return;
    const loop = shoreRing(this.mask, 1.45, 28).map(({ stand }) => [stand.x, stand.z] as const)
      .filter(([x, z]) => x > LAKE_ZONE.minX - 0.4 && x < LAKE_ZONE.maxX + 0.6 && z > LAKE_ZONE.minZ - 0.6);
    this.paths = [
      { points: [...loop, loop[0]], width: 0.75 },
      { points: [[FARM.maxX - 0.4, FARM.maxZ - 0.5], [FESTIVAL_ENTRY.x, FESTIVAL_ENTRY.z], [24, -5.6], [28.2, -5.5], [31.4, -5.9]], width: 1.35 },
      { points: [[24.45, -6.2], [24.4, -9.6]], width: 0.8 },
      { points: [[27.85, -6.2], [27.9, -9.6]], width: 0.8 }
    ];
    this.repaintSpringPaths();
    this.host.pathsChanged();
  }

  /** A spring replan must retain the lake and festival paths where their paint boxes overlap. */
  repaintSpringPaths() {
    repaintPaths(this.host.ground.geometry, [...this.host.springPaths(), ...this.paths],
      { minX: FARM.maxX + 0.2, maxX: LAKE_ZONE.maxX + 2, minZ: LAKE_ZONE.minZ - 1.5, maxZ: FESTIVAL_ZONE.maxZ + 0.8 });
  }

  // ───────────── swimming ─────────────
  setSwimmer(c: Character, spot: XZ | false, ring: Art | null) {
    const old = this.swimmers.get(c);
    old?.ring?.removeFromParent();
    if (spot === false) {
      if (!old) return;
      this.swimmers.delete(c);
      const entry = this.spots().entry;
      let best = entry[0] ?? old.spot, bestD = Infinity;
      for (const e of entry) { const d = Math.hypot(e.x - old.spot.x, e.z - old.spot.z); if (d < bestD) { bestD = d; best = e; } }
      c.root.position.set(best.x, 0, best.z);
      return;
    }
    c.stop();
    c.setBase("idle");
    c.root.position.set(spot.x, SWIM_Y, spot.z);
    let ringMesh: THREE.Mesh | null = null;
    if (ring) {
      ringMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95).rotateX(-Math.PI / 2),
        new THREE.MeshLambertMaterial({ map: this.textureFor(ring, false), transparent: true, alphaTest: 0.15, side: THREE.DoubleSide }));
      ringMesh.name = "swim-ring";
      ringMesh.renderOrder = 2;
      this.host.root.add(ringMesh);
    }
    this.swimmers.set(c, { spot, ring: ringMesh, phase: Math.random() * 6 });
  }

  setRingDisplay(art: Art | null) {
    this.ringDisplay?.removeFromParent();
    this.ringDisplay = null;
    if (!art || !this.mask) return;
    const entry = this.spots().entry[0];
    if (!entry) return;
    // Propped on the grass by the first swimming spot, tilted toward the path.
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.85), new THREE.MeshLambertMaterial({ map: this.textureFor(art, false), transparent: true, alphaTest: 0.15, side: THREE.DoubleSide }));
    m.position.set(entry.x + 0.7, 0.4, entry.z + 0.3);
    m.rotation.set(-0.35, 0.3, 0);
    m.name = "swim-ring-display";
    this.host.root.add(m);
    this.ringDisplay = m;
  }

  // ───────────── festival ─────────────
  setStalls(items: StallItem[] | null, open: boolean) {
    const same = this.stallItems && items && this.stallItems.items.length === items.length
      && this.stallItems.items.every((it, i) => it.art === items[i].art && it.label === items[i].label);
    this.stallItems = items ? { items: items.slice(0, STALLS.length), open } : null;
    if (!same) {
      this.stalls?.dispose();
      this.stalls = items ? new Stalls(items, this.host.assets) : null;
      if (this.stalls) this.host.root.add(this.stalls.group);
      this.host.rebuildNav();
    }
    this.stalls?.setOpen(open);
  }

  setLanterns(visible: boolean) {
    if (visible && !this.lanterns) { this.lanterns = new Lanterns(this.host.assets); this.host.root.add(this.lanterns.group); }
    if (this.lanterns) this.lanterns.group.visible = visible;
  }

  setEvening(t: number) {
    this.evening = THREE.MathUtils.clamp(t, 0, 1);
    eveningBlend.value = this.season === "summer" ? this.evening : 0;
    this.host.weather.setTimeOfDay(eveningBlend.value > 0.8 ? "night" : "day");
  }

  carryFood(c: Character, item: StallItem | null) {
    const old = this.carrying.get(c);
    if (old) { old.removeFromParent(); (old.material as THREE.SpriteMaterial).dispose(); this.carrying.delete(c); }
    if (!item) return;
    const art = item.art ?? this.fallback(item.label);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.textureFor(art) }));
    const size = Math.max(art.w, art.h);
    sprite.scale.set(0.34 * art.w / size, 0.34 * art.h / size, 1);
    sprite.position.y = 0.1;
    sprite.name = "carried-food";
    c.hand.add(sprite);
    this.carrying.set(c, sprite);
  }

  setYukata(c: Character, design: YukataDesign | null) {
    wearYukata(c, design);
    if (design) this.yukata.add(c); else this.yukata.delete(c);
  }

  private fallback(label: string) {
    let art = this.fallbackArt.get(label);
    if (!art) this.fallbackArt.set(label, art = fallbackFood(label));
    return art;
  }

  /** `autoFill` false keeps a ring's hole open (the child's own paint-bucket fills still show). */
  private textureFor(art: Art, autoFill = true) {
    const cache = autoFill ? this.textures : this.openTextures;
    let t = cache.get(art);
    if (!t) cache.set(art, t = this.host.assets.own(artTexture(art, art.w / art.h, 256, { autoFill })));
    return t;
  }
  private readonly openTextures = new WeakMap<Art, THREE.Texture>();

  // ───────────── fireworks ─────────────
  get fireworkSky() {
    const m = this.mask;
    if (!m) return { x: 27.5, y: 7, z: -24 };
    // Low over the far shore: far enough from the crowd that one camera holds faces, the lake and the bursts.
    const c = m.centroid(), b = m.bounds();
    return { x: c.x, y: 7, z: Math.min(c.z - 3, b.minZ - 2.5) };
  }

  launchFirework(art: Art, options: FireworkOptions = {}) {
    const sky = this.fireworkSky;
    const index = options.index ?? 0;
    // A fixed spread of launch points along the far shore and burst heights, picked by `index`.
    const k = (Math.sin(index * 12.9898 + 1.7) * 43758.5453) % 1;
    // The side comes from the hash too: callers pass fractional indexes, so `index % 2` would put them all on one side.
    const spread = Math.abs(k), side = k >= 0 ? 1 : -1;
    const dx = options.at ? options.at.x - sky.x : side * (1 + spread * 6.5);
    const launch = options.at ? v(options.at.x, 0, options.at.z) : v(sky.x + dx, LAKE_Y, sky.z + 1.5);
    const burst = v(launch.x + (spread - 0.5) * 1.2, sky.y + (spread - 0.5) * 3, launch.z - 0.5);
    this.launched++;
    return this.fireworks.launch(art, launch, burst, options.scale ?? 1);
  }

  /** Where the fireworks crowd stands: the lake's south shore, between the stalls and the water. */
  private crowdCentre(): XZ {
    const viewing = this.spots().viewing.slice(0, 6);
    return viewing.reduce((a, s) => ({ x: a.x + s.x / viewing.length, z: a.z + s.z / viewing.length }), { x: 0, z: 0 });
  }

  fireworkViews(): FireworkViews {
    const sky = this.fireworkSky, c = this.crowdCentre();
    // Close: from the water's edge looking back at the faces, lanterns and stalls behind them.
    const crowd0: View = { pos: v(c.x + 0.8, 1.35, c.z - 2.7), look: v(c.x, 1.2, c.z + 0.3) };
    // Then round to the east end of the shore, looking back across the crowd's heads and the lake at the sky.
    // North of the lantern strings (poles at z ≈ -8.9), so no pole or lantern sits in front of the sky.
    const behind = Math.min(c.z + 1.2, Math.min(...LANTERN_POLES.map((p) => p.z)) - 0.9);
    // Low (1.6 m) and tilted only ~9° up: the 38° lens then holds the lake's reflections along the bottom and the bursts above.
    const at1 = v(Math.min(c.x + 8, BOUNDS.maxX - 0.5), 1.6, behind);
    const far = Math.hypot(sky.x - 1 - at1.x, sky.z + 2 - at1.z);
    const crowd1: View = { pos: at1, look: v(sky.x - 1, at1.y + far * Math.tan(THREE.MathUtils.degToRad(9)), sky.z + 2) };
    const pull1: View = { pos: v(9, 17, 12), look: v(sky.x - 2, 5.5, sky.z + 4) };
    const pos = new THREE.Vector3(), look = new THREE.Vector3();
    return {
      crowd: (t) => {
        const k = t * t * (3 - 2 * t);
        // Along the water's edge to the east end, bowed out over the lake so it never cuts through the group.
        pos.lerpVectors(crowd0.pos, crowd1.pos, k);
        pos.z -= Math.sin(k * Math.PI) * 1.5;
        pos.y += Math.sin(k * Math.PI) * 0.8;
        look.lerpVectors(crowd0.look, crowd1.look, k);
        return { pos: pos.clone(), look: look.clone() };
      },
      pull: (t) => {
        const k = t * t * (3 - 2 * t), lift = t * t;
        pos.lerpVectors(crowd1.pos, pull1.pos, k);
        pos.y = crowd1.pos.y + (pull1.pos.y - crowd1.pos.y) * lift;
        look.lerpVectors(crowd1.look, pull1.look, k);
        return { pos: pos.clone(), look: look.clone() };
      }
    };
  }

  get views(): SummerViews {
    const c = this.mask?.centroid() ?? { x: 27.5, z: -17 };
    return {
      lake: { pos: v(c.x - 4, 15, c.z + 17), look: v(c.x, 0, c.z - 0.5) },
      stalls: { pos: v(26.1, 4.3, -0.9), look: v(26.1, 1.3, -7.6) },
      festival: { pos: v(25.4, 3.1, -1.4), look: v(26.8, 1.6, -13) }
    };
  }

  spots(): SummerSpots {
    const lake = lakeSeats(this.mask ?? decodeLake(defaultLakeParams()));
    const festival = festivalSeats();
    const sky = this.fireworkSky;
    const lookSky = (p: XZ): Seat => ({ x: p.x, z: p.z, look: { x: sky.x, z: sky.z } });
    // The crowd faces the lake from its south shore (nearest the stalls first); the festival ground is behind the
    // stalls, so it only adds standing room when the shore is short.
    const southShore = lake.lakeShore.filter((s) => s.z > lake.centre.z && s.z < FESTIVAL_ZONE.minZ - 0.7)
      .sort((a, b) => b.z - a.z).slice(0, 7);
    const front = southShore[0] ?? { x: 26.1, z: -10 };
    return {
      lakeShore: lake.lakeShore, lakeSit: lake.lakeSit, lakeWalk: lake.lakeWalk, swim: lake.swim, entry: lake.entry,
      stallFront: STALLS.map((_, i) => stallFront(i)), stallKeeper: STALLS.map((_, i) => stallKeeper(i)),
      festival,
      viewing: [...southShore, ...festival].map(lookSky),
      playerViewing: lookSky({ x: front.x + 0.9, z: front.z - 0.3 }),
      festivalEntry: FESTIVAL_ENTRY
    };
  }

  /** Lake (as row runs) and stall counters block walking. */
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
    if (this.stalls) for (let i = 0; i < STALLS.length; i++) capsules.push(stallCapsule(i));
    return { capsules };
  }

  // ───────────── restore, season, frame ─────────────
  /** Restores permanent summer creations (the lake stays in every season once made). Never animates. */
  sync(save: SeasonsSave, season: Season) {
    this.season = season;
    const lake = save.geography.lake;
    if (lake && (!this.lake || JSON.stringify(lake) !== JSON.stringify(this.lakeParams))) void this.buildLake(lake, false);
    else if (lake && this.lake) this.lake.carve(this.host.ground.geometry, 1); // re-assert after a river rebuild
    if (!lake && this.lake) this.clearLake();
    this.setEvening(this.evening);
  }

  setSeason(season: Season) {
    this.season = season;
    if (season !== "summer") {
      this.setEvening(0);
      this.fireworks.clear();
    } else this.setEvening(this.evening);
  }

  update(dt: number) {
    this.time.value += dt;
    this.fireworks.update(dt);
    this.lanterns?.update();
    for (const [c, s] of this.swimmers) {
      if (!c.root.parent) continue;
      s.phase += dt;
      const bob = Math.sin(s.phase * 2.1) * 0.035;
      c.root.position.set(s.spot.x + Math.sin(s.phase * 0.4) * 0.12, SWIM_Y + bob, s.spot.z + Math.cos(s.phase * 0.33) * 0.1);
      if (s.ring) {
        s.ring.position.set(c.root.position.x, LAKE_Y + 0.05 + bob * 0.5, c.root.position.z);
        s.ring.rotation.y = s.phase * 0.2;
      }
    }
  }

  state() {
    return {
      lake: this.mask ? { built: true, area: this.mask.area } : { built: false, area: 0 },
      stalls: this.stallItems ? { count: this.stallItems.items.length, open: this.stallItems.open, labels: this.stallItems.items.map((i) => i.label) } : null,
      lanterns: !!this.lanterns?.group.visible, evening: this.evening, swimmers: this.swimmers.size, yukata: this.yukata.size,
      carrying: this.carrying.size, fireworks: this.launched, liveFireworks: this.fireworks.live
    };
  }

  dispose() {
    this.fireworks.clear();
    this.stalls?.dispose();
    eveningBlend.value = 0;
  }
}
