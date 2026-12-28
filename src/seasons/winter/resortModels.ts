import * as THREE from "three";
import { Parts, type V3 } from "../../world/parts.ts";
import type { Look } from "../../world/characters.ts";

export const timber = "#543329", wood = "#a66943", iron = "#34495a";
export const gear = ["#d9513a", "#2789ad", "#e9ad32", "#72a656"];

export function board(title: string, ja: string, color = timber) {
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 192;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = timber;
  ctx.fillRect(0, 0, 384, 192);
  ctx.fillStyle = "#fff5d5";
  ctx.fillRect(9, 9, 366, 174);
  ctx.textAlign = "center";
  ctx.fillStyle = color;
  ctx.font = "bold 64px sans-serif";
  ctx.fillText(title, 192, 82, 350);
  ctx.font = "bold 48px sans-serif";
  ctx.fillText(ja, 192, 149, 350);
  if (title === "Map") {
    ctx.fillStyle = "#659685";
    ctx.fillRect(16, 16, 352, 160);
    ctx.fillStyle = "#fff";
    ctx.fillText("Map", 192, 57);
    ctx.font = "bold 32px sans-serif";
    ctx.fillText(ja, 192, 93);
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = ["#b6f47e", "#1853ba", "#b42628"][i];
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(192, 104);
      ctx.lineTo(100 + i * 90, 159);
      ctx.stroke();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(2, 1), new THREE.MeshLambertMaterial({ map }));
}

export function lodge() {
  const frame = new Parts(), windows = new Parts();
  // The path bends behind the lodge, inside the nominal building reserve.
  const front = 2.85, rear = 0.45, middle = (front + rear) / 2;
  frame.box(5.4, 4.6, front - rear, "#754732", { p: [0, 2.3, middle] });
  for (const z of [front, rear]) {
    const gable = new THREE.Shape();
    gable.moveTo(-2.7, 4.6);
    gable.lineTo(0, 6.65);
    gable.lineTo(2.7, 4.6);
    frame.extrude(gable, .12, wood, { p: [0, 0, z] });
    for (const x of [-2.6, -1, 1, 2.6]) frame.box(.16, 4.65, .2, timber, { p: [x, 2.32, z] });
    for (const y of [.15, 2.35, 4.55]) frame.box(5.5, .2, .24, timber, { p: [0, y, z] });
    for (const y of [1.25, 3.45]) {
      for (const x of [-1.8, 0, 1.8]) {
        if (!x && y < 2 && z === front) continue;
        frame.box(1.44, 1.83, .1, "#dfb98a", { p: [x, y, z] });
        windows.box(1.16, 1.04, .18, "#ffce80", { p: [x, y, z] });
        frame.box(.07, 1.1, .24, timber, { p: [x, y, z] });
        frame.box(1.27, .08, .25, timber, { p: [x, y, z] });
      }
    }
  }
  for (const side of [-1, 1]) {
    frame.box(4.3, .23, 3.65, "#384955", { p: [side * 1.7, 5.45, middle], r: [0, 0, -side * .65] });
    frame.box(.17, 2.52, .17, timber, { p: [side * 1.05, 1.26, 3.65] });
    frame.box(.16, 4.6, .2, timber, { p: [side * 2.67, 2.3, middle] });
    windows.box(.1, 1.2, 1.35, "#ffce80", { p: [side * 2.7, 3.45, middle] });
  }
  frame.box(2.65, .18, 1.45, "#415563", { p: [0, 2.55, 3.46], r: [.17, 0, 0] });
  frame.box(1.7, 2.24, .16, timber, { p: [0, 1.12, front] });
  frame.sphere(.07, "#ffca61", { p: [.52, 1, 3.06] }, 7, 5);
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i < 6 - row; i++) {
      frame.cyl(.105, .105, .5, "#bd8657", {
        p: [1.45 + .21 * (i + row / 2), .11 + .18 * row, 3.13], r: [Math.PI / 2, 0, 0]
      }, 6);
    }
  }
  return { frame, windows };
}

export function sled(p: Parts, x: number, y: number, z: number, color: string) {
  p.box(.64, .09, 1, color, { p: [x, y + .17, z] });
  for (const side of [-1, 1]) {
    p.box(.06, .14, 1.1, iron, { p: [x + side * .26, y + .07, z] });
    p.box(.06, .08, .28, iron, { p: [x + side * .26, y + .13, z + .61], r: [-.65, 0, 0] });
  }
}

export function rental() {
  const p = new Parts();
  p.box(3.7, 2.5, 2.6, wood, { p: [0, 1.25, 0] });
  p.box(4.35, .21, 3.4, "#405662", { p: [0, 2.62, 0], r: [.09, 0, 0] });
  p.box(2, 1.2, .12, timber, { p: [0, 1.55, 1.3] });
  p.box(2.4, .13, .58, timber, { p: [0, .93, 1.52] });
  for (const side of [-1, 1]) {
    p.box(.18, 2.5, .18, timber, { p: [side * 1.8, 1.25, 1.29] });
    p.box(.75, .11, .32, timber, { p: [side * 1.42, .82, 1.5] });
  }
  for (let i = 0; i < 4; i++) {
    const x = -1.68 + i * .17;
    p.box(.13, 1.64, .07, gear[i], { p: [x, .84, 1.69], r: [.13, 0, 0] });
    p.box(.13, .25, .07, gear[i], { p: [x, 1.75, 1.62], r: [-.42, 0, 0] });
    p.box(.14, .13, .12, iron, { p: [x, .73, 1.71] });
  }
  for (let i = 0; i < 3; i++) sled(p, 1.47, i * .23, 1.86, gear[i]);
  return p;
}

export function figure(look: Look, seated: boolean) {
  const p = new Parts();
  const hip = seated ? 0 : .58;
  p.box(.41, .48, .3, look.shirt, { p: [0, hip + .24, 0] });
  p.sphere(.235, look.skin, { p: [0, hip + .7, 0] }, 8, 6);
  p.dome(.25, look.hair, { p: [0, hip + .75, 0] }, 1.65, 8, 4);
  for (const x of [-.12, .12]) {
    p.box(.15, seated ? .16 : .53, seated ? .41 : .17, look.legs, { p: [x, seated ? .07 : .32, seated ? .15 : 0] });
    if (seated) p.box(.15, .34, .15, look.legs, { p: [x, -.12, .33] });
    p.box(.16, .12, .24, look.shoes, { p: [x, seated ? -.32 : .06, seated ? .38 : .04] });
    p.box(.12, .4, .15, look.shirt, { p: [x * 2.1, hip + .25, .07], r: [-.35, 0, 0] });
    p.box(.04, .05, .025, timber, { p: [x * .7, hip + .69, .218] });
  }
  return p;
}

export function beam(p: Parts, a: V3, b: V3, width: number, color: string) {
  const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
  const rotation = new THREE.Euler().setFromQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().sub(start).normalize())
  );
  p.box(width, start.distanceTo(end), width, color, {
    p: start.lerp(end, .5).toArray(), r: [rotation.x, rotation.y, rotation.z]
  });
}
