import * as THREE from "three";
import { h } from "../../ui/dom.ts";
import type { Oval, Rect } from "../../world/nav.ts";
import { Parts } from "../../world/parts.ts";
import { scarfCanvas } from "../autumn/clothes.ts";
import type { ScarfLook, SnowmanDesign, WinterTownHost } from "./api.ts";
import { MAX_SNOWMEN, SNOWMAN_SPACING, type XZ } from "./layout.ts";
import { decorateSnowman } from "./snowmanDesigner.ts";
import { BALL_RADIUS } from "./snowmanSave.ts";

const squash = 0.94;
const coal = 0x29364a;
const snow = 0xf5fbff;
const geometry = new Map<string, THREE.BufferGeometry>();
const scarves = new Map<ScarfLook, THREE.MeshLambertMaterial>();
let paint: THREE.MeshLambertMaterial | undefined;

export function disposeSnowmanAssets() {
  for (const geo of geometry.values()) geo.dispose();
  geometry.clear();
  for (const material of scarves.values()) {
    material.map?.dispose();
    material.dispose();
  }
  scarves.clear();
  paint?.dispose();
  paint = undefined;
}

function part(name: string, key: string, make: () => THREE.BufferGeometry, material?: THREE.Material) {
  let geo = geometry.get(key);
  if (!geo) {
    geo = make();
    geometry.set(key, geo);
  }
  const mesh = new THREE.Mesh(geo, material ?? (paint ??= new THREE.MeshLambertMaterial({ vertexColors: true })));
  mesh.name = name;
  return mesh;
}

function ball(radius: number) {
  const mesh = part("ball", "ball", () => {
    const p = new Parts().sphere(1, snow, {}, 20, 14);
    // Small patches of blue snow make the rotation visible.
    for (const angle of [0, 2, 4]) {
      p.sphere(0.085, 0xd6e9fa, { p: [Math.sin(angle) * 0.9, 0.43, Math.cos(angle) * 0.9] }, 7, 5);
    }
    return p.build();
  });
  mesh.scale.set(radius, radius * squash, radius);
  return mesh;
}

function face(d: SnowmanDesign) {
  const p = new Parts();
  for (const side of [-1, 1]) {
    const x = side * 0.34;
    if (d.eyes === "sleepy") {
      p.torus(0.14, 0.035, coal, { p: [x, 0.23, 0.92], r: [0, -side * 0.35, Math.PI] }, Math.PI);
    } else if (d.eyes !== "none") {
      p.sphere(0.12, coal, { p: [x, 0.23, 0.91] });
      if (d.eyes === "buttons") {
        for (const offset of [-0.04, 0.04]) p.sphere(0.023, snow, { p: [x + offset, 0.23, 1.028] });
      }
    }
  }
  if (d.nose === "carrot") p.cone(0.14, 0.48, 0xf58a2c, { p: [0, 0, 1.19], r: [Math.PI / 2, 0, 0] });
  if (d.nose === "coal") p.sphere(0.15, coal, { p: [0, 0, 0.99] });
  if (d.mouth === "open") p.sphere(0.17, coal, { p: [0, -0.35, 0.94], s: [1, 0.83, 0.4] });
  if (d.mouth === "smile" || d.mouth === "pebbles") {
    const count = d.mouth === "smile" ? 13 : 5;
    for (let i = 0; i < count; i++) {
      const x = 0.32 * (2 * i / (count - 1) - 1);
      const y = -0.41 + 1.4 * x * x;
      p.sphere(count === 5 ? 0.062 : 0.043, coal, { p: [x, y, Math.sqrt(1 - x*x - y*y)] }, 7, 5);
    }
  }
  return p.build();
}

function hat(d: SnowmanDesign) {
  const p = new Parts();
  const colour = d.hatColour;
  if (d.hat === "bucket") {
    p.cyl(0.49, 0.69, 0.62, colour, { p: [0, 1.04, 0] })
      .cyl(0.72, 0.72, 0.07, 0xdce8ef, { p: [0, 0.76, 0] });
  } else if (d.hat === "knit") {
    p.dome(0.78, colour, { p: [0, 0.68, 0] })
      .cyl(0.82, 0.82, 0.18, colour, { p: [0, 0.73, 0] })
      .sphere(0.19, snow, { p: [0, 1.52, 0] });
  } else {
    p.cyl(0.91, 0.91, 0.09, colour, { p: [0, 0.8, 0] })
      .cyl(0.56, 0.54, 0.75, colour, { p: [0, 1.18, 0] })
      .cyl(0.56, 0.56, 0.13, coal, { p: [0, 0.95, 0] });
  }
  return p.build();
}

function arms(kind: SnowmanDesign["arms"]) {
  const p = new Parts();
  const wood = 0x805233;
  for (const side of [-1, 1]) {
    p.cyl(0.045, 0.065, 0.98, wood, { p: [side * 1.34, 0.29, 0], r: [0, 0, -side * 1.12] });
    if (kind === "sticks") {
      p.cyl(0.025, 0.04, 0.38, wood, { p: [side * 1.64, 0.61, 0], r: [0, 0, side * 0.16] });
    } else {
      p.sphere(0.23, 0xe45246, { p: [side * 1.82, 0.54, 0], s: [1, 1.25, 0.74] })
        .sphere(0.11, 0xe45246, { p: [side * 1.63, 0.65, 0.06] });
    }
  }
  return p.build();
}

function wrap(d: SnowmanDesign, scarf: ScarfLook | null) {
  if (d.scarf === "autumn" && scarf?.art && typeof document !== "undefined") {
    let material = scarves.get(scarf);
    if (!material) {
      const map = new THREE.CanvasTexture(scarfCanvas(scarf));
      map.colorSpace = THREE.SRGBColorSpace;
      material = new THREE.MeshLambertMaterial({ map });
      scarves.set(scarf, material);
    }
    return part("scarf", "pattern", () => new THREE.CylinderGeometry(0.79, 0.71, 0.24, 24, 1, true), material);
  }
  const colour = d.scarf === "autumn" ? scarf?.colour ?? "#c0392b" : d.scarf;
  return part("scarf", "scarf:" + colour, () => new Parts().cyl(0.79, 0.71, 0.24, colour, {}, 24).build());
}

export function buildSnowmanModel(d: SnowmanDesign, scarf: ScarfLook | null): THREE.Group {
  const group = new THREE.Group();
  group.rotation.y = d.heading;
  let height = 0;
  for (const r of d.balls) {
    const body = ball(r);
    body.position.y = height + r * squash;
    group.add(body);
    height += 2 * r * squash;
  }
  const head = group.children.at(-1)!;
  const add = (parent: THREE.Object3D, mesh: THREE.Mesh) => {
    mesh.position.copy(parent.position);
    mesh.scale.copy(parent.scale);
    group.add(mesh);
  };
  if (d.eyes !== "none" || d.nose !== "none" || d.mouth !== "none") {
    const features = part("face", [d.eyes, d.nose, d.mouth].join(":"), () => face(d));
    features.userData = { eyes: d.eyes, nose: d.nose, mouth: d.mouth };
    add(head, features);
  }
  if (d.hat !== "none") add(head, part("hat", d.hat + d.hatColour, () => hat(d)));
  if (d.arms !== "none") add(group.children[1], part("arms", d.arms, () => arms(d.arms)));
  if (d.scarf !== "none") {
    const neck = wrap(d, scarf);
    add(head, neck);
    neck.position.y -= head.scale.y * 0.69;
  }
  return group;
}

function footprint({ x, z }: XZ, r: number): Rect {
  return { minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r };
}

export class SnowmenLayer {
  private group = new THREE.Group();
  private boxes: Rect[] = [];
  private key = "";
  private scarf: ScarfLook | null = null;

  constructor(root: THREE.Group) {
    root.add(this.group);
  }

  sync(designs: readonly SnowmanDesign[], scarf: ScarfLook | null) {
    const key = JSON.stringify(designs);
    if (key === this.key && scarf?.colour === this.scarf?.colour && scarf?.art === this.scarf?.art) return;
    this.key = key;
    this.scarf = scarf;
    this.group.clear();
    this.boxes = designs.map(d => {
      const model = buildSnowmanModel(d, scarf);
      model.position.set(d.x, 0, d.z);
      this.group.add(model);
      return footprint(d, d.balls[0]);
    });
  }

  setVisible(on: boolean) { this.group.visible = on; }
  obstacles() { return this.group.visible ? this.boxes.slice() : []; }
  dispose() {
    this.group.removeFromParent();
    this.group.clear();
    this.boxes = [];
    this.scarf = null;
    this.key = "";
    disposeSnowmanAssets();
  }
}

export function snowballRadius(distance: number, below?: number) {
  const cap = below === undefined ? BALL_RADIUS.max : Math.max(BALL_RADIUS.min, below * 0.85);
  return Math.min(cap, BALL_RADIUS.min + Math.max(0, distance) * 0.05);
}

function clampField(point: XZ, field: Rect, r: number): XZ {
  return {
    x: THREE.MathUtils.clamp(point.x, field.minX + r, field.maxX - r),
    z: THREE.MathUtils.clamp(point.z, field.minZ + r, field.maxZ - r)
  };
}

export function snowmanPlacement(point: XZ, field: Rect, existing: readonly XZ[], r: number, player?: XZ): XZ | null {
  const start = clampField(point, field, r);
  const clear = (p: XZ) => (!player || Math.hypot(player.x - p.x, player.z - p.z) >= r + 0.4)
    && existing.every(s => Math.hypot(s.x - p.x, s.z - p.z) >= SNOWMAN_SPACING);
  if (clear(start)) return start;
  // Search outward so a small overlap only moves the base a short way.
  const limit = Math.hypot(field.maxX - field.minX, field.maxZ - field.minZ);
  for (let step = 0.1; step <= limit; step += 0.1) {
    for (let i = 0; i < 32; i++) {
      const angle = i * Math.PI / 16;
      const candidate = clampField({ x: start.x + step * Math.cos(angle), z: start.z + step * Math.sin(angle) }, field, r);
      if (clear(candidate)) return candidate;
    }
  }
  return null;
}

interface RollState {
  phase: "rolling" | "stacking" | "decorating";
  balls: number[];
  rolling: number | null;
  distance: number;
}

let active: RollState | null = null;
export function activeSnowman(): RollState | null {
  return active && { ...active, balls: active.balls.slice() };
}

export function rollingSnowball() {
  return active?.phase === "rolling";
}

function rollHud() {
  const button = (id: string, en: string, ja: string) => h("button", {
    type: "button", "data-test": "snowman-" + id,
    style: {
      minWidth: "86px", minHeight: "56px", padding: "6px 12px", borderRadius: "16px",
      border: "2px solid #c4deef", background: "#fff", color: "#234564", font: "inherit"
    }
  }, en, h("small", { lang: "ja", style: { display: "block" } }, ja));
  const done = button("done", "Done", "できた");
  const stack = button("stack", "Stack!", "かさねよう！");
  const add = button("add-head", "Add a head", "あたまを のせる");
  const finish = button("finish", "Finish", "おわり");
  const cancel = button("cancel", "Cancel", "やめる");
  const hint = h("div", { "aria-live": "polite" });
  const meter = h("meter", { min: 0, max: 1, "aria-label": "Size / おおきさ", style: { width: "100%" } });
  const hud = h("div", {
    "data-test": "snowman-hud",
    style: {
      position: "absolute", bottom: "14px", left: "50%", transform: "translateX(-50%)",
      width: "max-content", maxWidth: "96%", display: "flex", flexWrap: "wrap", alignItems: "center",
      justifyContent: "center", gap: "8px", padding: "10px", borderRadius: "22px", zIndex: "22",
      font: "bold 17px/1.25 system-ui", color: "#234564", background: "#eff9fff5",
      boxShadow: "0 4px 18px #12385a33", pointerEvents: "none"
    }
  }, h("div", { style: { textAlign: "center" } }, hint, meter), done, stack, add, finish, cancel);
  for (const b of [done, stack, add, finish, cancel]) b.style.pointerEvents = "auto";
  let last = "";
  function say(en: string, ja: string) {
    if (en === last) return;
    last = en;
    hint.replaceChildren(en, h("small", { lang: "ja", style: { display: "block" } }, ja));
  }
  return { hud, meter, say, done, stack, add, finish, cancel };
}

class RollTrack {
  readonly mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial({ color: 0xb7d2e6 }), 200);
  private cursor = 0;
  private matrix = new THREE.Object3D();
  private start = new THREE.Vector3();

  constructor() {
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
  }

  reset(at: THREE.Vector3) { this.start.copy(at); }

  step(at: THREE.Vector3, radius: number) {
    const dx = at.x - this.start.x, dz = at.z - this.start.z;
    const length = Math.hypot(dx, dz);
    if (length < 0.11) return;
    const strip = this.matrix;
    strip.position.set(at.x - dx / 2, 0.012, at.z - dz / 2);
    strip.rotation.y = Math.atan2(dx, dz);
    strip.scale.set(radius * 1.35, 0.008, length + 0.035);
    strip.updateMatrix();
    this.mesh.setMatrixAt(this.cursor, strip.matrix);
    this.mesh.count = Math.min(200, this.mesh.count + 1);
    this.cursor = (this.cursor + 1) % 200;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.start.copy(at);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}

export async function rollSnowman(host: WinterTownHost): Promise<SnowmanDesign | null> {
  if (active || host.existing().length >= MAX_SNOWMEN) return null;
  const { player, ui } = host.g;
  const state: RollState = { phase: "rolling", balls: [], rolling: null, distance: 0 };
  active = state;
  const { hud, done, stack, add, finish, cancel, meter, say } = rollHud();
  const group = new THREE.Group();
  const track = new RollTrack();
  group.add(track.mesh);
  host.root.add(group);
  ui.append(hud);
  const previous = player.position.clone();
  const axis = new THREE.Vector3();
  const obstacles = new Set<Oval>();
  let nav = host.nav();
  const removeObstacles = () => {
    for (const box of obstacles) {
      const index = nav.ovals.indexOf(box);
      if (index >= 0) nav.ovals.splice(index, 1);
    }
  };
  function syncNav() {
    const current = host.nav();
    if (nav === current) return;
    removeObstacles();
    nav = current;
    nav.ovals.push(...obstacles);
  }

  let base: XZ;
  let moving: THREE.Mesh;
  let box: Oval;
  let elapsed = 0;
  let liftStart: THREE.Vector3;
  let height = 0;
  let choosing = false;
  let unsubscribe: (() => void) | undefined;
  let heading = player.heading;
  const front = (r: number, angle = heading) => {
    const reach = r + 0.43;
    return {
      x: player.position.x + Math.sin(angle) * reach,
      z: player.position.z + Math.cos(angle) * reach
    };
  };
  // At an edge, keep the ball beside the child if clamping would put it underfoot.
  function rollingPoint(r: number) {
    const playerAt = player.position;
    const point = clampField(front(r), host.field, r);
    const clear = (p: XZ) => Math.hypot(p.x - playerAt.x, p.z - playerAt.z) >= r + player.radius;
    if (clear(point)) return point;
    for (let i = 1; i <= 12; i++) {
      for (const sign of [-1, 1]) {
        const side = clampField(front(r, heading + sign * i * Math.PI / 12), host.field, r);
        if (clear(side)) return side;
      }
    }
    return point;
  }
  function startBall() {
    host.holdCamera(null);
    state.phase = "rolling";
    state.distance = 0;
    state.rolling = BALL_RADIUS.min;
    choosing = false;
    done.hidden = state.balls.length > 0;
    done.disabled = true;
    done.style.opacity = "0.55";
    stack.hidden = !done.hidden;
    add.hidden = finish.hidden = true;
    meter.hidden = false;
    meter.max = snowballRadius(Infinity, state.balls.at(-1));
    meter.value = state.rolling;
    say("Roll the snowball!", "ゆきだまを ころがそう！");
    moving = ball(state.rolling);
    // Start the next roll facing away from the parked base.
    heading = state.balls.length ? Math.atan2(player.position.x - base.x, player.position.z - base.z) : player.heading;
    if (state.balls.length) player.faceHeading(heading);
    const point = rollingPoint(state.rolling);
    moving.position.set(point.x, state.rolling * squash, point.z);
    group.add(moving);
    track.reset(moving.position);
    previous.copy(player.position);
    box = { ...point, rx: state.rolling, rz: state.rolling };
    obstacles.add(box);
    nav.ovals.push(box);
  }

  function roll() {
    const r = state.rolling!;
    const walked = Math.hypot(player.position.x - previous.x, player.position.z - previous.z);
    previous.copy(player.position);
    if (walked) heading = player.heading;
    const target = front(r);
    const point = rollingPoint(r);
    const edge = point.x !== target.x || point.z !== target.z;
    if (edge) say("Stay in the snow!", "ゆきの うえで ころがそう！");
    else say("Roll the snowball!", "ゆきだまを ころがそう！");
    const dx = point.x - moving.position.x, dz = point.z - moving.position.z;
    const travel = Math.hypot(dx, dz);
    if (!travel) return;
    const distance = Math.min(walked, travel);
    state.distance += distance;
    const next = snowballRadius(state.distance, state.balls.at(-1));
    state.rolling = next;
    moving.rotateOnWorldAxis(axis.set(dz, 0, -dx).normalize(), distance / r);
    moving.scale.set(next, next * squash, next);
    const at = rollingPoint(next);
    moving.position.set(at.x, next * squash, at.z);
    Object.assign(box, at, { rx: next, rz: next });
    if (distance) track.step(moving.position, next);
    else track.reset(moving.position);
    meter.value = next;
    done.disabled = next < 0.4;
    done.style.opacity = done.disabled ? "0.55" : "1";
  }

  function stopPlayer() {
    player.drive.set(0, 0);
    player.stop();
  }

  function settle() {
    if (state.phase !== "rolling" || state.rolling === null) return;
    const r = state.rolling;
    if (!state.balls.length) {
      if (r < 0.4) return;
      const placement = snowmanPlacement(moving.position, host.field, host.existing(), r, player.position);
      if (!placement) return;
      stopPlayer();
      base = placement;
      moving.position.set(base.x, r * squash, base.z);
      Object.assign(box, base);
      state.balls.push(r);
      height = 2 * r * squash;
      startBall();
      return;
    }
    stopPlayer();
    state.phase = "stacking";
    state.rolling = null;
    state.balls.push(r);
    elapsed = 0;
    liftStart = moving.position.clone();
    meter.hidden = stack.hidden = true;
    say("Stack!", "かさねよう！");
    const size = height + 2 * r * squash;
    host.holdCamera({
      pos: new THREE.Vector3(base.x, size * 0.8 + 1.2, base.z + 3.4 + size),
      look: new THREE.Vector3(base.x, size * 0.5, base.z)
    });
  }

  function frame(dt: number) {
    syncNav();
    if (state.phase === "rolling") {
      roll();
      return;
    }
    stopPlayer();
    if (state.phase !== "stacking" || choosing) return;
    elapsed += dt;
    const t = Math.min(1, elapsed / 0.8);
    const ease = t * t * (3 - 2 * t);
    const r = state.balls.at(-1)!;
    moving.position.set(
      THREE.MathUtils.lerp(liftStart.x, base.x, ease),
      THREE.MathUtils.lerp(liftStart.y, height + r * squash, ease) + Math.sin(Math.PI * t) * 0.65,
      THREE.MathUtils.lerp(liftStart.z, base.z, ease)
    );
    box.x = moving.position.x;
    box.z = moving.position.z;
    if (t < 1) return;
    height += 2 * r * squash;
    choosing = true;
    if (state.balls.length === 3) finish.click();
    else {
      say("One more?", "もう ひとつ？");
      add.hidden = finish.hidden = false;
    }
  }

  try {
    return await new Promise<SnowmanDesign | null>((resolve, reject) => {
      cancel.onclick = () => resolve(null);
      done.onclick = stack.onclick = settle;
      add.onclick = () => { if (choosing) startBall(); };
      finish.onclick = () => {
        if (!choosing) return;
        state.phase = "decorating";
        choosing = false;
        hud.hidden = true;
        hud.style.display = "none";
        const draft: SnowmanDesign = {
          v: 1, ...base, heading: 0, balls: state.balls.slice(),
          eyes: "coal", nose: "carrot", mouth: "smile", hat: "none", hatColour: "#c0392b",
          arms: "sticks", scarf: "none"
        };
        decorateSnowman(ui, draft, host.scarf()).then(resolve, reject);
      };
      startBall();
      unsubscribe = host.onFrame(frame);
    });
  } finally {
    unsubscribe?.();
    removeObstacles();
    host.holdCamera(null);
    hud.remove();
    group.removeFromParent();
    group.clear();
    track.dispose();
    active = null;
  }
}
