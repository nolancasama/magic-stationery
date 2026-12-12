import * as THREE from "three";
import { FARM, HANAMI_MEADOW } from "../layout.ts";
import type { Season } from "./season.ts";

interface Vertex {
  x: number;
  y: number;
  z: number;
  flap: number;
}

interface Triangle {
  vertices: [Vertex, Vertex, Vertex];
  color: string;
}

const vertex = (x: number, y: number, z: number, flap = 0): Vertex => ({ x, y, z, flap });

function wings(span: number, reach: number, color: string): Triangle[] {
  return [-1, 1].map<Triangle>((side) => ({
    vertices: [vertex(0, 0, -0.045), vertex(span * side, 0.015, reach, span * 0.65), vertex(span * side * 0.34, -0.025, -reach, span * 0.26)],
    color,
  }));
}

const BIRD: Triangle[] = [
  ...wings(0.36, 0.14, "#626d73"),
  { vertices: [vertex(-0.09, 0, -0.18), vertex(0.09, 0, -0.18), vertex(0, 0.045, 0.22)], color: "#d7dad4" },
  { vertices: [vertex(0, 0.11, 0.09), vertex(0, -0.055, 0.09), vertex(0, 0.01, -0.22)], color: "#e2e0d2" },
  { vertices: [vertex(-0.04, 0.045, 0.15), vertex(0.04, 0.045, 0.15), vertex(0, 0.015, 0.27)], color: "#bf8b49" },
];

const INSECT: Triangle[] = [
  ...wings(0.13, 0.055, "#f8edbd"),
  { vertices: [vertex(-0.025, 0, 0.09), vertex(0.025, 0, 0.09), vertex(0, 0.02, -0.13)], color: "#8a6344" },
];

// Birds sit on the farm's east fence rail (2026-12-12 spring layout).
const PERCHES = [-14.8, -12.3, -10.1] as const;
const INSECT_AREAS = [HANAMI_MEADOW, FARM] as const;
const FLIGHT_TIME = 4.6;
const PERCH_X = FARM.maxX + 0.2;
const SCARE_DISTANCE = 2.3;

/** Fixed storage for the river birds and summer insects, all drawn as one small mesh. */
export class AmbientLife {
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly positions: THREE.BufferAttribute;
  private readonly flights = new Float32Array(PERCHES.length);
  private time = 0;

  constructor(root: THREE.Group) {
    const templates = [...PERCHES.flatMap(() => BIRD), ...INSECT_AREAS.flatMap(() => INSECT)];
    const colors = new Float32Array(templates.length * 9);
    const color = new THREE.Color();
    for (const [index, triangle] of templates.entries()) {
      color.set(triangle.color);
      for (let corner = 0; corner < 3; corner++) color.toArray(colors, index * 9 + corner * 3);
    }
    this.positions = new THREE.BufferAttribute(new Float32Array(colors.length), 3).setUsage(THREE.DynamicDrawUsage);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", this.positions);
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    this.mesh.name = "seasons-ambient-life";
    this.mesh.frustumCulled = false;
    root.add(this.mesh);
  }

  update(dt: number, player: THREE.Vector3, season: Season, wind: number) {
    this.time += dt;
    let offset = 0;
    for (const [index, perchZ] of PERCHES.entries()) {
      const near = (player.x - PERCH_X) ** 2 + (player.z - perchZ) ** 2 < SCARE_DISTANCE ** 2;
      const previous = this.flights[index];
      const flight = near || previous > 0 ? (previous + dt) % FLIGHT_TIME : 0;
      this.flights[index] = flight < previous && !near ? 0 : flight;
      const progress = this.flights[index] / FLIGHT_TIME;
      const angle = progress * Math.PI * 2;
      const lift = Math.sin(Math.PI * progress);
      const x = PERCH_X + (1 - Math.cos(angle)) * (1.1 + wind * 0.2);
      const z = perchZ + Math.sin(angle) * (index % 2 ? 1.4 : -1.4);
      const heading = progress ? Math.atan2(Math.sin(angle), Math.cos(angle) * (index % 2 ? 1 : -1)) : 0.6 + index * 0.85;
      const flap = progress ? Math.sin(this.time * 28 + index) : -0.35;
      offset = this.pose(BIRD, offset, x, 0.21 + lift * (1.5 + index * 0.19), z, heading, flap, 0.88 + index * 0.08);
    }
    if (season === "summer") {
      for (const [index, area] of INSECT_AREAS.entries()) {
        const phase = this.time * (1.8 + wind * 0.36) + index * 2.3;
        const x = (area.minX + area.maxX) / 2 + Math.sin(phase) * 0.65;
        const z = (area.minZ + area.maxZ) / 2 + Math.cos(phase * 0.8) * 0.55;
        offset = this.pose(INSECT, offset, x, 0.66 + Math.sin(phase * 1.3) * 0.16, z, phase, Math.sin(this.time * 70), 1);
      }
    }
    this.positions.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, offset);
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }

  private pose(template: Triangle[], offset: number, x: number, y: number, z: number, heading: number, flap: number, scale: number) {
    const sin = Math.sin(heading);
    const cos = Math.cos(heading);
    for (const { vertices } of template) {
      for (const point of vertices) {
        this.positions.setXYZ(offset++,
          x + (point.x * cos + point.z * sin) * scale,
          y + (point.y + point.flap * flap) * scale,
          z + (point.z * cos - point.x * sin) * scale);
      }
    }
    return offset;
  }
}
