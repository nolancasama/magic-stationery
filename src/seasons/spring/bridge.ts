import * as THREE from "three";
import { renderArt, type Art } from "../../draw/art.ts";
import { Parts } from "../../world/parts.ts";
import { applySnowCover } from "../gen/snowCover.ts";
import type { SceneAssets } from "../scenery.ts";
import type { Problem, XZ } from "./api.ts";
import { BED_Y } from "./river.ts";

export const DECK_HALF = 0.75;
const MAX_RISE = 0.45;
const PLANKS = 15;

function inkPoints(art: Art) {
  const pts: [number, number][] = [];
  for (const stroke of art.strokes) for (let i = 0; i + 1 < stroke.p.length; i += 2) pts.push([stroke.p[i], stroke.p[i + 1]]);
  return pts;
}

/** A side-view bridge must be wider than tall and have enough ink to read; anything else is fine. */
export function checkBridgeArt(art: Art): Problem | null {
  const pts = inkPoints(art);
  if (pts.length < 12 || art.w < 60) return { en: "Draw a bigger bridge, from one side to the other!", ja: "はしを おおきく、はしから はしまで かこう！" };
  if (art.h > art.w * 1.1) return { en: "Make your bridge long, from side to side!", ja: "はしを よこに ながく かこう！" };
  return null;
}

/**
 * Deck rise from the drawing's underside: the lowest ink in the middle columns against the ends.
 * A flat plank bridge gives 0; a drawn arch gives up to MAX_RISE.
 */
export function bridgeRise(art: Art): number {
  const pts = inkPoints(art);
  const columns = 12, under = new Array<number>(columns).fill(-Infinity);
  const minX = Math.min(...pts.map((p) => p[0])), maxX = Math.max(...pts.map((p) => p[0]));
  const minY = Math.min(...pts.map((p) => p[1])), maxY = Math.max(...pts.map((p) => p[1]));
  for (const [x, y] of pts) {
    const c = Math.min(columns - 1, Math.floor((x - minX) / (maxX - minX || 1) * columns));
    under[c] = Math.max(under[c], y);
  }
  const valid = under.filter(Number.isFinite);
  if (valid.length < 6) return 0.08;
  const ends = (valid[0] + valid[1] + valid[valid.length - 1] + valid[valid.length - 2]) / 4;
  const middle = valid.slice(Math.floor(valid.length / 3), Math.ceil(valid.length * 2 / 3));
  const mid = middle.reduce((a, b) => a + b, 0) / middle.length;
  const arch = (ends - mid) / (maxY - minY || 1);
  return Math.round(Math.max(0, Math.min(1, (arch - 0.08) * 1.8)) * MAX_RISE * 1000) / 1000;
}

export interface BridgeSite { centre: XZ; across: XZ; span: number; water: number; community: XZ; farm: XZ }

/**
 * The child's bridge: their drawing is both side faces (alpha-cut), a generated plank deck follows the
 * drawing's arch, stone abutments sit on each bank, posts carry a flat bridge. Local frame: x from the
 * community end to the farm end, z across the deck.
 */
export class BridgeView {
  readonly group = new THREE.Group();
  readonly rise: number;
  readonly length: number;
  private readonly planks: THREE.InstancedMesh;
  private readonly faces: THREE.Mesh[] = [];
  private progress = 1;

  constructor(readonly art: Art, readonly site: BridgeSite, assets: SceneAssets, rise = bridgeRise(art)) {
    this.rise = rise;
    this.length = site.span + 0.3;
    this.group.name = "seasons-bridge";
    this.group.position.set(site.centre.x, 0, site.centre.z);
    // Local +x runs community -> farm, i.e. against `across`.
    this.group.rotation.y = Math.atan2(site.across.z, -site.across.x);

    const wood = assets.own(applySnowCover(new THREE.MeshLambertMaterial({ vertexColors: true })));
    // Planks take their tone from instance colours only: a box has no colour attribute, and
    // vertexColors without one reads as black.
    const deck = assets.own(applySnowCover(new THREE.MeshLambertMaterial()));
    const plank = assets.own(new THREE.BoxGeometry(1, 0.07, DECK_HALF * 2));
    this.planks = new THREE.InstancedMesh(plank, deck, PLANKS);
    this.planks.name = "seasons-bridge-deck";
    const tone = new THREE.Color();
    for (let i = 0; i < PLANKS; i++) this.planks.setColorAt(i, tone.setHSL(0.075, 0.32, 0.36 + (i % 3) * 0.035));
    this.group.add(this.planks);

    const frame = new Parts();
    const half = this.length / 2;
    for (const end of [-1, 1]) {
      // Abutment: dressed stone from the bed up under the deck end.
      frame.box(0.62, 0.72, DECK_HALF * 2 + 0.3, "#8b8a80", { p: [end * (half - 0.15), -0.3, 0] });
      frame.box(0.66, 0.06, DECK_HALF * 2 + 0.34, "#9d9b8f", { p: [end * (half - 0.15), 0.07, 0] });
    }
    if (this.rise < 0.16) {
      for (const t of [-0.22, 0.22]) for (const side of [-1, 1]) {
        frame.cyl(0.06, 0.07, 0.75, "#5d4a3a", { p: [t * this.length, BED_Y + 0.3, side * (DECK_HALF - 0.1)] }, 7);
      }
      frame.box(0.12, 0.1, DECK_HALF * 2, "#5d4a3a", { p: [-0.22 * this.length, 0.0, 0] });
      frame.box(0.12, 0.1, DECK_HALF * 2, "#5d4a3a", { p: [0.22 * this.length, 0.0, 0] });
    }
    const structure = frame.mesh(wood);
    assets.own(structure.geometry);
    structure.name = "seasons-bridge-frame";
    this.group.add(structure);

    const { canvas, aspect } = renderArt(art, 512);
    const map = assets.own(new THREE.CanvasTexture(canvas));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const height = THREE.MathUtils.clamp((this.length + 0.3) / aspect, 0.75, 1.55);
    const face = assets.own(new THREE.PlaneGeometry(this.length + 0.3, height).translate(0, height / 2, 0));
    const paint = assets.own(applySnowCover(new THREE.MeshLambertMaterial({ map, alphaTest: 0.3, side: THREE.DoubleSide })));
    // The drawing's base dips just below the water line so arches read as standing in the river.
    for (const side of [1, -1]) {
      const mesh = new THREE.Mesh(face, paint);
      mesh.name = "seasons-bridge-face";
      mesh.position.set(0, -0.32, side * (DECK_HALF + 0.03));
      this.faces.push(mesh);
      this.group.add(mesh);
    }
    this.setProgress(1);
  }

  /** Deck top height at local x (metres from the centre). */
  deckY(localX: number) {
    const t = THREE.MathUtils.clamp(localX / this.length + 0.5, 0, 1);
    return 0.075 + this.rise * Math.sin(Math.PI * t);
  }

  /** Walkers' height on the deck, or null off it. */
  heightAt(x: number, z: number): number | null {
    const dx = x - this.site.centre.x, dz = z - this.site.centre.z;
    const along = -(dx * this.site.across.x + dz * this.site.across.z);
    const side = dx * -this.site.across.z + dz * this.site.across.x;
    if (Math.abs(side) > DECK_HALF + 0.1 || Math.abs(along) > this.length / 2) return null;
    const edge = Math.min(1, (this.length / 2 - Math.abs(along)) / 0.35);
    return this.deckY(along) * edge;
  }

  /** 0…1 build: planks lay from the community end, then the drawn sides rise. */
  setProgress(progress: number) {
    this.progress = progress;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    const step = this.length / PLANKS;
    for (let i = 0; i < PLANKS; i++) {
      const x = -this.length / 2 + (i + 0.5) * step;
      const k = THREE.MathUtils.clamp(progress * 1.6 * PLANKS - i, 0, 1);
      const slope = Math.atan(this.rise * Math.PI / this.length * Math.cos(Math.PI * (x / this.length + 0.5)));
      q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), slope);
      this.planks.setMatrixAt(i, m.compose(p.set(x, this.deckY(x) - 0.035 + (1 - k) * 0.5, 0), q, s.set(step * 0.94 * Math.max(0.001, k), 1, 1)));
    }
    this.planks.instanceMatrix.needsUpdate = true;
    this.planks.computeBoundingSphere();
    const rise = THREE.MathUtils.clamp((progress - 0.62) / 0.38, 0, 1);
    for (const face of this.faces) face.scale.set(1, Math.max(0.001, rise * rise * (3 - 2 * rise)), 1);
  }

  get built() { return this.progress >= 1; }
}
