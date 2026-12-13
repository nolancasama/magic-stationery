/**
 * Fireworks from the child's drawing (2026-12-13; DESIGN_DECISIONS "Plan review: Four Seasons summer").
 *
 * The drawing's strokes are resampled to points with their colours. A rocket rises with a trail, a flash, then the
 * particles fly out from the burst centre to the drawn positions (the shape reads at the peak, on a plane facing the
 * camera), sparkle, droop under gravity and fade, each with two lagging copies for trails. Everything is computed in
 * the vertex shader from one time uniform: one Points draw call per burst, nothing updated per particle on the CPU.
 * Sound is synthesised (whistle, boom, crackle). Live bursts light the lake's reflection uniforms.
 */
import * as THREE from "three";
import { audio } from "../../audio/audio.ts";
import type { Art } from "../../draw/art.ts";
import { burstUniforms, MAX_BURSTS } from "./water.ts";

const SHAPE_POINTS = 220;
const LAGS = [0, 0.07, 0.15];
const RISE = 1.35;
const LIFE = 4.6;

/** Resampled drawing: unit-square positions (centred, y up) and colours, by stroke length. */
export function fireworkShape(art: Art, count = SHAPE_POINTS) {
  const strokes = art.strokes.filter((s) => s.p.length >= 2);
  const lengths = strokes.map((s) => {
    let len = 0;
    for (let i = 2; i + 1 < s.p.length; i += 2) len += Math.hypot(s.p[i] - s.p[i - 2], s.p[i + 1] - s.p[i - 1]);
    return Math.max(len, 1);
  });
  const total = lengths.reduce((a, b) => a + b, 0) || 1;
  const size = Math.max(art.w, art.h, 1);
  const out: { x: number; y: number; c: string }[] = [];
  strokes.forEach((s, k) => {
    const n = Math.max(1, Math.round(count * lengths[k] / total));
    const pts: [number, number][] = [];
    for (let i = 0; i + 1 < s.p.length; i += 2) pts.push([s.p[i], s.p[i + 1]]);
    if (pts.length === 1) { for (let j = 0; j < n; j++) out.push({ x: pts[0][0], y: pts[0][1], c: s.c }); return; }
    const seg: number[] = [0];
    for (let i = 1; i < pts.length; i++) seg.push(seg[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const len = seg[seg.length - 1] || 1;
    for (let j = 0; j < n; j++) {
      const d = (j + 0.5) / n * len;
      let i = 1;
      while (i < seg.length - 1 && seg[i] < d) i++;
      const t = (d - seg[i - 1]) / ((seg[i] - seg[i - 1]) || 1);
      out.push({ x: pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, y: pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t, c: s.c });
    }
  });
  return out.map((p) => ({ x: (p.x - art.w / 2) / size, y: -(p.y - art.h / 2) / size, c: p.c }));
}

const HSL = { h: 0, s: 0, l: 0 };
/** Night-bright version of an ink colour (dark inks become gold so nothing vanishes in the sky). */
export function glowColour(hex: string, out = new THREE.Color()) {
  out.set(hex).getHSL(HSL);
  if (HSL.s < 0.15 && HSL.l < 0.35) return out.setHSL(0.12, 0.9, 0.62);
  return out.setHSL(HSL.h, Math.max(0.65, HSL.s), THREE.MathUtils.clamp(HSL.l, 0.58, 0.78));
}

const VERTEX = /* glsl */`
  attribute vec3 aTarget;
  attribute vec3 aColor;
  attribute vec4 aMisc; // seed, lag, kind (0 shape, 1 rocket, 2 flash, 3 spray), size
  uniform float uTime;
  uniform float uRise;
  uniform vec3 uLaunch;
  uniform vec3 uBurstAt;
  uniform float uPixel;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float seed = aMisc.x, lag = aMisc.y, kind = aMisc.z, size = aMisc.w;
    float t = uTime - lag;
    vec3 pos;
    float alpha = 0.0;
    if (kind > 0.5 && kind < 1.5) {
      // Rocket: rises on a slight wobble, its trail copies lag behind.
      float k = clamp(t / uRise, 0.0, 1.0);
      float e = 1.0 - (1.0 - k) * (1.0 - k);
      pos = mix(uLaunch, uBurstAt, e) + vec3(sin(k * 9.0 + seed * 6.0) * 0.12, 0.0, 0.0);
      alpha = (t > 0.0 && uTime < uRise + 0.05 ? 1.0 : 0.0) * (1.0 - lag * 4.0);
    } else if (kind > 2.5) {
      // Spray: sparks thrown outward in every direction, quicker to fade and fall than the drawn shape.
      float b = t - uRise;
      float out1 = 1.0 - exp(-b * 3.2);
      vec3 offset = aTarget * out1;
      offset.y -= 0.9 * b * b;
      pos = uBurstAt + offset;
      alpha = (b > 0.0 ? 1.0 : 0.0) * (1.0 - smoothstep(0.6, 1.9, b)) * (1.0 - lag * 4.0);
    } else if (kind > 1.5) {
      float b = uTime - uRise;
      pos = uBurstAt;
      alpha = b > 0.0 ? exp(-b * 5.0) : 0.0;
    } else {
      float b = t - uRise;
      // Fast ease-out to the drawn position, a little overshoot, then gravity droop and a slow fall.
      float out1 = 1.0 - exp(-b * 4.2);
      vec3 offset = aTarget * (out1 + 0.06 * sin(min(b, 1.2) * 3.0));
      float fall = max(b - 0.9, 0.0);
      offset.y -= 0.55 * fall * fall + 0.25 * fall;
      pos = uBurstAt + offset;
      float fade = 1.0 - smoothstep(2.4, ${(LIFE - RISE).toFixed(2)}, b);
      float twinkle = b > 1.4 ? 0.55 + 0.45 * step(0.35, fract(sin(seed * 91.7 + floor(b * 14.0)) * 43758.5)) : 1.0;
      alpha = (b > 0.0 ? 1.0 : 0.0) * fade * twinkle * (1.0 - lag * 3.6);
    }
    vColor = aColor;
    vAlpha = alpha;
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_PointSize = alpha > 0.0 ? size * uPixel / -mv.z : 0.0;
    gl_Position = projectionMatrix * mv;
  }`;

const FRAGMENT = /* glsl */`
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5 || vAlpha <= 0.0) discard;
    float core = smoothstep(0.5, 0.0, d);
    vec3 col = mix(vColor, vec3(1.0), smoothstep(0.22, 0.0, d) * 0.65);
    gl_FragColor = vec4(col * core * vAlpha, 1.0);
  }`;

interface Burst {
  points: THREE.Points;
  material: THREE.ShaderMaterial;
  start: number;
  colour: THREE.Color;
  at: THREE.Vector3;
  done: () => void;
  banged: boolean;
}

export class Fireworks {
  readonly group = new THREE.Group();
  private readonly bursts: Burst[] = [];
  private clock = 0;

  constructor(private readonly camera: () => THREE.Camera, private readonly pixelScale: () => number) {
    this.group.name = "seasons-fireworks";
  }

  get live() { return this.bursts.length; }

  launch(art: Art, launch: THREE.Vector3, burstAt: THREE.Vector3, scale: number): Promise<void> {
    const shape = fireworkShape(art);
    if (!shape.length) return Promise.resolve();
    // The drawing's plane faces the camera, so a heart reads as a heart.
    const cam = this.camera();
    const right = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const toCam = new THREE.Vector3().subVectors(cam.position, burstAt).setY(0).normalize();
    right.crossVectors(up, toCam).normalize();
    const radius = 4.6 * scale;
    const per = LAGS.length;
    const rocketTrail = 10;
    const spray = 70;
    const n = shape.length * per + spray * 2 + rocketTrail + 1;
    const target = new Float32Array(n * 3), colour = new Float32Array(n * 3), misc = new Float32Array(n * 4);
    const c = new THREE.Color(), avg = new THREE.Color(0, 0, 0);
    let i = 0;
    for (const p of shape) {
      glowColour(p.c, c);
      avg.r += c.r / shape.length; avg.g += c.g / shape.length; avg.b += c.b / shape.length;
      const jitter = (Math.random() - 0.5) * 0.05;
      const tx = right.x * (p.x + jitter) * radius, tz = right.z * (p.x + jitter) * radius, ty = (p.y + jitter) * radius;
      const depth = (Math.random() - 0.5) * 0.5 * scale;
      for (const lag of LAGS) {
        target.set([tx + toCam.x * depth, ty, tz + toCam.z * depth], i * 3);
        colour.set([c.r, c.g, c.b], i * 3);
        misc.set([Math.random(), lag, 0, lag ? 17 : 26], i * 4);
        i++;
      }
    }
    // Outward spray in the burst's own colours, on a sphere (two copies: spark and short trail).
    for (let k = 0; k < spray; k++) {
      const p = shape[(k * 7) % shape.length];
      glowColour(p.c, c);
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = radius * (0.75 + Math.random() * 0.45);
      const s = Math.sqrt(1 - u * u);
      for (const lag of [0, 0.06]) {
        target.set([Math.cos(a) * s * r, u * r, Math.sin(a) * s * r], i * 3);
        colour.set([c.r * 0.6 + 0.4, c.g * 0.6 + 0.4, c.b * 0.6 + 0.4], i * 3);
        misc.set([Math.random(), lag, 3, lag ? 9 : 14], i * 4);
        i++;
      }
    }
    const rocketColour = new THREE.Color("#ffe2a8");
    for (let k = 0; k < rocketTrail; k++) {
      colour.set([rocketColour.r, rocketColour.g, rocketColour.b], i * 3);
      misc.set([Math.random(), k * 0.035, 1, 15 - k], i * 4);
      i++;
    }
    colour.set([1, 0.95, 0.85], i * 3);
    misc.set([0, 0, 2, 260 * scale], i * 4);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
    geometry.setAttribute("aTarget", new THREE.Float32BufferAttribute(target, 3));
    geometry.setAttribute("aColor", new THREE.Float32BufferAttribute(colour, 3));
    geometry.setAttribute("aMisc", new THREE.Float32BufferAttribute(misc, 4));
    geometry.boundingSphere = new THREE.Sphere(burstAt.clone(), radius * 2 + burstAt.distanceTo(launch));
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, fog: false,
      uniforms: {
        uTime: { value: 0 }, uRise: { value: RISE }, uLaunch: { value: launch.clone() }, uBurstAt: { value: burstAt.clone() },
        uPixel: { value: this.pixelScale() }
      }
    });
    const points = new THREE.Points(geometry, material);
    points.name = "seasons-firework";
    points.frustumCulled = false;
    points.renderOrder = 5;
    this.group.add(points);
    this.whistle();
    return new Promise((done) => {
      this.bursts.push({ points, material, start: this.clock, colour: avg, at: burstAt.clone(), done, banged: false });
    });
  }

  update(dt: number) {
    this.clock += dt;
    const slots = burstUniforms.uBurst.value, colours = burstUniforms.uBurstColor.value;
    for (const s of slots) s.w = 0;
    let glow = 0;
    for (let k = this.bursts.length - 1; k >= 0; k--) {
      const b = this.bursts[k];
      const t = this.clock - b.start;
      b.material.uniforms.uTime.value = t;
      b.material.uniforms.uPixel.value = this.pixelScale();
      if (!b.banged && t >= RISE) { b.banged = true; this.bang(); }
      const after = t - RISE;
      const strength = after < 0 ? 0 : after < 0.15 ? 1.6 : Math.max(0, 1.1 * Math.exp(-(after - 0.15) * 0.9));
      glow = Math.max(glow, after > 0 ? Math.exp(-after * 3) : 0);
      if (k < MAX_BURSTS) {
        slots[k].set(b.at.x, b.at.y, b.at.z, strength);
        colours[k].copy(b.colour);
      }
      if (t > LIFE) {
        b.points.removeFromParent();
        b.points.geometry.dispose();
        b.material.dispose();
        this.bursts.splice(k, 1);
        b.done();
      }
    }
    burstUniforms.uNightGlow.value = glow;
  }

  private whistle() {
    if (!audio.ctx) return;
    audio.tone(520, RISE * 0.95, { type: "sine", gain: 0.05, glide: 1500, attack: 0.05 });
    audio.noise(RISE * 0.8, { freq: 2600, q: 0.8, gain: 0.03, type: "bandpass", sweep: 5200, attack: 0.1 });
  }

  private bang() {
    if (!audio.ctx) return;
    audio.noise(0.9, { freq: 260, q: 0.7, gain: 0.5, type: "lowpass", sweep: 60, attack: 0.005 });
    audio.tone(70, 0.5, { type: "sine", gain: 0.22, glide: 38, attack: 0.005 });
    // Crackle as the sparks twinkle.
    for (let k = 0; k < 7; k++) audio.noise(0.04, { freq: 4000 + Math.random() * 3000, q: 1.5, gain: 0.06, type: "bandpass", at: audio.now + 1.3 + Math.random() * 1.4 });
  }

  clear() {
    for (const b of this.bursts) { b.points.removeFromParent(); b.points.geometry.dispose(); b.material.dispose(); b.done(); }
    this.bursts.length = 0;
    for (const s of burstUniforms.uBurst.value) s.w = 0;
    burstUniforms.uNightGlow.value = 0;
  }
}
