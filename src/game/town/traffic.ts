import { PAVEMENT, STREET } from "../../world/areas/townLayout.ts";

export const SOUTH_LANE_Z = (STREET.z + STREET.maxZ) / 2;
export const NORTH_LANE_Z = (STREET.minZ + STREET.z) / 2;
export const BUS_KERB_Z = PAVEMENT.south.minZ;
export const STREET_X = { minX: STREET.minX, maxX: STREET.maxX };

type Owner = "bus" | "bike";
type Span = { minX: number; maxX: number };

/** Reservations last until release, including while vehicle updates are suspended. */
export function makeTownTraffic() {
  const spans = new Map<Owner, Span>();
  return {
    request(owner: Owner, span: Span, _now: number): boolean {
      const { minX, maxX } = span;
      if (!Number.isFinite(minX) || !Number.isFinite(maxX) || minX > maxX) return false;
      const other = spans.get(owner === "bus" ? "bike" : "bus");
      if (other && minX <= other.maxX && maxX >= other.minX) return false;
      spans.set(owner, { minX, maxX });
      return true;
    },
    release(owner: Owner): void { spans.delete(owner); },
    held(owner: Owner): boolean { return spans.has(owner); }
  };
}

export const townTraffic = makeTownTraffic();
