import { describe, expect, it } from "vitest";
import { PET_SHOP } from "../areas/townLayout.ts";
import { CAT_REST, CAT_WALK, PET_CAT_REST, PET_CAT_WALK, roofY } from "./roofCat.ts";

describe("Mrs. Neko's roof cat", () => {
  it("keeps its original house station and roof heights while the shop is closed", () => {
    expect(CAT_REST.x).toBeGreaterThan(CAT_WALK.minX);
    expect(CAT_REST.x).toBeLessThan(CAT_WALK.maxX);
    expect(roofY(2.7)).toBeCloseTo(3.4);
    expect(roofY(4.45)).toBeCloseTo(2.3);
  });

  it("uses only the east half of the shop's south roof slope", () => {
    const halfDepth = PET_SHOP.d / 2 + PET_SHOP.roof.overhang;
    expect(PET_CAT_WALK.minX).toBeGreaterThan(PET_SHOP.at.x);
    expect(PET_CAT_WALK.maxX).toBeLessThan(PET_SHOP.at.x + PET_SHOP.w / 2 + PET_SHOP.roof.overhang);
    expect(PET_CAT_REST.x).toBeGreaterThan(PET_CAT_WALK.minX);
    expect(PET_CAT_REST.x).toBeLessThan(PET_CAT_WALK.maxX);
    expect(PET_CAT_REST.z).toBeGreaterThan(PET_SHOP.at.z);
    expect(PET_CAT_REST.z).toBeLessThan(PET_SHOP.at.z + halfDepth);
    expect(roofY(PET_SHOP.at.z, true)).toBeCloseTo(PET_SHOP.roof.eave + PET_SHOP.roof.rise);
    expect(roofY(PET_SHOP.at.z + halfDepth, true)).toBeCloseTo(PET_SHOP.roof.eave);
    expect(roofY(PET_CAT_REST.z, true)).toBeCloseTo(PET_SHOP.roof.eave + PET_SHOP.roof.rise * 0.55);
  });
});
