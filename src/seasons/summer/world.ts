import { artVolume, canvasVolume, foodVolumeCategory } from "../../objects/drawnVolume.ts";
/**
 * Summer scenery (2026-12-13; DESIGN_DECISIONS "Plan review: Four Seasons summer"): the child's lake, the matsuri
 * ground, lanterns, evening light, fireworks, swimmers, food in hand and the yukata. Stories drive it through
 * `SummerWorld` (api.ts); the town restores the lake from the save through `sync`.
 */
import * as THREE from "three";
import { renderArt, type Art } from "../../draw/art.ts";
import { artTexture } from "../../draw/artTexture.ts";
import type { Game } from "../../game/game.ts";
import type { View } from "../../world/areas/room.ts";
import type { Character } from "../../world/characters.ts";
import type { Capsule, NavMap } from "../../world/nav.ts";
import { animate } from "../../world/tween.ts";
import type { Season } from "../calendar.ts";
import { repaintPaths } from "../gen/ground.ts";
import { eveningBlend } from "../gen/timeOfDay.ts";
import { FARM, FESTIVAL_ZONE, LAKE_ZONE, PROMENADE } from "../layout.ts";
import type { SeasonsSave } from "../save.ts";
import type { SceneAssets } from "../scenery.ts";
import type { Path } from "../spring/land.ts";
import type { TownWeather } from "../weather.ts";
import type { FireworkOptions, FireworkViews, LakeParams, Seat, StallItem, SummerSpots, SummerViews, SummerWorld, XZ, YukataDesign } from "./api.ts";
import { benchMesh, fallbackFood, Lanterns, Stalls } from "./festival.ts";
import { litUniform } from "../gen/timeOfDay.ts";
import { BENCHES, FESTIVAL_ENTRY, FESTIVAL_GATE, festivalSeats, goldfishCapsule, goldfishFront, goldfishKeeper, LANE, LANTERN_ROWS, LAUNCH_STATION,
  launchCapsule, launchFront, launchKeeper, GOLDFISH_STALL, placedPoint, STALLS, stallCapsule, stallFront, stallKeeper } from "./festivalPlan.ts";
import { Fireworks } from "./fireworks.ts";
import { decodeLake, defaultLakeParams, lakeSeats, shoreRing, type LakeMask } from "./lake.ts";
import { drawLakeOnLand } from "./landscapeLake.ts";
import { LAKE_Y, LakeView, lampUniforms, MAX_LAMPS } from "./water.ts";
import { wearYukata } from "./yukataWear.ts";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const SWIM_Y = -0.66;
/** Deepest a swimmer's feet go (m below ground level): SWIM_Y. */
export const SWIM_DEPTH = -SWIM_Y;

export interface SummerHost {
  root: THREE.Group;
  assets: SceneAssets;
  ground: THREE.Mesh;
  weather: TownWeather;
  rebuildNav(): void;
  springPaths(): readonly Path[];
  pathsChanged(): void;
  holdCamera(view: View | null, snap?: boolean): void;
  /** The town nav with the lake walkable (built by the town alongside its nav). */
  swimNav(): NavMap | null;
}

interface Swimmer { spot: XZ; target: XZ; ring: THREE.Mesh | null; phase: number; rippleIn: number }

const RIPPLES = 16, DROPS = 40;
/**
 * Pooled water and crumb effects (2026-12-16): expanding ripple rings on the water (one additive instanced mesh;
 * fading = colour to black) and little droplets / crumbs (one instanced mesh, shrinking to nothing). No allocation
 * after construction.
 */
class WaterFx {
  readonly ripples: THREE.InstancedMesh;
  readonly drops: THREE.InstancedMesh;
  private readonly ring = Array.from({ length: RIPPLES }, () => ({ x: 0, z: 0, age: 1, life: 1, size: 1, strength: 0 }));
  private readonly drop = Array.from({ length: DROPS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), age: 1, life: 1, size: 0.03, floor: 0 }));
  private nextRing = 0;
  private nextDrop = 0;
  private readonly m = new THREE.Matrix4();
  private readonly c = new THREE.Color();
  private readonly q = new THREE.Quaternion();
  private readonly sv = new THREE.Vector3();

  constructor(assets: SceneAssets) {
    this.ripples = new THREE.InstancedMesh(assets.own(new THREE.RingGeometry(0.82, 1, 28).rotateX(-Math.PI / 2)),
      assets.own(new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })), RIPPLES);
    this.ripples.name = "seasons-lake-ripples";
    this.ripples.frustumCulled = false;
    this.ripples.renderOrder = 1;
    this.drops = new THREE.InstancedMesh(assets.own(new THREE.IcosahedronGeometry(1, 0)),
      assets.own(new THREE.MeshLambertMaterial({ color: "#ffffff" })), DROPS);
    this.drops.name = "seasons-drops";
    this.drops.frustumCulled = false;
    for (let i = 0; i < RIPPLES; i++) this.ripples.setColorAt(i, this.c.setRGB(0, 0, 0));
    for (let i = 0; i < DROPS; i++) { this.drops.setColorAt(i, this.c.set("#ffffff")); this.drops.setMatrixAt(i, this.m.makeScale(0, 0, 0)); }
    this.ripples.count = RIPPLES;
  }

  ripple(x: number, z: number, size = 0.9, strength = 0.32, life = 1.6) {
    const r = this.ring[this.nextRing++ % RIPPLES];
    Object.assign(r, { x, z, age: 0, life, size, strength });
  }

  /** `n` droplets thrown up from p (splash: water colour; crumbs: food colour, falling to the ground). */
  burst(p: THREE.Vector3, n: number, colour: string, speed: number, floor: number, size = 0.03) {
    this.c.set(colour);
    for (let k = 0; k < n; k++) {
      const i = this.nextDrop++ % DROPS, d = this.drop[i];
      const a = Math.random() * Math.PI * 2, up = 0.5 + Math.random() * 0.8;
      d.p.copy(p);
      d.v.set(Math.cos(a) * speed * (0.4 + Math.random() * 0.6), up * speed * 1.6, Math.sin(a) * speed * (0.4 + Math.random() * 0.6));
      d.age = 0; d.life = 0.55 + Math.random() * 0.35; d.size = size * (0.6 + Math.random() * 0.8); d.floor = floor;
      this.drops.setColorAt(i, this.c);
    }
    if (this.drops.instanceColor) this.drops.instanceColor.needsUpdate = true;
  }

  update(dt: number) {
    for (let i = 0; i < RIPPLES; i++) {
      const r = this.ring[i];
      if (r.age >= r.life) { this.ripples.setColorAt(i, this.c.setRGB(0, 0, 0)); this.ripples.setMatrixAt(i, this.m.makeScale(0, 0, 0)); continue; }
      r.age += dt;
      const t = Math.min(1, r.age / r.life), scale = r.size * (0.25 + 0.75 * (1 - (1 - t) * (1 - t)));
      this.ripples.setMatrixAt(i, this.m.makeScale(scale, 1, scale).setPosition(r.x, LAKE_Y + 0.015, r.z));
      const k = r.strength * (1 - t) * (1 - t);
      this.ripples.setColorAt(i, this.c.setRGB(k, k, k));
    }
    this.ripples.instanceMatrix.needsUpdate = true;
    if (this.ripples.instanceColor) this.ripples.instanceColor.needsUpdate = true;
    for (let i = 0; i < DROPS; i++) {
      const d = this.drop[i];
      if (d.age >= d.life) { this.drops.setMatrixAt(i, this.m.makeScale(0, 0, 0)); continue; }
      d.age += dt;
      d.v.y -= 9.8 * dt;
      d.p.addScaledVector(d.v, dt);
      if (d.p.y < d.floor) { d.p.y = d.floor; d.v.set(0, 0, 0); }
      const s = d.size * (1 - Math.max(0, d.age / d.life - 0.6) / 0.4);
      this.drops.setMatrixAt(i, this.m.compose(d.p, this.q, this.sv.set(s, s, s)));
    }
    this.drops.instanceMatrix.needsUpdate = true;
  }
}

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
  private readonly carrying = new Map<Character, THREE.Group>();
  private ringDisplay: THREE.Mesh | null = null;
  private readonly time = { value: 0 };
  private readonly fireworks: Fireworks;
  private launched = 0;
  private readonly textures = new WeakMap<Art, THREE.Texture>();
  private readonly fallbackArt = new Map<string, Art>();
  private paths: Path[] = [];

  get currentPaths(): readonly Path[] { return this.paths; }

  private readonly fx: WaterFx;
  private readonly sv = new THREE.Vector3();
  private readonly sv2 = new THREE.Vector3();

  constructor(readonly g: Game, readonly host: SummerHost) {
    const engine = g.engine;
    const size = new THREE.Vector2();
    this.fireworks = new Fireworks(() => engine.camera, () => {
      engine.renderer.getDrawingBufferSize(size);
      return size.y / (2 * Math.tan(THREE.MathUtils.degToRad(engine.camera.fov) / 2)) / 100;
    });
    host.root.add(this.fireworks.group);
    this.fx = new WaterFx(host.assets);
    host.root.add(this.fx.ripples, this.fx.drops);
  }

  get lakeBuilt() { return !!this.mask; }

  // ───────────── lake ─────────────
  drawLake(initial?: LakeParams | null) {
    return drawLakeOnLand({ g: this.g, holdCamera: (view, snap) => this.host.holdCamera(view, snap) }, initial);
  }

  lakeDepth(x: number, z: number) {
    // The smoothed field the water and the carved bowl use, so the body sinks exactly where the water is.
    const d = this.lake?.shoreAt(x, z) ?? -10;
    if (d <= 0) return 0;
    const t = THREE.MathUtils.clamp(d / 1.1, 0, 1);
    return SWIM_DEPTH * t * t * (3 - 2 * t);
  }

  swimNav() { return this.mask ? this.host.swimNav() : null; }

  private makeRing(art: Art, size: number, horizontal: boolean): THREE.Mesh {
    const volume = artVolume(art, "swim-ring", { w: size, h: size }, true);
    if (volume) {
      if (horizontal) volume.mesh.geometry.rotateX(-Math.PI / 2);
      volume.mesh.userData.release = volume.dispose;
      return volume.mesh;
    }
    const geometry = new THREE.PlaneGeometry(size, size);
    if (horizontal) geometry.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ map: this.textureFor(art, false), transparent: true, alphaTest: 0.15, side: THREE.DoubleSide }));
    mesh.userData.release = () => { geometry.dispose(); mesh.material.dispose(); };
    return mesh;
  }
  private releaseRing(ring: THREE.Mesh | null | undefined) {
    if (!ring) return;
    ring.removeFromParent();
    ring.userData.release?.();
  }

  private readonly ringsOn = new Map<Character, THREE.Mesh>();
  setRingOn(c: Character, ring: Art | null) {
    const old = this.ringsOn.get(c);
    if (old) { this.releaseRing(old); this.ringsOn.delete(c); }
    if (!ring) return;
    const mesh = this.makeRing(ring, 0.95, true);
    mesh.name = "swim-ring";
    mesh.renderOrder = 2;
    this.host.root.add(mesh);
    this.ringsOn.set(c, mesh);
  }

  async buildLake(params: LakeParams, animate_: boolean) {
    this.clearLake();
    const mask = this.mask = decodeLake(params);
    this.lakeParams = params;
    const lake = this.lake = new LakeView(mask, this.host.assets, this.time, (x, z) => this.nearFestival(x, z));
    this.host.root.add(lake.group);
    this.benches ??= benchMesh(this.host.assets);
    this.host.root.add(this.benches);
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
    this.benches?.removeFromParent();
    this.lake = null;
    this.mask = null;
    this.paths = [];
    this.repaintSpringPaths();
    this.host.pathsChanged();
  }

  private benches: THREE.Mesh | null = null;

  /** No reeds or stones on the festival ground or the beach (where swimming starts). */
  private nearFestival(x: number, z: number) {
    const f = FESTIVAL_ZONE;
    if (x > f.minX - 0.6 && x < f.maxX + 0.6 && z > f.minZ - 1.4 && z < f.maxZ + 0.6) return true;
    const b = this.beachSpot;
    return !!b && Math.hypot(x - b.x, z - b.z) < 2.6;
  }
  private beachSpot: XZ | null = null;

  /** Worn paths: round the lake, from the farm lane to the festival, and through the stall gaps to the shore. */
  private paintPaths() {
    if (!this.mask) return;
    const loop = shoreRing(this.mask, 1.45, 28).map(({ stand }) => [stand.x, stand.z] as const)
      .filter(([x, z]) => x > LAKE_ZONE.minX - 0.4 && x < LAKE_ZONE.maxX + 0.6 && z > LAKE_ZONE.minZ - 0.6);
    const beach = this.beachSpot = this.spots().beach;
    // The promenade: from the farm lane east along the lake's south side to the festival gate, then the lane north.
    const promenadeZ = (PROMENADE.minZ + PROMENADE.maxZ) / 2 - 0.3;
    this.paths = [
      { points: [...loop, loop[0]], width: 0.75 },
      { points: [[FARM.maxX - 0.4, FARM.maxZ - 0.5], [21.2, -6.4], [27, promenadeZ + 0.25], [34, promenadeZ - 0.1], [40.5, promenadeZ + 0.2],
        [FESTIVAL_GATE.x - 1.6, FESTIVAL_GATE.z - 0.4], [FESTIVAL_GATE.x, FESTIVAL_GATE.z + 0.3]], width: 1.5 },
      { points: [[FESTIVAL_GATE.x, FESTIVAL_GATE.z + 0.3], [LANE.x - 0.1, -9], [LANE.x + 0.1, -14], [LANE.x, LANE.north - 0.4]], width: LANE.width - 0.5 },
      // A short sandy spur down to the beach.
      { points: [[beach.x, promenadeZ], [beach.x, beach.z + 0.2]], width: 1.1 }
    ];
    this.repaintSpringPaths();
    this.host.pathsChanged();
  }

  /** A spring replan must retain the lake and festival paths where their paint boxes overlap. */
  repaintSpringPaths() {
    repaintPaths(this.host.ground.geometry, [...this.host.springPaths(), ...this.paths],
      { minX: FARM.maxX + 0.2, maxX: FESTIVAL_ZONE.maxX + 1, minZ: LAKE_ZONE.minZ - 1.5, maxZ: FESTIVAL_ZONE.maxZ + 0.8 });
  }

  // ───────────── swimming ─────────────
  setSwimmer(c: Character, spot: XZ | false, ring: Art | null) {
    const old = this.swimmers.get(c);
    if (old && spot !== false) {
      // Already in the water: glide to the new spot (2026-12-16), ring and all.
      old.target = { x: spot.x, z: spot.z };
      return;
    }
    this.releaseRing(old?.ring);
    if (spot === false) {
      if (!old) return;
      this.swimmers.delete(c);
      const entry = this.spots().entry;
      let best = entry[0] ?? old.spot, bestD = Infinity;
      for (const e of entry) { const d = Math.hypot(e.x - old.spot.x, e.z - old.spot.z); if (d < bestD) { bestD = d; best = e; } }
      c.root.position.set(best.x, 0, best.z);
      c.setBase("idle");
      return;
    }
    c.stop();
    c.setBase("swim");
    c.root.position.set(spot.x, SWIM_Y, spot.z);
    let ringMesh: THREE.Mesh | null = null;
    if (ring) {
      ringMesh = this.makeRing(ring, 0.95, true);
      ringMesh.name = "swim-ring";
      ringMesh.renderOrder = 2;
      this.host.root.add(ringMesh);
    }
    this.swimmers.set(c, { spot: { x: spot.x, z: spot.z }, target: { x: spot.x, z: spot.z }, ring: ringMesh, phase: Math.random() * 6, rippleIn: 0 });
    this.fx.burst(this.sv.set(spot.x, LAKE_Y, spot.z), 8, "#e6f6ff", 0.9, LAKE_Y - 0.2, 0.028);
    this.fx.ripple(spot.x, spot.z, 1.3, 0.4);
  }

  setRingDisplay(art: Art | null) {
    this.releaseRing(this.ringDisplay);
    this.ringDisplay = null;
    if (!art || !this.mask) return;
    const entry = this.spots().entry[0];
    if (!entry) return;
    // Propped on the grass by the first swimming spot, tilted toward the path.
    const m = this.makeRing(art, 0.85, false);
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
      if (this.stalls) { this.host.root.add(this.stalls.group); this.stalls.setGoldfish(this.goldfishArt); }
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

  private foodProp(item: StallItem) {
    const art = item.art ?? this.fallback(item.label);
    const group = new THREE.Group();
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.textureFor(art) }));
    const size = Math.max(art.w, art.h);
    sprite.scale.set(0.34 * art.w / size, 0.34 * art.h / size, 1);
    group.add(sprite);
    const category = foodVolumeCategory(item.label);
    const volume = item.art ? artVolume(art, category, { w: 0.34, h: 0.34 }, true) : null;
    if (volume) { sprite.visible = false; group.add(volume.mesh); }
    group.userData = { art, category, sprite, volume, release: () => {
      group.userData.volume?.dispose();
      group.userData.texture?.dispose();
      sprite.material.dispose();
    } };
    return group;
  }

  carryFood(c: Character, item: StallItem | null) {
    const old = this.carrying.get(c);
    if (old) {
      old.removeFromParent();
      old.userData.release();
      this.carrying.delete(c);
    }
    if (!item) return;
    const sprite = this.foodProp(item);
    sprite.position.y = 0.1;
    sprite.name = "carried-food";
    c.hand.add(sprite);
    this.carrying.set(c, sprite);
  }

  /** The food arcs from the giver's hand to the receiver's (a little hop), then the receiver carries it. */
  async handFood(from: Character, to: Character, item: StallItem) {
    this.carryFood(from, null);
    const sprite = this.foodProp(item);
    sprite.name = "handed-food";
    this.host.root.add(sprite);
    const a = this.sv, b = this.sv2;
    try {
      await animate(0.65, (t) => {
        from.hand.getWorldPosition(a); to.hand.getWorldPosition(b);
        const k = t * t * (3 - 2 * t);
        sprite.position.lerpVectors(a, b, k);
        sprite.position.y += 0.1 + Math.sin(k * Math.PI) * 0.28;
      });
    } finally {
      sprite.removeFromParent();
      sprite.userData.release();
    }
    this.carryFood(to, item);
  }

  /**
   * Bites out of the carried drawing: the picture is copied once to its own canvas and each bite cuts a scalloped
   * mouthful from its top edge (the child's own art, bitten). Crumbs fall from the hand. 3 = all gone.
   */
  biteFood(c: Character, bites: number) {
    const sprite = this.carrying.get(c);
    if (!sprite) return;
    c.hand.getWorldPosition(this.sv);
    this.fx.burst(this.sv.setY(this.sv.y + 0.08), 7, "#d9a96a", 0.55, Math.max(0, c.root.position.y) + 0.01, 0.018);
    if (bites >= 3) { this.carryFood(c, null); return; }
    const state = sprite.userData as { art?: Art; canvas?: HTMLCanvasElement; texture?: THREE.CanvasTexture; bites?: number; sprite: THREE.Sprite; volume: ReturnType<typeof artVolume>; category: string };
    if (!state.canvas && state.art) {
      const source = renderArt(state.art, 256).canvas;
      const canvas = document.createElement("canvas");
      canvas.width = source.width; canvas.height = source.height;
      canvas.getContext("2d")!.drawImage(source, 0, 0);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      state.canvas = canvas; state.texture = texture; state.bites = 0;
      const material = state.sprite.material;
      material.map = texture; material.needsUpdate = true;
    }
    const canvas = state.canvas, g = canvas?.getContext("2d");
    if (!canvas || !g || !state.texture) return;
    const w = canvas.width, h = canvas.height;
    g.globalCompositeOperation = "destination-out";
    for (let k = state.bites ?? 0; k < bites; k++) {
      // First bite from the top right, the second across the top: tooth-scalloped circles.
      const cx = k === 0 ? 0.82 * w : 0.42 * w, cy = k === 0 ? 0.18 * h : 0.06 * h, r = (k === 0 ? 0.26 : 0.34) * Math.min(w, h);
      g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      for (let t = 0; t < 7; t++) {
        const a = Math.PI * 0.35 + t / 6 * Math.PI * 1.1 + (k ? 0.4 : 0);
        g.beginPath(); g.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, r * 0.16, 0, Math.PI * 2); g.fill();
      }
    }
    g.globalCompositeOperation = "source-over";
    state.bites = bites;
    state.texture.needsUpdate = true;
    if (state.volume) {
      state.volume.mesh.removeFromParent();
      state.volume.dispose();
      // Reconstruct the bitten silhouette only at a bite, never during the frame loop.
      state.volume = canvasVolume(canvas, state.category, { w: 0.34 * (1 - 0.16 * bites), h: 0.34 * (1 - 0.16 * bites) }, true);
      if (state.volume) sprite.add(state.volume.mesh);
      state.sprite.visible = !state.volume;
    }
  }

  goldfishArt: Art | null = null;
  setGoldfish(art: Art | null) { this.goldfishArt = art; this.stalls?.setGoldfish(art); }

  pressLauncher() { this.stalls?.pressLauncher(); }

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
    if (!m) return { x: 31.5, y: 7, z: -24 };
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

  /** Where the fireworks crowd stands (2026-12-16): the lawn between the lake and the lane, facing the sky. */
  private crowdCentre(): XZ {
    const viewing = this.spots().viewing.slice(0, 6);
    return viewing.reduce((a, s) => ({ x: a.x + s.x / viewing.length, z: a.z + s.z / viewing.length }), { x: 0, z: 0 });
  }

  fireworkViews(): FireworkViews {
    const sky = this.fireworkSky, c = this.crowdCentre();
    // The crowd looks north-west over the lake: `dir` points from them to the sky, `side` to their right.
    const dl = Math.hypot(sky.x - c.x, sky.z - c.z) || 1;
    const dir = { x: (sky.x - c.x) / dl, z: (sky.z - c.z) / dl }, side = { x: -dir.z, z: dir.x };
    // Close: from the lake side, looking back at the faces with the lanterns and stalls behind them.
    const crowd0: View = { pos: v(c.x + dir.x * 2.8 + side.x * 0.7, 1.35, c.z + dir.z * 2.8 + side.z * 0.7), look: v(c.x, 1.2, c.z) };
    // Then round behind their shoulders, low (1.6 m) and tilted ~9° up: the reflections along the bottom, bursts above.
    const at1 = v(c.x - dir.x * 1.7 - side.x * 1.4, 1.6, c.z - dir.z * 1.7 - side.z * 1.4);
    const far = Math.hypot(sky.x - at1.x, sky.z - at1.z);
    const crowd1: View = { pos: at1, look: v(sky.x, at1.y + far * Math.tan(THREE.MathUtils.degToRad(9)), sky.z) };
    // Panorama: high over the lane's south end, the lanterns in front, the lake and the bursts beyond.
    const pull1: View = { pos: v(LANE.x + 3, 16, LANE.south + 9), look: v(sky.x + 2, 4.5, sky.z + 6) };
    const pos = new THREE.Vector3(), look = new THREE.Vector3();
    return {
      crowd: (t) => {
        const k = t * t * (3 - 2 * t);
        // A swing round the group's south end, bowed out so it never cuts through anyone.
        pos.lerpVectors(crowd0.pos, crowd1.pos, k);
        const bow = Math.sin(k * Math.PI);
        pos.x += side.x * 1.8 * bow; pos.z += side.z * 1.8 * bow;
        pos.y += bow * 0.8;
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
    const m = this.mask;
    const c = m?.centroid() ?? { x: 31.5, z: -16.5 };
    const b = m?.bounds() ?? { minX: 23, maxX: 40, minZ: -21, maxZ: -12 };
    const span = Math.max(b.maxX - b.minX, (b.maxZ - b.minZ) * 1.6, 12);
    const sky = this.fireworkSky, lf = launchFront();
    const vp = (s: typeof GOLDFISH_STALL, dx: number, y: number, dz: number) => { const p = placedPoint(s, dx, dz); return v(p.x, y, p.z); };
    return {
      lake: { pos: v(c.x - 1.5, 6 + span * 0.62, c.z + 6 + span * 0.72), look: v(c.x, 0, c.z - 0.5) },
      stalls: { pos: v(LANE.x - 2.2, 4.4, LANE.south + 5.2), look: v(LANE.x + 1.4, 1.3, -11.5) },
      festival: { pos: v(LANE.x - 1.2, 3.1, LANE.south + 3.6), look: v(LANE.x - 4.5, 1.8, -16) },
      grounds: { pos: v(LANE.x - 0.8, 3.4, LANE.south + 5.4), look: v(LANE.x + 0.6, 1.4, -14) },
      // Behind the child's shoulder in the stall's own frame (+z toward the lane), down onto the tank.
      goldfish: { pos: vp(GOLDFISH_STALL, -0.55, 2.5, 2.55), look: vp(GOLDFISH_STALL, 0, 0.45, -0.05) },
      // From the promenade side, low: the child at the console on the right, the lake and the bursts on the left.
      launch: { pos: v(lf.x - 0.2, 1.5, lf.z + 5.6), look: v(sky.x + 6.8, 2.7, sky.z + 2.6) }
    };
  }

  spots(): SummerSpots {
    const lake = lakeSeats(this.mask ?? decodeLake(defaultLakeParams()));
    const festival = festivalSeats();
    const sky = this.fireworkSky;
    const lookSky = (p: XZ): Seat => ({ x: p.x, z: p.z, look: { x: sky.x, z: sky.z } });
    // 2026-12-16: the crowd stands on the lawn between the lake and the lane (west of the lantern row), facing the
    // sky over the lake; then along the lake's south-east shore; the lane adds room when that is short.
    const lawnX = Math.min(LANE.x - LANE.width / 2 - 0.85, FESTIVAL_ZONE.minX);
    const lawn: XZ[] = [];
    for (let i = 0; i < 7; i++) lawn.push({ x: lawnX - (i % 2) * 0.9, z: -9.2 - i * 1.25 });
    const southShore = lake.lakeShore.filter((s) => s.z > lake.centre.z && s.x > lake.centre.x)
      .sort((a, b) => b.x - a.x).slice(0, 5);
    const front = { x: lawnX - 0.4, z: -13.6 };
    return {
      lakeShore: lake.lakeShore, lakeSit: lake.lakeSit, lakeWalk: lake.lakeWalk, swim: lake.swim, entry: lake.entry,
      stallFront: STALLS.map((_, i) => stallFront(i)), stallKeeper: STALLS.map((_, i) => stallKeeper(i)),
      festival,
      viewing: [...lawn, ...southShore, ...festival].map(lookSky),
      playerViewing: lookSky(front),
      festivalEntry: FESTIVAL_ENTRY,
      gate: FESTIVAL_GATE,
      beach: this.beach(lake.centre),
      benches: BENCHES.map((b) => ({ ...b, look: { ...b.look } })),
      goldfishFront: goldfishFront(), goldfishKeeper: goldfishKeeper(),
      launchFront: launchFront(), launchKeeper: launchKeeper()
    };
  }

  /** The promenade beach: the dry shore point nearest the lake's south side, facing the water. */
  private beach(centre: XZ): Seat {
    const m = this.mask ?? decodeLake(defaultLakeParams());
    const ring = shoreRing(m, 0.8, 32);
    let best = ring[0].stand, bestZ = -Infinity;
    for (const { stand } of ring) if (stand.z > bestZ && Math.abs(stand.x - centre.x) < 4) { bestZ = stand.z; best = stand; }
    return { x: best.x, z: best.z, look: { x: centre.x, z: centre.z } };
  }

  /** Lake (as row runs) and stall counters block walking; `lake` false leaves the water walkable (swimming). */
  navExtras(lake = true): { capsules: Capsule[] } {
    const capsules: Capsule[] = [];
    const m = this.mask;
    if (m && lake) {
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
    if (this.stalls) {
      for (let i = 0; i < STALLS.length; i++) capsules.push(stallCapsule(i));
      capsules.push(goldfishCapsule(), launchCapsule());
    }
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
    this.stalls?.update(dt);
    this.updateLampReflections();
    for (const [c, ring] of this.ringsOn) {
      const bob = Math.sin(this.time.value * 2.1 + c.root.id) * 0.02;
      ring.position.set(c.root.position.x, LAKE_Y + 0.05 + bob, c.root.position.z);
      ring.rotation.y = c.root.rotation.y;
      ring.visible = !!c.root.parent && c.root.visible;
    }
    const step = Math.min(dt, 0.1);
    for (const [c, s] of this.swimmers) {
      if (!c.root.parent) continue;
      s.phase += step;
      const dx = s.target.x - s.spot.x, dz = s.target.z - s.spot.z, dist = Math.hypot(dx, dz);
      const moving = dist > 0.05;
      if (moving) {
        // Slow breaststroke pace, easing in the last metre.
        const v = Math.min(dist, 0.55 * Math.min(1, dist + 0.3) * step);
        s.spot.x += dx / dist * v; s.spot.z += dz / dist * v;
        c.faceHeading(Math.atan2(dx, dz));
      }
      const bob = Math.sin(s.phase * 2.1) * 0.035;
      const drift = moving ? 0 : 1;
      c.root.position.set(s.spot.x + Math.sin(s.phase * 0.4) * 0.12 * drift, SWIM_Y + bob, s.spot.z + Math.cos(s.phase * 0.33) * 0.1 * drift);
      if (s.ring) {
        s.ring.position.set(c.root.position.x, LAKE_Y + 0.05 + bob * 0.5, c.root.position.z);
        s.ring.rotation.y = moving ? c.root.rotation.y : s.phase * 0.2;
      }
      if ((s.rippleIn -= step) <= 0) {
        s.rippleIn = moving ? 0.45 : 1.6 + Math.random();
        this.fx.ripple(c.root.position.x, c.root.position.z, moving ? 0.8 : 0.65, moving ? 0.3 : 0.16);
      }
    }
    // Anyone else in the water with a ring (the player): ripples as they move, a splash as they go in.
    for (const [c] of this.ringsOn) {
      const p = c.root.position, last = this.lastWet.get(c);
      if (!last) { this.lastWet.set(c, { x: p.x, z: p.z, t: 0 }); this.fx.burst(this.sv.set(p.x, LAKE_Y, p.z), 10, "#e6f6ff", 1, LAKE_Y - 0.2, 0.03); this.fx.ripple(p.x, p.z, 1.4, 0.4); continue; }
      const moved = Math.hypot(p.x - last.x, p.z - last.z);
      last.t -= step;
      if (last.t <= 0 && (moved > 0.25 || last.t < -1.8)) {
        this.fx.ripple(p.x, p.z, moved > 0.25 ? 0.85 : 0.6, moved > 0.25 ? 0.3 : 0.15);
        last.x = p.x; last.z = p.z; last.t = 0.35;
      }
    }
    for (const c of this.lastWet.keys()) if (!this.ringsOn.has(c)) this.lastWet.delete(c);
    this.fx.update(step);
  }
  private readonly lastWet = new Map<Character, { x: number; z: number; t: number }>();

  /** The lane's lake-side lanterns and the launch deck light the water a little at night. */
  private updateLampReflections() {
    const lamps = lampUniforms.uLamp.value;
    const lit = this.lanterns?.group.visible && this.mask ? Math.max(0, litUniform.value - 0.3) / 0.7 : 0;
    const west = LANTERN_ROWS[0];
    for (let i = 0; i < MAX_LAMPS; i++) {
      const p = i < MAX_LAMPS - 1 ? west[Math.min(west.length - 1, i)] : LAUNCH_STATION;
      lamps[i].set(p.x, p.z, lit * (i < MAX_LAMPS - 1 ? 0.55 : 0.4), 0);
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
    for (const ring of this.ringsOn.values()) this.releaseRing(ring);
    for (const swimmer of this.swimmers.values()) this.releaseRing(swimmer.ring);
    this.releaseRing(this.ringDisplay);
    for (const c of this.carrying.keys()) this.carryFood(c, null);
    this.stalls?.dispose();
    eveningBlend.value = 0;
  }
}
