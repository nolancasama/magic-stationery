import * as THREE from "three";
import { BEDS, BIKES, BUS_STOP, type P2 } from "../world/areas/townLayout.ts";
import { petShopOpen, postGameOpen, type SaveData } from "./save.ts";
import type { TownActivity } from "./town/activities.ts";

export const CAT_OWNER_STATION: P2 = { x: -14.6, z: 5.4 };

export type TownSpotId = `flowers${0 | 1 | 2 | 3 | 4 | 5}` | "bus" | "cat" | "bike";

export interface TownSpot {
  id: TownSpotId;
  activity: TownActivity;
  index: number;
  anchor: () => P2;
  radius: number;
  prompt: { en: string; ja: string };
  promptHeight: number;
  hotspot: THREE.Mesh;
  available: (save: SaveData) => boolean;
}

export function createTownSpots(catOwner: () => P2): TownSpot[] {
  const geometry = new THREE.BoxGeometry();
  const material = new THREE.MeshBasicMaterial({ visible: false });
  function spot(id: TownSpotId, activity: TownActivity, index: number, anchor: () => P2,
    radius: number, prompt: TownSpot["prompt"], size: [number, number, number], promptHeight: number): TownSpot {
    const hotspot = new THREE.Mesh(geometry, material);
    hotspot.userData.townSpot = id;
    hotspot.scale.set(...size);
    return { id, activity, index, anchor, radius, prompt, promptHeight, hotspot,
      available: id === "cat" ? (save) => postGameOpen(save) && !petShopOpen(save) : postGameOpen };
  }
  const beds = BEDS.map(([x, z, w, d], index) => {
    const anchor = { x, z };
    return spot(`flowers${index}` as TownSpotId, "flowers", index, () => anchor, 1.65,
      { en: "Make Flowers!", ja: "おはなを つくろう！" }, [w, 0.26, d], 0.45);
  });
  const [x, z] = BIKES[0];
  const parkedBike = { x, z };
  return [
    ...beds,
    spot("bus", "bus", 0, () => BUS_STOP, 2.0, { en: "Make a Bus!", ja: "バスを つくろう！" }, [1.65, 0.85, 0.55], 1.12),
    spot("cat", "cat", 0, catOwner, 1.65, { en: "Talk to Mrs. Neko", ja: "ねこさんと はなす" }, [0.82, 1.65, 0.75], 1.95),
    spot("bike", "bike", 0, () => parkedBike, 1.55, { en: "Make a Bicycle!", ja: "じてんしゃを つくろう！" }, [1.5, 0.95, 0.7], 1.15)
  ];
}
