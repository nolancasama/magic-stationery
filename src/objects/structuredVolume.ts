/**
 * Structural reconstruction for drawn objects whose physical form is not one
 * extruded or inflated silhouette (2026-12-19 plan "2D-to-3D for school, sport
 * and furniture objects"): chairs and desks (separate seat/top, backrest and
 * legs), the racket (rounded frame, handle, open strung head) and the hoop
 * (circular rim with an open centre and a net).
 *
 * Frozen interface (drawnVolume.ts calls it; keep the signature):
 * - `raw` is the drawing rendered without automatic fill (openings intact),
 *   `filled` the same drawing with the soft auto-fill, both the same size.
 * - Return null whenever the drawing cannot be reconstructed believably; the
 *   caller then keeps the flat drawing.
 * - The result must satisfy drawnVolume's acceptance checks (ok, texture,
 *   properties, closed manifold parts, triangles <= maxTriangles, finite
 *   positive dimensions). Positions use the engine's convention (metres from
 *   metersPerPixel, +y up, bottom at y = 0); volumeMesh fits and scales them.
 * - `alphaTest` / `doubleSided` ask volumeMesh for a cut-out material (open
 *   nets and string beds whose texture keeps real transparency).
 */
import type { ConversionResult, RasterImage } from "../vendor/draw-to-3d/types";

export const STRUCTURED_CATEGORIES: ReadonlySet<string> = new Set(["chair", "desk", "racket", "hoop"]);

export interface StructuredResult {
  result: ConversionResult;
  alphaTest?: number;
  doubleSided?: boolean;
}

export function reconstructStructured(
  _input: { raw: RasterImage; filled: RasterImage },
  _category: string,
  _maxTriangles: number
): StructuredResult | null {
  return null;
}
