import { artVolume, foodVolumeCategory } from "../../objects/drawnVolume.ts";
/**
 * Matsuri scenery (2026-12-13; moved to the east grounds' lane 2026-12-16): three yatai stalls with the child's food,
 * the goldfish stall with its tank, the fireworks launch station, the lantern gate, lantern strings along the lane,
 * benches facing the lake, and the glow.
 *
 * Stall: posts, counter, back table, a striped awning, a sign board with the food drawing and its name, the food
 * on the counter (a few copies of the drawing standing on little plates), and a tarp over the counter while closed.
 * Per stall: frame (1 draw), sign + food (1 draw, one texture). Lanterns: one instanced mesh of paper globes that
 * glow with the shared `litUniform`, one line set for the strings, one Points set for soft halos. No lights.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { renderArt, type Art } from "../../draw/art.ts";
import { Parts } from "../../world/parts.ts";
import { litUniform } from "../gen/timeOfDay.ts";
import type { SceneAssets } from "../scenery.ts";
import type { StallItem } from "./api.ts";
import { BENCHES, FESTIVAL_GATE, GOLDFISH_SIZE, GOLDFISH_STALL, LANE, LANTERN_POLES, LANTERN_ROWS, LAUNCH_STATION,
  placedPoint, STALLS, STALL_SIZE, stallPoint } from "./festivalPlan.ts";

const AWNINGS = [["#d8413a", "#fff4e6"], ["#2f6fb3", "#fff4e6"], ["#e08a2c", "#fff4e6"]] as const;
const WOOD = "#9a6a43", DARK_WOOD = "#6e4a2f";

/** A generated fallback dish (shaved ice: a cup with a coloured dome) when a stall has no drawing. */
export function fallbackFood(label: string): Art {
  const dome: number[] = [];
  for (let i = 0; i <= 12; i++) { const a = Math.PI + i / 12 * Math.PI; dome.push(60 + Math.cos(a) * 40, 70 + Math.sin(a) * 34); }
  return {
    w: 120, h: 130, lw: 8,
    strokes: [
      { c: label === "kakigori" ? "#e2444f" : "#e0a33a", p: dome },
      { c: "#5aa0d8", p: [22, 72, 98, 72, 84, 122, 36, 122, 22, 72] }
    ],
    fills: [{ x: 60, y: 55, c: label === "kakigori" ? "#ff8a8f" : "#ffd27a" }, { x: 60, y: 100, c: "#cfe8fb" }]
  };
}

const NAMES: Record<string, string> = {
  "ice cream": "ICE CREAM", "hot dog": "HOT DOGS", hamburger: "BURGERS", kakigori: "KAKIGORI"
};
const stallName = (label: string) => NAMES[label] ?? (label === "?" ? "" : label.toUpperCase());

function signTexture(item: StallItem, colour: string) {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 256;
  const g = c.getContext("2d")!;
  // Top half: the sign board. Bottom half: the food picture for the counter.
  g.fillStyle = "#fff4dc"; g.fillRect(0, 0, 512, 128);
  g.strokeStyle = colour; g.lineWidth = 10; g.strokeRect(5, 5, 502, 118);
  const art = item.art ?? fallbackFood(item.label);
  const pic = renderArt(art, 104).canvas;
  const s = Math.min(104 / pic.width, 104 / pic.height);
  g.drawImage(pic, 18, 12 + (104 - pic.height * s) / 2, pic.width * s, pic.height * s);
  const name = stallName(item.label);
  g.fillStyle = "#3a2a1e";
  g.font = `900 ${name.length > 8 ? 44 : 56}px sans-serif`;
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(name, 316, 66, 360);
  const food = renderArt(art, 120).canvas;
  const f = Math.min(124 / food.width, 124 / food.height);
  g.clearRect(0, 128, 512, 128);
  for (let k = 0; k < 4; k++) g.drawImage(food, k * 128 + (128 - food.width * f) / 2, 130 + (124 - food.height * f) / 2, food.width * f, food.height * f);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function stallFrame(index: number) {
  const p = new Parts();
  const { w, d } = STALL_SIZE;
  const [stripe, white] = AWNINGS[index % AWNINGS.length];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box(0.07, 2.15, 0.07, WOOD, { p: [sx * (w / 2 - 0.05), 1.075, sz * (d / 2 - 0.05)] });
  p.box(w - 0.1, 0.92, 0.5, WOOD, { p: [0, 0.46, d / 2 - 0.28] });
  p.box(w - 0.04, 0.05, 0.58, DARK_WOOD, { p: [0, 0.945, d / 2 - 0.27] });
  p.box(w - 0.2, 0.75, 0.4, DARK_WOOD, { p: [0, 0.375, -d / 2 + 0.25] });
  // Roof: a sloping board, then the striped awning valance at the front.
  p.box(w + 0.2, 0.05, d + 0.35, white, { p: [0, 2.2, 0.08], r: [0.16, 0, 0] });
  const stripes = 8;
  for (let k = 0; k < stripes; k++) {
    const x = -w / 2 - 0.1 + (k + 0.5) * (w + 0.2) / stripes;
    p.box((w + 0.2) / stripes, 0.32, 0.03, k % 2 ? white : stripe, { p: [x, 1.98, d / 2 + 0.26] });
  }
  // Short noren at the sides.
  for (const sx of [-1, 1]) p.box(0.02, 0.5, d * 0.8, stripe, { p: [sx * (w / 2 + 0.01), 1.75, 0] });
  return p;
}

function tarp() {
  const p = new Parts();
  p.box(STALL_SIZE.w - 0.02, 0.5, 0.62, "#5b7fa6", { p: [0, 1.15, STALL_SIZE.d / 2 - 0.27] });
  return p;
}

/** A generated goldfish (a round orange body, a fan tail) for the tank before the child has drawn one. */
export function fallbackGoldfish(): Art {
  const body: number[] = [];
  for (let i = 0; i <= 16; i++) { const a = i / 16 * Math.PI * 2; body.push(70 + Math.cos(a) * 42, 50 + Math.sin(a) * 26); }
  return {
    w: 150, h: 100, lw: 7,
    strokes: [{ c: "#e8572c", p: body }, { c: "#e8572c", p: [30, 50, 8, 26, 14, 50, 8, 74, 30, 50] }, { c: "#222222", p: [94, 44, 96, 46] }],
    fills: [{ x: 70, y: 50, c: "#ff8a4c" }, { x: 16, y: 50, c: "#ff9f6b" }]
  };
}

function goldfishSign() {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff4dc"; g.fillRect(0, 0, 512, 128);
  g.strokeStyle = "#d8413a"; g.lineWidth = 10; g.strokeRect(5, 5, 502, 118);
  const fish = renderArt(fallbackGoldfish(), 90).canvas;
  g.drawImage(fish, 22, 64 - fish.height / 2);
  g.save(); g.scale(-1, 1); g.drawImage(fish, -490, 64 - fish.height / 2); g.restore();
  g.fillStyle = "#c4302a";
  g.font = "900 54px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("きんぎょすくい", 256, 68, 290);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The goldfish stall in its own frame (front +z): a low wide tank under a red-and-white awning. */
function goldfishFrame() {
  const p = new Parts();
  const { w, d } = GOLDFISH_SIZE;
  const red = "#d8413a", white = "#fff4e6", blue = "#3d8fd1";
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box(0.07, 2.15, 0.07, WOOD, { p: [sx * (w / 2 - 0.05), 1.075, sz * (d / 2 - 0.05)] });
  // The tank: a blue plastic tub on a low wooden stand, its rim at 0.56 m (a child looks down into it).
  p.box(w - 0.3, 0.36, d - 0.55, DARK_WOOD, { p: [0, 0.18, 0.12] });
  const tw = w - 0.4, td = d - 0.65;
  p.box(tw, 0.2, 0.06, blue, { p: [0, 0.46, 0.12 + td / 2] });
  p.box(tw, 0.2, 0.06, blue, { p: [0, 0.46, 0.12 - td / 2] });
  for (const sx of [-1, 1]) p.box(0.06, 0.2, td, blue, { p: [sx * tw / 2, 0.46, 0.12] });
  p.box(tw + 0.08, 0.03, 0.1, "#62a8e0", { p: [0, 0.575, 0.12 + td / 2] });
  // A shelf at the back with stacked bowls and the rack of paper scoops.
  p.box(w - 0.3, 0.06, 0.3, DARK_WOOD, { p: [0, 0.95, -d / 2 + 0.2] });
  for (let k = 0; k < 4; k++) p.cyl(0.11, 0.07, 0.08, "#f2f7fb", { p: [-0.9 + k * 0.08, 1.02 + k * 0.05, -d / 2 + 0.2] }, 10, true);
  for (let k = 0; k < 6; k++) {
    p.torus(0.075, 0.008, k % 2 ? "#e85d8a" : "#f2b33d", { p: [0.35 + k * 0.17, 1.16, -d / 2 + 0.2], r: [0, 0, 0] }, Math.PI * 2, 4, 12);
    p.box(0.014, 0.14, 0.014, k % 2 ? "#e85d8a" : "#f2b33d", { p: [0.35 + k * 0.17, 1.02, -d / 2 + 0.2] });
  }
  // Roof and striped valance.
  p.box(w + 0.2, 0.05, d + 0.35, white, { p: [0, 2.2, 0.08], r: [0.14, 0, 0] });
  const stripes = 10;
  for (let k = 0; k < stripes; k++) {
    const x = -w / 2 - 0.1 + (k + 0.5) * (w + 0.2) / stripes;
    p.box((w + 0.2) / stripes, 0.32, 0.03, k % 2 ? white : red, { p: [x, 1.98, d / 2 + 0.28] });
  }
  for (const sx of [-1, 1]) p.box(0.02, 0.5, d * 0.8, red, { p: [sx * (w / 2 + 0.01), 1.75, 0] });
  return { parts: p, tank: { x: 0, y: 0.52, z: 0.12, w: tw - 0.06, d: td - 0.06 } };
}

/** The fireworks launch station in its own frame (front +z faces the lake): a deck, a console, a button and a lever. */
function launchFrame() {
  const p = new Parts();
  const navy = "#24315e", gold = "#e7b84a";
  p.box(2.5, 0.12, 2.0, "#a77a4f", { p: [0, 0.06, 0] });
  for (let k = 0; k < 6; k++) p.box(0.02, 0.005, 1.96, "#8b623d", { p: [-1.04 + k * 0.42, 0.122, 0] });
  // Low rails along the two ends; the lake side stays open (nothing between the control and the sky).
  for (const sx of [-1, 1]) {
    for (const z of [-0.9, 0, 0.9]) p.box(0.06, 0.62, 0.06, "#8b623d", { p: [sx * 1.2, 0.43, z] });
    p.box(0.07, 0.06, 1.86, "#8b623d", { p: [sx * 1.2, 0.73, 0] });
  }
  // Console: a slanted navy desk with gold trim.
  p.rbox(0.95, 0.82, 0.55, 0.05, navy, { p: [0, 0.53, 0.05] });
  p.box(1.0, 0.05, 0.62, gold, { p: [0, 0.96, 0.05], r: [-0.18, 0, 0] });
  p.box(0.88, 0.02, 0.5, "#2f3f78", { p: [0, 0.99, 0.05], r: [-0.18, 0, 0] });
  // Three little star lamps (one per firework design) along the console front.
  for (let k = 0; k < 3; k++) p.sphere(0.035, ["#ff6b6b", "#ffd166", "#6bd6ff"][k], { p: [-0.3 + k * 0.3, 0.8, 0.34] }, 8, 6);
  // Lever housing (the lever arm itself moves).
  p.box(0.12, 0.08, 0.2, "#1a2347", { p: [0.32, 1.02, 0.02] });
  // A sign arch at the deck's back (lane side), behind the child at the control: two posts and a board (the board is
  // a separate textured plane), read from the lane.
  for (const sx of [-1, 1]) p.box(0.08, 2.15, 0.08, "#c4302a", { p: [sx * 0.85, 1.075, -0.95] });
  p.box(1.9, 0.08, 0.1, "#c4302a", { p: [0, 2.17, -0.95] });
  return p;
}

function launchSign() {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, "#1c2a5c"); grad.addColorStop(1, "#33478c");
  g.fillStyle = grad; g.fillRect(0, 0, 512, 128);
  g.strokeStyle = "#e7b84a"; g.lineWidth = 8; g.strokeRect(4, 4, 504, 120);
  for (let k = 0; k < 18; k++) {
    g.fillStyle = ["#ff6b6b", "#ffd166", "#6bd6ff", "#ffffff"][k % 4];
    g.beginPath(); g.arc(30 + (k * 97) % 460, 20 + (k * 53) % 90, 2 + (k % 3), 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = "#fff4dc";
  g.font = "900 60px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("はなび  HANABI", 256, 68, 460);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The lantern gate at the lane's south end: two red posts, a beam, a hanging sign and two big lanterns. */
function gateFrame() {
  const p = new Parts();
  const red = "#c4302a";
  const half = LANE.width / 2 + 0.3;
  for (const sx of [-1, 1]) {
    p.cyl(0.11, 0.13, 3.1, red, { p: [sx * half, 1.55, 0] }, 10);
    p.box(0.34, 0.16, 0.34, "#3a2a1e", { p: [sx * half, 0.08, 0] });
  }
  p.box(half * 2 + 0.9, 0.2, 0.26, red, { p: [0, 3.05, 0] });
  p.box(half * 2 + 1.3, 0.1, 0.36, "#2a2220", { p: [0, 3.2, 0], r: [0, 0, 0] });
  p.box(half * 2 + 0.2, 0.12, 0.18, red, { p: [0, 2.62, 0] });
  return p;
}

function gateSign() {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff4dc"; g.fillRect(0, 0, 256, 128);
  g.strokeStyle = "#3a2a1e"; g.lineWidth = 8; g.strokeRect(4, 4, 248, 120);
  g.fillStyle = "#c4302a"; g.font = "900 52px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("なつまつり", 128, 52, 230);
  g.fillStyle = "#3a2a1e"; g.font = "800 26px sans-serif";
  g.fillText("SUMMER FESTIVAL", 128, 100, 230);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const Y_AXIS = new THREE.Vector3(0, 1, 0);

/** Wooden benches facing the lake (promenade and the lane's lake side); built with the lake. One draw call. */
export function benchMesh(assets: SceneAssets) {
  const p = new Parts();
  for (const b of BENCHES) {
    const heading = Math.atan2(b.look.x - b.x, b.look.z - b.z);
    const at = (dx: number, y: number, dz: number): [number, number, number] => {
      const v = new THREE.Vector3(dx, y, dz).applyAxisAngle(Y_AXIS, heading);
      return [b.x + v.x, v.y, b.z + v.z];
    };
    const r: [number, number, number] = [0, heading, 0];
    p.box(1.5, 0.06, 0.42, "#b0845a", { p: at(0, 0.44, 0), r });
    p.box(1.5, 0.32, 0.05, "#a0764f", { p: at(0, 0.72, -0.2), r: [-0.12, heading, 0] });
    for (const sx of [-1, 1]) {
      p.box(0.07, 0.42, 0.36, "#6e4a2f", { p: at(sx * 0.62, 0.21, 0), r });
      p.box(0.06, 0.34, 0.05, "#6e4a2f", { p: at(sx * 0.62, 0.62, -0.2), r });
    }
  }
  const mesh = p.mesh(assets.own(applyLit(new THREE.MeshLambertMaterial({ vertexColors: true }), 0.15)));
  assets.own(mesh.geometry);
  mesh.name = "seasons-benches";
  return mesh;
}

interface TankFish { mesh: THREE.Mesh; phase: number; speed: number; radius: number; cx: number; cz: number; size: number }

export class Stalls {
  readonly group = new THREE.Group();
  private readonly owned: { dispose(): void }[] = [];
  private readonly tarps: THREE.Object3D[] = [];
  private readonly foods: THREE.Object3D[] = [];
  private readonly fish: TankFish[] = [];
  private readonly flatFishGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private fishMat: THREE.MeshBasicMaterial | null = null;
  private fishArt: Art | null = null;
  private fishVolume: ReturnType<typeof artVolume> = null;
  private fishReady = false;
  private readonly button: THREE.Mesh;
  private readonly lever: THREE.Group;
  private press = 0;
  private time = 0;

  constructor(items: StallItem[], assets: SceneAssets) {
    this.group.name = "seasons-stalls";
    // A faint warm glow at night, as if lit by the lanterns.
    const frameMat = assets.own(glowing(new THREE.MeshLambertMaterial({ vertexColors: true }), 0.2));
    items.slice(0, STALLS.length).forEach((item, i) => {
      const s = STALLS[i];
      const stall = new THREE.Group();
      stall.position.set(s.x, 0, s.z);
      stall.rotation.y = s.heading;
      const frame = stallFrame(i).mesh(frameMat);
      this.owned.push(frame.geometry);
      const cover = tarp().mesh(frameMat);
      this.owned.push(cover.geometry);
      const texture = signTexture(item, AWNINGS[i % AWNINGS.length][0]);
      const signMat = new THREE.MeshLambertMaterial({ map: texture, transparent: true, alphaTest: 0.1, side: THREE.DoubleSide });
      this.owned.push(texture, signMat);
      // Sign board above the awning (top half of the texture).
      const sign = new THREE.PlaneGeometry(1.5, 0.375);
      setV(sign, 0.5, 1);
      sign.translate(0, 2.42, STALL_SIZE.d / 2 + 0.2);
      // Food on the counter: four pictures standing in a row (bottom half), on a plate strip.
      const food = new THREE.PlaneGeometry(1.8, 0.45);
      setV(food, 0, 0.5);
      food.translate(0, 1.2, STALL_SIZE.d / 2 - 0.25);
      const signMesh = new THREE.Mesh(sign, signMat), foodMesh = new THREE.Mesh(food, signMat);
      this.owned.push(sign, food);
      signMesh.name = "stall-sign"; foodMesh.name = "stall-food";
      stall.add(frame, signMesh, cover);
      this.tarps.push(cover);
      const volume = item.art && artVolume(item.art, foodVolumeCategory(item.label), { w: 0.31, h: 0.35 });
      if (volume) {
        const stock = new THREE.InstancedMesh(volume.mesh.geometry, volume.mesh.material, 4);
        const dummy = new THREE.Object3D();
        for (let k = 0; k < 4; k++) {
          dummy.position.set((k - 1.5) * 0.4, 0.975, STALL_SIZE.d / 2 - 0.25);
          dummy.updateMatrix(); stock.setMatrixAt(k, dummy.matrix);
        }
        stock.name = "stall-food";
        stall.add(stock); this.foods.push(stock); this.owned.push(volume, stock);
      } else { stall.add(foodMesh); this.foods.push(foodMesh); }
      this.group.add(stall);
    });

    // The goldfish stall: frame, sign, the tank's water and a few fish gliding in it.
    const gf = new THREE.Group();
    gf.position.set(GOLDFISH_STALL.x, 0, GOLDFISH_STALL.z);
    gf.rotation.y = GOLDFISH_STALL.heading;
    gf.name = "goldfish-stall";
    const { parts, tank } = goldfishFrame();
    const gfFrame = parts.mesh(frameMat);
    this.owned.push(gfFrame.geometry);
    const gfSignTex = goldfishSign();
    const gfSignMat = new THREE.MeshLambertMaterial({ map: gfSignTex, side: THREE.DoubleSide });
    const gfSign = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.45).translate(0, 2.42, GOLDFISH_SIZE.d / 2 + 0.22), gfSignMat);
    gfSign.name = "goldfish-sign";
    this.owned.push(gfSignTex, gfSignMat, gfSign.geometry);
    const waterMat = new THREE.MeshBasicMaterial({ color: "#7cc6ea", transparent: true, opacity: 0.82 });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(tank.w, tank.d).rotateX(-Math.PI / 2).translate(tank.x, tank.y, tank.z), waterMat);
    water.name = "goldfish-water";
    this.owned.push(waterMat, water.geometry);
    const gfCover = new Parts().box(GOLDFISH_SIZE.w - 0.3, 0.04, GOLDFISH_SIZE.d - 0.5, "#5b7fa6", { p: [0, 0.6, 0.12] }).mesh(frameMat);
    this.owned.push(gfCover.geometry);
    gf.add(gfFrame, gfSign, water, gfCover);
    this.tarps.push(gfCover);
    const fishGeo = this.flatFishGeo;
    this.owned.push(fishGeo);
    for (let k = 0; k < 6; k++) {
      const mesh = new THREE.Mesh(fishGeo, waterMat);
      mesh.renderOrder = 3;
      const size = 0.17 + (k % 3) * 0.03;
      this.fish.push({ mesh, phase: k * 1.7, speed: 0.35 + (k % 4) * 0.09, radius: 0.18 + (k % 3) * 0.12,
        cx: tank.x + ((k % 3) - 1) * tank.w * 0.28, cz: tank.z + (k % 2 ? 0.12 : -0.12), size });
      mesh.position.y = tank.y + 0.01;
      gf.add(mesh);
    }
    this.foods.push(...this.fish.map((f) => f.mesh));
    this.group.add(gf);
    this.setGoldfish(null);

    // The launch station.
    const ls = new THREE.Group();
    ls.position.set(LAUNCH_STATION.x, 0, LAUNCH_STATION.z);
    ls.rotation.y = LAUNCH_STATION.heading;
    ls.name = "launch-station";
    const lsFrame = launchFrame().mesh(frameMat);
    this.owned.push(lsFrame.geometry);
    const lsTex = launchSign();
    const lsMat = new THREE.MeshLambertMaterial({ map: lsTex });
    // Two one-sided faces back to back, so the sign reads correctly from the lane and from the deck.
    const lsSign = new THREE.Mesh(mergeGeometries([
      new THREE.PlaneGeometry(1.6, 0.4).rotateY(Math.PI).translate(0, 1.86, -0.985),
      new THREE.PlaneGeometry(1.6, 0.4).translate(0, 1.86, -0.955)
    ])!, applyLit(lsMat, 0.9));
    this.owned.push(lsTex, lsMat, lsSign.geometry);
    const buttonMat = applyLit(new THREE.MeshLambertMaterial({ color: "#e23b3b" }), 0.8);
    this.button = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.7, 1), buttonMat);
    this.button.position.set(-0.12, 0.99, 0.1);
    this.button.rotation.x = -0.18;
    this.button.name = "launch-button";
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.21, 0.04, 18), assets.own(new THREE.MeshLambertMaterial({ color: "#e7b84a" })));
    ring.position.set(-0.12, 0.985, 0.1);
    ring.rotation.x = -0.18;
    this.owned.push(buttonMat, this.button.geometry, ring.geometry);
    this.lever = new THREE.Group();
    this.lever.position.set(0.32, 1.05, 0.02);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.32, 6).translate(0, 0.16, 0), assets.own(new THREE.MeshLambertMaterial({ color: "#c9ced8" })));
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8).translate(0, 0.33, 0), buttonMat);
    this.owned.push(arm.geometry, knob.geometry);
    this.lever.add(arm, knob);
    this.lever.rotation.x = -0.5;
    ls.add(lsFrame, lsSign, ring, this.button, this.lever);
    this.group.add(ls);

    // The lantern gate.
    const gate = new THREE.Group();
    gate.position.set(FESTIVAL_GATE.x, 0, FESTIVAL_GATE.z);
    gate.name = "festival-gate";
    const gateMesh = gateFrame().mesh(frameMat);
    const gateTex = gateSign();
    const gateMat = applyLit(new THREE.MeshLambertMaterial({ map: gateTex, side: THREE.DoubleSide }), 0.5);
    const gateBoard = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.55).translate(0, 2.85, 0.15), gateMat);
    this.owned.push(gateMesh.geometry, gateTex, gateMat, gateBoard.geometry);
    gate.add(gateMesh, gateBoard);
    this.group.add(gate);
  }

  /** The child's goldfish in the tank (or a plain one). */
  setGoldfish(art: Art | null) {
    if (this.fishReady && art === this.fishArt) return;
    this.fishReady = true;
    this.fishArt = art;
    const old = this.fishMat;
    const source = art ?? fallbackGoldfish();
    this.fishVolume?.dispose();
    this.fishVolume = art ? artVolume(art, "fish", { w: 1, h: 1 }, true) : null;
    this.fishVolume?.mesh.geometry.rotateX(-Math.PI / 2);
    const canvas = renderArt(source, 128).canvas;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    this.fishMat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.2, depthWrite: false });
    this.owned.push(texture, this.fishMat);
    const aspect = canvas.width / canvas.height;
    for (const f of this.fish) {
      if (this.fishVolume) {
        // Drawing plane faces up, as before, but the inflated body has thickness.
        f.mesh.geometry = this.fishVolume.mesh.geometry;
        f.mesh.material = this.fishVolume.mesh.material;
        f.mesh.scale.setScalar(f.size);
      } else {
        f.mesh.geometry = this.flatFishGeo;
        f.mesh.material = this.fishMat;
        f.mesh.scale.set(f.size * Math.min(1.6, aspect), 1, f.size / Math.max(1, 1 / aspect));
      }
    }
    old?.dispose();
  }

  pressLauncher() { this.press = 1; }

  update(dt: number) {
    this.time += dt;
    for (const f of this.fish) {
      if (!f.mesh.visible) continue;
      const a = f.phase + this.time * f.speed / f.radius;
      f.mesh.position.x = f.cx + Math.cos(a) * f.radius;
      f.mesh.position.z = f.cz + Math.sin(a) * f.radius * 0.45;
      // Swim along the circle (drawings face right: +x), with a little wiggle.
      f.mesh.rotation.y = -a - Math.PI / 2 + Math.sin(this.time * 7 + f.phase) * 0.18;
    }
    if (this.press > 0) this.press = Math.max(0, this.press - dt / 0.45);
    const k = Math.sin(this.press * Math.PI);
    this.button.position.y = 0.99 - k * 0.05;
    this.lever.rotation.x = -0.5 + k * 1.0;
    const lit = (this.button.material as THREE.MeshLambertMaterial);
    lit.emissive.setRGB(0.25 + 0.25 * Math.sin(this.time * 4), 0.02, 0.02).multiplyScalar(litUniform.value > 0.4 ? 1 : 0.2);
  }

  setOpen(open: boolean) {
    for (const t of this.tarps) t.visible = !open;
    for (const f of this.foods) f.visible = open;
  }

  dispose() { this.fishVolume?.dispose(); for (const o of this.owned) o.dispose(); this.group.removeFromParent(); }
}

function setV(g: THREE.BufferGeometry, v0: number, v1: number) {
  const uv = g.getAttribute("uv");
  for (let k = 0; k < uv.count; k++) uv.setY(k, v0 + uv.getY(k) * (v1 - v0));
}

/** Material that glows by `litUniform` (0 day … 1 night). */
const applyLit = <M extends THREE.MeshLambertMaterial>(m: M, strength: number) => glowing(m, strength);
function glowing<M extends THREE.MeshLambertMaterial>(m: M, strength: number): M {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uLit = litUniform;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uLit;")
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uLit * ${strength.toFixed(2)};`);
  };
  m.customProgramCacheKey = () => `seasons-lit-${strength}`;
  return m;
}

export class Lanterns {
  readonly group = new THREE.Group();
  private readonly halo: THREE.Points;
  private readonly haloMat: THREE.PointsMaterial;

  constructor(assets: SceneAssets) {
    this.group.name = "seasons-lanterns";
    const poles = new Parts();
    const spots: THREE.Vector3[] = [];
    const strings: number[] = [];
    const TOP = 2.75;
    LANTERN_POLES.forEach((p) => {
      poles.box(0.09, TOP + 0.1, 0.09, "#7a5434", { p: [p.x, (TOP + 0.1) / 2, p.z] });
    });
    const string = (a: { x: number; z: number }, b: { x: number; z: number }, sagBy: number, spacing: number) => {
      const len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(3, Math.round(len / spacing));
      let prev: THREE.Vector3 | null = null;
      for (let k = 0; k <= n; k++) {
        const t = k / n, sag = Math.sin(t * Math.PI) * sagBy;
        const pt = new THREE.Vector3(a.x + (b.x - a.x) * t, TOP - sag, a.z + (b.z - a.z) * t);
        if (prev) strings.push(prev.x, prev.y, prev.z, pt.x, pt.y, pt.z);
        prev = pt;
        if (k > 0 && k < n) spots.push(pt.clone().setY(pt.y - 0.22));
      }
    };
    // Along each side of the lane, then across it between facing poles (every other pair), so walking up the lane
    // passes under lantern strings.
    for (const row of LANTERN_ROWS) for (let i = 0; i + 1 < row.length; i++) string(row[i], row[i + 1], 0.32, 0.82);
    const [west, east] = LANTERN_ROWS;
    for (let i = 0; i < Math.min(west.length, east.length); i += 2) string(west[i], east[i], 0.42, 0.8);
    // Two lanterns at each stall's front corners, under the awning.
    for (let i = 0; i < STALLS.length; i++) for (const side of [-1, 1]) {
      const p = stallPoint(i, side * (STALL_SIZE.w / 2 + 0.02), STALL_SIZE.d / 2 + 0.28);
      spots.push(new THREE.Vector3(p.x, 1.62, p.z));
    }
    for (const side of [-1, 1]) {
      const p = placedPoint(GOLDFISH_STALL, side * (GOLDFISH_SIZE.w / 2 + 0.02), GOLDFISH_SIZE.d / 2 + 0.3);
      spots.push(new THREE.Vector3(p.x, 1.62, p.z));
    }
    // The gate's two big lanterns hang from its beam.
    const bigSpots: THREE.Vector3[] = [];
    // Hung just inside each post, high, so the way through the middle and the sign stay open.
    for (const side of [-1, 1]) bigSpots.push(new THREE.Vector3(FESTIVAL_GATE.x + side * (LANE.width / 2 - 0.15), 2.3, FESTIVAL_GATE.z + 0.2));
    // Pools of warm light on the ground in front of the stalls and under the strings (additive, no lights).
    const pools: THREE.BufferGeometry[] = [];
    for (let i = 0; i < STALLS.length; i++) {
      const p = stallPoint(i, 0, STALL_SIZE.d / 2 + 0.9);
      pools.push(new THREE.PlaneGeometry(4.2, 3.2).rotateX(-Math.PI / 2).rotateY(STALLS[i].heading).translate(p.x, 0.03, p.z));
    }
    {
      const p = placedPoint(GOLDFISH_STALL, 0, GOLDFISH_SIZE.d / 2 + 0.9);
      pools.push(new THREE.PlaneGeometry(4.4, 3.2).rotateX(-Math.PI / 2).rotateY(GOLDFISH_STALL.heading).translate(p.x, 0.03, p.z));
    }
    for (const p of LANTERN_POLES) pools.push(new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2).translate(p.x, 0.025, p.z));
    pools.push(new THREE.PlaneGeometry(3.6, 2.6).rotateX(-Math.PI / 2).translate(FESTIVAL_GATE.x, 0.026, FESTIVAL_GATE.z));
    pools.push(new THREE.PlaneGeometry(3, 3).rotateX(-Math.PI / 2).translate(LAUNCH_STATION.x, 0.15, LAUNCH_STATION.z));
    this.poolMat = assets.own(new THREE.MeshBasicMaterial({ map: assets.own(haloTexture()), color: "#ffb05c", transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2 }));
    const poolGeo = assets.own(mergeAll(pools));
    pools.forEach((g) => g.dispose());
    this.pools = new THREE.Mesh(poolGeo, this.poolMat);
    this.pools.name = "seasons-lantern-light";
    const poleMesh = poles.mesh(assets.own(new THREE.MeshLambertMaterial({ vertexColors: true })));
    assets.own(poleMesh.geometry);
    const lineGeo = assets.own(new THREE.BufferGeometry());
    lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(strings, 3));
    const lines = new THREE.LineSegments(lineGeo, assets.own(new THREE.LineBasicMaterial({ color: "#3a2f28" })));
    const globe = assets.own(new THREE.SphereGeometry(0.17, 10, 7).scale(1, 1.3, 1));
    const lanterns = new THREE.InstancedMesh(globe, assets.own(glowing(new THREE.MeshLambertMaterial({ color: "#ffffff" }), 1.35)), spots.length + bigSpots.length);
    const colours = ["#e8463c", "#fff1d6", "#f2b33d"];
    const m = new THREE.Matrix4();
    const all = [...spots, ...bigSpots];
    all.forEach((p, i) => {
      const big = i >= spots.length;
      m.makeScale(big ? 1.75 : 1, big ? 1.75 : 1, big ? 1.75 : 1).setPosition(p.x, p.y, p.z);
      lanterns.setMatrixAt(i, m);
      lanterns.setColorAt(i, new THREE.Color(big ? "#e8463c" : colours[i % 3]));
    });
    spots.push(...bigSpots);
    lanterns.instanceMatrix.needsUpdate = true;
    lanterns.computeBoundingSphere();
    lanterns.name = "seasons-lantern-globes";
    // Halos: soft additive discs that only show as the evening falls.
    const haloGeo = assets.own(new THREE.BufferGeometry().setFromPoints(spots));
    this.haloMat = assets.own(new THREE.PointsMaterial({ size: 1.7, map: assets.own(haloTexture()), color: "#ffb36b",
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    this.halo = new THREE.Points(haloGeo, this.haloMat);
    this.halo.name = "seasons-lantern-halos";
    this.group.add(poleMesh, lines, lanterns, this.halo, this.pools);
  }
  private readonly pools: THREE.Mesh;
  private readonly poolMat: THREE.MeshBasicMaterial;

  update() {
    const lit = Math.max(0, litUniform.value - 0.25) / 0.75;
    this.haloMat.opacity = lit * 0.9;
    this.halo.visible = lit > 0.01;
    this.poolMat.opacity = lit * 0.55;
    this.pools.visible = lit > 0.01;
  }
}

function mergeAll(list: THREE.BufferGeometry[]) {
  const parts = list.map((g) => g.index ? g.toNonIndexed() : g);
  const out = new THREE.BufferGeometry();
  for (const name of ["position", "uv"] as const) {
    const size = parts[0].getAttribute(name).itemSize;
    const total = parts.reduce((n, g) => n + g.getAttribute(name).array.length, 0);
    const arr = new Float32Array(total);
    let at = 0;
    for (const g of parts) { arr.set(g.getAttribute(name).array as Float32Array, at); at += g.getAttribute(name).array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  parts.forEach((g, i) => { if (g !== list[i]) g.dispose(); });
  return out;
}

function haloTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,0.9)"); grad.addColorStop(0.35, "rgba(255,255,255,0.35)"); grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
