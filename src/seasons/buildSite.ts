/**
 * Ground a new house will take: its walls plus the sweep of its door (2026-12-13, DESIGN_DECISIONS "Plan review:
 * spring arrival cinematic and post-housing progression fix"). A player still standing there when the house rose was
 * shut inside its walls or held its door shut, and the resident's move-in waited for them under the input lock for ever.
 */
export interface XZ { x: number; z: number }

export interface BuildSite {
  /** Lot centre and rotation about y (the house group's position and rotation.y). */
  x: number; z: number; heading: number;
  /** House footprint in its own frame (centred). */
  w: number; d: number;
  /** Door in the house frame: its outer face (z) and the widest leaf, as fitted by the designer. */
  doorFront: number; doorWidth: number;
}

export function toLocal(site: BuildSite, p: XZ): XZ {
  const dx = p.x - site.x, dz = p.z - site.z, c = Math.cos(site.heading), s = Math.sin(site.heading);
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

export function toWorld(site: BuildSite, p: XZ): XZ {
  const c = Math.cos(site.heading), s = Math.sin(site.heading);
  return { x: site.x + p.x * c + p.z * s, z: site.z - p.x * s + p.z * c };
}

/** How far in front of the walls the door leaves and a resident crossing them need. */
function frontReach(site: BuildSite, radius: number) {
  return Math.max(site.d / 2, site.doorFront) + site.doorWidth + radius + 0.12;
}

/** True when a body of `radius` at `p` touches the walls, the inside, or the door's sweep. */
export function inBuildSite(site: BuildSite, p: XZ, radius: number, margin = 0.15): boolean {
  const l = toLocal(site, p), m = radius + margin;
  return Math.abs(l.x) <= site.w / 2 + m && l.z >= -site.d / 2 - m && l.z <= frontReach(site, radius) + margin;
}

/** Standing places just outside the site, nearest the front first (where the child watches from). */
export function clearStands(site: BuildSite, radius: number): XZ[] {
  const front = frontReach(site, radius) + 0.7, side = site.w / 2 + radius + 0.75;
  return [
    { x: side, z: front }, { x: -side, z: front }, { x: 0, z: front + 0.5 },
    { x: side, z: 0 }, { x: -side, z: 0 }, { x: side + 0.8, z: front + 0.8 }, { x: -side - 0.8, z: front + 0.8 }
  ].map((p) => toWorld(site, p));
}
