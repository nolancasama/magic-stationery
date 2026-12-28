/**
 * Waterfall Valley geography (2026-12-28, DESIGN_DECISIONS "Plan review: autumn expansion — Waterfall Valley").
 *
 * The valley is its own scene, north of the summer lake: the child arrives at its south entrance (z ≈ 36) and walks
 * north up a winding valley floor to the waterfall basin under the cliff (z ≈ -27). Everything here is pure
 * arithmetic (no three.js scene objects), so the shape, the walkable land and the walking height are unit-tested.
 *
 * Valley coordinates: x east, z south (the camera looks north, like the town), y up. The floor rises gently from
 * the entrance (0) to the basin (~3 m); the walls rise steeply beyond the floor's edge into autumn mountains.
 */

export interface XZ { x: number; z: number }
export interface Seat extends XZ { look: XZ }

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Small deterministic value noise (no allocation): ~[-1, 1]. */
function hash(ix: number, iz: number) {
  const s = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
}
export function noise2(x: number, z: number) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  return lerp(lerp(hash(ix, iz), hash(ix + 1, iz), ux), lerp(hash(ix, iz + 1), hash(ix + 1, iz + 1), ux), uz);
}
export function fbm(x: number, z: number) {
  return noise2(x, z) * 0.55 + noise2(x * 2.1 + 17, z * 2.1 - 5) * 0.3 + noise2(x * 4.3 - 9, z * 4.3 + 31) * 0.15;
}

/** The valley floor's centre line and half width, south (entrance) to north (basin), by z. */
const FLOOR: readonly (readonly [z: number, x: number, halfWidth: number])[] = [
  [44, 1.5, 5.5], [38, 1, 6.6], [30, 0.6, 8.2], [21, -0.8, 10.6], [11, -0.4, 12], [1, 0.6, 12.2],
  [-8, 0.2, 11.4], [-17, 0, 10.2], [-24, 0, 9.4], [-29, 0, 9]
];

export function floorAt(z: number): { x: number; w: number } {
  if (z >= FLOOR[0][0]) return { x: FLOOR[0][1], w: FLOOR[0][2] };
  for (let i = 1; i < FLOOR.length; i++) {
    const [z1, x1, w1] = FLOOR[i];
    if (z >= z1) {
      const [z0, x0, w0] = FLOOR[i - 1];
      const t = smoothstep(0, 1, (z0 - z) / (z0 - z1));
      return { x: lerp(x0, x1, t), w: lerp(w0, w1, t) };
    }
  }
  const last = FLOOR[FLOOR.length - 1];
  return { x: last[1], w: last[2] };
}

/** Floor level along the valley: 0 at the entrance, rising gently to the basin terrace. */
export function floorBase(z: number) {
  return 3.1 * smoothstep(38, -22, z) + 0.25 * Math.sin(z * 0.21) * smoothstep(38, 20, z) * smoothstep(-20, 0, z);
}

/** The waterfall cliff: a gently concave rock face whose foot is the basin's north edge. */
export const CLIFF = {
  /** Face line at x = 0; it curves south toward the sides (`cliffZ`). */
  z: -27.6,
  bend: 0.011,
  /** Top lip height and the face's drawable width (the waterfall drawing frame). */
  top: 13.4,
  halfWidth: 9.5
} as const;
export const cliffZ = (x: number) => CLIFF.z + CLIFF.bend * x * x;

/** The basin pool at the cliff's foot. */
export const BASIN = { x: 0, z: -22.6, r: 4.9, depth: 1.35 } as const;
export const basinFloorY = () => floorBase(BASIN.z) - 0.1;
/** Water surface of the basin and the stream (relative to the local floor) once the waterfall flows. */
export const BASIN_WATER_Y = floorBase(BASIN.z) - 0.32;
/** Where the cliff face meets the basin water: the waterfall drawing frame's foot. */
export const CLIFF_FOOT = BASIN_WATER_Y;

/** The stream: from the basin's outlet south through the valley to the entrance (and on toward the lake). */
export const STREAM: readonly XZ[] = [
  { x: 0.4, z: -18.2 }, { x: 1.6, z: -13.5 }, { x: 3.6, z: -7.5 }, { x: 4.6, z: -1 }, { x: 3.6, z: 5 },
  { x: 2.6, z: 9.5 }, { x: 3.6, z: 15 }, { x: 5.8, z: 21.5 }, { x: 5.6, z: 28 }, { x: 4.2, z: 34 },
  { x: 3.6, z: 40 }, { x: 3.4, z: 48 }
];

/** Dense stream samples: position, running length and half width (narrow at the outlet, wider downstream). */
export const STREAM_SAMPLES = (() => {
  const out: { x: number; z: number; s: number; hw: number }[] = [];
  let s = 0;
  for (let i = 0; i < STREAM.length - 1; i++) {
    const a = STREAM[i], b = STREAM[i + 1];
    const steps = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.5));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      // Catmull-Rom through the neighbours keeps the bends round.
      const p0 = STREAM[Math.max(0, i - 1)], p3 = STREAM[Math.min(STREAM.length - 1, i + 2)];
      const t2 = t * t, t3 = t2 * t;
      const x = 0.5 * (2 * a.x + (-p0.x + b.x) * t + (2 * p0.x - 5 * a.x + 4 * b.x - p3.x) * t2 + (-p0.x + 3 * a.x - 3 * b.x + p3.x) * t3);
      const z = 0.5 * (2 * a.z + (-p0.z + b.z) * t + (2 * p0.z - 5 * a.z + 4 * b.z - p3.z) * t2 + (-p0.z + 3 * a.z - 3 * b.z + p3.z) * t3);
      if (out.length) s += Math.hypot(x - out[out.length - 1].x, z - out[out.length - 1].z);
      out.push({ x, z, s, hw: 0 });
    }
  }
  const last = STREAM[STREAM.length - 1];
  s += Math.hypot(last.x - out[out.length - 1].x, last.z - out[out.length - 1].z);
  out.push({ ...last, s, hw: 0 });
  for (const p of out) p.hw = lerp(0.85, 1.25, smoothstep(0, s, p.s)) + 0.12 * Math.sin(p.s * 0.6);
  return out;
})();
export const STREAM_LENGTH = STREAM_SAMPLES[STREAM_SAMPLES.length - 1].s;

/** Nearest stream sample: lateral distance, running length and local half width. */
export function streamNear(x: number, z: number) {
  let best = Infinity, at = STREAM_SAMPLES[0];
  for (const p of STREAM_SAMPLES) {
    if (Math.abs(p.z - z) > 3) continue;
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < best) { best = d; at = p; }
  }
  if (best === Infinity) {
    for (const p of STREAM_SAMPLES) {
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < best) { best = d; at = p; }
    }
  }
  return { d: Math.sqrt(best), s: at.s, hw: at.hw, x: at.x, z: at.z };
}

/** Raised viewpoints at the floor's edge: a flat top, smooth flanks walkable all round. */
export const KNOLLS = [
  { id: "maple", x: -8.2, z: -3.6, top: 2.9, flank: 6.6, h: 2.1 },
  { id: "rock", x: 7.7, z: -12.6, top: 2.4, flank: 5.8, h: 2.5 }
] as const;

function knollLift(x: number, z: number) {
  let h = 0;
  for (const k of KNOLLS) {
    const d = Math.hypot(x - k.x, z - k.z);
    h = Math.max(h, k.h * (1 - smoothstep(k.top, k.top + k.flank, d)));
  }
  return h;
}

/** Stream crossings: a small wooden footbridge and a row of stepping stones (capsules: a→b, half width). */
export const CROSSINGS = [
  { id: "bridge", a: { x: 0.6, z: 9.9 }, b: { x: 4.8, z: 9.1 }, half: 0.72, rise: 0.42 },
  { id: "stones", a: { x: -0.4, z: -12.9 }, b: { x: 3.9, z: -12.2 }, half: 0.62, rise: 0 }
] as const;

function segment(x: number, z: number, a: XZ, b: XZ) {
  const dx = b.x - a.x, dz = b.z - a.z, len2 = dx * dx + dz * dz || 1;
  const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / len2, 0, 1);
  return { d: Math.hypot(x - a.x - dx * t, z - a.z - dz * t), t };
}

export function crossingAt(x: number, z: number) {
  for (const c of CROSSINGS) {
    const { d, t } = segment(x, z, c.a, c.b);
    if (d <= c.half) return { crossing: c, t };
  }
  return null;
}

/** Mountain walls beyond the floor: steeper and higher toward the cliff, gentler at the entrance. */
function wallRise(x: number, z: number) {
  const { x: cx, w } = floorAt(z);
  const t = Math.abs(x - cx) - w;
  if (t <= 0) return 0;
  const steep = lerp(0.95, 2.1, smoothstep(14, -24, z));
  const rough = 1 + 0.25 * fbm(x * 0.09, z * 0.09);
  const raw = steep * Math.pow(t, 1.28) * rough;
  // Steep near the floor, easing into wooded ridges (~24 m) instead of climbing for ever.
  const RIDGE = 24 + 6 * fbm(x * 0.03, z * 0.03 + 2);
  return RIDGE * (1 - Math.exp(-raw / RIDGE)) + 1.6 * smoothstep(3, 14, t) * fbm(x * 0.05 + 4, z * 0.05);
}

/** Terrain above and behind the cliff top: a rough plateau climbing into the north mountains. */
function plateau(x: number, z: number) {
  const behind = cliffZ(x) - z;
  return CLIFF.top + 0.35 * fbm(x * 0.2, z * 0.2) + Math.max(0, behind - 1.5) * 0.42 + 4 * smoothstep(10, 34, behind);
}

/**
 * Ground height. `carved` includes the stream channel and the basin (what is drawn); without it the height is the
 * floor a walker stands on (walkers never enter the channel except on a crossing).
 */
export function terrainHeight(x: number, z: number, carved = true) {
  const base = floorBase(z);
  let h = base + Math.max(wallRise(x, z), knollLift(x, z));
  h += 0.12 * fbm(x * 0.35, z * 0.35) * (1 - smoothstep(0, 2, knollLift(x, z)));
  // The cliff: a steep step from the basin terrace up to the plateau (hidden behind the rock face mesh).
  const cz = cliffZ(x);
  // The step stays behind the face mesh (which never sits further back than cz - 0.05), so no ground pokes through.
  if (z < cz - 0.35) h = Math.max(h, lerp(h, plateau(x, z), smoothstep(cz - 0.35, cz - 1.35, z)));
  if (!carved) return h;
  // Basin: a round bowl under the cliff.
  const db = Math.hypot((x - BASIN.x) / 1.08, z - BASIN.z);
  if (db < BASIN.r + 1.2) h -= BASIN.depth * (1 - smoothstep(BASIN.r * 0.35, BASIN.r + 1.2, db));
  // Stream channel: a soft U, narrow and shallow.
  const st = streamNear(x, z);
  if (st.d < st.hw + 0.9 && z > BASIN.z + BASIN.r * 0.5) h -= 0.55 * (1 - smoothstep(st.hw * 0.4, st.hw + 0.9, st.d));
  return h;
}

/** Walking height on a crossing (the footbridge arches; the stepping stones sit at floor level). */
export function walkHeight(x: number, z: number) {
  const c = crossingAt(x, z);
  const floor = terrainHeight(x, z, false);
  if (!c) return floor;
  const ends = Math.max(terrainHeight(c.crossing.a.x, c.crossing.a.z, false), terrainHeight(c.crossing.b.x, c.crossing.b.z, false));
  return Math.max(floor, ends + c.crossing.rise * Math.sin(Math.PI * c.t) + (c.crossing.id === "stones" ? 0.04 : 0.06));
}

/** Trails painted on the ground (worn earth): the main trail, the east loop and the viewpoint spurs. */
export const TRAILS: readonly { width: number; points: readonly (readonly [number, number])[] }[] = [
  { width: 1.7, points: [[1.2, 44], [0.2, 37], [-1.4, 30], [-2.6, 22], [-2.2, 15], [-0.6, 10.3], [-1.4, 5.5],
    [-3.6, 0.5], [-4.6, -6.5], [-3.2, -12.4], [-2.6, -16.3]] },
  { width: 1.3, points: [[-0.6, 10.3], [2.6, 9.6], [5.6, 9], [7.6, 12.4], [8.6, 15.2]] },
  { width: 1.25, points: [[5.6, 9], [7.8, 4], [7.4, -3], [7.6, -9.6], [7.7, -12.4]] },
  { width: 1.25, points: [[-3.6, 0.5], [-6.4, -2.2], [-8.1, -3.5]] },
  { width: 1.2, points: [[-3.2, -12.4], [1.6, -12.6], [4.6, -12], [7.7, -12.4]] },
  { width: 2.4, points: [[-4.8, -16.5], [-2.2, -16.8], [1.8, -16.6], [4.6, -17.6]] }
];

/** Fixed solid things standing on the walkable floor (trunks, rocks, lantern, bench ends, pavilion posts). */
export interface Solid { x: number; z: number; r: number }

export const PAVILION = { x: 8.9, z: 15.6, w: 3.4, d: 2.9, heading: -0.35 } as const;
export const LANTERN = { x: -5.6, z: -14.6 } as const;
/** A small wayside shrine (hokora) on the basin's west shore. */
export const SHRINE = { x: -8.4, z: -18.2 } as const;
export const SIGNPOST = { x: -2.6, z: 33.2 } as const;
/** Benches: seat centre and where a sitter looks (all face the waterfall or the valley). */
export const BENCHES: readonly Seat[] = [
  { x: -8.6, z: -4.6, look: { x: 0, z: -24 } },
  { x: -6.4, z: -17.4, look: { x: 0, z: -24 } },
  { x: 6.2, z: -18.9, look: { x: 0, z: -25 } },
  { x: 7.9, z: -13.6, look: { x: 0, z: -25 } }
];
/** Maples that stand on the floor (feature trees): trunk solids; the rest grow on the slopes. */
export const FLOOR_TREES: readonly (XZ & { scale: number; tint: number })[] = [
  { x: -6.2, z: 26.5, scale: 1.15, tint: 0 }, { x: -7.4, z: 16.4, scale: 1.3, tint: 1 }, { x: -10.6, z: -0.8, scale: 1.45, tint: 0 },
  { x: -5.8, z: -8.6, scale: 1.05, tint: 2 }, { x: 10.6, z: 18.8, scale: 1.25, tint: 0 }, { x: 10.2, z: 6.6, scale: 1.1, tint: 2 },
  { x: 9.6, z: -6.4, scale: 1.2, tint: 1 }, { x: -7.6, z: 6.2, scale: 0.95, tint: 3 }, { x: 5.2, z: 31.8, scale: 1, tint: 1 },
  { x: -9.4, z: -12.2, scale: 1.2, tint: 0 }, { x: 9.8, z: -16.6, scale: 1.1, tint: 2 }
];
/** Boulders on the floor (walkers go round them). */
export const FLOOR_ROCKS: readonly (XZ & { r: number })[] = [
  { x: -3.8, z: 18.8, r: 0.55 }, { x: 7.6, z: 26.4, r: 0.7 }, { x: -6.2, z: 9.6, r: 0.45 }, { x: 6.4, z: -1.2, r: 0.6 },
  { x: -1.6, z: -19.6, r: 0.5 }, { x: 4.2, z: -19.9, r: 0.65 }, { x: -6.6, z: -20.2, r: 0.75 }, { x: 7.2, z: -21.4, r: 0.9 }
];

export function solids(): Solid[] {
  const out: Solid[] = [];
  for (const t of FLOOR_TREES) out.push({ x: t.x, z: t.z, r: 0.26 * t.scale });
  for (const r of FLOOR_ROCKS) out.push({ x: r.x, z: r.z, r: r.r * 0.9 });
  out.push({ ...LANTERN, r: 0.32 }, { ...SIGNPOST, r: 0.14 }, { ...SHRINE, r: 0.55 });
  const c = Math.cos(PAVILION.heading), s = Math.sin(PAVILION.heading);
  for (const [px, pz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const lx = px * (PAVILION.w / 2 - 0.15), lz = pz * (PAVILION.d / 2 - 0.15);
    out.push({ x: PAVILION.x + lx * c + lz * s, z: PAVILION.z - lx * s + lz * c, r: 0.16 });
  }
  for (const b of BENCHES) {
    const h = Math.atan2(b.look.x - b.x, b.look.z - b.z), ax = Math.cos(h), az = -Math.sin(h);
    for (const side of [-1, 1]) out.push({ x: b.x + ax * side * 0.62, z: b.z + az * side * 0.62, r: 0.12 });
  }
  return out;
}

/** The south entrance: where a visitor arrives, and the line walked back over to return to the lake. */
export const ENTRANCE = { x: 0.6, z: 36.2, heading: Math.PI } as const;
export const EXIT_Z = 39.4;
export const VALLEY_BOUNDS = { minX: -16, maxX: 16, minZ: -26, maxZ: 41 } as const;

let solidCache: Solid[] | null = null;
/** Land a walker of `radius` may stand on (the floor, knolls and crossings; not water, walls or solids). */
export function walkable(x: number, z: number, radius = 0.28): boolean {
  if (z > EXIT_Z + 1.4 || z < BASIN.z - 2) return false;
  const { x: cx, w } = floorAt(z);
  if (Math.abs(x - cx) > w - 0.7 - radius) return false;
  // On a crossing's deck or stones the water does not block; elsewhere the channel and the pool do.
  if (!crossingAt(x, z)) {
    const st = streamNear(x, z);
    if (st.d < st.hw + 0.32 + radius && z > BASIN.z) return false;
    if (Math.hypot((x - BASIN.x) / 1.08, z - BASIN.z) < BASIN.r + 0.4 + radius) return false;
  }
  solidCache ??= solids();
  for (const s of solidCache) if ((x - s.x) ** 2 + (z - s.z) ** 2 < (s.r + radius) ** 2) return false;
  return true;
}

/** Named places for people and cameras. */
export const VALLEY_SPOTS = {
  entrance: { x: ENTRANCE.x, z: ENTRANCE.z, look: { x: 0, z: 20 } } as Seat,
  /** The open gravel shore south-west of the basin: the cliff view, where the guide asks for the waterfall. */
  basinFront: { x: -2.2, z: -16.4, look: { x: 0, z: -25 } } as Seat,
  /** Where the guide stands beside the child at the basin. */
  guide: { x: -3.6, z: -15.6, look: { x: 0, z: -24 } } as Seat,
  mapleView: { x: -8.1, z: -3.2, look: { x: 0, z: -25 } } as Seat,
  rockView: { x: 7.6, z: -11.9, look: { x: 0, z: -25 } } as Seat,
  pavilion: { x: PAVILION.x - 0.4, z: PAVILION.z + 0.2, look: { x: 2, z: 4 } } as Seat,
  /** The finale gathering: a crescent on the basin shore facing the waterfall. */
  gathering: [
    { x: -6.4, z: -15.4 }, { x: -4.6, z: -16.4 }, { x: -2.6, z: -16.9 }, { x: -0.9, z: -16.1 }, { x: 3.6, z: -17 },
    { x: 5.4, z: -16 }, { x: 7, z: -14.2 }, { x: -6.8, z: -12.6 }, { x: -1.4, z: -11.8 }, { x: 5, z: -13 }
  ].map((p) => ({ ...p, look: { x: 0, z: -25 } })) as Seat[],
  /** Where the harvest picnic is laid on the shore for the finale. */
  picnic: { x: -3.4, z: -13.6 } as XZ
} as const;

export interface ValleyView { pos: [number, number, number]; look: [number, number, number] }

/** Story cameras in valley coordinates (the scene class turns these into Vector3 views). */
export const VALLEY_VIEWS = {
  /** Straight at the cliff from the shore: the waterfall drawing view (the frame fills most of the screen). */
  cliff: { pos: [0, 8.9, -2.2], look: [0, 8.0, -27.4] },
  /** Low beside the basin looking up the falls. */
  basinLow: { pos: [-6.4, 4.4, -12.8], look: [0.6, 8.6, -27] },
  /** Wide from the maple viewpoint across the valley to the falls. */
  maple: { pos: [-11.6, 9.6, 4.2], look: [1, 5.2, -22] },
  /** Down the valley along the stream (water arriving at the entrance). */
  downstream: { pos: [9.4, 7.4, -6.2], look: [3.4, 1.2, 26] },
  /** High wide panorama of the whole valley from the south. */
  panorama: { pos: [3, 26, 52], look: [0, 4, -16] },
  /** The arrival: the trail climbing into the valley. */
  arrival: { pos: [4.6, 6.4, 47.5], look: [-0.6, 2.2, 22] },
  /** The gathering on the shore from across the basin, falls behind. */
  gathering: { pos: [1.4, 8.6, -3.2], look: [-0.4, 5.2, -19.8] }
} as const satisfies Record<string, ValleyView>;
