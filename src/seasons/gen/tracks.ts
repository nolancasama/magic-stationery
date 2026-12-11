import * as THREE from "three";
import * as L from "../layout.ts";
import { BUS_WIDTH } from "../../game/town/busCycle.ts";
import type { DrawnBus } from "../../world/town/bus.ts";
import type { Character } from "../../world/characters.ts";

export type TrackKind = "foot" | "paw" | "tyre" | "ski" | "runner";
export type TrackSide = "left" | "right";
export interface TrackRecord { kind: TrackKind; x: number; z: number; headingRad: number; scale: number; side?: TrackSide; opacity: number }
export const SNOW_THRESHOLD = 0.2;

/** Fixed storage; overwriting advances in chronological order. */
export class TrackBuffer {
  private slots: (TrackRecord | undefined)[];
  private next = 0;
  constructor(readonly capacity: number) { this.slots = new Array(capacity); }
  get records(): readonly TrackRecord[] { return [...this.slots.slice(this.next), ...this.slots.slice(0, this.next)].filter((r): r is TrackRecord => !!r && r.opacity > 0); }
  emit(kind: TrackKind, x: number, z: number, headingRad: number, scale: number, side?: TrackSide) {
    if (!this.capacity) return;
    this.slots[this.next] = { kind, x, z, headingRad, scale, side, opacity: 1 };
    this.next = (this.next + 1) % this.capacity;
  }
  update(dt: number, snow: number, snowfall: number) {
    for (const r of this.slots) if (r) r.opacity = Math.max(0, Math.min(r.opacity - dt * (1 + Math.max(0, snowfall) * 2) / 75, snow));
  }
  clear() { this.slots.fill(undefined); this.next = 0; }
}

/** Distance-based cadence: no mark is made without actual displacement. */
export class StepTracker {
  private x?: number; private z = 0; private carry = 0; private side: TrackSide = "left";
  reset() { this.x = undefined; this.carry = 0; this.side = "left"; }
  sample(x: number, z: number, scale: number, snow: number, emit: (x: number, z: number, heading: number, scale: number, side: TrackSide) => void) {
    if (this.x === undefined) { this.x = x; this.z = z; return; }
    const dx = x - this.x, dz = z - this.z, distance = Math.hypot(dx, dz);
    this.x = x; this.z = z;
    if (snow < SNOW_THRESHOLD || distance > 2) { this.carry = 0; return; }
    this.carry += distance;
    if (this.carry >= 0.48 * scale) {
      this.carry %= 0.48 * scale;
      const heading = Math.atan2(dx, dz), sign = this.side === "left" ? -1 : 1;
      emit(x + Math.cos(heading) * 0.09 * scale * sign, z - Math.sin(heading) * 0.09 * scale * sign, heading, scale, this.side);
      this.side = this.side === "left" ? "right" : "left";
    }
  }
}

const inside = (r: { minX: number; maxX: number; minZ: number; maxZ: number }, x: number, z: number) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
function height(x: number, z: number): number | null {
  if (inside(L.RIVER, x, z) && !L.BRIDGES.some((r) => inside(r, x, z))) return null;
  if (L.BRIDGES.some((r) => inside(r, x, z))) return 0.046;
  if (inside(L.PARK, x, z)) return 0.04;
  if (inside(L.PAVEMENT, x, z) || inside(L.FESTIVAL_SQUARE, x, z)) return 0.034;
  if (L.ROADS.some((r) => inside(r, x, z))) return 0.04;
  return 0;
}

/** Seasons-only renderer. Future paw/tyre/ski/runner callers may call emit at their contact points. */
export class SnowTracks {
  readonly buffer = new TrackBuffer(900);
  private readonly trackers = new WeakMap<Character, StepTracker>();
  private readonly mesh: THREE.InstancedMesh;
  private readonly texture: THREE.CanvasTexture;
  private readonly style: THREE.InstancedBufferAttribute;
  private readonly transform = new THREE.Object3D();
  private busX?: number; private busZ = 0; private busCarry = 0;
  private targetX = 0; private targetZ = 0; private snow = 0;
  constructor(scene: THREE.Scene) {
    const canvas = document.createElement("canvas"); canvas.width = 256; canvas.height = 64;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "rgba(111,135,153,0.48)";
    ctx.beginPath(); ctx.ellipse(32, 32, 15, 25, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(96, 39, 13, 11, 0, 0, Math.PI * 2); ctx.fill();
    for (const x of [84, 92, 100, 108]) { ctx.beginPath(); ctx.ellipse(x, 21, 4, 6, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillRect(128 + 18, 0, 28, 64);
    ctx.fillRect(192 + 9, 0, 12, 64); ctx.fillRect(192 + 43, 0, 12, 64);
    this.texture = new THREE.CanvasTexture(canvas);
    const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.style = new THREE.InstancedBufferAttribute(new Float32Array(900 * 2), 2).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("trackStyle", this.style);
    const material = new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = `attribute vec2 trackStyle; varying vec2 vTrackStyle;\n${shader.vertexShader}`.replace("#include <begin_vertex>", "#include <begin_vertex>\nvTrackStyle = trackStyle;");
      shader.fragmentShader = `varying vec2 vTrackStyle;\n${shader.fragmentShader}`.replace("#include <map_fragment>", "vec4 sampledDiffuseColor = texture2D(map, vec2((vMapUv.x + vTrackStyle.x) / 4.0, vMapUv.y)); diffuseColor *= sampledDiffuseColor; diffuseColor.a *= vTrackStyle.y;");
    };
    this.mesh = new THREE.InstancedMesh(geometry, material, 900); this.mesh.count = 0; this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.name = "seasons-snow-tracks"; scene.add(this.mesh);
  }
  emit(kind: TrackKind, x: number, z: number, headingRad: number, scale: number, side?: TrackSide) {
    if (this.snow < SNOW_THRESHOLD || Math.hypot(x - this.targetX, z - this.targetZ) > 30 || height(x, z) === null) return;
    this.buffer.emit(kind, x, z, headingRad, scale, side);
  }
  update(dt: number, snow: number, snowfall: number, target: THREE.Vector3, characters: readonly Character[], bus: DrawnBus | null) {
    this.snow = snow; this.targetX = target.x; this.targetZ = target.z;
    this.buffer.update(dt, snow, snowfall);
    for (const c of characters) {
      let tracker = this.trackers.get(c); if (!tracker) { tracker = new StepTracker(); this.trackers.set(c, tracker); }
      if (!c.root.visible || c.position.y > 0.1 || !c.moving) { tracker.reset(); continue; }
      tracker.sample(c.position.x, c.position.z, c.look.scale ?? 1, snow, (x, z, heading, scale, side) => this.emit("foot", x, z, heading, scale, side));
    }
    if (bus && bus.root.visible && bus.root.parent === this.mesh.parent) {
      const { x, z } = bus.root.position;
      if (this.busX !== undefined) {
        const dx = x - this.busX, dz = z - this.busZ, d = Math.hypot(dx, dz);
        if (d < 2) this.busCarry += d; else this.busCarry = 0;
        if (this.busCarry >= 0.5) {
          this.busCarry %= 0.5;
          const heading = Math.atan2(dx, dz), localX = bus.fit.wheels.x[0];
          for (const localZ of [BUS_WIDTH / 2 - bus.fit.depth + 0.06, BUS_WIDTH / 2 - 0.06]) {
            const p = bus.root.localToWorld(new THREE.Vector3(localX, 0, localZ));
            this.emit("tyre", p.x, p.z, heading, 0.2);
          }
        }
      }
      this.busX = x; this.busZ = z;
    } else { this.busX = undefined; this.busCarry = 0; }
    const records = this.buffer.records; this.mesh.count = records.length;
    records.forEach((r, i) => {
      this.transform.position.set(r.x, (height(r.x, r.z) ?? 0) + 0.003, r.z);
      this.transform.rotation.set(0, r.headingRad, 0);
      this.transform.scale.set(r.kind === "foot" ? 0.18 * r.scale : r.kind === "paw" ? 0.12 * r.scale : r.kind === "tyre" ? r.scale : 0.5 * r.scale, 1, r.kind === "foot" ? 0.3 * r.scale : r.kind === "paw" ? 0.14 * r.scale : 0.52);
      this.transform.updateMatrix(); this.mesh.setMatrixAt(i, this.transform.matrix);
      this.style.setXY(i, r.kind === "foot" ? 0 : r.kind === "paw" ? 1 : r.kind === "tyre" ? 2 : 3, r.opacity);
    });
    this.mesh.instanceMatrix.needsUpdate = true; this.style.needsUpdate = true;
  }
  clear() { this.buffer.clear(); this.mesh.count = 0; this.busX = undefined; this.busCarry = 0; }
  state() { const records = this.buffer.records; const byKind: Record<TrackKind, number> = { foot: 0, paw: 0, tyre: 0, ski: 0, runner: 0 }; for (const r of records) byKind[r.kind]++; return { count: records.length, byKind, recent: records.slice(-100).map((r) => ({ ...r, heading: r.headingRad })) }; }
  dispose() { this.clear(); this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.texture.dispose(); this.mesh.dispose(); }
}
