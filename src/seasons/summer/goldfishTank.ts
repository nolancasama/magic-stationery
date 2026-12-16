import { renderArt, type Art } from "../../draw/art.ts";
import { POI_RADIUS, TANK_HEIGHT, TANK_WIDTH, type GoldfishSim } from "./goldfishSim.ts";

export const SCENE_WIDTH = TANK_WIDTH + 230;
export const SCENE_HEIGHT = TANK_HEIGHT;

type Pen = CanvasRenderingContext2D;
const TAU = 2 * Math.PI;
const BOWL_X = TANK_WIDTH + 112;
const BOWL_Y = 274;
const ARC_TIME = 0.92;
const PAPER_STEPS = 24;
const EFFECT_LIFE = 0.72;

function waterPath() {
  const path = new Path2D();
  path.roundRect(16, 16, TANK_WIDTH - 32, TANK_HEIGHT - 32, 29);
  return path;
}

function bowlPath() {
  const path = new Path2D();
  path.ellipse(BOWL_X, BOWL_Y, 86, 98, 0, 0, TAU);
  return path;
}

function canvas(width: number, height: number) {
  const image = document.createElement("canvas");
  image.width = width;
  image.height = height;
  return image;
}

function oval(g: Pen, x: number, y: number, rx: number, ry: number, color: string, angle = 0) {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y, rx, ry, angle, 0, TAU);
  g.fill();
}

function cropDrawing(art: Art): HTMLCanvasElement {
  const image = renderArt(art, 180).canvas;
  const { width, height } = image;
  const rgba = image.getContext("2d")!.getImageData(0, 0, width, height).data;
  let left = width, right = -1, top = height, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] === 0) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < left) return image;
  const cropped = canvas(right - left + 1, bottom - top + 1);
  cropped.getContext("2d")!.drawImage(image, left, top, cropped.width, cropped.height, 0, 0, cropped.width, cropped.height);
  return cropped;
}

function tankPicture(waterPath: Path2D, bowlPath: Path2D) {
  const image = canvas(SCENE_WIDTH, SCENE_HEIGHT);
  const g = image.getContext("2d")!;
  const wood = g.createLinearGradient(0, 0, 0, SCENE_HEIGHT);
  wood.addColorStop(0, "#e4a56e");
  wood.addColorStop(0.53, "#f0bf84");
  wood.addColorStop(1, "#d99262");
  g.fillStyle = wood;
  g.fillRect(0, 0, SCENE_WIDTH, SCENE_HEIGHT);
  g.lineWidth = 1.4;
  g.strokeStyle = "#8b4c3420";
  for (let row = 0; row < 40; row++) {
    const y = (row * 47) % SCENE_HEIGHT;
    const x = (row * 271) % SCENE_WIDTH;
    g.beginPath();
    g.moveTo(x - 180, y);
    g.bezierCurveTo(x - 60, y - 5, x + 60, y + 10, x + 210, y + 3);
    g.stroke();
  }
  g.beginPath();
  g.roundRect(5, 5, TANK_WIDTH - 10, TANK_HEIGHT - 10, 36);
  g.fillStyle = "#327688";
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = "#ffe5b8";
  g.stroke();
  g.beginPath();
  g.roundRect(10, 10, TANK_WIDTH - 20, TANK_HEIGHT - 20, 33);
  g.lineWidth = 3;
  g.strokeStyle = "#539bab";
  g.stroke();

  const water = g.createLinearGradient(0, 16, 270, 470);
  water.addColorStop(0, "#b3eef0");
  water.addColorStop(0.55, "#8ddce6");
  water.addColorStop(1, "#68c0d3");
  g.fillStyle = water;
  g.fill(waterPath);
  g.save();
  g.clip(waterPath);
  g.lineWidth = 16;
  g.strokeStyle = "#2d8ea333";
  g.stroke(waterPath);
  g.lineWidth = 5;
  g.strokeStyle = "#dcffff65";
  g.stroke(waterPath);
  const pebbles = [
    [84, 415, 25, 15], [121, 434, 17, 11], [60, 445, 12, 8], [153, 458, 8, 6],
    [874, 83, 22, 13], [899, 112, 15, 10], [833, 98, 13, 8], [856, 67, 8, 5],
    [246, 67, 15, 9], [222, 73, 9, 7], [687, 429, 14, 9], [716, 445, 8, 6],
  ];
  for (let i = 0; i < pebbles.length; i++) {
    const [x, y, rx, ry] = pebbles[i];
    const angle = (i % 5 - 2) * 0.29;
    oval(g, x + 3, y + 4, rx, ry, "#347a8b42", angle);
    oval(g, x, y, rx, ry, i % 2 ? "#80aab3" : "#81bbba", angle);
    oval(g, x - 3, y - 2, rx * 0.73, ry * 0.62, i % 2 ? "#a7cbd2" : "#b5d9c7", angle);
  }
  g.restore();

  // The bowl stays on the counter, with a pale ceramic rim and an inset pool.
  oval(g, BOWL_X + 4, BOWL_Y + 8, 103, 118, "#8f503955");
  oval(g, BOWL_X, BOWL_Y, 102, 113, "#fff0d7");
  oval(g, BOWL_X, BOWL_Y, 96, 106, "#d45e51");
  oval(g, BOWL_X, BOWL_Y, 93, 103, "#ffe7cb");
  const bowl = g.createLinearGradient(BOWL_X, BOWL_Y - 100, BOWL_X + 52, BOWL_Y + 100);
  bowl.addColorStop(0, "#347d9b");
  bowl.addColorStop(0.24, "#8adee7");
  bowl.addColorStop(1, "#b7eff0");
  g.fillStyle = bowl;
  g.fill(bowlPath);
  g.strokeStyle = "#efffff84";
  g.lineWidth = 3;
  g.beginPath();
  g.ellipse(BOWL_X, BOWL_Y, 79, 91, 0, 0.12, 1.3);
  g.stroke();
  return image;
}

/** Soft lines in a periodic tile so the caustics can drift without redrawing them. */
function causticTile() {
  const width = 288;
  const height = 192;
  const tile = canvas(width, height);
  const g = tile.getContext("2d")!;
  g.beginPath();
  for (let row = -1; row <= 4; row++) {
    for (let col = -1; col <= 4; col++) {
      const x = col * 72 + (row % 2 ? 36 : 0);
      const y = row * 48;
      const bend = 11 * Math.sin(col * Math.PI / 2 + row * Math.PI / 2);
      g.moveTo(x, y);
      g.bezierCurveTo(x + 15, y - 4 - bend, x + 48, y + 6 + bend, x + 72, y);
      g.moveTo(x, y);
      g.bezierCurveTo(x - 12, y + 14, x + 27, y + 49, x + 36, y + 48);
    }
  }
  g.strokeStyle = "#e7ffff15";
  g.lineWidth = 10;
  g.stroke();
  g.strokeStyle = "#eaffff31";
  g.lineWidth = 3.5;
  g.stroke();
  return tile;
}

function tankSign() {
  const image = canvas(184, 80);
  const g = image.getContext("2d")!;
  g.translate(92, 40);
  g.beginPath();
  g.roundRect(-88, -29, 176, 63, 9);
  g.fillStyle = "#a6614a4a";
  g.fill();
  g.beginPath();
  g.roundRect(-90, -33, 176, 63, 9);
  g.fillStyle = "#fff7dc";
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = "#c88561";
  g.stroke();
  g.textAlign = "center";
  g.fillStyle = "#763d39";
  g.font = "bold 22px system-ui, sans-serif";
  g.fillText("Goldfish", -2, -5);
  g.font = "bold 15px system-ui, sans-serif";
  g.fillText("きんぎょすくい", -2, 17);
  return image;
}

/** Pre-bake the torn paper shapes. The cutouts expose whatever is beneath the poi. */
function paperShapes() {
  return Array.from({ length: PAPER_STEPS + 1 }, (_, step) => {
    const path = new Path2D();
    path.arc(0, 0, POI_RADIUS - 3, 0, TAU);
    const damp = 1 - step / PAPER_STEPS;
    tear(path, -19, -19, Math.max(0, damp - 0.26) * 22, -0.2);
    tear(path, 23, -2, Math.max(0, damp - 0.5) * 29, 0.7);
    tear(path, -6, 23, Math.max(0, damp - 0.73) * 38, 2);
    return path;
  });
}

function tear(path: Path2D, x: number, y: number, size: number, angle: number) {
  if (!size) return;
  for (let i = 0; i < 9; i++) {
    const a = angle + i * TAU / 9;
    const r = size * (i % 2 ? 0.48 : 1);
    const px = x + r * Math.cos(a);
    const py = y + r * Math.sin(a);
    if (i === 0) path.moveTo(px, py);
    else path.lineTo(px, py);
  }
  path.closePath();
}

interface Ripple {
  x: number;
  y: number;
  start: number;
  splash: boolean;
}

export class GoldfishTank {
  readonly fishSprite: HTMLCanvasElement;
  private readonly g: Pen;
  private readonly water = waterPath();
  private readonly bowl = bowlPath();
  private readonly background = tankPicture(this.water, this.bowl);
  private readonly sign = tankSign();
  private readonly paper = paperShapes();
  private readonly caustics: CanvasPattern;
  private readonly fishLength: number;
  private readonly fishHeight: number;
  private readonly effects: Ripple[] = Array.from({ length: 16 }, () => ({ x: 0, y: 0, start: -10, splash: false }));
  private readonly arrived = new Uint8Array(12);
  private effectIndex = 0;
  private submerged = false;
  private lastRipple = -10;

  constructor(private readonly surface: HTMLCanvasElement, art: Art) {
    this.g = surface.getContext("2d", { alpha: false })!;
    this.caustics = this.g.createPattern(causticTile(), "repeat")!;
    this.fishSprite = cropDrawing(art);
    const shrink = 78 / Math.max(this.fishSprite.width, this.fishSprite.height);
    this.fishLength = this.fishSprite.width * shrink;
    this.fishHeight = this.fishSprite.height * shrink;
  }

  resize() {
    const { width, height } = this.surface.getBoundingClientRect();
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    this.surface.width = Math.max(1, Math.round(width * dpr));
    this.surface.height = Math.max(1, Math.round(height * dpr));
    this.g.setTransform(this.surface.width / SCENE_WIDTH, 0, 0, this.surface.height / SCENE_HEIGHT, 0, 0);
  }

  reset() {
    this.submerged = false;
    this.lastRipple = -10;
    this.effectIndex = 0;
    this.arrived.fill(0);
    for (const ripple of this.effects) ripple.start = -10;
  }

  private ripple(x: number, y: number, time: number, splash = false) {
    const ripple = this.effects[this.effectIndex];
    this.effectIndex = (this.effectIndex + 1) % this.effects.length;
    ripple.x = x;
    ripple.y = y;
    ripple.start = time;
    ripple.splash = splash;
  }

  draw(sim: GoldfishSim, showPoi = true) {
    const g = this.g;
    const time = sim.time;
    g.drawImage(this.background, 0, 0);

    if (sim.submerged && (!this.submerged || time - this.lastRipple >= 0.39)) {
      this.ripple(sim.poi.x, sim.poi.y, time);
      this.lastRipple = time;
    }
    if (this.submerged && !sim.submerged) this.ripple(sim.poi.x, sim.poi.y, time, true);
    this.submerged = sim.submerged;

    g.save();
    g.clip(this.water);
    const dx = (time * 12) % 288;
    const dy = (time * 7) % 192;
    g.translate(dx, dy);
    g.fillStyle = this.caustics;
    g.fillRect(-dx, -dy, TANK_WIDTH, TANK_HEIGHT);
    g.translate(-dx, -dy);
    if (showPoi && sim.submerged) this.drawPoi(sim);
    for (let i = 0; i < sim.fish.length; i++) {
      const fish = sim.fish[i];
      if (fish.caughtIndex !== 0) continue;
      oval(g, fish.x + 3, fish.y + 5, this.fishLength * fish.size * 0.36, 8, "#287c8c25", fish.heading);
      this.drawFish(fish.x, fish.y, fish.heading, fish.size, time * (7.5 + fish.size) + i);
    }
    g.restore();
    g.save();
    g.translate(122, 27 + Math.sin(time * 2) * 1.5);
    g.rotate(-0.04 + 0.012 * Math.sin(time * 1.6));
    g.drawImage(this.sign, -53, -23, 106, 46);
    g.restore();
    if ((!sim.submerged && showPoi) || sim.broke) this.drawPoi(sim);

    g.save();
    g.clip(this.bowl);
    this.drawCaught(sim, true);
    g.restore();
    this.drawCaught(sim, false);
    this.drawEffects(time);
  }

  private drawCaught(sim: GoldfishSim, inBowl: boolean) {
    const time = sim.time;
    for (let i = 0; i < sim.fish.length; i++) {
      const fish = sim.fish[i];
      if (!fish.caughtIndex) continue;
      const age = time - fish.caughtAt;
      if ((age >= ARC_TIME) !== inBowl) continue;
      const spin = fish.caughtIndex * 2.39996 + Math.max(0, age - ARC_TIME) * (0.55 + i * 0.02);
      const rx = 37 + (i % 3) * 12;
      const ry = 46 + (i % 3) * 11;
      const x = BOWL_X + rx * Math.cos(spin);
      const y = BOWL_Y + ry * Math.sin(spin);
      if (inBowl) {
        if (!this.arrived[i]) {
          this.ripple(x, y, time, true);
          this.arrived[i] = 1;
        }
        this.drawFish(x, y, Math.atan2(ry * Math.cos(spin), -rx * Math.sin(spin)), fish.size * 0.42, time * 9 + i);
      } else {
        const flop = Math.min(1, age / 0.2);
        const flight = Math.max(0, (age - 0.2) / (ARC_TIME - 0.2));
        const fromX = fish.x + (fish.catchX - fish.x) * flop * 0.55;
        const fromY = fish.y + (fish.catchY - fish.y) * flop * 0.55;
        const arcX = fromX + (x - fromX) * flight;
        const arcY = fromY + (y - fromY) * flight - Math.sin(flight * Math.PI) * 110;
        const angle = fish.heading + (1.7 + i * 0.09) * flight + Math.sin(age * 39) * (1 - flight) * 0.22;
        this.drawFish(arcX, arcY, angle, fish.size * (1 + Math.sin(flight * Math.PI) * 0.24 - flight * 0.58), age * 27 + i);
      }
    }
  }

  private drawFish(x: number, y: number, heading: number, size: number, wave: number) {
    const g = this.g;
    const sprite = this.fishSprite;
    const srcSlice = sprite.width / 6;
    const w = this.fishLength * size;
    const h = this.fishHeight * size;
    const displaySlice = w / 6;
    g.save();
    g.translate(x, y);
    g.rotate(heading);
    for (let slice = 0; slice < 6; slice++) {
      const tail = (6 - slice) / 6;
      const wiggle = Math.sin(wave - slice * 0.62) * tail * tail * size * Math.min(6, h * 0.21);
      const srcStart = slice * srcSlice;
      const srcWidth = Math.min(srcSlice + 0.4, sprite.width - srcStart);
      g.drawImage(sprite, srcStart, 0, srcWidth, sprite.height,
        slice * displaySlice - w / 2, wiggle - h / 2, srcWidth * w / sprite.width, h);
    }
    g.restore();
  }

  private drawPoi(sim: GoldfishSim) {
    const g = this.g;
    const { x, y } = sim.poi;
    const dipped = sim.submerged;
    const paper = this.paper[Math.round(sim.durability * PAPER_STEPS)];
    g.save();
    g.translate(x, y);
    if (!dipped) oval(g, 5, 9, POI_RADIUS, POI_RADIUS * 0.95, "#28647a38");
    g.rotate(0.71);
    g.lineCap = "round";
    g.lineWidth = 15;
    g.strokeStyle = dipped ? "#ad6464" : "#b84e46";
    g.beginPath();
    g.moveTo(POI_RADIUS - 4, 0);
    g.lineTo(POI_RADIUS + 62, 0);
    g.stroke();
    g.lineWidth = 6;
    g.strokeStyle = dipped ? "#dfa496" : "#ffa891";
    g.beginPath();
    g.moveTo(POI_RADIUS + 2, -3);
    g.lineTo(POI_RADIUS + 59, -3);
    g.stroke();
    g.rotate(-0.71);
    if (!sim.broke) {
      g.globalAlpha = 0.46 + sim.durability * 0.46;
      g.fillStyle = dipped ? "#c2e5e0" : "#fff3d8";
      g.fill(paper, "evenodd");
      g.globalAlpha = (1 - sim.durability) * 0.48;
      g.fillStyle = "#397587";
      g.fill(paper, "evenodd");
      g.globalAlpha = 1;
    } else {
      g.fillStyle = "#c3dcd2";
      g.beginPath();
      g.arc(0, 0, POI_RADIUS - 4, 3.28, 4.89);
      g.lineTo(-12, -33);
      g.lineTo(-19, -43);
      g.lineTo(-27, -21);
      g.lineTo(-39, -26);
      g.lineTo(-42, -8);
      g.closePath();
      g.fill();
    }
    g.beginPath();
    g.arc(0, 0, POI_RADIUS, 0, TAU);
    g.lineWidth = 9;
    g.strokeStyle = dipped ? "#a3646b" : "#ae4544";
    g.stroke();
    g.beginPath();
    g.arc(-1, -2, POI_RADIUS - 0.5, 3.28, 6.02);
    g.lineWidth = 3;
    g.strokeStyle = dipped ? "#ffb7a8" : "#ffb4a0";
    g.stroke();
    g.restore();
  }

  private drawEffects(time: number) {
    const g = this.g;
    g.strokeStyle = "#eeffff";
    g.fillStyle = "#eeffff";
    g.lineWidth = 2.5;
    for (let index = 0; index < this.effects.length; index++) {
      const effect = this.effects[index];
      const t = (time - effect.start) / EFFECT_LIFE;
      if (t >= 1 || t < 0) continue;
      g.globalAlpha = (1 - t) * 0.6;
      g.beginPath();
      g.ellipse(effect.x, effect.y, 5 + t * 62, 3 + t * 50, 0, 0, TAU);
      g.stroke();
      g.globalAlpha *= 0.64;
      g.beginPath();
      g.ellipse(effect.x, effect.y, 3 + t * 45, 2 + t * 37, 0, 0, TAU);
      g.stroke();
      if (!effect.splash || t >= 0.64) continue;
      for (let i = 0; i < 5; i++) {
        const angle = i * TAU / 5 + 0.4;
        const travel = t * (44 + 7 * i);
        const x = effect.x + Math.cos(angle) * travel;
        const y = effect.y + Math.sin(angle) * travel - 32 * Math.sin(t * Math.PI);
        g.beginPath();
        g.ellipse(x, y, 2 + (1 - t) * 2.5, 1.8, angle, 0, TAU);
        g.fill();
      }
    }
    g.globalAlpha = 1;
  }
}
