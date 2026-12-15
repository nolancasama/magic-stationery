import * as THREE from "three";
import { LAND, MAIN_ROAD, PAVEMENT } from "../layout.ts";
import { FARM_PATHS, type Path } from "../spring/land.ts";

interface PuddleSite {
  x: number;
  y: number;
  z: number;
  width: number;
  depth: number;
}

export function puddleSites(paths: readonly Path[]): PuddleSite[] {
  const sites: PuddleSite[] = [];
  for (const road of [MAIN_ROAD, PAVEMENT]) {
    const pavement = road === PAVEMENT;
    for (let x = Math.max(road.minX, LAND.minX) + 1.3; x < road.maxX - 0.8 && x < LAND.maxX - 0.8; x += 2.9) {
      const edge = Math.sin(x * 1.8) > 0 ? road.maxZ - 0.55 : road.minZ + 0.55;
      sites.push({ x, y: pavement ? 0.039 : 0.03, z: edge, width: 0.5 + Math.abs(Math.sin(x * 3.7)) * 0.38, depth: 0.24 + Math.abs(Math.cos(x)) * 0.18 });
    }
  }
  // Only existing earth paths collect puddles, including the walk along the actual river bank.
  for (const { points } of paths) {
    for (let i = 0; i + 1 < points.length; i++) {
      const [ax, az] = points[i], [bx, bz] = points[i + 1];
      const x = (ax + bx) / 2, z = (az + bz) / 2;
      if (Math.hypot(bx - ax, bz - az) < 1.6) continue;
      sites.push({ x, y: 0.018, z, width: 0.42 + Math.abs(Math.sin(x * 2.1)) * 0.3, depth: 0.26 + Math.abs(Math.cos(z)) * 0.14 });
    }
  }
  return sites;
}

/** An instanced layer above roads and paved paths. Shape, highlights and rain rings share one shader. */
export class Puddles {
  private readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly wet = { value: 0 };
  private readonly rain = { value: 0 };
  private readonly time = { value: 0 };

  constructor(root: THREE.Group, paths: readonly Path[] = FARM_PATHS) {
    const sites = puddleSites(paths);
    const geometry = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    geometry.setAttribute("puddlePhase", new THREE.InstancedBufferAttribute(
      Float32Array.from(sites, (_, index) => index * 0.61803 % 1), 1
    ));
    const material = new THREE.MeshBasicMaterial({ color: "#687b85", transparent: true, depthWrite: false });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uPuddleWet = this.wet;
      shader.uniforms.uPuddleRain = this.rain;
      shader.uniforms.uPuddleTime = this.time;
      shader.vertexShader = `
        uniform float uPuddleWet;
        attribute float puddlePhase;
        varying vec2 vPuddlePoint;
        varying float vPuddlePhase;
        ${shader.vertexShader}
      `.replace("#include <begin_vertex>", `
        #include <begin_vertex>
        vPuddlePoint = position.xz;
        vPuddlePhase = puddlePhase;
        transformed.xz *= mix(0.2, 1.0, sqrt(uPuddleWet));
      `);
      shader.fragmentShader = `
        uniform float uPuddleWet;
        uniform float uPuddleRain;
        uniform float uPuddleTime;
        varying vec2 vPuddlePoint;
        varying float vPuddlePhase;
        ${shader.fragmentShader}
      `.replace("#include <color_fragment>", `
        #include <color_fragment>
        vec2 point = vPuddlePoint;
        float phase = vPuddlePhase * 6.2832;
        point.x += 0.10 * sin(point.y * 6.0 + phase);
        point.y += 0.09 * sin(point.x * 5.0 - phase);
        float radius = length(point);
        float water = 1.0 - smoothstep(0.74, 0.98, radius);
        float shine = (1.0 - smoothstep(0.015, 0.065, abs(point.y + 0.3 + point.x * 0.17)))
          * (1.0 - smoothstep(0.12, 0.57, abs(point.x + 0.13)));
        float rippleAge = fract(uPuddleTime * 1.45 + vPuddlePhase);
        float rippleDistance = length((point - vec2(0.11, 0.08)) * vec2(1.25, 0.8));
        float ring = (1.0 - smoothstep(0.015, 0.075, abs(rippleDistance - rippleAge * 0.59)))
          * (1.0 - rippleAge) * uPuddleRain;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.65, 0.78, 0.86), 0.35 * shine + 0.48 * ring);
        diffuseColor.a *= water * smoothstep(0.01, 0.45, uPuddleWet) * 0.75;
      `);
    };
    this.mesh = new THREE.InstancedMesh(geometry, material, sites.length);
    this.mesh.name = "seasons-puddles";
    this.mesh.visible = false;
    const transform = new THREE.Object3D();
    sites.forEach(({ x, y, z, width, depth }, index) => {
      transform.position.set(x, y, z);
      transform.scale.set(width, 1, depth);
      transform.rotation.y = Math.sin(index * 2.17) * 0.16;
      transform.updateMatrix();
      this.mesh.setMatrixAt(index, transform.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    root.add(this.mesh);
  }

  /** Geography changes are rare; replace the instance data once when the path plan changes. */
  setPaths(paths: readonly Path[]) {
    const sites = puddleSites(paths);
    // Release the previous GPU instance/attribute buffers before replacing them.
    // Three.js recreates them on the next render of this same mesh and geometry.
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    this.mesh.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(sites.length * 16), 16);
    this.mesh.count = sites.length;
    this.mesh.geometry.setAttribute("puddlePhase", new THREE.InstancedBufferAttribute(
      Float32Array.from(sites, (_, index) => index * 0.61803 % 1), 1));
    const transform = new THREE.Object3D();
    sites.forEach(({ x, y, z, width, depth }, index) => {
      transform.position.set(x, y, z);
      transform.scale.set(width, 1, depth);
      transform.rotation.y = Math.sin(index * 2.17) * 0.16;
      transform.updateMatrix();
      this.mesh.setMatrixAt(index, transform.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.computeBoundingSphere();
  }

  update(dt: number, wetness: number, rain: number) {
    this.wet.value = wetness;
    this.rain.value = rain;
    this.time.value = (this.time.value + dt) % 1000;
    this.mesh.visible = wetness > 0.01;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
