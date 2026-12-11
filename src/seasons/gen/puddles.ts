import * as THREE from "three";
import { BOUNDS, CROSS_ROAD, FESTIVAL_SQUARE, HIGH_ROAD, MAIN_ROAD, PAVEMENT, RIVER } from "../layout.ts";

interface PuddleSite {
  x: number;
  y: number;
  z: number;
  width: number;
  depth: number;
}

function puddleSites(): PuddleSite[] {
  const sites: PuddleSite[] = [];
  for (const road of [MAIN_ROAD, HIGH_ROAD, PAVEMENT]) {
    const pavement = road === PAVEMENT;
    for (let x = Math.max(road.minX, BOUNDS.minX) + 1.3; x < road.maxX - 0.8 && x < BOUNDS.maxX - 0.8; x += 2.7) {
      // Keep puddles on the shoulders and clear of both bridges and the crossing.
      if (x > RIVER.minX - 1.3 && x < RIVER.maxX + 1.3 || Math.abs(x) < 2.1) continue;
      const edge = Math.sin(x * 1.8) > 0 ? road.maxZ - 0.55 : road.minZ + 0.55;
      sites.push({ x, y: pavement ? 0.039 : 0.03, z: edge, width: 0.5 + Math.abs(Math.sin(x * 3.7)) * 0.38, depth: 0.24 + Math.abs(Math.cos(x)) * 0.18 });
    }
  }
  for (let z = CROSS_ROAD.minZ + 1; z < CROSS_ROAD.maxZ - 0.8; z += 2.6) {
    if (z > HIGH_ROAD.minZ - 0.8 && z < HIGH_ROAD.maxZ + 0.8) continue;
    sites.push({ x: Math.sin(z * 1.3) * 0.64, y: 0.03, z, width: 0.36, depth: 0.6 });
  }
  for (const x of [FESTIVAL_SQUARE.minX + 0.85, FESTIVAL_SQUARE.maxX - 0.85]) {
    for (const z of [FESTIVAL_SQUARE.minZ + 1.1, FESTIVAL_SQUARE.maxZ - 1.1]) {
      sites.push({ x, y: 0.042, z, width: 0.53, depth: 0.36 });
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

  constructor(root: THREE.Group) {
    const sites = puddleSites();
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
