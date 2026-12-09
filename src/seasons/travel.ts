import * as THREE from "three";
import type { View } from "../world/areas/room.ts";
import { Parts } from "../world/parts.ts";
import type { DrawnBus } from "../world/town/bus.ts";
import { addSky, countryScene, SceneAssets } from "./scenery.ts";

const ROAD_START = 34;
const ROAD_END = -31;
const BUS_LANE = 0.78;

/** An uninterrupted side view of the child's bus, passing fields backed by two low-poly ridges. */
export class SeasonsTravel {
  readonly scene = countryScene();
  readonly root = new THREE.Group();
  private readonly assets = new SceneAssets();
  private readonly view: View = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  private lastX = ROAD_START;

  constructor(private readonly bus: DrawnBus) {
    this.root.name = "seasons-countryside-travel";
    this.scene.add(this.root);
    this.scene.fog = new THREE.Fog("#dfefe9", 31, 155);
    addSky(this.root, this.assets, [
      [-59, 20, -55, 26], [-25, 18, -64, 31], [11, 21, -76, 33], [55, 18, -60, 40]
    ]);

    const landscape = new Parts();
    landscape.box(250, 0.22, 147, "#a7bc80", { p: [0, -0.125, -30] });
    landscape.box(126, 0.07, 4.55, "#777f81", { p: [0, -0.034, -0.1] });
    for (const side of [-1, 1]) {
      landscape.box(126, 0.027, 0.45, "#bac09b", { p: [0, -0.009, -0.1 + side * 2.47] });
      landscape.box(126, 0.01, 0.053, "#f0eee0", { p: [0, 0.011, -0.1 + side * 2.15] });
    }
    for (let x = -61; x <= 61; x += 2.45) {
      landscape.box(1.08, 0.012, 0.048, "#eee6cc", { p: [x, 0.014, -0.16] });
    }
    const greens = ["#96af77", "#b2bd74", "#bbc585", "#aab67f"];
    const plots = [
      [-38, -9.2, 18.8, 9.6], [-9, -8.8, 28.0, 8.6], [18, -8.8, 22.0, 8.4], [39, -9.2, 18.3, 9.6],
      [-39, -20.0, 22.3, 9.4], [-13.5, -19.0, 25.3, 8.3], [10.5, -21.4, 20.8, 12.0], [39, -19.5, 33.9, 8.6],
      [-40, 7.5, 16.6, 7.8], [-11.3, 7.1, 31.7, 7.4], [19.2, 7.5, 23.3, 8.2], [45, 8.1, 26.3, 8.8]
    ] as const;
    for (const [i, [x, z, w, d]] of plots.entries()) {
      landscape.box(w, 0.072, d, "#9fa777", { p: [x, 0.022, z] });
      for (let row = -d / 2 + 0.35; row < d / 2 - 0.2; row += 0.64) {
        landscape.box(w - 0.5, 0.07, 0.4, greens[i % greens.length], { p: [x, 0.067, z + row] });
      }
    }
    for (const [i, x] of [-46, -29, -25, -4, 0, 3, 29, 49, 53].entries()) {
      const z = -29.5 - (i % 3) * 1.5;
      landscape.cyl(0.1, 0.16, 1.2, "#76816d", { p: [x, 0.6, z] }, 6);
      landscape.sphere(1.0, i % 2 ? "#89a175" : "#759376", { p: [x, 1.48, z], s: [0.94, 1.16, 0.94] }, 7, 4);
    }
    const fieldMesh = landscape.mesh(this.assets.own(new THREE.MeshLambertMaterial({ vertexColors: true })));
    this.assets.own(fieldMesh.geometry);
    this.root.add(fieldMesh);

    const ridges = new Parts();
    this.ridge(ridges, -72, [[-93, 5], [-72, 10], [-48, 7], [-24, 19], [-4, 8], [14, 12], [37, 5], [53, 14], [79, 9], [101, 4]], "#95abb5", "#a9bbc2");
    this.ridge(ridges, -48, [[-82, 3], [-59, 7], [-32, 4], [-11, 9], [14, 5], [31, 11], [45, 7], [68, 10], [90, 2]], "#85a091", "#a4b699");
    const ridgeMesh = ridges.mesh(this.assets.own(new THREE.MeshBasicMaterial({ vertexColors: true })));
    this.assets.own(ridgeMesh.geometry);
    this.root.add(ridgeMesh);
  }

  /** Attach after the transition fade, so the same mesh stays visible at its stop until departure. */
  update(progress: number): View {
    const bus = this.bus;
    if (bus.root.parent !== this.root) this.root.add(bus.root);
    const t = THREE.MathUtils.clamp(progress, 0, 1);
    const x = THREE.MathUtils.lerp(ROAD_START, ROAD_END, t);
    bus.root.visible = true;
    bus.pose(x, BUS_LANE, 0, Math.abs(this.lastX - x));
    this.lastX = x;
    const center = bus.root.position.x;
    this.view.pos.set(center - 5.7 + t * 1.5, 5.1, 12.55);
    this.view.look.set(center - 1.55, 1.6, -2.25);
    return this.view;
  }

  /** Release the landscape and let the destination reattach the original bus mesh. */
  dispose() {
    if (this.bus.root.parent === this.root) this.bus.root.removeFromParent();
    this.root.removeFromParent();
    this.root.clear();
    this.assets.dispose();
  }

  private ridge(parts: Parts, z: number, profile: readonly [number, number][], shade: string, sun: string) {
    const triangle = (a: number[], b: number[], c: number[], color: string) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute([...a, ...b, ...c], 3));
      parts.add(geometry, color);
    };
    for (let i = 1; i < profile.length; i++) {
      const [ax, ay] = profile[i - 1], [bx, by] = profile[i];
      const ridge = [bx, by, z], crest = [ax, ay, z];
      const low = [ax - 1.6, -0.05, z + 8], next = [bx - 1.6, -0.05, z + 8];
      triangle(low, next, ridge, shade);
      triangle(low, ridge, crest, sun);
    }
  }
}
