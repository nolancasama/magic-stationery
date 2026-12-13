/**
 * Offset the model so the lowest seated contact rests on the surface. All
 * proportions are model-local; the surface and root heights are world-local.
 * Using both pelvis and leg/foot contact supports skirts and every cast scale.
 */
export function seatedOffset(surfaceY: number, rootY: number, scale: number,
  pelvisBottom: number, hipHeight: number, legBottomFromHip: number): number {
  return surfaceY - rootY - Math.min(pelvisBottom, hipHeight + legBottomFromHip) * scale;
}
