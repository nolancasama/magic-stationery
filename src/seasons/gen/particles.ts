import * as THREE from "three";
import type { Art } from "../../draw/art.ts";
import { artTexture } from "../../draw/artTexture.ts";

export type ParticleKind = "rain" | "snow" | "hail" | "petals" | "leaves" | "sparks" | "smoke" | "steam";

export interface ParticleFieldOptions {
  kind: ParticleKind;
  texture?: THREE.Texture;
  max: number;
  /** Local emitter bounds. Weather starts at max.y and hits the floor at min.y. */
  area: { min: THREE.Vector3; max: THREE.Vector3 };
  colors?: string[];
}

const MOTION = {
  rain:   { speed: -15,  size: 0.46, drift: 0,    spin: 0,   flutter: 0, life: 1,   colors: ["#8ebdd6", "#bddbec"] },
  snow:   { speed: -0.9, size: 0.24, drift: 0.46, spin: 1.1, flutter: 0, life: 5.0, colors: ["#fffefa", "#e8f5ff"] },
  hail:   { speed: -12,  size: 0.15, drift: 0,    spin: 0,   flutter: 0, life: 1.1, colors: ["#f5fbff", "#c3ddec"] },
  petals: { speed: -1.2, size: 0.26, drift: 0.68, spin: 2.1, flutter: 6, life: 4.5, colors: ["#ffc0d4", "#f598bf", "#ffe7ef"] },
  leaves: { speed: -1.6, size: 0.33, drift: 0.81, spin: 2.6, flutter: 8, life: 4.0, colors: ["#c75526", "#e5a21f", "#854b36"] },
  sparks: { speed: 2.6,  size: 0.22, drift: 0,    spin: 1.5, flutter: 0, life: 1.3, colors: ["#ffd075", "#ffebae", "#fff5d9"] },
  smoke:  { speed: 0.9,  size: 0.47, drift: 0.24, spin: 0.6, flutter: 0, life: 2.2, colors: ["#b0a8a2", "#c8c1ba"] },
  steam:  { speed: 1.6,  size: 0.50, drift: 0.31, spin: 0.6, flutter: 0, life: 1.6, colors: ["#fffefa", "#ecf4f5"] },
};

const BURST = 1;
const BOUNCED = 2;

/** A square sprite with the child's art centred at its original aspect ratio. */
export function artParticleTexture(art: Art): THREE.Texture {
  return artTexture(art, 1, 128, { pad: 0.15 });
}

function smoothEdge(distance: number): number {
  return THREE.MathUtils.clamp((1 - distance) * 6, 0, 1);
}

function spriteAlpha(kind: ParticleKind, x: number, y: number): number {
  switch (kind) {
    case "rain": return smoothEdge(Math.hypot(x / 0.12, y / 0.87)) * 0.78;
    case "snow": {
      const radius = Math.hypot(x, y);
      const angle = Math.atan2(y, x);
      const ray = Math.abs(Math.sin(angle * 3)) * radius;
      return smoothEdge(Math.min(radius / 0.36, Math.max(ray / 0.115, radius / 0.77)));
    }
    case "petals": return smoothEdge(Math.hypot(x / (0.57 + y * 0.25), (y + 0.06) / 0.75));
    case "leaves": return smoothEdge(Math.hypot(Math.abs(x) / 0.65 + Math.abs(y) / 2, y / 0.84));
    case "sparks": {
      const radius = Math.hypot(x, y);
      return Math.max(0, 1 - radius / 0.8) ** 2 + 0.65 * smoothEdge(Math.min(Math.hypot(x / 0.88, y / 0.12), Math.hypot(x / 0.12, y / 0.88)));
    }
    case "smoke":
    case "steam": return Math.max(0, 1 - Math.hypot(x, y)) ** 2;
    case "hail": return smoothEdge(Math.hypot(x, y) / 0.72);
  }
}

/** Small built-in sprites also work when constructed in Node without a canvas. */
function defaultTexture(kind: ParticleKind): THREE.DataTexture {
  const size = 32;
  const pixels = new Uint8Array(size * size * 4).fill(255);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const alpha = spriteAlpha(kind, (x + 0.5) * 2 / size - 1, (y + 0.5) * 2 / size - 1);
    pixels[(y * size + x) * 4 + 3] = Math.round(Math.min(1, alpha) * 255);
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

function pointMaterial(kind: ParticleKind, map: THREE.Texture): THREE.PointsMaterial {
  const material = new THREE.PointsMaterial({
    map, vertexColors: true, transparent: true, depthWrite: false, alphaTest: 0.02,
    blending: kind === "sparks" ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  // Keep the standard color, map transform, depth, and fog handling. Points face the camera on the GPU.
  const varyings = "varying vec2 vParticleRotation; varying vec2 vParticleOpacityAndWidth;\n";
  const precipitation = kind === "rain" || kind === "snow";
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute vec4 particleStyle;\n${varyings}${shader.vertexShader}`.replace("gl_PointSize = size;", `
      gl_PointSize = size * particleStyle.x * scale * projectionMatrix[1][1];
      vParticleRotation = vec2(cos(particleStyle.y), sin(particleStyle.y));
      vParticleOpacityAndWidth = particleStyle.zw;
    `).replace("( scale / - mvPosition.z )", "( 1.0 / max(0.1, -mvPosition.z) )");
    if (precipitation) {
      shader.vertexShader = shader.vertexShader.replace("#include <logdepthbuf_vertex>", `
        gl_PointSize = min(gl_PointSize, ${kind === "rain" ? "16.0" : "12.0"});
        vParticleOpacityAndWidth.x *= smoothstep(2.0, 6.0, -mvPosition.z);
        #include <logdepthbuf_vertex>
      `);
    }
    shader.fragmentShader = `${varyings}${shader.fragmentShader}`.replace("#include <map_particle_fragment>", `
      vec2 p = vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y) - 0.5;
      vec2 r = vParticleRotation;
      vec2 rotated = vec2(dot(p, r), dot(p, vec2(-r.y, r.x)));
      rotated.x /= vParticleOpacityAndWidth.y;
      vec2 uv = rotated + 0.5;
      if (any(greaterThan(abs(rotated), vec2(0.5)))) discard;
      vec4 drop = texture2D(map, (uvTransform * vec3(uv, 1.0)).xy);
      ${kind === "rain" ? "drop.rgb = mix(drop.rgb, vec3(0.78, 0.88, 0.96), 0.70);" : ""}
      diffuseColor *= drop;
      diffuseColor.a *= vParticleOpacityAndWidth.x;
    `);
  };
  material.customProgramCacheKey = () => `seasons-particle-style-${precipitation ? kind : "default"}`;
  return material;
}

/** One draw call and fixed storage. Live particles occupy a dense prefix of the buffers. */
export class ParticleField {
  readonly object: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly kind: ParticleKind;
  private readonly cap: number;
  private readonly min: THREE.Vector3;
  private readonly max: THREE.Vector3;
  private readonly palette: THREE.Color[];
  private readonly ownedMap?: THREE.Texture;
  private readonly positions: THREE.BufferAttribute;
  private readonly colors: THREE.BufferAttribute;
  private readonly styles: THREE.BufferAttribute;
  private readonly velocity: Float32Array;
  private readonly age: Float32Array;
  private readonly lifetime: Float32Array;
  private readonly phase: Float32Array;
  private readonly flags: Uint8Array;
  private live = 0;
  private rate = 0;
  private carry = 0;
  private wind = 0;
  private colorsDirty = false;
  private disposed = false;

  constructor(opts: ParticleFieldOptions) {
    this.kind = opts.kind;
    this.cap = Math.max(0, Math.floor(Number.isFinite(opts.max) ? opts.max : 0));
    this.min = opts.area.min.clone();
    this.max = opts.area.max.clone();
    const colors = opts.colors?.length ? opts.colors : opts.texture ? ["#ffffff"] : MOTION[opts.kind].colors;
    this.palette = colors.map((color) => new THREE.Color(color));
    this.positions = new THREE.BufferAttribute(new Float32Array(this.cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.colors = new THREE.BufferAttribute(new Float32Array(this.cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.styles = new THREE.BufferAttribute(new Float32Array(this.cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.velocity = new Float32Array(this.cap * 3);
    this.age = new Float32Array(this.cap);
    this.lifetime = new Float32Array(this.cap);
    this.phase = new Float32Array(this.cap);
    this.flags = new Uint8Array(this.cap);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", this.positions);
    geometry.setAttribute("color", this.colors);
    geometry.setAttribute("particleStyle", this.styles);
    geometry.setDrawRange(0, 0);
    const map = opts.texture ?? (this.ownedMap = defaultTexture(opts.kind));
    this.object = new THREE.Points(geometry, pointMaterial(opts.kind, map));
    this.object.name = `particles-${opts.kind}`;
    // Burst centres can be outside the weather area and the live prefix moves every frame.
    this.object.frustumCulled = false;
    this.object.visible = false;
  }

  get count(): number { return this.live; }

  setRate(perSecond: number): void {
    this.rate = Number.isFinite(perSecond) ? Math.max(0, perSecond) : 0;
    if (!this.rate) this.carry = 0;
  }

  /** Optional wind keeps the original generator API and fixed particle buffers. */
  setWind(strength: number): void {
    this.wind = Number.isFinite(strength) ? THREE.MathUtils.clamp(strength, 0, 1) : 0;
  }

  burst(at: THREE.Vector3, count: number, colors?: string[]): void {
    if (this.disposed) return;
    const amount = Math.min(this.cap - this.live, Math.floor(count));
    if (!(amount > 0)) return;
    const palette = colors?.length ? colors.map((color) => new THREE.Color(color)) : this.palette;
    for (let i = 0; i < amount; i++) this.spawn(at.x, at.y, at.z, true, palette);
    this.publish();
  }

  /** dt is in seconds. Point sprites face both perspective and orthographic cameras automatically. */
  update(dt: number, _camera?: THREE.Camera): void {
    if (this.disposed || !(dt > 0) || !Number.isFinite(dt)) return;
    const requested = Math.min(this.cap, this.carry + dt * this.rate);
    this.carry = requested % 1;
    const motion = MOTION[this.kind];
    for (let i = 0; i < this.live;) {
      if (this.step(i, dt)) i++;
      else this.remove(i);
    }
    const amount = Math.min(this.cap - this.live, Math.floor(requested));
    const { min, max } = this;
    const y = motion.speed < 0 ? max.y : min.y;
    for (let i = 0; i < amount; i++) {
      this.spawn(THREE.MathUtils.lerp(min.x, max.x, Math.random()), y, THREE.MathUtils.lerp(min.z, max.z, Math.random()), false, this.palette);
    }
    this.publish();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.live = 0;
    this.object.removeFromParent();
    this.object.geometry.setDrawRange(0, 0);
    this.object.geometry.dispose();
    this.object.material.dispose();
    this.ownedMap?.dispose();
  }

  private spawn(x: number, y: number, z: number, burst: boolean, palette: THREE.Color[]): void {
    const i = this.live++;
    const kind = this.kind;
    const motion = MOTION[kind];
    const direction = Math.random() * Math.PI * 2;
    const variation = 0.75 + Math.random() * 0.5;
    let speed = motion.speed * variation;
    let spread = burst ? motion.drift * variation : 0;
    if (kind === "sparks") {
      const vertical = burst ? Math.random() * 2 - 1 : Math.random();
      speed = motion.speed * 1.5 * variation * vertical;
      spread = motion.speed * 1.5 * variation * Math.sqrt(1 - vertical * vertical);
    }
    this.positions.setXYZ(i, x, y, z);
    const color = palette[Math.floor(Math.random() * palette.length)];
    this.colors.setXYZ(i, color.r, color.g, color.b);
    this.colorsDirty = true;
    const offset = i * 3;
    this.velocity[offset] = Math.cos(direction) * spread;
    this.velocity[offset + 1] = speed;
    this.velocity[offset + 2] = Math.sin(direction) * spread;
    this.age[i] = 0;
    this.phase[i] = direction;
    this.flags[i] = burst ? BURST : 0;
    const fallTime = !burst && motion.speed < 0 ? (y - this.min.y) / -speed : 0;
    this.lifetime[i] = Math.max(motion.life * variation, fallTime + 0.75);
    this.paint(i, 0);
  }

  private step(i: number, dt: number): boolean {
    const motion = MOTION[this.kind];
    const at = i * 3;
    const age = this.age[i] + dt;
    if (age >= this.lifetime[i]) return false;
    this.age[i] = age;
    const ground = this.min.y;
    const v = this.velocity;
    if (this.kind === "sparks") v[at + 1] -= 4.6 * dt;
    if (this.flags[i] & BOUNCED) v[at + 1] -= 11 * dt;
    let y = this.positions.getY(i) + v[at + 1] * dt;
    if (y <= ground && motion.speed < 0 && !(this.flags[i] & BURST)) {
      if (this.kind !== "hail" || this.flags[i] & BOUNCED) return false;
      this.flags[i] |= BOUNCED;
      y = ground;
      v[at + 1] = 1.45;
    }
    const wind = this.kind === "petals" || this.kind === "leaves" || this.kind === "rain" ? this.wind : 0;
    const speed = 1 + wind * 1.6;
    const wave = this.phase[i] + age * (motion.flutter || 1.7) * speed;
    const x = this.positions.getX(i) + (v[at] * speed + Math.sin(wave) * motion.drift * speed + wind * 4.2) * dt;
    const z = this.positions.getZ(i) + (v[at + 2] + Math.cos(wave) * motion.drift * 0.55) * speed * dt;
    this.positions.setXYZ(i, x, y, z);
    this.paint(i, age);
    return true;
  }

  private paint(i: number, age: number): void {
    const motion = MOTION[this.kind];
    const phase = this.phase[i];
    const life = this.lifetime[i];
    const vapor = this.kind === "smoke" || this.kind === "steam";
    const size = motion.size * (0.76 + phase * 0.078) * (vapor ? 1 + age / life : 1);
    const angle = this.kind === "rain" ? 0.12 + this.wind * 0.18
      : motion.spin ? phase + age * motion.spin * (phase < Math.PI ? -1 : 1) : 0;
    let opacity = Math.min(1, (life - age) * 3);
    if (vapor) opacity *= 0.8 * Math.min(1, 0.3 + age * 4);
    if (this.kind === "sparks") opacity *= 0.7 + 0.3 * Math.sin(age * 36 + phase);
    const width = this.kind === "rain" ? 0.34 : motion.flutter ? 0.34 + 0.66 * Math.abs(Math.cos(age * motion.flutter + phase)) : 1;
    this.styles.setXYZW(i, size, angle, opacity, width);
  }

  private remove(i: number): void {
    const last = --this.live;
    if (i === last) return;
    this.positions.array.copyWithin(i * 3, last * 3, last * 3 + 3);
    this.colors.array.copyWithin(i * 3, last * 3, last * 3 + 3);
    this.styles.array.copyWithin(i * 4, last * 4, last * 4 + 4);
    this.velocity.copyWithin(i * 3, last * 3, last * 3 + 3);
    this.age[i] = this.age[last];
    this.lifetime[i] = this.lifetime[last];
    this.phase[i] = this.phase[last];
    this.flags[i] = this.flags[last];
    this.colorsDirty = true;
  }

  private publish(): void {
    this.object.geometry.setDrawRange(0, this.live);
    this.object.visible = this.live > 0;
    if (this.colorsDirty) {
      this.colors.needsUpdate = true;
      this.colorsDirty = false;
    }
    if (this.live) {
      this.positions.needsUpdate = true;
      this.styles.needsUpdate = true;
    }
  }
}
