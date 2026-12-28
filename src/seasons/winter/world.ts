/**
 * The winter district in the town (2026-12-28, DESIGN_DECISIONS "Plan review: Four Seasons winter"): the resort
 * (all year once built), the saved snowmen (winter only), and the snow festival's pieces — the child's sculpture,
 * the residents' snow figures, the kamakura and the lanterns (winter, from the festival on). The story drives the
 * moments (construction, lighting, evening); this keeps the district in step with the save.
 */
import * as THREE from "three";
import type { Art } from "../../draw/art.ts";
import type { Rect } from "../../world/nav.ts";
import type { Season } from "../calendar.ts";
import type { SeasonsSave } from "../save.ts";
import { outerHillHeight } from "../scenery.ts";
import { atLeastWinter, litLanterns, prepared, resortBuilt, WINTER_ART, winterStage } from "../stories/winter/progress.ts";
import { RESORT_PARTS, type ScarfLook } from "./api.ts";
import { buildKamakura, buildResidentSculpture, buildSnowSculpture, disposeCrafts, setCraftsEvening, SnowLanterns } from "./crafts.ts";
import { KAMAKURA_SPOT, LANTERN_SPOTS, RESIDENT_SCULPTURES, SCULPTURE_SPOT, SNOW_FIELD } from "./layout.ts";
import { WinterResort } from "./resort.ts";
import { SnowmenLayer } from "./snowman.ts";

/** A small heap of snowballs at the field's east edge: tap it to build another snowman (winter free play). */
export const SNOWBALL_PILE = { x: SNOW_FIELD.maxX - 1.2, z: SNOW_FIELD.maxZ - 1.4 } as const;

export class WinterScenery {
  readonly root = new THREE.Group();
  readonly resort: WinterResort;
  readonly snowmen: SnowmenLayer;
  readonly lanterns: SnowLanterns;
  readonly pile = new THREE.Group();
  private readonly festival = new THREE.Group();
  private sculpture: THREE.Group | null = null;
  private sculptureArt: Art | null = null;
  private season: Season = "spring";
  private stageFestival = false;
  private chairArt: Art | null | undefined;
  private eveningValue = 0;
  private lit = new Set<number>();

  constructor(parent: THREE.Group) {
    this.root.name = "winter-district";
    parent.add(this.root);
    this.resort = new WinterResort({ root: this.root, groundAt: outerHillHeight });
    this.snowmen = new SnowmenLayer(this.root);
    this.lanterns = new SnowLanterns(this.festival, LANTERN_SPOTS, outerHillHeight);
    this.festival.name = "winter-festival";
    this.root.add(this.festival);
    for (const spot of RESIDENT_SCULPTURES) {
      const figure = buildResidentSculpture(spot.kind);
      figure.position.set(spot.x, outerHillHeight(spot.x, spot.z), spot.z);
      figure.rotation.y = spot.heading;
      this.festival.add(figure);
    }
    const hut = buildKamakura();
    hut.position.set(KAMAKURA_SPOT.x, 0, KAMAKURA_SPOT.z);
    hut.rotation.y = KAMAKURA_SPOT.heading;
    this.festival.add(hut);
    this.buildPile();
    this.resort.setBuilt([]);
    this.festival.visible = false;
    this.pile.visible = false;
  }

  private buildPile() {
    const material = new THREE.MeshLambertMaterial({ color: "#f4f8fb" });
    const geometry = new THREE.SphereGeometry(1, 12, 8);
    for (const [dx, dz, r] of [[0, 0, 0.34], [0.42, 0.18, 0.26], [-0.3, 0.3, 0.22], [0.12, -0.36, 0.2]] as const) {
      const ball = new THREE.Mesh(geometry, material);
      ball.scale.setScalar(r);
      ball.position.set(dx, r * 0.8, dz);
      this.pile.add(ball);
    }
    this.pile.name = "winter-snowball-pile";
    this.pile.position.set(SNOWBALL_PILE.x, 0, SNOWBALL_PILE.z);
    this.root.add(this.pile);
  }

  get evening() { return this.eveningValue; }

  /** Everything that follows the save: built parts, the chair drawing, snowmen, festival pieces. */
  sync(save: SeasonsSave, season: Season, scarf: ScarfLook | null) {
    this.season = season;
    const progress = save.stories.winter;
    const stage = winterStage(progress);
    const winter = season === "winter";
    this.resort.setBuilt(resortBuilt(progress) ? [...RESORT_PARTS] : []);
    const chair = save.creations[WINTER_ART.liftChair] ?? null;
    if (chair !== this.chairArt) { this.chairArt = chair; this.resort.setLiftChair(chair); }
    this.resort.setLiftRunning(winter && resortBuilt(progress));
    this.snowmen.sync(save.snowmen, scarf);
    this.snowmen.setVisible(winter);
    // The festival pieces stand from the festival on, each winter afterwards too.
    this.stageFestival = !!progress && atLeastWinter(stage, "festival");
    this.festival.visible = winter && this.stageFestival;
    const art = save.creations[WINTER_ART.sculpture] ?? null;
    const showSculpture = winter && !!art && (prepared(progress).includes("sculpture") || atLeastWinter(stage, "finale"));
    if (art !== this.sculptureArt) {
      if (this.sculpture) { this.sculpture.removeFromParent(); disposeCrafts(this.sculpture); }
      this.sculpture = art ? buildSnowSculpture(art) : null;
      this.sculptureArt = art;
      if (this.sculpture) {
        this.sculpture.position.set(SCULPTURE_SPOT.x, 0, SCULPTURE_SPOT.z);
        this.sculpture.rotation.y = SCULPTURE_SPOT.heading;
        this.root.add(this.sculpture);
      }
    }
    if (this.sculpture) this.sculpture.visible = showSculpture;
    const lit = new Set(atLeastWinter(stage, "finale") ? LANTERN_SPOTS.map((_, i) => i) : litLanterns(progress));
    for (let i = 0; i < LANTERN_SPOTS.length; i++) if (lit.has(i) !== this.lit.has(i)) this.lanterns.setLit(i, lit.has(i));
    this.lit = lit;
    this.pile.visible = winter && (stage === "complete" || prepared(progress).includes("snowman"));
  }

  setSeason(season: Season, snow: number) {
    this.season = season;
    this.resort.setSeason(season, snow);
    const winter = season === "winter";
    this.snowmen.setVisible(winter);
    this.festival.visible = winter && this.stageFestival;
    if (this.sculpture && !winter) this.sculpture.visible = false;
    if (!winter) this.pile.visible = false;
  }

  /** 0 day … 1 evening: warm windows, lamps, lanterns and glowing sculptures. */
  setEvening(t: number) {
    this.eveningValue = t;
    this.resort.setEvening(t);
    this.lanterns.setEvening(t);
    setCraftsEvening(this.festival, t);
    if (this.sculpture) setCraftsEvening(this.sculpture, t);
  }

  /** Light one lantern now (the festival task), with its small flare. */
  light(index: number) {
    this.lit.add(index);
    this.lanterns.setLit(index, true, true);
  }

  update(dt: number) {
    this.resort.update(dt);
    if (this.festival.visible) this.lanterns.update(dt);
  }

  obstacles(): Rect[] {
    return [...this.resort.obstacles(), ...this.snowmen.obstacles()];
  }

  state() {
    return {
      season: this.season, resort: this.resort.state(), snowmen: this.snowmen.obstacles().length,
      festival: this.festival.visible, sculpture: !!this.sculpture?.visible, lit: [...this.lit].sort((a, b) => a - b),
      pile: this.pile.visible, evening: this.eveningValue
    };
  }

  dispose() {
    this.resort.dispose();
    this.snowmen.dispose();
    this.lanterns.dispose();
    if (this.sculpture) disposeCrafts(this.sculpture);
    disposeCrafts(this.festival);
    this.pile.traverse((node) => { if (node instanceof THREE.Mesh) { node.geometry.dispose(); (node.material as THREE.Material).dispose(); } });
    this.root.removeFromParent();
  }
}
