/** Roof height calculation shared by town pet routes. */
import { HOUSES, PET_SHOP } from "../areas/townLayout.ts";

const [, HZ, , HD] = HOUSES[0];
/** The house's gable (town.ts `neighbour`): eaves at 2.3 m, rise 1.1 m, roof depth d + 0.5. */
const EAVE_Y = 2.3, RISE = 1.1, HALF_DEPTH = (HD + 0.5) / 2;

/** Height of the street-facing (south) roof slope at z. */
export function roofY(z: number, petShop = false): number {
  const centre = petShop ? PET_SHOP.at.z : HZ;
  const depth = petShop ? PET_SHOP.d / 2 + PET_SHOP.roof.overhang : HALF_DEPTH;
  const eave = petShop ? PET_SHOP.roof.eave : EAVE_Y;
  const rise = petShop ? PET_SHOP.roof.rise : RISE;
  const t = Math.min(1, Math.max(0, (z - centre) / depth));
  return eave + rise * (1 - t);
}
