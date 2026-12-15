/** Door geometry in the house's x/z frame; angles are bearings from +x toward +z. */
export interface DoorClearance {
  hingeX: number; hingeZ: number; width: number;
  closedAngle: number; openAngle: number;
  left: number; right: number; front: number;
  mechanism: "hinge" | "slide" | "lift";
  thickness: number; height: number;
}
export interface DoorCircle { x: number; z: number; radius: number }
export const easedDoorAmount = (progress: number) => progress * progress * (3 - 2 * progress);

/** One animation step; occupied closing sectors pause without a timer or a fresh sweep. */
export function stepDoor(d: DoorClearance, progress: number, requestOpen: boolean, dt: number, circles: readonly DoorCircle[]) {
  const next = Math.max(0, Math.min(1, progress + (requestOpen ? 1 : -1) * dt * 2.4));
  const amount = easedDoorAmount(next), previous = easedDoorAmount(progress);
  const blocked = next < progress ? circles.some((c) => doorOccupied(d, c)) : next > progress && circles.some((c) =>
    (d.mechanism === "slide" && doorOccupied(d, c)) || circleInDoorSector(d, c,
      d.closedAngle + (d.openAngle - d.closedAngle) * previous,
      d.closedAngle + (d.openAngle - d.closedAngle) * amount) || circleTouchesDoor(d, c, amount));
  return { progress: blocked ? progress : next, blocked };
}

export function circleTouchesSegment(c: DoorCircle, ax: number, az: number, bx: number, bz: number, padding = 0) {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((c.x - ax) * dx + (c.z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(c.x - ax - t * dx, c.z - az - t * dz) <= c.radius + padding;
}

/** Exact circle/sector overlap: interior, circular arc, and both radial edges. */
export function circleInDoorSector(d: DoorClearance, c: DoorCircle, from = d.closedAngle, to = d.openAngle) {
  if (d.mechanism !== "hinge") return false;
  const low = Math.min(from, to), high = Math.max(from, to);
  const dx = c.x - d.hingeX, dz = c.z - d.hingeZ;
  const a = Math.atan2(dz, dx);
  const insideAngle = [a - 2 * Math.PI, a, a + 2 * Math.PI].some((v) => v >= low && v <= high);
  if (insideAngle && Math.hypot(dx, dz) <= d.width + c.radius + d.thickness / 2) return true;
  return [from, to].some((v) => circleTouchesSegment(c, d.hingeX, d.hingeZ,
    d.hingeX + Math.cos(v) * d.width, d.hingeZ + Math.sin(v) * d.width, d.thickness / 2));
}

export function circleInDoorway(d: DoorClearance, c: DoorCircle) {
  const x = Math.max(d.left, Math.min(d.right, c.x));
  const z = Math.max(d.front - 0.16, Math.min(d.front + 0.16, c.z));
  return Math.hypot(c.x - x, c.z - z) <= c.radius;
}

export function doorOccupied(d: DoorClearance, c: DoorCircle) {
  if (d.mechanism === "slide") {
    const direction = Math.cos(d.closedAngle);
    const tip = d.hingeX + direction * (2 * d.width + 0.06);
    const x = Math.max(Math.min(d.hingeX, tip), Math.min(Math.max(d.hingeX, tip), c.x));
    const z = Math.max(d.front - 0.16, Math.min(d.front + 0.16, c.z));
    return Math.hypot(c.x - x, c.z - z) <= c.radius;
  }
  return circleInDoorway(d, c) || circleInDoorSector(d, c);
}

/** The whole straight crossing must clear the current leaf, not just its centre. */
export function doorAllowsPassage(d: DoorClearance, amount: number, radius: number) {
  if (d.right - d.left < 2 * radius + 0.02) return false;
  if (d.mechanism !== "hinge") return amount >= 0.99;
  const angle = d.closedAngle + (d.openAngle - d.closedAngle) * amount;
  const tip = d.hingeX + Math.cos(angle) * d.width;
  const centre = (d.left + d.right) / 2;
  return centre - Math.max(d.hingeX, tip) > radius + d.thickness / 2 + 0.01 ||
    Math.min(d.hingeX, tip) - centre > radius + d.thickness / 2 + 0.01;
}

export function circleTouchesDoor(d: DoorClearance, c: DoorCircle, amount: number) {
  if (d.mechanism === "lift") return amount < 0.99 && circleInDoorway(d, c);
  if (d.mechanism === "slide") {
    const direction = Math.cos(d.closedAngle);
    const anchor = d.hingeX + direction * amount * (d.width + 0.06);
    const z = d.hingeZ + Math.min(1, amount * 5) * d.thickness;
    return circleTouchesSegment(c, anchor, z, anchor + direction * d.width, z, d.thickness / 2);
  }
  const angle = d.closedAngle + (d.openAngle - d.closedAngle) * amount;
  return circleTouchesSegment(c, d.hingeX, d.hingeZ,
    d.hingeX + Math.cos(angle) * d.width, d.hingeZ + Math.sin(angle) * d.width, d.thickness / 2);
}

/** A swept walker against a stationary leaf, including its thickness. */
export function segmentTouchesDoor(d: DoorClearance, start: DoorCircle, end: { x: number; z: number }, amount: number) {
  if (d.mechanism !== "hinge") return false;
  const angle = d.closedAngle + (d.openAngle - d.closedAngle) * amount;
  const tip = { x: d.hingeX + Math.cos(angle) * d.width, z: d.hingeZ + Math.sin(angle) * d.width };
  const cross = (ax: number, az: number, bx: number, bz: number) => ax * bz - az * bx;
  const dx = end.x - start.x, dz = end.z - start.z, lx = tip.x - d.hingeX, lz = tip.z - d.hingeZ;
  const denom = cross(dx, dz, lx, lz);
  if (Math.abs(denom) > 1e-9) {
    const x = d.hingeX - start.x, z = d.hingeZ - start.z;
    const t = cross(x, z, lx, lz) / denom, u = cross(x, z, dx, dz) / denom;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true;
  }
  const padding = d.thickness / 2;
  return circleTouchesSegment(start, d.hingeX, d.hingeZ, tip.x, tip.z, padding) ||
    circleTouchesSegment({ ...end, radius: start.radius }, d.hingeX, d.hingeZ, tip.x, tip.z, padding) ||
    circleTouchesSegment({ x: d.hingeX, z: d.hingeZ, radius: start.radius }, start.x, start.z, end.x, end.z, padding) ||
    circleTouchesSegment({ ...tip, radius: start.radius }, start.x, start.z, end.x, end.z, padding);
}

/** Detour on the starting side, beyond even the fully opened leaf. */
export function doorDetour(d: DoorClearance, start: DoorCircle, end: { x: number; z: number }, amount: number) {
  if (amount <= 0 || d.mechanism !== "hinge" ||
    ![amount, 1].some((a) => segmentTouchesDoor(d, start, end, a))) return null;
  for (const x of [start.x, end.x]) {
    const point = { x, z: d.front + d.width + start.radius + 0.35 };
    if ([amount, 1].every((a) => !segmentTouchesDoor(d, start, point, a) &&
      !segmentTouchesDoor(d, { ...point, radius: start.radius }, end, a))) return point;
  }
  return null;
}
