/**
 * Hana's bicycle loop through town (2026-12-04 postgame): out of the parking spot by the
 * Stationery Store heading east, into the north lane (the left-hand lane heading +x), a wide
 * U-turn past the Graphics Shop, west in the south lane (left-hand heading -x), back across
 * just east of the town lane and along the shop front into the same spot, now facing west.
 * (Vending machines stand west of the spot, so it is always entered from the east; Hana turns
 * the bike round by hand before the next ride.) The curve is the rear hub's path.
 */
import * as THREE from "three";
import { BIKES } from "../../world/areas/townLayout.ts";
import { NORTH_LANE_Z, SOUTH_LANE_Z } from "../town/traffic.ts";

export const PARK_CENTRE = { x: BIKES[0][0], z: BIKES[0][1] };

/** Rear hub when parked facing east (+1) or west (-1): the bike stays centred on its spot. */
export function parkingHub(wheelbase: number, facing: 1 | -1 = 1) {
  return { x: PARK_CENTRE.x - facing * wheelbase / 2, z: PARK_CENTRE.z };
}

function arc(cx: number, cz: number, r: number, from: number, to: number, n: number): [number, number][] {
  return Array.from({ length: n }, (_, i) => {
    const a = from + (to - from) * (i / (n - 1));
    return [cx + r * Math.cos(a), cz + r * Math.sin(a)] as [number, number];
  });
}

export function bikeRoute(wheelbase: number): THREE.CatmullRomCurve3 {
  const out = parkingHub(wheelbase, 1), home = parkingHub(wheelbase, -1);
  const N = NORTH_LANE_Z, S = SOUTH_LANE_Z, mid = (N + S) / 2, r = (S - N) / 2;
  const pts: [number, number][] = [
    [out.x, out.z], [out.x + 0.9, out.z + 0.05], [-2.6, 5.25], [-2.0, 6.1], [-1.2, N], [3, N], [12.6, N],
    // The U-turn: a half circle across both lanes.
    ...arc(13.4, mid, r, -Math.PI / 2, Math.PI / 2, 7).slice(1, -1),
    [12.6, S], [2.5, S], [0.4, S], [-0.3, 7.3], [-0.7, 6.2], [-1.6, 5.3], [-2.6, 5.0], [home.x + 0.9, home.z + 0.03], [home.x, home.z]
  ];
  return new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, "centripetal");
}

/** How much to slow at s metres along the route (1 = full speed): ease off through bends. */
export function bendFactor(curve: THREE.CatmullRomCurve3, s: number, length = curve.getLength()): number {
  const u = (d: number) => Math.min(1, Math.max(0, d / length));
  const a = curve.getTangentAt(u(s)), b = curve.getTangentAt(u(s + 1.8));
  const turn = Math.acos(Math.min(1, Math.max(-1, a.dot(b))));
  return Math.max(0.45, 1 - turn * 0.6);
}
