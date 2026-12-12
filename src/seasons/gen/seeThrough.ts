/**
 * Shared camera see-through (2026-12-13; generalises the 2026-12-12 sakura discs). Each frame the town projects
 * its subjects (people, and registered points such as the picnic) to screen discs. A patched material discards a
 * dithered share of its fragments inside a disc, but only fragments nearer the camera than that subject, so a
 * house, crown or trunk opens exactly where it hides someone and nowhere else. `strength` is how much opens:
 * foliage 1 (all), walls and roofs ~0.8 (a fifth stays, so the shape still reads), trunks ~0.5.
 *
 * Discs ease in and out per subject (hysteresis), so nothing flickers when someone steps behind a corner.
 * Cost: one small uniform array shared by every patched material; no raycasts.
 */
import * as THREE from "three";

export const SEE_HOLES = 8;

const holes = { value: Array.from({ length: SEE_HOLES }, () => new THREE.Vector4()) };
const holeCount = { value: 0 };

/** Patch a material (chains with earlier patches such as snow cover). Idempotent per material. */
export function applySeeThrough<M extends THREE.Material>(material: M, strength: number): M {
  const tagged = material as M & { seeThrough?: number };
  if (tagged.seeThrough !== undefined) return material;
  tagged.seeThrough = strength;
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    shader.uniforms.uSeeHoles = holes;
    shader.uniforms.uSeeCount = holeCount;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        uniform vec4 uSeeHoles[${SEE_HOLES}];
        uniform int uSeeCount;
        float seeBayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
        float seeBayer4(vec2 a) { return seeBayer2(0.5 * a) * 0.25 + seeBayer2(a); }`)
      .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>
        for (int i = 0; i < ${SEE_HOLES}; i++) {
          if (i >= uSeeCount) break;
          vec4 hole = uSeeHoles[i];
          if (gl_FragCoord.z >= hole.z) continue;
          vec2 d = (gl_FragCoord.xy - hole.xy) / vec2(hole.w * 0.78, hole.w);
          float cut = ${strength.toFixed(3)} * (1.0 - smoothstep(0.62, 1.0, length(d)));
          if (seeBayer4(gl_FragCoord.xy) + 0.03125 <= cut) discard;
        }`);
  };
  material.customProgramCacheKey = function () { return `${key.call(this)}|see${strength.toFixed(2)}`; };
  material.needsUpdate = true;
  return material;
}

/** Patch every mesh material under an object (each house owns its materials). */
export function applySeeThroughTree(root: THREE.Object3D, strength: number) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) applySeeThrough(material, strength);
  });
}

/** A subject the camera must keep in sight: its ground point and height (metres). */
export interface Subject { x: number; y: number; z: number; height: number }

interface Track { fade: number; x: number; y: number; z: number; r: number; seen: boolean }

/** Projects subjects each frame and eases their discs; writes the shared uniforms. */
export class SeeThroughDiscs {
  private readonly tracks = new Map<object, Track>();
  private readonly probe = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();
  private readonly order: { d: number; key: object; s: Subject }[] = [];

  update(dt: number, camera: THREE.Camera, viewport: THREE.Vector2, subjects: readonly { key: object; at: Subject }[]) {
    camera.updateMatrixWorld();
    const eye = camera.getWorldPosition(this.eye);
    this.order.length = 0;
    for (const { key, at } of subjects) this.order.push({ d: eye.distanceToSquared(this.probe.set(at.x, at.y, at.z)), key, s: at });
    this.order.sort((a, b) => a.d - b.d);
    for (const track of this.tracks.values()) track.seen = false;
    for (const { key, s } of this.order) {
      const feet = this.probe.set(s.x, s.y, s.z).project(camera).y;
      const centre = this.probe.set(s.x, s.y + s.height * 0.5, s.z).project(camera);
      if (centre.z <= -1 || centre.z >= 1 || Math.abs(centre.x) > 1.3 || Math.abs(centre.y) > 1.3) continue;
      const half = Math.abs(centre.y - feet) * 0.5 * viewport.y;
      const track = this.tracks.get(key) ?? { fade: 0, x: 0, y: 0, z: 0, r: 0, seen: false };
      track.x = (centre.x * 0.5 + 0.5) * viewport.x;
      track.y = (centre.y * 0.5 + 0.5) * viewport.y;
      track.z = centre.z * 0.5 + 0.5;
      track.r = Math.max(12, half * 1.35);
      track.seen = true;
      this.tracks.set(key, track);
    }
    for (const [key, track] of this.tracks) {
      track.fade = THREE.MathUtils.clamp(track.fade + (track.seen ? dt : -dt) * 4, 0, 1);
      if (track.fade <= 0 && !track.seen) this.tracks.delete(key);
    }
    // Nearest visible subjects first, then discs still fading out.
    let n = 0;
    const write = (track: Track) => {
      if (n >= SEE_HOLES) return;
      const k = track.fade * track.fade * (3 - 2 * track.fade);
      holes.value[n++].set(track.x, track.y, track.z, track.r * k);
    };
    for (const { key } of this.order) { const track = this.tracks.get(key); if (track?.seen) write(track); }
    for (const track of this.tracks.values()) if (!track.seen) write(track);
    holeCount.value = n;
  }

  clear() { this.tracks.clear(); holeCount.value = 0; }
}
