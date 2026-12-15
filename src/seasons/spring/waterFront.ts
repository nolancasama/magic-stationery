import { BED_Y, WATER_Y, type RiverShape } from "./river.ts";

/** The calm ribbon overlaps the banks; the moving front uses only a small wall overlap. */
export const WATER_SPILL = 0.62;
export const FRONT_WALL_OVERLAP = 0.04;
export const FRONT_ACROSS = 24;
export const FRONT_ROWS = 65;
export const FRONT_WAKE = 4.8;
export const FRONT_LIFT = 0.012;
/** The ribbon ends under the opaque leading face, never on top of it. */
export const FRONT_UNDERLAP = 0.12;

/** Metres downstream of the fill value, evaluated in the ribbon's across UV (-1..1). */
export function riverFrontOffset(v: number, time: number) {
  return 0.3 * (1 - v * v) + 0.14 * Math.sin(v * 5 + time * 2.1)
    + 0.07 * Math.sin(v * 11 - time * 3.2);
}

/** Keep the shader edge and CPU geometry on exactly the same curved line. */
export const RIVER_FRONT_GLSL = `
  float riverFrontOffset(float v, float t) {
    return 0.3 * (1.0 - v * v) + 0.14 * sin(v * 5.0 + t * 2.1)
      + 0.07 * sin(v * 11.0 - t * 3.2);
  }
`;

const smooth = (t: number) => t * t * (3 - 2 * t);
// Downstream position, height above WATER_Y, foam. The lip turns BACK upstream before the deep face:
// this is an overhanging roll, rather than a displaced height field or an upright blue curtain.
const ROLL = [
  [-0.8, 0.09, 0], [-0.55, 0.16, 0], [-0.3, 0.29, 0.1], [-0.13, 0.39, 0.85],
  [0, 0.34, 0.7], [-0.1, 0.23, 0.08], [-0.1, 0.07, 0], [0, BED_Y - WATER_Y + 0.035, 0]
] as const;

/** Pure longitudinal cross-section builder; writes (along, height, foam) into caller-owned storage. */
export function riverWaveProfile(u: number, out: Float32Array, offset = 0) {
  if (u <= 0.65) {
    const t = Math.max(0, u / 0.65);
    out[offset] = -FRONT_WAKE + (FRONT_WAKE - 0.8) * t;
    out[offset + 1] = 0.09 * smooth(t);
    out[offset + 2] = 0;
    return;
  }
  const f = Math.min(1, (u - 0.65) / 0.35) * (ROLL.length - 1);
  const i = Math.min(ROLL.length - 2, Math.floor(f)), t = f - i;
  for (let k = 0; k < 3; k++) out[offset + k] = ROLL[i][k] + (ROLL[i + 1][k] - ROLL[i][k]) * t;
}

export function riverFrontProfile() {
  const profile = new Float32Array(FRONT_ROWS * 3);
  for (let row = 0; row < FRONT_ROWS; row++) riverWaveProfile(row / (FRONT_ROWS - 1), profile, row * 3);
  return profile;
}

export function riverFrontIndices() {
  const indices = new Uint16Array((FRONT_ROWS - 1) * FRONT_ACROSS * 6);
  let k = 0;
  for (let row = 0; row + 1 < FRONT_ROWS; row++) for (let j = 0; j < FRONT_ACROSS; j++) {
    const a = row * (FRONT_ACROSS + 1) + j, b = a + FRONT_ACROSS + 1;
    indices[k++] = a; indices[k++] = a + 1; indices[k++] = b;
    indices[k++] = a + 1; indices[k++] = b + 1; indices[k++] = b;
  }
  return indices;
}

/** Pure, allocation-free mesh update. Interpolation uses stored s (not the approximate sample spacing).
 * Every row follows its own section of the child's curve and width, including the metres of turbulent wake.
 */
export function writeRiverFront(shape: RiverShape, front: number, time: number, strength: number,
  profile: Float32Array, positions: Float32Array, colours: Float32Array) {
  const points = shape.points;
  let k = 0;
  for (let row = 0; row < FRONT_ROWS; row++) {
    const along = profile[row * 3], height = profile[row * 3 + 1], foam = profile[row * 3 + 2];
    const wake = smooth(Math.min(1, Math.max(0, (along + FRONT_WAKE) / 1.1)));
    for (let j = 0; j <= FRONT_ACROSS; j++) {
      const v = j / FRONT_ACROSS * 2 - 1;
      // Churning lips advance independently, but return to the shared line at the face and wake join.
      const lip = smooth(Math.min(1, Math.max(0, (height - 0.12) / 0.18)));
      const curl = (0.075 * Math.sin(v * 12 + time * 3.1) + 0.045 * Math.sin(v * 21 - time * 2.4)) * lip * strength;
      const s = Math.max(points[0].s, Math.min(shape.length, front + riverFrontOffset(v, time) + along + curl));
      let lo = 0, hi = points.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >>> 1;
        if (points[mid].s <= s) lo = mid; else hi = mid;
      }
      const a = points[lo], b = points[hi], t = (s - a.s) / Math.max(1e-8, b.s - a.s);
      const half = (a.width + (b.width - a.width) * t) / 2;
      const d = (half + FRONT_WALL_OVERLAP) * v;
      // Taper the raised crest and deep face into the wall without a wide, flat skirt over the bank.
      const edge = smooth(Math.max(0, Math.min(1, (half - 0.12 - Math.abs(d)) / 0.35)));
      const turbulence = (0.065 * Math.sin(along * 7 - time * 8 + v * 4)
        + 0.035 * Math.sin(along * 12 - time * 11 - v * 9)) * wake;
      const lumps = 0.82 + 0.13 * Math.sin(v * 11 + time * 2.5) + 0.09 * Math.sin(v * 19 - time * 3.4);
      const y = Math.min(0.47 - FRONT_LIFT, (height * (height > 0 ? lumps : 1)
        + turbulence * (along < -0.8 ? 1 : 0.25)) * edge * strength);
      positions[k] = a.x + (b.x - a.x) * t + (a.nx + (b.nx - a.nx) * t) * d;
      positions[k + 1] = WATER_Y + FRONT_LIFT + y;
      positions[k + 2] = a.z + (b.z - a.z) * t + (a.nz + (b.nz - a.nz) * t) * d;
      const ragged = Math.max(0, Math.min(1, (Math.sin(v * 17 + time * 2.2) + 0.48 * Math.sin(v * 33 - time * 3.1) + 0.5) * 0.8));
      const streak = Math.max(0, Math.sin(v * 31 + height * 9 + time * 2.6) - 0.78)
        * Math.max(0, Math.sin(v * 15 - height * 15 - time * 3)) * (height > -0.2 && height < 0.24 ? 1.8 : 0);
      const white = Math.min(0.86, (foam * ragged + streak) * edge * strength);
      // Saturated water at the base and trough; paler teal on the lit shoulder, with sparse foam.
      const light = Math.max(0, Math.min(1, (y + 0.28) / 0.7));
      const red = 0.035 + light * 0.09, green = 0.20 + light * 0.19, blue = 0.27 + light * 0.19;
      colours[k] = red + white * (0.91 - red);
      colours[k + 1] = green + white * (0.96 - green);
      colours[k + 2] = blue + white * (0.95 - blue);
      k += 3;
    }
  }
}

/** Smooth normals without computeVertexNormals' per-call scratch objects. */
export function writeRiverFrontNormals(positions: Float32Array, indices: Uint16Array, normals: Float32Array) {
  normals.fill(0);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const ax = positions[b] - positions[a], ay = positions[b + 1] - positions[a + 1], az = positions[b + 2] - positions[a + 2];
    const bx = positions[c] - positions[a], by = positions[c + 1] - positions[a + 1], bz = positions[c + 2] - positions[a + 2];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    normals[a] += nx; normals[a + 1] += ny; normals[a + 2] += nz;
    normals[b] += nx; normals[b + 1] += ny; normals[b + 2] += nz;
    normals[c] += nx; normals[c + 1] += ny; normals[c + 2] += nz;
  }
  for (let i = 0; i < normals.length; i += 3) {
    const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
    if (length < 1e-8) { normals[i] = 0; normals[i + 1] = 1; normals[i + 2] = 0; }
    else { normals[i] /= length; normals[i + 1] /= length; normals[i + 2] /= length; }
  }
}
