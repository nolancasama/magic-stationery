/** One south-facing entrance, used at full size in the zoo and uniformly scaled in town. */
import * as THREE from "three";
import { worldBasicMaterial, worldMaterial, type RestoreUniforms } from "./materials.ts";
import { Parts } from "./parts.ts";
import { signTexture } from "./signs.ts";

export const ZOO_ENTRANCE = {
  post: { width: 0.19, depth: 0.28, height: 2.32 },
  cap: { height: 0.12, overhang: 0.03 },
  arch: { y: 2.18, height: 0.16, depth: 0.2 },
  bracket: { xFraction: 0.32, width: 0.065, height: 0.29, depth: 0.22, y: 2.385, z: 0.01 },
  sign: { widthFraction: 0.76, height: 0.62, depth: 0.14, y: 2.68, z: 0.07, lean: 0.35, faceClearance: 0.006 },
  palette: { wood: "#895c49", rail: "#b18467", board: "#78a962", paper: "#fff8e1", lettering: "#5d4037" },
  lettering: "ZOO",
  font: 'bold 44px "Arial Rounded MT Bold", "Hiragino Maru Gothic ProN", "Segoe UI", Arial, sans-serif'
} as const;

/** The opening is `gap` before scaling; its centre is the origin and its front faces +z. */
export function buildZooEntrance(opts: { scale: number; gap: number; uniforms?: RestoreUniforms }) {
  const { post, cap, arch, bracket, sign, palette } = ZOO_ENTRANCE;
  const parts = new Parts();
  const postX = opts.gap / 2 + post.width / 2;
  for (const side of [-1, 1]) {
    parts.rbox(post.width, post.height, post.depth, 0.035, palette.wood, { p: [side * postX, post.height / 2, 0] }, 1);
    // Caps meet the posts at their ends instead of sharing their top faces.
    parts.rbox(post.width + cap.overhang * 2, cap.height, post.depth + cap.overhang * 2, 0.025, palette.rail,
      { p: [side * postX, post.height + cap.height / 2, 0] }, 1);
  }
  parts.rbox(opts.gap + post.width * 2, arch.height, arch.depth, 0.035, palette.rail, { p: [0, arch.y, 0] }, 1);
  const boardWidth = opts.gap * sign.widthFraction;
  // Short back brackets end inside the board's back. The beam and posts stay below/around it.
  for (const side of [-1, 1]) parts.box(bracket.width, bracket.height, bracket.depth, palette.wood,
    { p: [side * boardWidth * bracket.xFraction, bracket.y, bracket.z] });
  parts.rbox(boardWidth, sign.height, sign.depth, 0.045, palette.board, { p: [0, sign.y, sign.z], r: [-sign.lean, 0, 0] }, 1);
  const structure = parts.mesh(worldMaterial({}, opts.uniforms));
  structure.name = "Zoo entrance posts, arch and signboard";

  const faceWidth = boardWidth - 0.10;
  const faceHeight = sign.height - 0.08;
  const map = signTexture(ZOO_ENTRANCE.lettering, {
    w: 448, h: 88, bg: palette.paper, fg: palette.lettering, border: palette.board, font: ZOO_ENTRANCE.font
  });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(faceWidth, faceHeight), worldBasicMaterial({ map, transparent: true }, opts.uniforms));
  const front = sign.depth / 2 + sign.faceClearance;
  face.position.set(0, sign.y + Math.sin(sign.lean) * front, sign.z + Math.cos(sign.lean) * front);
  face.rotation.x = -sign.lean;
  face.name = "Zoo entrance ZOO sign";

  const root = new THREE.Group();
  root.name = "zooEntrance";
  root.add(structure, face);
  root.scale.setScalar(opts.scale);
  return { root, structure, sign: face };
}
