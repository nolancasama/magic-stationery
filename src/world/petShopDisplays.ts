/** The Pet Shop's two displays, in the storefront's building-local coordinates. */
import * as THREE from "three";
import { worldBasicMaterial, type RestoreUniforms } from "./materials.ts";
import type { Rect } from "./nav.ts";
import { Parts, type At, type V3 } from "./parts.ts";

type Point = readonly [number, number, number];
type DisplayProp = {
  name: string;
  position: Point;
  /** Euler angles; these props retain the facade's orientation inside the room. */
  rotation: Point;
  color: string;
} & (
  | { shape: "box"; size: readonly [number, number, number] }
  | { shape: "roundedBox"; size: readonly [number, number, number]; radius: number }
  | { shape: "cylinder"; size: readonly [number, number, number]; segments: number }
);

/** A rigid transform only: the room must retain the display sizes and proportions. */
export interface PetShopDisplayPlacement {
  x?: number;
  y?: number;
  z?: number;
  rotation?: number;
}

export const PET_SHOP_WINDOW_LAYOUT = {
  frontZ: 1.5,
  centers: [-2.1, 2.1],
  centerY: 1.225,
  bottom: 0.55,
  top: 1.9,
  width: 2.2,
  height: 1.3,
  trim: "#588879"
} as const;

/** Includes every shelf/sill, supply and decoration visible in the storefront. */
export const PET_SHOP_DISPLAY_PROPS = [
  { name: "west-shelf", shape: "box", size: [2.12, 0.05, 0.33], position: [-2.1, 0.58, 1.4], rotation: [0, 0, 0], color: "#b99871" },
  { name: "east-shelf", shape: "box", size: [2.12, 0.05, 0.33], position: [2.1, 0.58, 1.4], rotation: [0, 0, 0], color: "#b99871" },
  { name: "perch-post", shape: "cylinder", size: [0.045, 0.065, 0.95], segments: 8, position: [-2.1, 1.08, 1.4], rotation: [0, 0, 0], color: "#b68a5b" },
  { name: "perch-bar", shape: "box", size: [0.92, 0.06, 0.08], position: [-2.1, 1.54, 1.4], rotation: [0, 0, 0], color: "#b68a5b" },
  { name: "bowl", shape: "cylinder", size: [0.17, 0.13, 0.11], segments: 12, position: [-2.65, 0.67, 1.4], rotation: [0, 0, 0], color: "#e8b76c" },
  { name: "cushion", shape: "roundedBox", size: [1.05, 0.24, 0.28], radius: 0.1, position: [2.1, 0.73, 1.4], rotation: [0, 0, 0], color: "#e5a49b" },
  { name: "cushion-pad", shape: "roundedBox", size: [0.78, 0.12, 0.25], radius: 0.06, position: [2.1, 0.87, 1.4], rotation: [0, 0, 0], color: "#f5d1b7" }
] as const satisfies readonly DisplayProp[];

/** Map the facade coordinate system onto a room wall without mirroring the displays. */
export function petShopDisplayPoint(position: Point, placement: PetShopDisplayPlacement = {}): V3 {
  const [x, y, z] = position;
  const angle = placement.rotation ?? 0;
  const c = Math.cos(angle), s = Math.sin(angle);
  return [c * x + s * z + (placement.x ?? 0), y + (placement.y ?? 0), -s * x + c * z + (placement.z ?? 0)];
}

function pose(position: Point, rotation: Point, placement: PetShopDisplayPlacement): At {
  return { p: petShopDisplayPoint(position, placement), r: [rotation[0], rotation[1] + (placement.rotation ?? 0), rotation[2]] };
}

/** Append to the caller's static Parts so the displays cost no separate opaque draw calls. */
export function buildPetShopDisplays(parts: Parts, placement: PetShopDisplayPlacement = {}): void {
  for (const prop of PET_SHOP_DISPLAY_PROPS) {
    const [a, b, c] = prop.size;
    const at = pose(prop.position, prop.rotation, placement);
    if (prop.shape === "cylinder") parts.cyl(a, b, c, prop.color, at, prop.segments);
    else if (prop.shape === "roundedBox") parts.rbox(a, b, c, prop.radius, prop.color, at);
    else parts.box(a, b, c, prop.color, at);
  }
}

/** Identical four-rail frames on both sides; their boxes have visible inward faces. */
export function buildPetShopWindowFrames(parts: Parts, placement: PetShopDisplayPlacement = {}, fittedJoints = false): void {
  const w = PET_SHOP_WINDOW_LAYOUT;
  for (const wx of w.centers) {
    // Interior jambs end at the rails, avoiding doubled coplanar corner faces.
    // Preserve the established town facade geometry by default.
    for (const x of [wx - 1.1, wx + 1.1]) parts.box(0.08, fittedJoints ? 1.27 : 1.39, 0.1, w.trim, pose([x, w.centerY, w.frontZ + 0.015], [0, 0, 0], placement));
    for (const y of [w.bottom, w.top]) parts.box(2.28, 0.08, 0.14, w.trim, pose([wx, y, w.frontZ + 0.015], [0, 0, 0], placement));
  }
}

/** The exterior's original recess backings; the walkable interior has real open windows. */
export function buildPetShopDisplayBackdrops(parts: Parts): void {
  const w = PET_SHOP_WINDOW_LAYOUT;
  for (const x of w.centers) parts.box(w.width, w.height, 0.035, "#d5e8df", { p: [x, w.centerY, w.frontZ - 0.28] });
}

/** Shelf footprints, using the same dimensions/placement as the visible display geometry. */
export function petShopDisplayObstacles(placement: PetShopDisplayPlacement = {}): Rect[] {
  return PET_SHOP_DISPLAY_PROPS.filter((prop) => prop.name.endsWith("-shelf")).map((prop) => {
    const [width, , depth] = prop.size;
    const [x, , z] = prop.position;
    const corners = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => petShopDisplayPoint([x + sx * width / 2, 0, z + sz * depth / 2], placement)));
    return {
      minX: Math.min(...corners.map((p) => p[0])), maxX: Math.max(...corners.map((p) => p[0])),
      minZ: Math.min(...corners.map((p) => p[2])), maxZ: Math.max(...corners.map((p) => p[2]))
    };
  });
}

/** Both windows in one transparent draw call, inset from all frame surfaces. */
export function petShopDisplayGlass(uniforms: RestoreUniforms, placement: PetShopDisplayPlacement = {}): THREE.Mesh {
  const w = PET_SHOP_WINDOW_LAYOUT;
  const panes = new Parts();
  for (const x of w.centers) panes.plane(2.12, 1.25, "#ffffff", pose([x, w.centerY, w.frontZ + 0.005], [0, 0, 0], placement));
  const material = worldBasicMaterial({ color: "#d5e8df", side: THREE.DoubleSide, transparent: true, opacity: 0.08, depthWrite: false }, uniforms);
  // The panes have no thickness; one pass draws either face without doubling the draw cost.
  material.forceSinglePass = true;
  const glass = panes.mesh(material);
  glass.name = "pet-shop-display-glass";
  glass.renderOrder = 1;
  return glass;
}
