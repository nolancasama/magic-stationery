/**
 * Chibi characters: six merged parts (body, head, two arms, two legs), posed
 * procedurally. No skinning, no animation files; six draw calls each.
 * Characters face +Z at heading 0. The root sits at the feet.
 */
import * as THREE from "three";
import { blobShadow, vividMat } from "./materials.ts";
import { Parts, shade, type Col } from "./parts.ts";
import { seatedOffset } from "./seatedOffset.ts";

export type HairStyle = "short" | "bob" | "pigtails" | "bun" | "spiky";
export type Extra = "apron" | "glasses" | "cap" | "yellowHat" | "bows" | "hoodie" | "pencilHat" | "starBadge" | "animalEars" | "sportsHeadband" | "toyCrown" | "artistBeret";

export interface Look {
  skin: Col;
  hair: Col;
  hairStyle: HairStyle;
  shirt: Col;
  legs: Col;
  skirt?: boolean;
  shorts?: boolean;
  shoes: Col;
  extras?: Extra[];
  extraColor?: Col;
  /** Apron colour when it differs from `extraColor` (the shop apron reward is market green). */
  apronColor?: Col;
  scale?: number;
}

export type Pose = "idle" | "walk" | "talk" | "cheer" | "wave" | "point" | "give" | "sad" | "think" | "scratch" | "surprised" | "nod" | "shake" | "jump" | "laugh" | "sit" | "bow"
  /** 2026-12-16 summer: paddling in the water (base pose while swimming) and one bite, hand to mouth. */
  | "swim" | "eat";

const REACH_DOWN = new THREE.Vector3(0, -1, 0);
const ARM_LENGTH = 0.29;

export type Collide = (x: number, z: number, radius: number) => boolean;

/** Key steering: an axis slide needs at least this share of the step, else the corner is rounded. */
const DRIVE_SLIDE_MIN = 0.25;
/** Route walking: an axis slide needs at least this share of the step, else the walk ends there. */
const ROUTE_SLIDE_MIN = 0.05;
/**
 * Turns (radians) tried when a key-steered step is blocked both straight and along each axis:
 * up to ~70° either way, smallest first. A step turned less than 90° never slides along a flat
 * wall pushed head-on, nor round a person walked straight at; it rounds convex corners.
 */
const CORNER_TURNS = [0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2, -1.2];

const liveCharacters: Character[] = [];
let nextCharacterId = 0;
let nextWalkOrder = 0;
const PERSONAL_GAP = 0.15;
const MAX_PERSONAL_SPACE = 0.83;
const STOP_DISTANCE = 0.05;
const STOP_TURNS = [0, 0.25, -0.25, 0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2, Math.PI];
const DETOUR_PROGRESS = 0.025;
const DETOUR_TIMEOUT = 0.9;

const HEAD_R = 0.27;
const FRAME = "#5b3a29";

interface BodyBand {
  bottom: number;
  top: number;
  bottomWidth: number;
  topWidth: number;
}

const SHIRT = { bottom: 0.34, top: 0.72, bottomWidth: 0.2, topWidth: 0.17 };
const SHOULDER = { bottom: 0.71, top: 0.71 + SHIRT.topWidth * 0.45, bottomWidth: SHIRT.topWidth, topWidth: SHIRT.topWidth };
const SKIRT = { bottom: 0.28, top: 0.48, bottomWidth: 0.28, topWidth: 0.2 };
const WAIST = { bottom: 0.33, top: 0.41, bottomWidth: 0.2, topWidth: 0.2 };
const HOOD = { radius: 0.16, tube: 0.05, y: 0.72, z: -0.03, tilt: Math.PI / 2 - 0.25 };
const HOOD_BAND = { bottom: -HOOD.tube, top: HOOD.tube, bottomWidth: HOOD.radius + HOOD.tube, topWidth: HOOD.radius + HOOD.tube };
const HOOD_COS = Math.cos(HOOD.tilt - Math.PI / 2);
const HOOD_SIN = Math.sin(HOOD.tilt - Math.PI / 2);
const SLEEVE_RADIUS = 0.055;
const SLEEVE_LENGTH = 0.17;
const SLEEVE_CENTER = 0.13;
const HAND_RADIUS = 0.062;
const HAND_CENTER = 0.29;
const ARM_GAP = 0.003;
const SHOE_HEIGHT = 0.08;
const SHOE_DEPTH = 0.19;
const SHOE_RADIUS = 0.035;
const SHOE_Y = -0.31;
const SHOE_Z = 0.03;

function shoeBottom(leg: THREE.Group): number {
  const pitch = leg.rotation.x;
  const cos = Math.cos(pitch), sin = Math.sin(pitch);
  const radius = SHOE_RADIUS * 0.999;
  return leg.position.y + SHOE_Y * cos + SHOE_Z * sin
    - (SHOE_HEIGHT / 2 - radius) * Math.abs(cos)
    - (SHOE_DEPTH / 2 - radius) * Math.abs(sin) - radius;
}

// Shared scratch space. Pose clearance checks are synchronous and allocate nothing per frame.
const propBox = new THREE.Box3();
const poseMatrix = new THREE.Matrix4();
const poseRotation = new THREE.Euler();
const propOffset = new THREE.Vector3();
const apronBounds = new THREE.Box3(new THREE.Vector3(-0.135, 0.3, 0.175), new THREE.Vector3(0.135, 0.66, 0.2225));
const hoodBounds = new THREE.Box3().setFromCenterAndSize(
  new THREE.Vector3(0, HOOD.y, HOOD.z),
  new THREE.Vector3(2 * HOOD_BAND.topWidth, 2 * (HOOD.radius * Math.abs(HOOD_SIN) + HOOD.tube), 2 * HOOD_BAND.topWidth)
);

/** Test an arm capsule axis against a tapered body band expanded by the capsule radius. */
function armHitsBand(band: BodyBand, scaleY: number, x: number, y: number, z: number,
  dx: number, dy: number, dz: number, from: number, to: number, radius: number): boolean {
  const low = band.bottom * scaleY - radius;
  const high = band.top * scaleY + radius;
  if (Math.abs(dy) < 1e-6) {
    if (y < low || y > high) return false;
  } else {
    const a = (low - y) / dy, b = (high - y) / dy;
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
    if (from > to) return false;
  }
  // Squared radial distance minus squared width is quadratic along the arm axis.
  const slope = (band.topWidth - band.bottomWidth) / ((band.top - band.bottom) * scaleY);
  const width = band.bottomWidth + slope * (y - band.bottom * scaleY) + radius * Math.sqrt(1 + slope * slope);
  const dw = slope * dy;
  const a = dx * dx + dz * dz - dw * dw;
  const b = x * dx + z * dz - width * dw;
  const c = x * x + z * z - width * width;
  if ((a * from + 2 * b) * from + c < 0 || (a * to + 2 * b) * to + c < 0) return true;
  if (a <= 0) return false;
  const closest = -b / a;
  return closest > from && closest < to && (a * closest + 2 * b) * closest + c < 0;
}

function propHitsBand(box: THREE.Box3, band: BodyBand, scaleY: number): boolean {
  const bottom = band.bottom * scaleY, top = band.top * scaleY;
  const low = Math.max(bottom, box.min.y), high = Math.min(top, box.max.y);
  if (low > high) return false;
  const y = band.bottomWidth > band.topWidth ? low : high;
  const width = THREE.MathUtils.lerp(band.bottomWidth, band.topWidth, (y - bottom) / (top - bottom));
  const x = Math.max(0, box.min.x, -box.max.x), z = Math.max(0, box.min.z, -box.max.z);
  return x * x + z * z < width * width;
}

function propHitsScaledBox(box: THREE.Box3, body: THREE.Box3, scaleY: number): boolean {
  return box.min.x <= body.max.x && box.max.x >= body.min.x && box.min.z <= body.max.z && box.max.z >= body.min.z
    && box.min.y <= body.max.y * scaleY && box.max.y >= body.min.y * scaleY;
}

/** A box from a to b (a temple arm of the glasses). */
function rod(p: Parts, a: [number, number, number], b: [number, number, number], t: number, col: Col) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = d.length();
  const yaw = Math.atan2(d.x, d.z);
  const pitch = -Math.asin(d.y / len);
  p.box(t, t, len, col, { p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], r: [pitch, yaw, 0] });
}

/**
 * Glasses fitted to a head of radius r: rims stand clear of the eyes (which
 * bulge to ~0.96 r), each rim turned to follow the face's curve, a bridge on the
 * nose line, and temple arms that bow outside the cheek to the ears.
 */
function addGlasses(p: Parts, r: number) {
  const ex = r * 0.34;
  const rim = r * 0.215;
  const z = r * 1.005;
  for (const sx of [-1, 1]) {
    p.torus(rim, 0.0095, FRAME, { p: [sx * ex, -0.005, z], r: [0, sx * 0.32, 0] }, Math.PI * 2, 5, 16);
    const outer: [number, number, number] = [sx * (ex + rim * Math.cos(0.32)), 0.01, z - rim * Math.sin(0.32)];
    const bend: [number, number, number] = [sx * r * 0.87, 0.012, r * 0.63];
    const ear: [number, number, number] = [sx * r * 1.05, 0.0, r * 0.12];
    rod(p, outer, bend, 0.011, FRAME);
    rod(p, bend, ear, 0.011, FRAME);
  }
  p.box(ex * 2 - rim * 2 + 0.01, 0.011, 0.011, FRAME, { p: [0, 0.012, z + 0.012] });
}

function buildHead(look: Look): THREE.BufferGeometry {
  const p = new Parts();
  const hy = 0.27;
  p.sphere(HEAD_R, look.skin, { p: [0, 0, 0] }, 18, 14);
  // Ears.
  p.sphere(0.05, look.skin, { p: [-0.265, -0.02, 0], s: [0.6, 1, 0.8] });
  p.sphere(0.05, look.skin, { p: [0.265, -0.02, 0], s: [0.6, 1, 0.8] });
  // Eyes with highlights, blush, smile.
  for (const sx of [-1, 1]) {
    p.sphere(0.042, "#2a2233", { p: [sx * 0.092, -0.005, 0.238], s: [0.9, 1.25, 0.5] }, 10, 8);
    p.sphere(0.014, "#ffffff", { p: [sx * 0.092 + 0.012, 0.018, 0.26] }, 6, 4);
    p.sphere(0.042, "#ff9aa8", { p: [sx * 0.155, -0.075, 0.205], s: [1, 0.55, 0.35] }, 8, 6);
  }
  p.torus(0.034, 0.009, "#7a3340", { p: [0, -0.085, 0.255], r: [0.25, 0, Math.PI] }, Math.PI, 5, 10);
  // Hair. Under a hat, only what shows below the brim is built: a short fringe
  // tucked under the front rim and no spikes (they would pierce the crown).
  const hair = look.hair;
  const style = look.hairStyle;
  const extras = look.extras ?? [];
  const pencilHat = extras.includes("pencilHat");
  const hatted = extras.includes("cap") || extras.includes("yellowHat") || pencilHat || extras.includes("artistBeret");
  const scalp = new THREE.SphereGeometry(0.288, 18, 8, 0, Math.PI * 2, 0, style === "bob" ? Math.PI * 0.62 : Math.PI * 0.55);
  scalp.rotateX(-0.55);
  scalp.translate(0, 0.005, -0.01);
  if (pencilHat) {
    // The pencil crown replaces the upper hair; keep the side/back hair below its brim.
    const positions = scalp.getAttribute("position");
    for (let i = 0; i < positions.count; i++) positions.setY(i, Math.min(0.15, positions.getY(i)));
    scalp.computeVertexNormals();
  }
  p.add(scalp, hair);
  if (hatted) p.sphere(0.15, hair, { p: [0, 0.075, 0.19], s: [1.3, 0.32, 0.55] });
  else p.sphere(0.17, hair, { p: [0, 0.165, 0.14], s: [1.45, 0.42, 0.7] });
  if (style === "bob") {
    p.sphere(0.14, hair, { p: [-0.2, -0.06, -0.03], s: [0.75, 1.25, 1] });
    p.sphere(0.14, hair, { p: [0.2, -0.06, -0.03], s: [0.75, 1.25, 1] });
  } else if (style === "pigtails") {
    p.sphere(0.1, hair, { p: [-0.31, -0.06, -0.06], s: [0.85, 1.2, 0.85] });
    p.sphere(0.1, hair, { p: [0.31, -0.06, -0.06], s: [0.85, 1.2, 0.85] });
  } else if (style === "bun" && !pencilHat) {
    p.sphere(0.115, hair, { p: [0, 0.27, -0.12] });
  } else if (style === "spiky" && !hatted) {
    for (let i = 0; i < 5; i++) {
      const a = -0.6 + i * 0.3;
      p.cone(0.06, 0.14, hair, { p: [Math.sin(a) * 0.2, 0.24, -0.05 + Math.cos(a) * 0.02], r: [-0.4, 0, -a * 0.8] }, 6);
    }
  } else if (style === "spiky") {
    // Spikes poking out sideways under the cap.
    for (const sx of [-1, 1]) p.cone(0.045, 0.1, hair, { p: [sx * 0.25, 0.06, 0.05], r: [0, 0, -sx * 1.9] }, 6);
  }
  const ec = look.extraColor ?? "#ff7043";
  if (extras.includes("glasses")) addGlasses(p, HEAD_R);
  if (extras.includes("cap")) {
    p.dome(0.3, ec, { p: [0, 0.03, 0], r: [-0.25, 0, 0] }, Math.PI * 0.45, 16, 6);
    p.cyl(0.2, 0.2, 0.02, shade(ec, 0.85), { p: [0, 0.12, 0.26], r: [0.25, 0, 0], s: [1, 1, 0.75] }, 14);
  }
  if (extras.includes("yellowHat")) {
    p.dome(0.3, "#ffd23f", { p: [0, 0.04, 0], r: [-0.12, 0, 0] }, Math.PI * 0.42, 16, 6);
    // The brim sits at the crown's rim (no gap showing the hair through it).
    p.cyl(0.4, 0.4, 0.024, "#ffc61a", { p: [0, 0.114, 0], r: [-0.12, 0, 0] }, 18);
  }
  if (extras.includes("pencilHat")) {
    // An upright pencil: a brim ring round the crown, the yellow hexagonal body, the wood point, the lead.
    p.cyl(0.32, 0.32, 0.035, "#e0a92a", { p: [0, 0.17, 0] }, 6);
    p.cyl(0.175, 0.24, 0.19, "#ffcf3a", { p: [0, 0.255, 0] }, 6);
    p.cone(0.175, 0.14, "#f1c98f", { p: [0, 0.425, 0] }, 6);
    p.cone(0.052, 0.047, "#4a4350", { p: [0, 0.474, 0] }, 6);
  }
  if (extras.includes("animalEars")) {
    p.torus(0.297, 0.019, "#313044", { p: [0, 0, 0.025] }, Math.PI, 5, 16);
    for (const side of [-1, 1]) {
      p.sphere(0.086, "#313044", { p: [side * 0.222, 0.249, 0.025], s: [1, 1, 0.6] }, 10, 8);
      p.sphere(0.046, "#e9b8c5", { p: [side * 0.226, 0.254, 0.068], s: [1, 1, 0.25] }, 8, 6);
    }
  }
  if (extras.includes("sportsHeadband")) {
    const red = "#e53c52";
    p.cyl(0.279, 0.296, 0.048, red, { p: [0, 0.137, 0] }, 18);
    p.sphere(0.043, red, { p: [0.137, 0.137, -0.258] }, 8, 6);
    p.box(0.042, 0.135, 0.014, red, { p: [0.16, 0.071, -0.295], r: [0.26, 0, 0.28] });
  }
  if (extras.includes("toyCrown")) {
    // A toy crown: a gold band with five points, each tipped with a coloured bead, and two gems in front.
    const gold = "#ffc928";
    p.cyl(0.235, 0.25, 0.09, gold, { p: [0, 0.2, -0.01], r: [-0.12, 0, 0] }, 20);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const x = Math.sin(a) * 0.235, z = Math.cos(a) * 0.235 - 0.01;
      const y = 0.29 - Math.cos(a) * 0.03;
      p.cone(0.055, 0.12, gold, { p: [x, y, z] }, 4);
      p.sphere(0.03, ["#e53935", "#1e88e5", "#43a047", "#8e24aa", "#fb8c00"][i], { p: [x, y + 0.07, z] }, 8, 6);
    }
    p.sphere(0.034, "#e53935", { p: [0, 0.2, 0.235], s: [1, 1, 0.5] }, 8, 6);
    for (const sx of [-1, 1]) p.sphere(0.024, "#1e88e5", { p: [sx * 0.11, 0.21, 0.21], s: [1, 1, 0.5] }, 8, 6);
  }
  if (extras.includes("artistBeret")) {
    // A soft beret tipped to one side, with the little stalk on top.
    const red = "#d0434b";
    p.sphere(0.31, red, { p: [0.03, 0.17, -0.02], r: [-0.1, 0, -0.22], s: [1, 0.36, 1] }, 18, 8);
    p.cyl(0.25, 0.26, 0.04, shade(red, 0.8), { p: [0, 0.13, 0], r: [-0.1, 0, -0.12] }, 18);
    p.cyl(0.014, 0.02, 0.06, shade(red, 0.75), { p: [0.1, 0.3, -0.02], r: [0, 0, -0.3] }, 6);
  }
  if (extras.includes("bows")) {
    for (const sx of [-1, 1]) {
      p.sphere(0.05, ec, { p: [sx * 0.31, 0.06, -0.06], s: [1.4, 0.8, 0.6] });
    }
  }
  const g = p.build();
  g.translate(0, hy, 0);
  return g;
}

/**
 * The printable front of the shirt (graphics shop T-shirts): a curved patch on the torso band, above a
 * hoodie pocket and below the collar. Its UVs span the patch; textures are made at PRINT_ASPECT
 * (arc width / height) so the child's art keeps its proportions.
 */
export const CHEST_PRINT = { bottom: 0.5, top: 0.69, arc: 1.7, lift: 0.004 };
const bandRadius = (y: number) => THREE.MathUtils.lerp(SHIRT.bottomWidth, SHIRT.topWidth, (y - SHIRT.bottom) / (SHIRT.top - SHIRT.bottom));
export const PRINT_ASPECT = (CHEST_PRINT.arc * bandRadius((CHEST_PRINT.bottom + CHEST_PRINT.top) / 2)) / (CHEST_PRINT.top - CHEST_PRINT.bottom);

export function chestPrintGeometry(): THREE.BufferGeometry {
  const c = CHEST_PRINT;
  const g = new THREE.CylinderGeometry(bandRadius(c.top) + c.lift, bandRadius(c.bottom) + c.lift, c.top - c.bottom, 14, 1, true, -c.arc / 2, c.arc);
  g.translate(0, (c.top + c.bottom) / 2, 0);
  return g;
}

/** The chest print as a mesh in body space (a child of the body mesh, so it follows every pose). */
export function chestPrintMesh(map: THREE.Texture): THREE.Mesh {
  const m = new THREE.Mesh(chestPrintGeometry(), new THREE.MeshLambertMaterial({ map, transparent: true, alphaTest: 0.05, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.name = "chestPrint";
  return m;
}

function buildBody(look: Look): THREE.BufferGeometry {
  const p = new Parts();
  const addBand = (band: BodyBand, color: Col, segments: number) => {
    p.cyl(band.topWidth, band.bottomWidth, band.top - band.bottom, color, { p: [0, (band.top + band.bottom) / 2, 0] }, segments);
  };
  addBand(SHIRT, look.shirt, 14);
  p.sphere(SHOULDER.topWidth, look.shirt, { p: [0, SHOULDER.bottom, 0], s: [1, 0.45, 1] }, 14, 6);
  const extras = look.extras ?? [];
  if (extras.includes("hoodie")) {
    p.torus(HOOD.radius, HOOD.tube, shade(look.shirt, 0.85), { p: [0, HOOD.y, HOOD.z], r: [HOOD.tilt, 0, 0] }, Math.PI * 2, 6, 14);
    p.box(0.16, 0.08, 0.02, shade(look.shirt, 0.8), { p: [0, 0.45, 0.198] });
  }
  if (extras.includes("apron")) {
    const ec = look.apronColor ?? look.extraColor ?? "#f28fb0";
    p.box(0.27, 0.36, 0.03, ec, { p: [0, 0.48, 0.19] });
    p.box(0.12, 0.08, 0.035, shade(ec, 0.85), { p: [0, 0.42, 0.205] });
  }
  if (extras.includes("starBadge")) {
    // A gold five-pointed star pinned on the chest (over an apron too).
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.027 : 0.064;
      const a = Math.PI / 2 + (i * Math.PI) / 5;
      if (i) star.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      else star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    star.closePath();
    p.extrude(star, 0.016, "#ffc928", { p: [0.095, 0.57, extras.includes("apron") ? 0.207 : 0.198] }, 0.004);
  }
  addBand(look.skirt ? SKIRT : WAIST, look.legs, look.skirt ? 16 : 14);
  return p.build();
}

function buildArm(look: Look): THREE.BufferGeometry {
  const p = new Parts();
  p.capsule(SLEEVE_RADIUS, SLEEVE_LENGTH, look.shirt, { p: [0, -SLEEVE_CENTER, 0] });
  p.sphere(HAND_RADIUS, look.skin, { p: [0, -HAND_CENTER, 0] }, 10, 8);
  return p.build();
}

function buildLeg(look: Look): THREE.BufferGeometry {
  const p = new Parts();
  const legCol = look.skirt || look.shorts ? look.skin : look.legs;
  if (look.shorts) p.cyl(0.08, 0.08, 0.1, look.legs, { p: [0, -0.04, 0] }, 10);
  p.capsule(0.066, 0.17, legCol, { p: [0, -0.15, 0] });
  if (look.skirt || look.shorts) p.cyl(0.07, 0.07, 0.07, "#ffffff", { p: [0, -0.27, 0] }, 10);
  p.rbox(0.13, SHOE_HEIGHT, SHOE_DEPTH, SHOE_RADIUS, look.shoes, { p: [0, SHOE_Y, SHOE_Z] });
  return p.build();
}

export class Character {
  readonly root = new THREE.Group();
  readonly model = new THREE.Group();
  readonly body: THREE.Mesh;
  readonly head: THREE.Mesh;
  readonly armL: THREE.Group;
  readonly armR: THREE.Group;
  readonly legL: THREE.Group;
  readonly legR: THREE.Group;
  /** Attach held items here (palm of the right hand). */
  readonly hand = new THREE.Group();
  readonly back = new THREE.Group();
  heading = 0;
  private headingGoal = 0;
  pose: Pose = "idle";
  /** Crossing a doorway: a compact walk with the arms close to the body and no gestures. */
  tuckArms = false;
  private poseUntil = 0;
  private pitchProgress: number | null = null;
  private registerPress: number | null = null;
  private registerReach = 1;
  private basePose: Pose = "idle";
  private time = Math.random() * 10;
  private walkPhase = 0;
  private readonly characterId = nextCharacterId++;
  private walkOrder = 0;
  private routeBest = Infinity;
  private detourStall = 0;
  private target: THREE.Vector3 | null = null;
  private readonly steering = new THREE.Vector2();
  private readonly stopPoint = new THREE.Vector2();
  private arrive: (() => void) | null = null;
  speed = 1.7;
  moving = false;
  /** A conversation partner stays where clicked while others walk around them. */
  holdPosition = false;
  /** Sitting (at a desk, on a bench): scenes never move them aside. */
  get seated(): boolean {
    return this.basePose === "sit" || this.pose === "sit";
  }
  collide: Collide | null = null;
  /** Area-owned moving obstacles, retained during scripted furniture approaches. */
  obstacleCollide: Collide | null = null;
  rerouteOnBlock: (() => boolean) | null = null;
  readonly radius: number;
  onStep: (() => void) | null = null;
  private lastStep = 0;
  private hop = 0;
  /**
   * A world point to look at (a face). The head turns first; the body follows
   * only when the point is further round than `bodyTurn` radians, so small moves
   * of the other person never make the character spin.
   */
  lookTarget: THREE.Vector3 | null = null;
  bodyTurn = 1.0;
  private lookYaw = 0;
  private lookPitch = 0;
  /** Keyboard steering: desired direction (x, z), length 0..1. */
  readonly drive = new THREE.Vector2();
  private vel = new THREE.Vector2();
  /** Extra collision while steered by keys (other people). */
  driveCollide: Collide | null = null;

  private readonly bodyBands: readonly BodyBand[];
  private readonly hasHood: boolean;
  private hasApron: boolean;
  private readonly heldBounds = new THREE.Box3();
  private readonly carriedBounds = new THREE.Box3();
  private readonly leftLegBounds = new THREE.Box3();
  private readonly rightLegBounds = new THREE.Box3();

  constructor(readonly look: Look) {
    const s = look.scale ?? 1;
    this.radius = 0.26 * s;
    this.bodyBands = [SHIRT, SHOULDER, look.skirt ? SKIRT : WAIST];
    this.hasHood = !!look.extras?.includes("hoodie");
    this.hasApron = !!look.extras?.includes("apron");
    this.body = new THREE.Mesh(buildBody(look), vividMat);
    this.head = new THREE.Mesh(buildHead(look), vividMat);
    this.head.position.y = 0.74;
    const arm = buildArm(look);
    const leg = buildLeg(look);
    leg.computeBoundingBox();
    this.armL = new THREE.Group();
    this.armR = new THREE.Group();
    this.armL.add(new THREE.Mesh(arm, vividMat));
    this.armR.add(new THREE.Mesh(arm, vividMat));
    // The hood extends the shoulder line beyond the shirt.
    const shoulderX = 0.215 + (this.hasHood ? HOOD_BAND.topWidth - SHIRT.topWidth : 0);
    this.armL.position.set(-shoulderX, 0.69, 0);
    this.armR.position.set(shoulderX, 0.69, 0);
    this.hand.position.set(0, -0.3, 0.02);
    this.armR.add(this.hand);
    this.legL = new THREE.Group();
    this.legR = new THREE.Group();
    this.legL.add(new THREE.Mesh(leg, vividMat));
    this.legR.add(new THREE.Mesh(leg, vividMat));
    this.legL.position.set(-0.09, 0.355, 0);
    this.legR.position.set(0.09, 0.355, 0);
    this.back.position.set(0, 0.55, -0.2);
    this.model.add(this.body, this.head, this.armL, this.armR, this.legL, this.legR, this.back);
    this.model.scale.setScalar(s);
    this.root.add(this.model);
    this.root.add(blobShadow(0.3 * s));
    this.root.addEventListener("added", () => liveCharacters.push(this));
    this.root.addEventListener("removed", () => liveCharacters.splice(liveCharacters.indexOf(this), 1));
    this.applyPose(1 / 12);
  }

  get position(): THREE.Vector3 {
    return this.root.position;
  }

  /**
   * Bench sitting (2026-12-06): the seat top this character's waist rests on, or null (desk
   * sitting and standing). The lift towards it is eased, so sitting down and getting up move.
   */
  private benchSeatY: number | null = null;
  private groundSeat = false;
  private benchLift = 0;
  get benchSeat(): number | null {
    return this.benchSeatY;
  }

  /** Sit at an anchor; ground mode rests the lowest seated contact on `seatY`. */
  sitAt(x: number, z: number, faceX: number, faceZ: number, seatY: number, mode: "bench" | "ground" = "bench") {
    this.stop();
    this.place(x, z, Math.atan2(faceX - x, faceZ - z));
    this.benchSeatY = seatY;
    this.groundSeat = mode === "ground";
    this.setBase("sit");
  }

  /** Get up from a bench where you are (the eased lift lowers the body back onto the feet). */
  standUp() {
    if (this.benchSeatY === null && this.basePose !== "sit") return;
    this.benchSeatY = null;
    this.setBase("idle");
  }

  /** The hips' height above the ground (world units): for tests and seat checks. */
  get hipHeight(): number {
    return this.root.position.y + this.model.position.y + this.legL.position.y * this.model.scale.y;
  }

  /** The bottom of the waist band (world units), which rests on a bench seat. */
  get seatContactY(): number {
    return this.root.position.y + this.model.position.y + WAIST.bottom * this.model.scale.y;
  }

  place(x: number, z: number, heading = 0) {
    this.root.position.set(x, 0, z);
    this.heading = this.headingGoal = heading;
    this.root.rotation.y = heading;
    if (this.basePose === "sit") this.basePose = "idle";
    this.benchSeatY = null;
    this.pose = this.basePose;
    this.poseUntil = 0;
    this.hop = 0;
    this.applyPose(1 / 12);
  }

  faceTo(x: number, z: number) {
    const dx = x - this.root.position.x;
    const dz = z - this.root.position.z;
    if (dx * dx + dz * dz < 1e-4) return;
    this.headingGoal = Math.atan2(dx, dz);
  }

  faceHeading(h: number) {
    this.headingGoal = h;
  }

  /** Play a pose for `seconds` (0 = until changed), then return to the base pose. */
  emote(pose: Pose, seconds = 1.2) {
    this.pose = pose;
    this.poseUntil = seconds > 0 ? this.time + seconds : Infinity;
  }

  /** One controlled throwing motion; exact arm transforms also define the release point. */
  setPitch(progress: number | null) {
    this.pitchProgress = progress;
    this.applyPose(1 / 12);
    this.root.updateMatrixWorld(true);
  }

  /** Cashier's raised right hand: 0 hovers over the keypad, 1 touches a key. */
  setRegisterPress(press: number | null, reach = 1) {
    this.registerPress = press;
    this.registerReach = reach;
    this.applyPose(1 / 12);
    this.root.updateMatrixWorld(true);
  }

  setBase(pose: Pose) {
    // Any other base pose leaves the bench (a later desk "sit" is not a bench sit).
    if (pose !== "sit") this.benchSeatY = null;
    this.basePose = pose;
    if (this.poseUntil <= this.time) this.pose = pose;
  }

  private worn: { extras: readonly Extra[]; apronColor?: Col } = { extras: [] };
  private shirtColor: Col | null = null;
  private print: THREE.Mesh | null = null;

  /** Merge outfit details into the existing body and head draw calls. */
  setAccessories(extras: readonly Extra[], apronColor?: Col) {
    this.worn = { extras: [...extras], apronColor };
    this.rebuildOutfit();
  }

  /**
   * A printed T-shirt (graphics shop, 2026-12-02): the shirt takes `color` (null = the usual shirt) and
   * `print` (a texture at PRINT_ASPECT, or null) sits on the chest and follows every pose. An apron
   * covers the chest, so it hides the print. The caller owns the texture.
   */
  setShirt(color: Col | null, print: THREE.Texture | null) {
    this.shirtColor = color;
    if (this.print) {
      this.print.removeFromParent();
      this.print.geometry.dispose();
      (this.print.material as THREE.Material).dispose();
      this.print = null;
    }
    if (print) {
      this.print = chestPrintMesh(print);
      this.body.add(this.print);
    }
    this.rebuildOutfit();
  }

  get shirtPrinted(): boolean {
    return !!this.print?.visible;
  }

  private rebuildOutfit() {
    const look: Look = {
      ...this.look,
      shirt: this.shirtColor ?? this.look.shirt,
      apronColor: this.worn.apronColor ?? this.look.apronColor,
      extras: [...(this.look.extras ?? []), ...this.worn.extras]
    };
    this.hasApron = look.extras!.includes("apron");
    if (this.print) this.print.visible = !this.hasApron;
    this.head.geometry.dispose();
    this.body.geometry.dispose();
    this.head.geometry = buildHead(look);
    this.body.geometry = buildBody(look);
    const arm = buildArm(look);
    for (const g of [this.armL, this.armR]) {
      const mesh = g.children.find((c): c is THREE.Mesh => (c as THREE.Mesh).isMesh && c !== this.hand)!;
      if (g === this.armL) mesh.geometry.dispose();
      mesh.geometry = arm;
    }
  }

  /** Debug: why the last walk ended. */
  walkEnd = "";

  walkTo(x: number, z: number): Promise<void> {
    if (this.arrive) this.walkEnd = "replaced";
    this.arrive?.();
    this.target = new THREE.Vector3(x, 0, z);
    this.walkOrder = nextWalkOrder++;
    this.routeBest = Infinity;
    this.detourStall = 0;
    this.moving = true;
    return new Promise((resolve) => {
      this.arrive = () => {
        this.arrive = null;
        resolve();
      };
    });
  }

  stop() {
    this.routeToken++;
    this.target = null;
    this.moving = false;
    this.arrive?.();
  }

  private routeToken = 0;
  /** Set by the area: plans a path around furniture. */
  router: ((ax: number, az: number, bx: number, bz: number) => [number, number][]) | null = null;

  /** Walk along a planned route; a newer go() cancels an older one. */
  async go(x: number, z: number): Promise<boolean> {
    const token = ++this.routeToken;
    const retry = this.rerouteOnBlock?.() ?? false;
    for (let attempt = 0; attempt < (retry ? 3 : 1); attempt++) {
      const pts = this.router ? this.router(this.position.x, this.position.z, x, z) : [[x, z] as [number, number]];
      let blocked = false;
      for (const [px, pz] of pts) {
        if (token !== this.routeToken) return false;
        await this.walkTo(px, pz);
        if (retry && (this.walkEnd.startsWith("blocked:") || this.walkEnd === "stall")) { blocked = true; break; }
      }
      if (token !== this.routeToken) return false;
      if (!blocked) return true;
    }
    return false;
  }

  /**
   * Hold an object in the right hand: across the fist (perpendicular to the
   * forearm, so it never runs up inside the arm), gripped `grip` of the way
   * along its length. `length` is the object's height along its own +y, with
   * its origin at one end; `flip` points the origin end forward (a pen's tip).
   * `turn` spins a flat object about its own axis so its face shows.
   */
  hold(obj: THREE.Object3D, opts: { length: number; grip: number; flip?: boolean; turn?: number; scale?: number }) {
    const s = opts.scale ?? 1;
    obj.removeFromParent();
    const holder = new THREE.Group();
    holder.rotation.x = opts.flip ? -Math.PI / 2 : Math.PI / 2;
    holder.position.z = (opts.flip ? 1 : -1) * opts.grip * opts.length * s;
    obj.position.set(0, 0, 0);
    obj.rotation.set(0, opts.turn ?? 0, 0);
    obj.scale.setScalar(s);
    holder.add(obj);
    this.heldBounds.union(new THREE.Box3().setFromObject(holder, true).translate(this.hand.position));
    this.hand.add(holder);
    this.updateLegBounds();
    this.applyArmPose(this.armR, 1, this.armR.rotation.x, this.armR.rotation.z, this.heldBounds);
  }

  /** Remove everything held. */
  emptyHand() {
    while (this.hand.children.length) this.hand.remove(this.hand.children[0]);
    this.heldBounds.makeEmpty();
  }

  private get separates(): boolean {
    // The game installs the keyboard-only people collision hook on the player.
    return this.root.parent !== null && this.driveCollide === null;
  }

  private sharesSpace(other: Character): boolean {
    return other !== this && other.root.parent === this.root.parent;
  }

  private personalSpace(other: Character): number {
    const contact = this.radius + other.radius;
    return Math.max(contact, Math.min(MAX_PERSONAL_SPACE, contact + PERSONAL_GAP));
  }

  private occupying(x: number, z: number, waypoint?: THREE.Vector3): Character | null {
    let firstInLine: Character | null = null;
    for (let i = 0; i < liveCharacters.length; i++) {
      const other = liveCharacters[i];
      if (!this.sharesSpace(other)) continue;
      // When walkers share a waypoint, let the first request take it and give the
      // others a spot beside it. They still steer around each other's actual positions.
      if (waypoint && other.separates && other.target?.equals(waypoint)) {
        if (other.walkOrder < (firstInLine?.walkOrder ?? this.walkOrder)) firstInLine = other;
        continue;
      }
      const space = this.personalSpace(other);
      if ((x - other.position.x) ** 2 + (z - other.position.z) ** 2 < space * space) return other;
    }
    return firstInLine;
  }

  private resolveStopPoint(target: THREE.Vector3): boolean {
    this.stopPoint.set(target.x, target.z);
    if (!this.separates) return false;
    const other = this.occupying(target.x, target.z, target);
    if (!other) return false;
    const q = other.separates && other.target?.equals(target) ? target : other.position;
    const dx = target.x - q.x, dz = target.z - q.z;
    // At the centre of the occupied spot, prefer the side we approached from.
    const angle = dx * dx + dz * dz > 1e-8 ? Math.atan2(dz, dx) : Math.atan2(this.position.z - q.z, this.position.x - q.x);
    const radius = this.personalSpace(other) + 0.005;
    let best = Infinity;
    for (const turn of STOP_TURNS) {
      const x = q.x + Math.cos(angle + turn) * radius;
      const z = q.z + Math.sin(angle + turn) * radius;
      const distance = (x - target.x) ** 2 + (z - target.z) ** 2;
      if (distance + 1e-8 >= best || this.collide?.(x, z, this.radius) || this.occupying(x, z)) continue;
      this.stopPoint.set(x, z);
      best = distance;
      if (turn === 0) break;
    }
    return best < Infinity;
  }

  /** Blend toward a tangent when the heading runs into a nearby person's space. */
  private steerAroundPeople(distance: number, sidePreference = 1): boolean {
    const step = this.steering.length();
    if (!this.separates || step === 0) return false;
    const dx = this.steering.x / step, dz = this.steering.y / step;
    const p = this.position;
    let nearest = Infinity;
    let steerX = dx, steerZ = dz;
    for (let i = 0; i < liveCharacters.length; i++) {
      const other = liveCharacters[i];
      if (!this.sharesSpace(other)) continue;
      const x = other.position.x - p.x, z = other.position.z - p.z;
      const ahead = x * dx + z * dz;
      if (ahead <= 0 || ahead >= distance) continue;
      const space = this.personalSpace(other);
      const side = dx * z - dz * x;
      if (Math.abs(side) >= space) continue;
      const d = Math.hypot(x, z);
      if (d >= nearest || d >= space + 0.35) continue;
      const across = Math.min(1, (space + 0.015) / d) * (side > 0 ? -sidePreference : sidePreference);
      const along = d > space ? Math.sqrt(1 - across * across) : -0.12;
      const blend = Math.min(1, (space + 0.35 - d) / 0.23);
      steerX = THREE.MathUtils.lerp(dx, (x * along - z * across) / d, blend);
      steerZ = THREE.MathUtils.lerp(dz, (z * along + x * across) / d, blend);
      nearest = d;
    }
    if (nearest === Infinity) return false;
    this.steering.set(steerX, steerZ).setLength(step);
    return true;
  }

  private peopleBlockStep(dx: number, dz: number): boolean {
    if (!this.separates) return false;
    const lengthSq = dx * dx + dz * dz;
    if (lengthSq === 0) return false;
    const p = this.position;
    for (let i = 0; i < liveCharacters.length; i++) {
      const other = liveCharacters[i];
      if (!this.sharesSpace(other)) continue;
      const x = other.position.x - p.x, z = other.position.z - p.z;
      const along = x * dx + z * dz;
      // This includes steps away from an overlap introduced by a scripted placement.
      if (along <= 0) continue;
      const t = Math.min(1, along / lengthSq);
      if ((x - dx * t) ** 2 + (z - dz * t) ** 2 < (this.radius + other.radius) ** 2) return true;
    }
    return false;
  }

  private stepBlocked(dx: number, dz: number, keyboard: boolean): boolean {
    const x = this.position.x + dx, z = this.position.z + dz;
    return !!this.obstacleCollide?.(x, z, this.radius) || !!this.collide?.(x, z, this.radius) || (keyboard && !!this.driveCollide?.(x, z, this.radius)) || this.peopleBlockStep(dx, dz);
  }

  /** Debug: what refuses a step of (dx, dz) — "wall", a person's position, or null. */
  stepBlocker(dx: number, dz: number): string | null {
    const x = this.position.x + dx, z = this.position.z + dz;
    if (this.obstacleCollide?.(x, z, this.radius) || this.collide?.(x, z, this.radius)) return "wall";
    if (!this.peopleBlockStep(dx, dz)) return null;
    const o = liveCharacters.find((other) => this.sharesSpace(other) && other !== this &&
      Math.hypot(other.position.x - x, other.position.z - z) < this.radius + other.radius + 0.1);
    return o ? `person@${o.position.x.toFixed(2)},${o.position.z.toFixed(2)}` : "person";
  }

  private tryStep(dx: number, dz: number, keyboard: boolean): boolean {
    if (this.stepBlocked(dx, dz, keyboard)) return false;
    this.position.x += dx;
    this.position.z += dz;
    return true;
  }

  private separateStanding(dt: number) {
    // A seated character keeps their chair. Other NPCs make room around them.
    if (!this.separates || this.holdPosition || this.basePose === "sit" || this.pose === "sit") return;
    const p = this.position;
    let pushX = 0, pushZ = 0;
    for (let i = 0; i < liveCharacters.length; i++) {
      const other = liveCharacters[i];
      if (!this.sharesSpace(other)) continue;
      const x = p.x - other.position.x, z = p.z - other.position.z;
      const d = Math.hypot(x, z);
      const overlap = this.radius + other.radius - d;
      if (overlap <= 0) continue;
      if (d > 1e-6) {
        pushX += x * overlap / d;
        pushZ += z * overlap / d;
      } else {
        pushX += this.characterId < other.characterId ? -overlap : overlap;
      }
    }
    const length = Math.hypot(pushX, pushZ);
    if (length < 1e-6) return;
    const amount = Math.min(length, 0.65 * Math.min(dt, 0.05)) / length;
    const dx = pushX * amount, dz = pushZ * amount;
    if (this.tryStep(dx, dz, false) || this.roundCorner(dx, dz, false)) return;
    // If the push points straight into a wall, move sideways along it.
    if (!this.tryStep(-dz, dx, false)) this.tryStep(dz, -dx, false);
  }

  /**
   * Glide round a corner (or a person): take the blocked step turned a little either way,
   * shortened by the cosine of the turn, if that is free. Returns false if every turn is blocked.
   */
  private roundCorner(dx: number, dz: number, keyboard: boolean): boolean {
    for (const a of CORNER_TURNS) {
      const c = Math.cos(a);
      const s = Math.sin(a);
      const sx = (dx * c - dz * s) * c;
      const sz = (dx * s + dz * c) * c;
      if (this.tryStep(sx, sz, keyboard)) return true;
    }
    return false;
  }

  /**
   * A world point the right hand reaches for (2026-12-04: the Bookstore reader's hand follows the
   * turning page's corner). Null = the ordinary arm pose.
   */
  reachTarget: THREE.Vector3 | null = null;
  reachHand: "left" | "right" = "right";
  private reaching: THREE.Group | null = null;
  private readonly reachLocal = new THREE.Vector3();

  private aimReach() {
    const arm = this.reachHand === "left" ? this.armL : this.armR;
    if (this.reaching && (!this.reachTarget || this.reaching !== arm)) { this.reaching.scale.y = 1; this.reaching = null; }
    if (!this.reachTarget) return;
    this.reaching = arm;
    this.model.updateWorldMatrix(true, false);
    const local = this.model.worldToLocal(this.reachLocal.copy(this.reachTarget)).sub(arm.position);
    const length = local.length();
    // The arm hangs along -y at rest; a gentle stretch reaches a little further than an arm's length.
    arm.quaternion.setFromUnitVectors(REACH_DOWN, local.normalize());
    arm.scale.y = THREE.MathUtils.clamp(length / ARM_LENGTH, 0.7, 1.5);
  }

  update(dt: number) {
    this.time += dt;
    if (this.poseUntil <= this.time && this.pose !== this.basePose) this.pose = this.basePose;
    // Keyboard steering: smooth acceleration and stopping, slides along obstacles.
    const want = this.drive;
    if (want.lengthSq() > 0.0001 || this.vel.lengthSq() > 0.0004) {
      if (want.lengthSq() > 0.0001 && this.target) {
        this.routeToken++;
        this.target = null;
        this.arrive?.();
      }
      const k = Math.min(1, dt * (want.lengthSq() > 0.0001 ? 7 : 10));
      this.vel.x += (want.x * this.speed - this.vel.x) * k;
      this.vel.y += (want.y * this.speed - this.vel.y) * k;
      this.steering.set(this.vel.x * dt, this.vel.y * dt);
      const steered = this.steerAroundPeople(Infinity);
      const dx = this.steering.x, dz = this.steering.y;
      // An axis part this small is no slide: it only creeps (the player stuck on a table corner).
      const min = Math.hypot(dx, dz) * DRIVE_SLIDE_MIN;
      if (!this.tryStep(dx, dz, true)) {
        if (Math.abs(dx) > min && this.tryStep(dx, 0, true)) this.vel.y = 0;
        else if (Math.abs(dz) > min && this.tryStep(0, dz, true)) this.vel.x = 0;
        else if (!this.roundCorner(dx, dz, true)) this.vel.set(0, 0);
      }
      const sp = this.vel.length();
      this.moving = sp > 0.15;
      if (sp > 0.05) this.headingGoal = steered ? Math.atan2(dx, dz) : Math.atan2(this.vel.x, this.vel.y);
      if (this.moving) {
        this.walkPhase += dt * sp * 6.2;
        if (this.time - this.lastStep > 0.32) {
          this.lastStep = this.time;
          this.onStep?.();
        }
      }
      if (want.lengthSq() <= 0.0001 && sp <= 0.02) {
        this.vel.set(0, 0);
        this.moving = false;
      }
    }
    // Movement along a route.
    if (this.target) {
      const p = this.root.position;
      const px = p.x, pz = p.z;
      const adjusted = this.resolveStopPoint(this.target);
      const dx = this.stopPoint.x - p.x, dz = this.stopPoint.y - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist < (adjusted ? 0.004 : STOP_DISTANCE)) {
        this.walkEnd = adjusted ? "arrived-adjusted" : "arrived";
        this.target = null;
        this.moving = false;
        this.arrive?.();
      } else {
        const step = Math.min(dist, this.speed * dt);
        const sx = dx * step / dist, sz = dz * step / dist;
        this.steering.set(sx, sz);
        const steered = this.steerAroundPeople(dist);
        let moved = this.tryStep(this.steering.x, this.steering.y, false);
        if (!moved && steered) {
          moved = this.tryStep(sx, sz, false);
          if (!moved) {
            this.steering.set(sx, sz);
            this.steerAroundPeople(dist, -1);
            moved = this.tryStep(this.steering.x, this.steering.y, false);
          }
        }
        // A slide must make real progress; a zero-length "slide" would walk on the spot forever
        // and the script awaiting this walk would never go on.
        const min = step * ROUTE_SLIDE_MIN;
        const mx = this.steering.x, mz = this.steering.y;
        moved ||= (Math.abs(mx) > min && this.tryStep(mx, 0, false))
          || (Math.abs(mz) > min && this.tryStep(0, mz, false))
          || (this.peopleBlockStep(mx, mz) && this.roundCorner(mx, mz, false));
        // Sideways movement can still stall a detour in a corridor too narrow to pass.
        if (dist < this.routeBest - DETOUR_PROGRESS) {
          this.routeBest = dist;
          this.detourStall = 0;
        } else if (steered || this.detourStall > 0) this.detourStall += dt;
        if (!moved || this.detourStall >= DETOUR_TIMEOUT) {
          this.walkEnd = !moved ? `blocked:${this.stepBlocker(sx, sz)}` : "stall";
          this.target = null;
          this.moving = false;
          this.arrive?.();
        }
        this.headingGoal = steered && this.moving ? Math.atan2(p.x - px, p.z - pz) : Math.atan2(sx, sz);
        this.walkPhase += dt * this.speed * 6.2;
        if (this.time - this.lastStep > 0.32) {
          this.lastStep = this.time;
          this.onStep?.();
        }
      }
    } else if (!this.moving) this.separateStanding(dt);
    // Looking at someone: head first, body only when they are far round.
    let yawGoal = 0;
    let pitchGoal = 0;
    if (this.lookTarget && !this.moving) {
      const p = this.root.position;
      const dx = this.lookTarget.x - p.x;
      const dz = this.lookTarget.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.2) {
        let rel = Math.atan2(dx, dz) - this.heading;
        while (rel > Math.PI) rel -= Math.PI * 2;
        while (rel < -Math.PI) rel += Math.PI * 2;
        if (Math.abs(rel) > this.bodyTurn && Math.abs(this.headingGoal - this.heading) < 0.05) {
          // Turn the body just enough that the head can do the rest comfortably.
          this.headingGoal = this.heading + rel - Math.sign(rel) * 0.35;
        }
        yawGoal = Math.max(-0.8, Math.min(0.8, rel));
        const eye = 1.0 * (this.look.scale ?? 1);
        pitchGoal = Math.max(-0.3, Math.min(0.35, Math.atan2(eye - this.lookTarget.y, dist)));
      }
    }
    const lk = Math.min(1, dt * 6);
    this.lookYaw += (yawGoal - this.lookYaw) * lk;
    this.lookPitch += (pitchGoal - this.lookPitch) * lk;
    // Turn.
    let dh = this.headingGoal - this.heading;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    this.heading += dh * Math.min(1, dt * 9);
    this.root.rotation.y = this.heading;
    this.applyPose(dt);
  }

  private applyPose(dt: number) {
    const t = this.time;
    const pose = (this.moving || this.tuckArms) && this.pose !== "swim" ? "walk" : this.pose;
    let aLx = 0, aLz = 0.1, aRx = 0, aRz = 0.1, lL = 0, lR = 0, hx = 0, hy = 0, hz = 0, headLean = 0, bodyY = 0, lift = 0;
    const breathe = Math.sin(t * 1.8) * 0.012;
    switch (pose) {
      case "swim": {
        const stroke = Math.sin(t * Math.PI * 1.8);
        aLx = -1.25 + stroke * 0.18;
        aRx = -1.25 - stroke * 0.18;
        aLz = 0.35 + stroke * 0.22;
        aRz = 0.35 - stroke * 0.22;
        hx = -0.13;
        hz = stroke * 0.035;
        bodyY = stroke * 0.012;
        break;
      }
      case "eat": {
        const bite = Math.sin(Math.PI * Math.max(0, Math.min(1, (this.poseUntil - t) / 0.9)));
        aRx = -1.7 * bite;
        aRz = 0.35 * bite;
        hx = 0.12 * bite;
        break;
      }
      case "walk": {
        const s = Math.sin(this.walkPhase);
        lL = s * 0.6;
        lR = -s * 0.6;
        const arm = this.tuckArms ? 0.18 : 0.5;
        aLx = -s * arm;
        aRx = s * arm;
        if (this.tuckArms) {
          aLz = 0.02;
          aRz = 0.02;
        }
        break;
      }
      case "talk":
        hx = Math.sin(t * 8.5) * 0.04;
        aRx = -0.5 + Math.sin(t * 3.1) * 0.25;
        aRz = 0.25;
        hz = Math.sin(t * 1.3) * 0.06;
        break;
      case "cheer":
        aLz = 2.6 + Math.sin(t * 12) * 0.15;
        aRz = aLz;
        lift = Math.abs(Math.sin(t * 7)) * 0.16;
        hx = -0.15;
        break;
      case "laugh":
        hx = -0.2 + Math.sin(t * 14) * 0.05;
        aLx = -0.4;
        aRx = -0.4;
        aLz = 0.5;
        aRz = 0.5;
        bodyY = Math.abs(Math.sin(t * 14)) * 0.02;
        break;
      case "jump":
        lift = Math.abs(Math.sin(t * 6)) * 0.28;
        aLz = 1.6;
        aRz = 1.6;
        break;
      case "wave":
        aRz = 2.5 - Math.sin(t * 9) * 0.35;
        hz = 0.1;
        break;
      case "point":
        aRx = -1.45;
        break;
      case "give":
        aLx = -1.25;
        aRx = -1.25;
        aLz = 0.25;
        aRz = 0.25;
        break;
      case "sad":
        hx = 0.32;
        aLz = 0.05;
        aRz = 0.05;
        bodyY = -0.02;
        break;
      case "think":
        aRx = -2.2;
        aRz = 0.55;
        hz = 0.18;
        hx = -0.08;
        break;
      case "scratch": {
        const rub = Math.max(0, Math.cos(t * 2.4)) * Math.sin(t * 19);
        aRx = 0.14 + rub * 0.13;
        aRz = 2.82 + rub * 0.03;
        headLean = 1;
        hz = 0.11 * Math.max(0, Math.sin(t * 1.2));
        break;
      }
      case "surprised":
        aLz = 1.1;
        aRz = 1.1;
        hx = -0.18;
        lift = Math.max(0, Math.sin(Math.min(1, (this.poseUntil - t) / 1.2) * Math.PI)) * 0.08;
        break;
      case "nod":
        hx = Math.sin(t * 11) * 0.22;
        break;
      case "shake":
        hy = Math.sin(t * 12) * 0.35;
        break;
      case "bow":
        // A shrine bow (2026-12-06): head down, hands together in front.
        hx = 0.62;
        aLx = -0.45;
        aRx = -0.45;
        aLz = -0.18;
        aRz = -0.18;
        break;
      case "sit":
        if (this.benchSeatY !== null) {
          // On a bench: thighs forward and lower legs hanging, hands on the knees.
          lL = -1.25;
          lR = -1.25;
          aLx = -0.6;
          aRx = -0.6;
          aLz = 0.2;
          aRz = 0.2;
          hy = Math.sin(t * 0.43) * 0.08;
          break;
        }
        // Seated at a desk: thighs forward, hands resting in front, a little lower.
        lL = -1.45;
        lR = -1.45;
        aLx = -0.75;
        aRx = -0.75;
        aLz = 0.15;
        aRz = 0.15;
        bodyY = -0.05;
        hy = Math.sin(t * 0.43) * 0.06;
        break;
      default:
        hz = Math.sin(t * 0.7) * 0.05;
        // Idle glances around, but much less while looking at someone.
        hy = Math.sin(t * 0.43) * (this.lookTarget ? 0.04 : 0.12);
    }
    // A gesture made on a bench (wave, laugh, nod) keeps the legs seated.
    const onBench = this.benchSeatY !== null && this.basePose === "sit";
    if (onBench) {
      lL = this.groundSeat ? -Math.PI / 2 : -1.25;
      lR = lL;
      bodyY = 0;
    }
    // The head turns towards whoever they are looking at (on top of the pose).
    hy += this.lookYaw;
    hx += this.lookPitch * 0.8;
    const k = Math.min(1, dt * 12);
    const lerp = THREE.MathUtils.lerp;
    this.legL.rotation.x = lerp(this.legL.rotation.x, lL, k);
    this.legR.rotation.x = lerp(this.legR.rotation.x, lR, k);
    this.head.position.x = lerp(this.head.position.x, headLean * 0.045, k);
    this.head.position.y = lerp(this.head.position.y, 0.74 + headLean * 0.025, k);
    this.head.rotation.x = lerp(this.head.rotation.x, hx, k);
    this.head.rotation.y = lerp(this.head.rotation.y, hy, k);
    this.head.rotation.z = lerp(this.head.rotation.z, hz, k);
    this.body.scale.y = 1 + breathe;
    if (!this.carriedBounds.isEmpty() || !this.heldBounds.isEmpty()) this.updateLegBounds();
    if (this.posterCarry) this.posePosterArms();
    else {
      this.applyArmPose(this.armL, -1, lerp(this.armL.rotation.x, aLx, k), lerp(this.armL.rotation.z, -aLz, k), this.carriedBounds);
      this.applyArmPose(this.armR, 1, lerp(this.armR.rotation.x, aRx, k), lerp(this.armR.rotation.z, aRz, k), this.heldBounds);
    }
    if (this.pitchProgress !== null) {
      const p = THREE.MathUtils.clamp(this.pitchProgress, 0, 1);
      this.applyArmPose(this.armR, 1, lerp(-0.65, -1.45, p), lerp(1, 0.5, p), this.heldBounds);
    }
    this.aimReach();
    if (this.registerPress !== null) {
      // A short downward tap, with the palm always above the register casing.
      // Lift beside the keyboard before swinging over it; a straight reach cuts through its underside.
      const reach = this.registerReach;
      const swing = reach < 0.3 ? 0 : reach < 0.7 ? lerp(0, -2.25, (reach - 0.3) / 0.4) : lerp(-2.25, -2.13, this.registerPress);
      const outward = reach < 0.3 ? lerp(0.1, 1.4, reach / 0.3) : reach < 0.7 ? 1.4 : lerp(1.4, 0.3, (reach - 0.7) / 0.3);
      this.applyArmPose(this.armR, 1, swing, outward, this.heldBounds);
      this.head.rotation.x = 0.2;
    }
    this.hop = lerp(this.hop, lift, k);
    const benchSitting = onBench;
    const groundY = pose === "sit" || onBench ? 0 : -Math.min(shoeBottom(this.legL), shoeBottom(this.legR)) * this.model.scale.y;
    // On a bench the waist band's bottom rests 1 cm above the seat top (eased, both ways).
    const benchGoal = benchSitting ? this.benchSeatY! + 0.01 - WAIST.bottom * this.model.scale.y - groundY : 0;
    this.benchLift = lerp(this.benchLift, benchGoal, Math.min(1, dt * 6));
    this.model.position.y = groundY + bodyY + this.hop + this.benchLift;
    if (onBench && this.groundSeat) {
      // Follow the actual leg pitch while sitting down, so feet never pass
      // through the cloth during the transition. The rigid legs extend forward.
      const legBottom = (leg: THREE.Group) => {
        const cos = Math.cos(leg.rotation.x), sin = Math.sin(leg.rotation.x);
        const calf = Math.min(-0.065 * cos, -0.235 * cos) - 0.066;
        // Rotation about X maps y to y*cos - z*sin (the shoe extends forward).
        const shoe = SHOE_Y * cos - SHOE_Z * sin
          - (SHOE_HEIGHT / 2 - SHOE_RADIUS) * Math.abs(cos)
          - (SHOE_DEPTH / 2 - SHOE_RADIUS) * Math.abs(sin) - SHOE_RADIUS;
        const sock = this.look.skirt || this.look.shorts
          ? Math.min(-0.305 * cos, -0.235 * cos) - 0.07 * Math.abs(sin) : Infinity;
        const shorts = this.look.shorts
          ? Math.min(-0.09 * cos, 0.01 * cos) - 0.08 * Math.abs(sin) : Infinity;
        return Math.min(shoe, calf, sock, shorts);
      };
      this.model.position.y = seatedOffset(this.benchSeatY!, this.root.position.y, this.model.scale.y,
        (this.look.skirt ? SKIRT.bottom : WAIST.bottom) * this.body.scale.y, this.legL.position.y,
        Math.min(legBottom(this.legL), legBottom(this.legR)));
      // Ground contact follows the current pose directly; retain no negative
      // bench lift that could drag the feet below ground on standing up.
      this.benchLift = 0;
    }
    // A carried basket hangs upright from the hand whatever the arm does (exact inverse of the arm's XYZ turn).
    if (this.carrier && !this.posterCarry) this.carrier.rotation.set(-this.armL.rotation.x, -this.armL.rotation.y, -this.armL.rotation.z, "ZYX");
  }

  private updateLegBounds() {
    this.legL.updateMatrix();
    this.legR.updateMatrix();
    const leg = this.legL.children[0] as THREE.Mesh;
    this.leftLegBounds.copy(leg.geometry.boundingBox!).applyMatrix4(this.legL.matrix);
    this.rightLegBounds.copy(leg.geometry.boundingBox!).applyMatrix4(this.legR.matrix);
  }

  private armHitsBody(shoulder: THREE.Vector3, x: number, outward: number): boolean {
    // In XYZ order, the outward turn sets the lateral reach. Swing changes how far down
    // the shirt the arm travels and how much room it has in front of (or behind) the body.
    const dx = Math.sin(outward), down = -Math.cos(outward);
    const dy = down * Math.cos(x), dz = down * Math.sin(x);
    const scale = this.body.scale.y;
    const sx = Math.abs(shoulder.x);
    const from = SLEEVE_CENTER - SLEEVE_LENGTH / 2, to = SLEEVE_CENTER + SLEEVE_LENGTH / 2;
    const sleeve = SLEEVE_RADIUS + ARM_GAP, hand = HAND_RADIUS + ARM_GAP;
    for (const band of this.bodyBands) {
      if (armHitsBand(band, scale, sx, shoulder.y, 0, dx, dy, dz, from, to, sleeve)
        || armHitsBand(band, scale, sx, shoulder.y, 0, dx, dy, dz, HAND_CENTER, HAND_CENTER, hand)) return true;
    }
    return this.hasHood && this.armHitsHood(sx, shoulder.y, dx, dy, dz, from, to, sleeve, hand);
  }

  private armHitsHood(x: number, y: number, dx: number, dy: number, dz: number,
    from: number, to: number, sleeve: number, hand: number): boolean {
    // Test in the hood's tilted plane, where its outer envelope is a short cylinder.
    const scale = this.body.scale.y;
    y = y / scale - HOOD.y;
    const z = -HOOD.z;
    const hy = y * HOOD_COS + z * HOOD_SIN, hz = z * HOOD_COS - y * HOOD_SIN;
    const hdy = dy / scale * HOOD_COS + dz * HOOD_SIN, hdz = dz * HOOD_COS - dy / scale * HOOD_SIN;
    const padding = Math.min(1, scale);
    return armHitsBand(HOOD_BAND, 1, x, hy, hz, dx, hdy, hdz, from, to, sleeve / padding)
      || armHitsBand(HOOD_BAND, 1, x, hy, hz, dx, hdy, hdz, HAND_CENTER, HAND_CENTER, hand / padding);
  }

  private armHasClearance(arm: THREE.Group, side: number, x: number, outward: number, bounds: THREE.Box3): boolean {
    if (this.armHitsBody(arm.position, x, outward)) return false;
    if (bounds.isEmpty()) return true;
    poseMatrix.makeRotationFromEuler(poseRotation.set(x, 0, side * outward));
    propBox.copy(bounds);
    if (side < 0) {
      // The basket is upright, so only its handle position follows the arm's turn.
      propOffset.copy(this.hand.position).applyMatrix4(poseMatrix).add(arm.position);
      propBox.translate(propOffset);
    } else {
      propBox.applyMatrix4(poseMatrix).translate(arm.position);
    }
    propBox.expandByScalar(ARM_GAP);
    const scale = this.body.scale.y;
    for (const band of this.bodyBands) if (propHitsBand(propBox, band, scale)) return false;
    return !(this.hasApron && propHitsScaledBox(propBox, apronBounds, scale))
      && !(this.hasHood && propHitsScaledBox(propBox, hoodBounds, scale))
      && !propBox.intersectsBox(this.leftLegBounds) && !propBox.intersectsBox(this.rightLegBounds);
  }

  private applyArmPose(arm: THREE.Group, side: number, swing: number, roll: number, bounds: THREE.Box3) {
    const x = THREE.MathUtils.clamp(swing, -2.25, 0.75);
    let outward = THREE.MathUtils.clamp(side * roll, 0, 2.85);
    if (!this.armHasClearance(arm, side, x, outward, bounds)) {
      // A sideways arm has the most clearance. Move only as far toward it as needed,
      // including when a raised arm or a prop needs to come down a little.
      let blocked = outward;
      outward = Math.PI / 2;
      for (let i = 0; i < 7; i++) {
        const trial = (blocked + outward) / 2;
        if (this.armHasClearance(arm, side, x, trial, bounds)) outward = trial;
        else blocked = trial;
      }
    }
    arm.rotation.set(x, 0, side * outward);
  }

  private carrier: THREE.Group | null = null;
  private posterCarry = false;

  private posePosterArms() {
    // Both palms support the back edge of the frame, even through gestures and walking.
    this.applyArmPose(this.armL, -1, -1.45, -0.31, this.carriedBounds);
    this.applyArmPose(this.armR, 1, -1.45, 0.31, this.heldBounds);
  }

  /** Hold a poster upright at its original size with the print facing out. */
  carryPoster(obj: THREE.Object3D | null) {
    this.carry(null);
    if (!obj) return;
    this.posterCarry = true;
    this.posePosterArms();
    obj.removeFromParent();
    obj.position.set(0, 0, 0);
    obj.rotation.set(0, 0, 0);
    obj.scale.setScalar(1 / this.model.scale.x);
    const bounds = new THREE.Box3().setFromObject(obj, true);
    const palm = new THREE.Vector3(0, -HAND_CENTER, 0).applyEuler(this.armL.rotation).add(this.armL.position);
    const sideGap = Math.max(0, bounds.min.x - palm.x);
    const palmDepthAtEdge = Math.sqrt(Math.max(0, HAND_RADIUS ** 2 - sideGap ** 2));
    obj.position.set(
      0,
      palm.y - THREE.MathUtils.lerp(bounds.min.y, bounds.max.y, 0.8),
      // 1 cm more so the head's talking nod never reaches the frame.
      palm.z + palmDepthAtEdge + ARM_GAP + 0.01 - bounds.min.z
    );
    this.carrier = new THREE.Group();
    this.carrier.add(obj);
    this.model.add(this.carrier);
  }

  /**
   * Carry something in the left hand by its handle (a shopping basket, origin at its bottom,
   * `handle` metres above it). Same size in the world whatever the person's scale; null drops it.
   */
  carry(obj: THREE.Object3D | null, handle = 0.33) {
    this.carrier?.removeFromParent();
    this.carrier = null;
    this.posterCarry = false;
    this.carriedBounds.makeEmpty();
    if (!obj) return;
    const s = this.look.scale ?? 1;
    const holder = new THREE.Group();
    holder.position.copy(this.hand.position);
    obj.removeFromParent();
    obj.scale.setScalar(1 / s);
    obj.position.set(0, -handle / s, 0.02 / s);
    this.carriedBounds.setFromObject(obj, true);
    holder.add(obj);
    this.armL.add(holder);
    this.carrier = holder;
    this.updateLegBounds();
    this.applyArmPose(this.armL, -1, this.armL.rotation.x, this.armL.rotation.z, this.carriedBounds);
    holder.rotation.set(-this.armL.rotation.x, 0, -this.armL.rotation.z, "ZYX");
  }

  /** What the character carries, if anything. */
  get carried(): THREE.Object3D | null {
    return this.carrier?.children[0] ?? null;
  }
}

/** Flat SVG portrait for the dialogue panel, drawn from the same look. */
export function portraitSvg(look: Look): string {
  const c = (x: Col) => "#" + new THREE.Color(x).getHexString();
  const skin = c(look.skin);
  const hair = c(look.hair);
  const shirt = c(look.shirt);
  const ex = look.extras ?? [];
  const ec = c(look.extraColor ?? "#ff7043");
  let back = "";
  let front = "";
  if (look.hairStyle === "bob") back += `<ellipse cx="50" cy="56" rx="38" ry="36" fill="${hair}"/>`;
  if (look.hairStyle === "pigtails") back += `<circle cx="14" cy="60" r="13" fill="${hair}"/><circle cx="86" cy="60" r="13" fill="${hair}"/>`;
  if (look.hairStyle === "bun") back += `<circle cx="50" cy="12" r="13" fill="${hair}"/>`;
  front += `<path d="M18 46 Q22 14 50 14 Q78 14 82 46 Q70 30 50 32 Q30 30 18 46Z" fill="${hair}"/>`;
  if (look.hairStyle === "spiky") front += `<path d="M24 30 L30 10 L40 24 L50 6 L60 24 L70 10 L76 30Z" fill="${hair}"/>`;
  if (ex.includes("cap")) front += `<path d="M18 36 Q20 10 50 10 Q80 10 82 36Z" fill="${ec}"/><rect x="40" y="32" width="46" height="7" rx="3" fill="${ec}"/>`;
  if (ex.includes("yellowHat")) front += `<ellipse cx="50" cy="31" rx="44" ry="8" fill="#ffc61a"/><path d="M22 31 Q24 6 50 6 Q76 6 78 31Z" fill="#ffd23f"/>`;
  if (ex.includes("bows")) front += `<circle cx="16" cy="44" r="6" fill="${ec}"/><circle cx="84" cy="44" r="6" fill="${ec}"/>`;
  let face = `<circle cx="36" cy="56" r="5" fill="#2a2233"/><circle cx="64" cy="56" r="5" fill="#2a2233"/><circle cx="37.6" cy="54" r="1.6" fill="#fff"/><circle cx="65.6" cy="54" r="1.6" fill="#fff"/>`;
  face += `<ellipse cx="27" cy="66" rx="6" ry="3.4" fill="#ff9aa8" opacity=".8"/><ellipse cx="73" cy="66" rx="6" ry="3.4" fill="#ff9aa8" opacity=".8"/>`;
  face += `<path d="M43 69 Q50 76 57 69" stroke="#7a3340" stroke-width="3" fill="none" stroke-linecap="round"/>`;
  if (ex.includes("glasses")) face += `<circle cx="36" cy="56" r="9" stroke="#5b3a29" stroke-width="2.5" fill="none"/><circle cx="64" cy="56" r="9" stroke="#5b3a29" stroke-width="2.5" fill="none"/><path d="M45 56 L55 56" stroke="#5b3a29" stroke-width="2.5"/>`;
  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect x="22" y="80" width="56" height="30" rx="16" fill="${shirt}"/>
    ${back}<ellipse cx="50" cy="56" rx="32" ry="31" fill="${skin}"/>${front}${face}</svg>`;
}
