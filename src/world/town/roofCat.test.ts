import { describe, expect, it } from "vitest";
import { PET_SHOP } from "../areas/townLayout.ts";
import { roofY } from "./roofCat.ts";

describe("roof height", () => {
  it("computes the original house roof heights", () => {
    expect(roofY(2.7)).toBeCloseTo(3.4);
    expect(roofY(4.45)).toBeCloseTo(2.3);
  });

  it("computes the shop's south roof slope", () => {
    const halfDepth = PET_SHOP.d / 2 + PET_SHOP.roof.overhang;
    expect(roofY(PET_SHOP.at.z, true)).toBeCloseTo(PET_SHOP.roof.eave + PET_SHOP.roof.rise);
    expect(roofY(PET_SHOP.at.z + halfDepth, true)).toBeCloseTo(PET_SHOP.roof.eave);
    expect(roofY(PET_SHOP.at.z + halfDepth * 0.45, true)).toBeCloseTo(PET_SHOP.roof.eave + PET_SHOP.roof.rise * 0.55);
  });
});
