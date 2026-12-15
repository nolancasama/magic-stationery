import * as THREE from "three";
import type { Art } from "../../draw/art.ts";
import type { Game } from "../../game/game.ts";
import { NavMap, type Capsule, type NavExtras, type Rect } from "../../world/nav.ts";
import { audio } from "../../audio/audio.ts";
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
import type { BridgeParams, FinaleViews, PicnicItem, RiverFillPhase, RiverParams, RiverShots, Seat, SpringSpots, SpringViews, SpringWorld, XZ } from "./api.ts";
import { BridgeView, type BridgeSite } from "./bridge.ts";
import { Farm, farmSeats } from "./farm.ts";
import { grovePlan, SakuraGrove } from "./grove.ts";
import { FARM_PATHS, JUNCTION, type Path } from "./land.ts";
import { planPaths } from "./pathNetwork.ts";
import { onBlanket, Picnic, PICNIC_BASKET, PICNIC_BLANKET_TOP_Y, type PicnicSetup } from "./picnic.ts";
import { BANK, defaultRiverParams, RiverShape, savedBridgeSite, WATER_Y } from "./river.ts";
import { StrawberryBasket } from "./basket.ts";
import { BridgeDeck, DECK_Y, riverCrossingProblem } from "./deck.ts";
import { createBridgeSupport, type BridgeSupport } from "./support.ts";
import { designBridgeOnLand, drawRiverOnLand, type LandscapeHost } from "./landscape.ts";
import { riverFillKeys, riverFrontCurve, RiverView } from "./water.ts";
import { PLANTS, vegetationOccupancy, type PlantOverride } from "./vegetation.ts";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** The spring finale's last frame (2026-12-13; tuned from rendered frames). */
const FINALE_PANORAMA: View = { pos: v(0, 15, 38), look: v(0.5, 7.5, -14) };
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
  /** Permanent geography only; parked vehicles move out of the resulting paths. */
  pathNav(): NavMap;
  extraPaths(): readonly Path[];
  pathsChanged(paths: readonly Path[]): void;
  setPlantOverrides(overrides: readonly PlantOverride[] | null): void;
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
  private picnicSetup: PicnicSetup | null = null;
  private riverArt: Art | null = null;
  private bridgeArt: Art | null = null;
  private bridgeParams: BridgeParams | null = null;
  private support: BridgeSupport | null = null;
  private testState: { phase: SpringWorld["bridgeTest"]["phase"]; fall: XZ | null; kind: "gap" | "short" | null } = { phase: "idle", fall: null, kind: null };
  private readonly testView: SpringWorld["bridgeTest"];
  private restorePlayerNav: (() => void) | null = null;
  private enteredDeck = false;
  private floatPose: { x: number; y: number; z: number; turn: number; tilt: number } | null = null;
  private splash: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> | null = null;
  private groveArt: Art | null = null;
  private groveCrossing = "";
  private season: Season = "spring";
  private signs = false;
  private paths: Path[] = [...FARM_PATHS];
  private restoringPaths = false;
  private pathFade: { elapsed: number; step: number; old: readonly Path[]; box: Rect } | null = null;
  private readonly flowTime = { value: 0 };
  private strawberries = { art: null as Art | null, growth: 0, picked: 0 };
  private irrigation = 0;
  private basket: { holder: "character" | "picnic" | null; count: number } = { holder: null, count: 0 };
  private basketView: StrawberryBasket | null = null;

  constructor(private readonly g: Game, private readonly host: SpringHost) {
    const scenery = this;
    this.testView = Object.freeze({
      get phase() { return scenery.testState.phase; },
      get fall() { return scenery.testState.fall; },
      get kind() { return scenery.testState.kind; }
    });
    this.farm = new Farm(host.assets);
    host.root.add(this.farm.root);
  }

  get riverBuilt() { return !!this.shape; }
  get bridgeBuilt() { return !!this.bridge; }
  get groveBuilt() { return !!this.grove; }

  // ───────────── river ─────────────
  drawRiver() { return drawRiverOnLand(this.landscapeHost(), (shape) => riverCrossingProblem(shape, this.crossingNav(shape))); }

  /** Test candidate water without carving the world or opening an existing bridge. */
  private crossingNav(shape: RiverShape) {
    const nav = this.host.nav();
    return new NavMap(nav.bounds, nav.obstacles, nav.agentRadius, nav.ovals, {
      capsules: [...shape.capsules(), ...this.host.lots.wallCapsules()]
    });
  }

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
    this.refreshPaths(animate_);
    if (this.groveArt) void this.plantGrove(this.groveArt, false);
    this.host.rebuildNav();
    if (!animate_) { this.host.carve.value = 1; return; }
    const view = this.river;
    const start = view.head;
    view.fill.value = start;
    view.reveal(0);
    this.host.carve.value = 0;
    // 2026-12-15: the rush is heard (one sound, louder as the front nears the camera), seen (churn, froth and
    // spray) and slows where Haru and the child watch, so the admire shot catches it still arriving; then it settles.
    // From here until the finally: carving → filling → settling. The story's waits read this, so "no water yet"
    // (carving) is never mistaken for "already filled" (2026-12-15 third pass).
    this.fillPhase = "carving";
    const sound = audio.waterRush(40);
    const camera = this.g.engine.camera;
    const loudness = (s: number) => {
      const p = shape.at(s);
      const d = Math.hypot(p.x - camera.position.x, WATER_Y - camera.position.y, p.z - camera.position.z);
      return THREE.MathUtils.clamp(1 - (d - 3) / 28, 0, 1);
    };
    try {
      await animate(1.4, (k) => {
        this.host.carve.value = k * k * (3 - 2 * k);
        sound.level(0.05 + 0.1 * k);
      });
      const end = (shape.points.find((p) => p.x > L.LAND.maxX + 8)?.s ?? shape.length) + 4;
      const shots = this.riverShots();
      const at = shots?.at ?? shape.points.find((p) => p.z > -12)?.s ?? (start + end) / 2;
      const rushAt = shots?.rushAt ?? at - 9;
      const keys = riverFillKeys(start, rushAt, at, end);
      const front = riverFrontCurve(keys);
      const total = keys[keys.length - 1][0];
      this.fillPhase = "filling";
      view.rush.value = 1;
      view.beginFront(this.flowTime.value);
      await animate(total, (k, dt) => {
        const s = front(k * total);
        view.fill.value = s;
        // Collapse the roll into the calm surface in the last 0.65 s, without changing the fill's pacing.
        const ending = THREE.MathUtils.clamp((1 - k) * total / 0.65, 0, 1);
        view.updateFront(this.flowTime.value, ending * ending * (3 - 2 * ending));
        view.spray(dt, s, 1);
        sound.level(0.18 + 0.82 * Math.max(loudness(s), 0.5));
      });
      view.endFront();
      view.fill.value = 1e4;
      this.fillPhase = "settling";
      await animate(3, (k, dt) => {
        const settle = 1 - k * k * (3 - 2 * k);
        view.rush.value = settle;
        view.spray(dt, end, 0);
        view.reveal(Math.min(1, k * 3 / 0.7));
        sound.level(0.1 + 0.6 * settle);
      });
    } finally {
      view.endFront();
      this.fillPhase = "idle";
      view.rush.value = 0;
      view.spray(1, 0, 0);
      sound.stop(1.6);
    }
  }

  private fillPhase: RiverFillPhase = "idle";
  get riverFillPhase(): RiverFillPhase { return this.river ? this.fillPhase : "idle"; }
  get riverFront(): number | null { return this.fillPhase === "filling" && this.river ? this.river.fill.value : null; }

  private clearRiver() {
    this.river?.dispose();
    this.river?.group.removeFromParent();
    this.river = null;
    this.shape = null;
  }

  // ───────────── bridge ─────────────
  /** Choose a crossing along the river, then draw the bridge over it from above (landscape mode). */
  async designBridge(repair?: { art: Art; fall: XZ }): Promise<{ art: Art; params: BridgeParams } | null> {
    if (!this.shape) return null;
    const start = repair && this.bridgeParams && this.bridgeParams.v !== 1 ? this.bridgeParams.s : this.shape.bridgeSite().s;
    if (repair && this.bridge) this.bridge.group.visible = false;
    const existing = repair && this.bridge && this.bridgeParams ? { ...repair, site: this.bridge.site, params: this.bridgeParams } : undefined;
    try { return await designBridgeOnLand(this.landscapeHost(), this.shape, this.crossingNav(this.shape), start, existing); }
    finally { if (this.bridge) this.bridge.group.visible = true; }
  }

  async buildBridge(art: Art, params: BridgeParams | null, animate_: boolean) {
    if (!this.shape) await this.buildRiver(this.riverArt ?? art, defaultRiverParams(), false);
    const shape = this.shape!;
    this.releaseTestNav();
    this.bridgeParams = params;
    this.support = null;
    this.testState = { phase: params?.v === 3 && !params.verified ? "idle" : "verified", fall: null, kind: null };
    this.bridge?.group.removeFromParent();
    let site: BridgeSite;
    if (params?.v === 2 || params?.v === 3) {
      // The child's crossing and their top-down drawing (2026-12-13).
      site = savedBridgeSite(shape, params);
      if (params.v === 3) this.support = createBridgeSupport(art, site, (x, z) => {
        const near = shape.nearest(x, z);
        return !!near && near.distance < near.point.width / 2;
      });
      this.bridge = new BridgeDeck(art, site, this.host.assets, this.support);
    } else {
      // v1 saves: side-view art at the fixed site, as built on 2026-12-12.
      site = shape.bridgeSite();
      this.bridge = new BridgeView(art, site, this.host.assets, params?.v === 1 ? params.rise : undefined);
    }
    this.bridgeArt = art;
    this.host.root.add(this.bridge.group);
    this.river?.clearAround(site.centre, site.span / 2 + 0.9);
    this.host.rebuildNav();
    this.refreshPaths(animate_);
    if (this.groveArt) void this.plantGrove(this.groveArt, false);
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

  get bridgeTest(): SpringWorld["bridgeTest"] { return this.testView; }

  private releaseTestNav() {
    this.restorePlayerNav?.();
    this.restorePlayerNav = null;
  }

  /** The NPC map stays closed until verification. Only the player's test map opens the drawing rectangle. */
  startBridgeTest(haru: Character) {
    if (!this.support || !this.bridge || this.bridgeParams?.v !== 3 || this.bridgeParams.verified) return;
    if (this.testState.phase === "testing") return;
    this.releaseTestNav();
    const player = this.g.player, site = this.bridge.site, nav = this.host.nav();
    const testNav = new NavMap(nav.bounds, nav.obstacles, nav.agentRadius, nav.ovals, {
      ...this.navExtras(), openingAt: (x, z) => this.support!.contains(x, z)
    });
    const collide = player.collide, router = player.router;
    // The railings are the only sideways barrier on the deck; its ends and any drawn gap stay open.
    const support = this.support;
    player.collide = (x, z, r) => testNav.collides(x, z, r) || support.railBlocks(x, z, r);
    player.router = (ax, az, bx, bz) => this.crossingRoute(testNav, ax, az, bx, bz, true) ?? testNav.route(ax, az, bx, bz);
    // A far-bank tap also means "try crossing" when it lands on Haru or his request star.
    // Capture it before the general conversation approach can offer an unreachable-bank fallback.
    const tryCross = (event: PointerEvent) => {
      if (this.testState.phase !== "testing" || !this.g.seasons?.canWalk) return;
      const hit = this.g.engine.pick(event.clientX, event.clientY, [this.host.ground]);
      if (!hit) return;
      const p = hit.point;
      const along = -((p.x - site.community.x) * site.across.x + (p.z - site.community.z) * site.across.z);
      const side = (p.x - site.community.x) * -site.across.z + (p.z - site.community.z) * site.across.x;
      if (along < site.span * 0.65 || Math.abs(side) > 3) return;
      event.stopImmediatePropagation();
      audio.unlock();
      void player.go(p.x, p.z);
    };
    this.g.engine.canvas.addEventListener("pointerdown", tryCross, true);
    this.restorePlayerNav = () => {
      player.collide = collide; player.router = router;
      this.g.engine.canvas.removeEventListener("pointerdown", tryCross, true);
    };
    player.stop();
    player.drive.set(0, 0);
    player.place(site.community.x, site.community.z);
    player.faceTo(site.farm.x, site.farm.z);
    haru.stop();
    // Leave the bridge mouth clear for the child reaching the farm bank.
    haru.place(site.farm.x - site.across.z * 1.1, site.farm.z + site.across.x * 1.1);
    haru.faceTo(site.community.x, site.community.z);
    this.enteredDeck = false;
    this.testState = { phase: "testing", fall: null, kind: null };
  }

  /** Fine-grid crossing segments must not be smoothed across an ink gap by the coarser town router. */
  private crossingRoute(nav: NavMap, ax: number, az: number, bx: number, bz: number, testing = false): [number, number][] | null {
    if (!this.support || !this.bridge) return null;
    const site = this.bridge.site;
    const along = (x: number, z: number) => -((x - site.community.x) * site.across.x + (z - site.community.z) * site.across.z);
    const a = along(ax, az), b = along(bx, bz);
    const waterStart = (site.span - site.water) / 2, waterEnd = (site.span + site.water) / 2;
    if ((a <= waterStart && b <= waterStart) || (a >= waterEnd && b >= waterEnd)) return null;
    if ((a < site.span / 2) === (b < site.span / 2) && !this.support.contains(ax, az)) return null;
    if (Math.abs(b - a) < 0.1) return null;
    const forward = b > a;
    const route = this.support.route();
    const points = route ? (forward ? route : [...route].reverse())
      : testing ? (forward ? [site.community, site.farm] : [site.farm, site.community]) : null;
    if (!points) return null;
    const clear = (x: number, z: number, nextX: number, nextZ: number) => {
      // Bank land inside the drawing frame can see supported ink outside the verified route corridor.
      // Only join/leave the route along a segment that the installed navigation also permits.
      if (!testing && !nav.clearLine(x, z, nextX, nextZ, nav.agentRadius)) return false;
      const n = Math.max(1, Math.ceil(Math.hypot(nextX - x, nextZ - z) / 0.015));
      for (let j = 0; j <= n; j++) {
        const t = j / n;
        if (!this.support!.supportedAt(x + (nextX - x) * t, z + (nextZ - z) * t)) return false;
      }
      return true;
    };
    const sourceOnDeck = this.support.contains(ax, az), targetOnDeck = this.support.contains(bx, bz);
    if (sourceOnDeck && targetOnDeck && clear(ax, az, bx, bz)) return [[bx, bz]];
    let first = 0;
    // A new click or key interruption can start halfway across; only join a visible supported segment.
    if (sourceOnDeck && route) {
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        if (clear(ax, az, p.x, p.z)) first = i;
      }
    }
    if (sourceOnDeck && !route) first = points.length - 1;
    let last = points.length - 1;
    if (targetOnDeck && route) {
      for (let i = first; i < points.length; i++) {
        if (clear(points[i].x, points[i].z, bx, bz)) { last = i; break; }
      }
    }
    const start = points[first], end = points[last];
    // Use the normal map only on land, never to shortcut the supported crossing.
    const before: [number, number][] = sourceOnDeck ? [] : nav.route(ax, az, start.x, start.z, true);
    const after: [number, number][] = targetOnDeck ? [[bx, bz]] : nav.route(end.x, end.z, bx, bz, true);
    return [...before, ...points.slice(first, last + 1).map((p): [number, number] => [p.x, p.z]), ...after];
  }

  verifyBridge(): readonly XZ[] {
    if (this.bridgeParams?.v !== 3 || !this.support || this.testState.phase !== "crossed") return [];
    const route = this.support.route();
    if (!route) return [];
    this.bridgeParams.verified = true;
    this.testState.phase = "verified";
    this.releaseTestNav();
    this.host.rebuildNav();
    return route;
  }

  bridgeRoute(): readonly XZ[] | null {
    if (!this.bridge) return null;
    if (this.bridgeParams?.v === 3) return this.bridgeParams.verified ? this.support?.route() ?? null : null;
    const site = this.bridge.site;
    return [{ x: site.community.x, z: site.community.z }, { x: site.farm.x, z: site.farm.z }];
  }

  /** Cartoon float: one reusable ripple, no physics and no new sound assets. The story owns the input lock. */
  async floatFromBridge() {
    const fall = this.testState.fall;
    if (!fall || !this.shape || !this.bridge) return;
    this.testState.phase = "floating";
    const player = this.g.player, shape = this.shape;
    player.stop(); player.drive.set(0, 0);
    player.emote("surprised", 0);
    const near = shape.nearest(fall.x, fall.z)!.point;
    const ring = this.splash ??= new THREE.Mesh(
      this.host.assets.own(new THREE.RingGeometry(0.32, 0.4, 24)),
      this.host.assets.own(new THREE.MeshBasicMaterial({ color: "#e6fbff", transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }))
    );
    ring.rotation.x = -Math.PI / 2;
    ring.visible = true;
    this.host.root.add(ring);
    audio.pop(0.65); audio.bounce(0.75);
    // The fall starts from the arched deck's height at that point.
    const top = DECK_Y + (this.bridge instanceof BridgeDeck ? this.bridge.archAt(fall.x, fall.z) : 0);
    const pose = this.floatPose = { x: fall.x, y: top, z: fall.z, turn: player.heading, tilt: 0 };
    const camera = this.views.bridge;
    const wide: View = { pos: camera.pos.clone().add(v(-1.5, 3, 3.5)), look: camera.look.clone() };
    await animate(4, (t) => {
      const elapsed = t * 4;
      // RiverShape.at is sampled; interpolate neighbouring stations for a smooth downstream drift.
      const s = near.s + t * 7;
      let p = shape.at(s);
      if (p.s > s) p = shape.at(p.s - 0.35);
      const q = shape.at(p.s + 0.35);
      const u = Math.max(0, Math.min(1, (s - p.s) / Math.max(0.001, q.s - p.s)));
      const join = Math.min(1, elapsed / 0.6);
      pose.x = fall.x + (p.x + (q.x - p.x) * u - fall.x) * join;
      pose.z = fall.z + (p.z + (q.z - p.z) * u - fall.z) * join;
      pose.y = elapsed < 0.45 ? top - (top - WATER_Y + 0.32) * (elapsed / 0.45) ** 2
        : WATER_Y - 0.32 + Math.sin(elapsed * 5) * 0.045;
      pose.turn = player.heading + elapsed * 0.45;
      pose.tilt = Math.min(1, elapsed / 0.7) * 0.9;
      player.emote(elapsed < 0.7 ? "surprised" : "wave", 0);
      ring.position.set(pose.x, WATER_Y + 0.025, pose.z);
      ring.scale.setScalar(1 + (elapsed % 0.8) * 0.9);
      ring.material.opacity = 0.6 - (elapsed % 0.8) * 0.45;
      wide.look.set(pose.x, 0.1, pose.z);
      this.host.holdCamera(wide);
      this.applyFloatPose();
    });
    await this.g.fadeTo(() => {
      this.floatPose = null;
      ring.visible = false;
      player.model.rotation.set(0, 0, 0);
      const site = this.bridge!.site;
      player.place(site.community.x + site.across.x * 0.4, site.community.z + site.across.z * 0.4);
      player.emote("scratch");
      this.host.holdCamera(this.views.bridge, true);
      this.testState.phase = "repair";
    });
  }

  private applyFloatPose() {
    if (!this.floatPose) return;
    const p = this.floatPose, player = this.g.player;
    player.position.set(p.x, p.y, p.z);
    player.root.rotation.y = p.turn;
    player.model.rotation.z = Math.sin(p.turn * 2) * 0.16;
    player.model.rotation.x = p.tilt;
  }

  private updateBridgeTest() {
    if (this.testState.phase !== "testing" || !this.support || !this.bridge || this.season !== "spring" || this.g.seasons?.inputLocked) {
      this.applyFloatPose(); return;
    }
    const p = this.g.player.position, site = this.bridge.site;
    if (!this.support.contains(p.x, p.z)) return;
    if (!this.support.supportedAt(p.x, p.z)) {
      this.g.player.stop(); this.g.player.drive.set(0, 0);
      this.testState = { phase: "fell", fall: Object.freeze({ x: p.x, z: p.z }), kind: this.support.classify(p.x, p.z) };
      return;
    }
    const along = -((p.x - site.community.x) * site.across.x + (p.z - site.community.z) * site.across.z);
    if (along > site.span / 2 - site.water / 2 && along < site.span / 2 + site.water / 2) this.enteredDeck = true;
    if (this.enteredDeck && along >= site.span - 0.3 && this.support.route()) {
      this.g.player.stop(); this.g.player.drive.set(0, 0);
      this.testState.phase = "crossed";
    }
  }

  // ───────────── grove, farm, picnic, signs ─────────────
  async plantGrove(art: Art, animate_: boolean) {
    const shape = this.shape ?? new RiverShape(defaultRiverParams());
    const site = this.bridge?.site;
    const crossings = site ? [site.community, site.farm, site.centre] : null;
    const crossingKey = JSON.stringify(crossings);
    if (!this.grove || this.grove.shape !== shape || this.groveCrossing !== crossingKey) {
      this.grove?.dispose();
      // Sakura come after the bridge: only the real crossing is kept clear, so the avenue lines both banks.
      this.grove = new SakuraGrove(shape, this.host.assets, this.host.windTime, this.host.windStrength,
        crossings);
      this.groveCrossing = crossingKey;
      this.host.root.add(this.grove.root);
      this.picnic?.root.removeFromParent();
      this.picnic?.dispose();
      this.picnic = new Picnic(this.grove.plan.blankets, this.host.assets);
      this.host.root.add(this.picnic.root);
      this.picnic.set(this.picnicItems);
      this.picnic.setSetup(this.picnicSetup);
      // 2026-12-15 second pass: no benches (a natural hanami meadow), so planting adds nothing solid to the nav map.
    }
    this.groveArt = art;
    this.grove.setArt(art, this.season);
    this.refreshVegetation();
    if (animate_) {
      this.grove.grow();
      await animate(3.4, () => {});
    }
  }

  refreshVegetation() {
    if (!this.grove) { this.host.setPlantOverrides(null); return; }
    const site = this.bridge?.site;
    this.host.setPlantOverrides(vegetationOccupancy(this.grove.shape, this.grove.plan.trees, {
      aspect: this.grove.canopyAspect, crossings: site ? [site.community, site.farm, site.centre] : null,
      paths: [...this.paths, ...this.host.extraPaths()], plants: PLANTS
    }));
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
      // In the blanket's corner beside the player's place, standing on the cloth (§12).
      const at = onBlanket(b, PICNIC_BASKET);
      basket.group.position.set(at.x, PICNIC_BLANKET_TOP_Y, at.z);
      basket.group.rotation.set(0, b.angle, 0);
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
        // The scene controller supplies the single easing curve for the entire move.
        pos.lerpVectors(from.pos, final.pos, t);
        look.lerpVectors(from.look, final.look, t);
        return { pos: pos.clone(), look: look.clone() };
      }
    };
  }

  setPicnic(items: PicnicItem[] | null) {
    this.picnicItems = items;
    this.picnic?.set(items);
  }

  setPicnicSetup(setup: PicnicSetup | null) {
    this.picnicSetup = setup;
    this.picnic?.setSetup(setup);
  }

  picnicProp(kind: "blanket" | number): THREE.Object3D | null {
    if (!this.picnic) return null;
    return kind === "blanket" ? this.picnic.foldedBlanket() : this.picnic.dishProp(kind);
  }

  async lowerOntoBlanket(what: THREE.Object3D | "basket", local: readonly [number, number], seconds: number) {
    const obj = what === "basket" ? this.basketView?.group : what;
    if (!obj?.parent) return;
    const b = this.spots().picnicBlanket;
    const to = onBlanket(b, local);
    // Keep the world pose it has in the hand, then glide down to the cloth (the basket ends at its picnic size).
    this.host.root.attach(obj);
    const from = obj.position.clone();
    const turn = obj.quaternion.clone();
    const size = obj.scale.clone();
    const endSize = what === "basket" ? new THREE.Vector3().setScalar(1.1) : new THREE.Vector3(1, 1, 1);
    const flat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, b.angle, 0));
    const end = new THREE.Vector3(to.x, PICNIC_BLANKET_TOP_Y + (what === "basket" ? 0 : 0.0125), to.z);
    await animate(seconds, (t) => {
      const k = t * t * (3 - 2 * t);
      obj.position.lerpVectors(from, end, k);
      obj.position.y += Math.sin(Math.PI * k) * 0.06;
      obj.quaternion.slerpQuaternions(turn, flat, k);
      obj.scale.lerpVectors(size, endSize, k);
    });
  }

  setSigns(visible: boolean) {
    this.signs = visible;
    this.host.lots.setSignsVisible(visible);
    this.host.rebuildNav();
  }

  // ───────────── restore, season, nav ─────────────
  /** Rebuild permanent landforms from the save (load, reload, month change). Never animates. */
  sync(save: SeasonsSave, season: Season, animatePaths = false) {
    this.restoringPaths = true;
    this.season = season;
    const river = save.creations["spring-river"], params = save.geography.river;
    const riverChanged = !!river && !!params && (river !== this.riverArt || !this.shape || JSON.stringify(params) !== JSON.stringify(this.shape.params));
    if (river && params && riverChanged) void this.buildRiver(river, params, false);
    else if ((!river || !params) && this.shape) this.clearRiver();
    const bridge = save.creations["spring-bridge"];
    if (bridge && this.shape && (riverChanged || bridge !== this.bridgeArt || (save.geography.bridge ?? null) !== this.bridgeParams)) void this.buildBridge(bridge, save.geography.bridge ?? null, false);
    else if ((!bridge || !this.shape) && this.bridge) {
      this.bridge.group.removeFromParent();
      this.bridge = null; this.bridgeArt = null; this.bridgeParams = null; this.support = null;
    }
    const sakura = save.creations["spring-sakura"];
    if (sakura) void this.plantGrove(sakura, false);
    else if (this.grove) {
      this.grove.dispose(); this.grove = null; this.groveArt = null;
      this.picnic?.root.removeFromParent(); this.picnic?.dispose(); this.picnic = null;
      this.refreshVegetation();
    }
    this.farm.setStrawberries(season === "spring" ? this.strawberries.art : null, this.strawberries.growth, this.strawberries.picked);
    if (season !== "spring") this.picnic?.set(null);
    else this.picnic?.set(this.picnicItems);
    this.restoringPaths = false;
    this.refreshPaths(animatePaths);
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

  navExtras(ignoreVehicles = false): NavExtras {
    const capsules = this.shape?.capsules() ?? [];
    const openings: Capsule[] = [];
    if (this.bridge && !this.support) {
      const { community: a, farm: b } = this.bridge.site;
      openings.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, r: 0.55 });
    }
    const verified = this.bridgeParams?.v === 3 && this.bridgeParams.verified;
    if (verified) {
      const route = this.support?.route() ?? [];
      for (let i = 1; i < route.length; i++) {
        const a = route[i - 1], b = route[i];
        openings.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, r: 0.12 });
      }
    }
    return { capsules: [...capsules, ...this.host.lots.wallCapsules(ignoreVehicles)], openings,
      ...(verified ? {
        // Open all supported ink connected to the crossing; holes and isolated ink remain closed.
        openingAt: (x: number, z: number) => this.support!.reachableAt(x, z),
        ...(!ignoreVehicles ? { crossingRoute: (ax: number, az: number, bx: number, bz: number) => this.crossingRoute(this.host.nav(), ax, az, bx, bz) } : {})
      } : {}) };
  }

  /** Walkers stand on the bridge deck; elsewhere the walkable land is level. */
  heightAt(x: number, z: number) { return this.bridge?.heightAt(x, z) ?? 0; }

  /** Derived geometry, never persisted. Consumers use the destination network immediately. */
  get currentPaths(): readonly Path[] { return this.paths; }

  refreshPaths(fade = false) {
    if (this.restoringPaths) return;
    this.host.rebuildNav();
    const nav = this.host.pathNav();
    const next = planPaths({ river: this.shape, bridge: this.bridge?.site,
      houses: this.host.lots.slots.filter((lot) => lot.home).map((lot) => lot.index) }, {
      route: (ax, az, bx, bz) => nav.route(ax, az, bx, bz).map(([x, z]) => ({ x, z })),
      collides: (x, z, r) => nav.collides(x, z, r)
    });
    if (JSON.stringify(next) === JSON.stringify(this.paths)) {
      if (!fade && this.pathFade) {
        repaintPaths(this.host.ground.geometry, [...this.paths, ...this.host.extraPaths()], this.pathFade.box);
        this.pathFade = null;
      }
      return;
    }
    const old = this.paths;
    const points = [...old, ...next].flatMap((path) => path.points);
    const margin = Math.max(...old.map((p) => p.width), ...next.map((p) => p.width), 1) + 0.5;
    const box = { minX: Math.min(...points.map((p) => p[0])) - margin, maxX: Math.max(...points.map((p) => p[0])) + margin,
      minZ: Math.min(...points.map((p) => p[1])) - margin, maxZ: Math.max(...points.map((p) => p[1])) + margin };
    this.paths = next;
    this.pathFade = fade ? { elapsed: 0, step: 0, old, box } : null;
    repaintPaths(this.host.ground.geometry, [...this.paintPaths(), ...this.host.extraPaths()], box);
    this.host.pathsChanged(this.paths);
  }

  private paintPaths(): readonly Path[] {
    const fade = this.pathFade;
    if (!fade) return this.paths;
    const old = new Set(fade.old.map((p) => JSON.stringify(p)));
    return this.paths.map((p) => old.has(JSON.stringify(p)) ? p : { ...p, strength: fade.step / 7 });
  }

  get paintedPaths(): readonly Path[] { return this.paintPaths(); }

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
      picnicBlanket: plan.blankets[0] ?? { x: -0.5, z: -16, angle: 0 },
      shelter: plan.shelter,
      groveTrees: plan.trees,
      // Play spots around the one blanket, clear of the cloth and the seated feet (§12).
      picnicPlay: plan.blankets.flatMap((b) => ([[2.3, 0.9], [-2.3, 0.8], [2.0, -0.9]] as const).map((p) => onBlanket(b, p))),
      bridge: site ? { community: site.community, farm: site.farm } : null
    };
  }

  riverShots(): RiverShots | null {
    const shape = this.shape;
    if (!shape) return null;
    // The north–south leg beside the farm (tangent mostly along z, flowing south).
    const leg = shape.points.filter((p) => Math.abs(p.tz) > 0.6 && p.z > -24 && p.z < -5);
    if (!leg.length) return null;
    const near = (z: number) => leg.reduce((best, p) => Math.abs(p.z - z) < Math.abs(best.z - z) ? p : best, leg[0]);
    // The first ground the water crosses on the land (the trench north of it is the valley floor, off the map).
    const land = shape.points.find((p) => p.z > L.LAND.minZ)?.s ?? leg[0].s;
    // (2) The two on the community bank facing the farm across the water; the camera behind Haru's shoulder.
    const nav = this.host.nav();
    for (const z of [-12.5, -11.5, -13.5, -10.5, -14.5, -9.5]) {
      const q = near(z), edge = q.width / 2 + BANK + 0.6;
      const base = { x: q.x + q.nx * edge, z: q.z + q.nz * edge };
      const haru = { x: base.x - q.tx * 0.5, z: base.z - q.tz * 0.5 };
      const player = { x: base.x + q.tx * 0.55, z: base.z + q.tz * 0.55 };
      if (nav.collides(haru.x, haru.z, 0.35) || nav.collides(player.x, player.z, 0.35)) continue;
      const across = (p: XZ) => ({ x: p.x - q.nx * 6, z: p.z - q.nz * 6 });
      // (1) 2026-12-15 second pass: low over the empty trench ~9 m UPSTREAM of the two, looking up it towards the
      // hills. Shot 1 holds until the front reaches this camera; the cut then finds the same front a second short
      // of the two, so both shots are one continuous fill (the 12-14 rush camera stood downstream of them, so the
      // story had to cut away while the water was still far off).
      const rushAt = Math.max(land + 2, q.s - 9);
      const c = shape.at(rushAt), up = shape.at(rushAt - 12), ahead = shape.at(q.s - 6);
      const rush: View = { pos: v(c.x + c.tx * 1.5 + c.nx * 0.35, 0.75, c.z + c.tz * 1.5 + c.nz * 0.35), look: v(up.x, -0.1, up.z) };
      return {
        rush,
        rushAt,
        rushLens: shape.nearest(rush.pos.x, rush.pos.z, 6)?.point.s ?? rushAt + 1.5,
        upstream: { x: ahead.x + q.nx * edge, z: ahead.z + q.nz * edge },
        at: q.s,
        admire: {
          // Far enough back for both whole figures (judged from frames, 2026-12-14); Haru's shoulder nearest.
          pos: v(base.x + q.nx * 4.1 - q.tx * 1.5, 2.3, base.z + q.nz * 4.1 - q.tz * 1.5),
          look: v(base.x - q.nx * 5 + q.tx * 0.3, 0.2, base.z - q.nz * 5 + q.tz * 0.3)
        },
        haru: { ...haru, look: across(haru) },
        player: { ...player, look: across(player) }
      };
    }
    return null;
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
    const fade = this.pathFade;
    if (fade) {
      fade.elapsed += dt;
      const step = Math.min(7, Math.floor(fade.elapsed / 1.5 * 7));
      if (step > fade.step) {
        fade.step = step;
        if (step === 7) this.pathFade = null;
        repaintPaths(this.host.ground.geometry, [...this.paintPaths(), ...this.host.extraPaths()], fade.box);
      }
    }
    this.flowTime.value += dt;
    this.grove?.update(dt, wind);
    this.basketView?.face(this.g.engine.camera);
    this.updateBridgeTest();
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
      rise: this.bridge?.rise ?? null, farm: this.farm.state(), picnic: this.picnicItems?.length ?? 0, picnicSetup: this.picnicSetup ? { ...this.picnicSetup } : null,
      irrigation: this.irrigation, basket: this.basket,
      bridgeSite: this.shape ? this.site() : null,
      bridgeTest: { ...this.testState }, bridgeVerified: !!this.bridge && (this.bridgeParams?.v !== 3 || this.bridgeParams.verified),
      bridgeRoute: this.support?.route() ?? null,
      paths: this.paths.map((p) => ({ ...p, points: p.points.map(([x, z]) => [x, z]) })),
      pathFade: { active: !!this.pathFade, step: this.pathFade?.step ?? 7 }
    };
  }

  dispose() {
    this.river?.dispose();
    this.releaseTestNav();
    this.grove?.dispose();
    this.picnic?.dispose();
  }
}
