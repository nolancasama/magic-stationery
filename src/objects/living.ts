/**
 * Living drawings: the child's own artwork as a textured plane in the 3D world,
 * animated by what it was recognised as. Recognition decides *how it moves*;
 * it never replaces *how it looks*.
 *
 * Animation is whole-drawing (position, rotation, scale) plus a small vertex
 * deformation in the shader: a travelling wiggle (swimming), a wing flap (the
 * outer parts move up and down), and an idle sway. No body-part detection.
 */
import * as THREE from "three";
import { audio } from "../audio/audio.ts";
import { renderArt, type Art } from "../draw/art.ts";
import { autoFillColour, WHITE_AUTO_FILL, WHITE_DEFAULT_CATEGORIES } from "../draw/autoFillColour.ts";
import type { Effects } from "../world/effects.ts";
import type { Engine } from "../world/engine.ts";
import { blobShadow, timeUniform, vividMat } from "../world/materials.ts";
import { animate, arc, ease, wait } from "../world/tween.ts";
import { made, type Made } from "./made.ts";
import { artVolume, livingVolumeCategory } from "./drawnVolume.ts";
import { addHoopBracket, HOOP_BOARD_BEHIND_ROOT } from "./gym.ts";
import { Parts } from "../world/parts.ts";
import { addBookPages, playBookOpen } from "./bookOpen.ts";
import { buildDrawnScissorArms, snip } from "./scissors.ts";

export interface Fit {
  w: number;
  h: number;
}

export interface LivingFx {
  uWave: { value: number };
  uFlap: { value: number };
  uSway: { value: number };
  uPhase: { value: number };
  uSize: { value: THREE.Vector2 };
  glow: { value: number };
}

export interface Living extends Made {
  art: Art;
  fx: LivingFx;
  w: number;
  h: number;
}

// The same art can be used by different objects: an open net must never reuse
// a solid object's automatically filled texture (or the other way round).
const texCache = {
  filled: new WeakMap<Art, THREE.CanvasTexture>(),
  white: new WeakMap<Art, THREE.CanvasTexture>(),
  open: new WeakMap<Art, THREE.CanvasTexture>()
};

/** Keep the hoop's ring and net openings clear; the child's own fills still apply. */
/** Height of the gym's ring above a hoop display anchor (gym.ts: anchor = RINGS.y - 0.48). */
export const HOOP_RIM_ABOVE_ROOT = 0.48;
/** Smallest gap between the backboard's painted face and any part of a hoop other than its bracket. */
const HOOP_BOARD_CLEARANCE = 0.045;

export function autoFillForObject(label?: string): boolean {
  return label !== "hoop";
}

export function textureOf(art: Art, autoFill = true, category?: string): THREE.CanvasTexture {
  const cache = !autoFill ? texCache.open : category && WHITE_DEFAULT_CATEGORIES.has(category) && autoFillColour(art, category) === WHITE_AUTO_FILL ? texCache.white : texCache.filled;
  let t = cache.get(art);
  if (!t) {
    t = new THREE.CanvasTexture(renderArt(art, 256, { autoFill, category }).canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    cache.set(art, t);
  }
  return t;
}

/** Size that keeps the drawing's own proportions inside a box. */
export function fitSize(art: Art, fit: Fit): { w: number; h: number } {
  const aspect = art.w / art.h;
  let h = fit.h;
  let w = h * aspect;
  if (w > fit.w) {
    w = fit.w;
    h = w / aspect;
  }
  return { w, h };
}

/** The artwork as a living object. Root sits at the drawing's bottom centre. */
export function buildLiving(art: Art, fit: Fit, opts: { shadow?: boolean; glow?: boolean; label?: string; hinge?: boolean } = {}): Living {
  const category = !opts.hinge && livingVolumeCategory(opts.label);
  const autoFill = autoFillForObject(opts.label);
  const texture = textureOf(art, autoFill, opts.label);
  const volume = category ? artVolume(art, category, fit, false, texture.image as HTMLCanvasElement, autoFill) : null;
  const { w, h } = volume ?? fitSize(art, fit);
  const scissors = opts.label === "scissors" && opts.hinge;
  const fx: LivingFx = {
    uWave: { value: 0 },
    uFlap: { value: 0 },
    uSway: { value: 0.12 },
    uPhase: { value: Math.random() * 10 },
    uSize: { value: new THREE.Vector2(w, h) },
    glow: { value: 0 }
  };
  const mat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.06, side: THREE.DoubleSide, toneMapped: false });
  if (scissors) mat.forceSinglePass = true;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGlow = fx.glow;
    if (!scissors) {
      shader.uniforms.uTime = timeUniform;
      shader.uniforms.uWave = fx.uWave;
      shader.uniforms.uFlap = fx.uFlap;
      shader.uniforms.uSway = fx.uSway;
      shader.uniforms.uPhase = fx.uPhase;
      shader.uniforms.uSize = fx.uSize;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uTime, uWave, uFlap, uSway, uPhase;\nuniform vec2 uSize;")
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          float lt = uTime + uPhase;
          float nx = transformed.x / (uSize.x * 0.5);
          float ny = transformed.y / uSize.y;
          transformed.y += uWave * uSize.y * 0.09 * sin(nx * 3.2 - lt * 8.0) * abs(nx);
          transformed.y += uFlap * uSize.y * 0.28 * sin(lt * 12.0) * nx * nx;
          transformed.x += uSway * uSize.x * 0.06 * ny * ny * sin(lt * 1.7);`
        );
    }
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uGlow;")
      .replace("#include <dithering_fragment>", "#include <dithering_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0, 0.93, 0.6), uGlow * 0.55);");
  };
  mat.customProgramCacheKey = () => scissors ? "ms-scissors" : "ms-living";
  const m = made(opts.label ?? "drawing", h, null) as Living;
  if (volume) {
    // These anchors describe the old artwork plane: put the rear surface on
    // it so the notebook rests on its board and the bag sits outside Taro's
    // shirt / the display wall. Crayons also lean on their bottom ledge.
    if (["notebook", "schoolbag", "crayon"].includes(opts.label ?? "")) volume.mesh.position.z = volume.d / 2;
    // The gym's hoop anchors sit 0.48 below the ring (RINGS.y - 0.48): seat the 3D rim on the ring itself.
    // The rim is centred on the root; the bracket spans the measured gap from the board to the
    // back of the drawn rim, so only the bracket meets the board.
    if (opts.label === "hoop" && volume.rimY !== undefined) {
      volume.mesh.position.y = HOOP_RIM_ABOVE_ROOT - volume.rimY;
      // Never behind the board, even for an unusual drawing whose net reaches past its rim.
      const back = volume.mesh.geometry.boundingBox!.min.z;
      volume.mesh.position.z = Math.max(0, HOOP_BOARD_CLEARANCE - HOOP_BOARD_BEHIND_ROOT - back);
      const tube = volume.rimTube ?? 0.03;
      const p = new Parts();
      addHoopBracket(p, (volume.rimBackZ ?? back) + volume.mesh.position.z, HOOP_RIM_ABOVE_ROOT - tube / 2, tube);
      const bracket = p.mesh(vividMat);
      bracket.name = "hoop-bracket";
      m.inner.add(bracket);
    }
    volume.mesh.material.onBeforeCompile = shader => {
      shader.uniforms.uGlow = fx.glow;
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform float uGlow;")
        .replace("#include <dithering_fragment>", "#include <dithering_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0, 0.93, 0.6), uGlow * 0.55);");
    };
    volume.mesh.material.customProgramCacheKey = () => "ms-living-volume";
    m.parts.sprite = volume.mesh;
    m.inner.add(volume.mesh);
    mat.dispose();
  } else if (scissors) {
    buildDrawnScissorArms(m, art, w, h, mat);
    m.parts.sprite = m.parts.armA;
  } else if (opts.hinge && opts.label === "book") {
    // Keep the full drawing and its shader coordinates; move the mesh relative to the spine.
    const geo = new THREE.PlaneGeometry(w, h, 12, 8);
    geo.translate(0, h / 2, 0);
    const sprite = new THREE.Mesh(geo, mat);
    sprite.position.x = w / 2;
    const front = new THREE.Group();
    front.position.x = -w / 2;
    front.add(sprite);
    m.inner.add(front);
    m.parts.front = front;
    m.parts.sprite = sprite;
    const shell = new THREE.Group();
    const coverMaterial = new THREE.MeshBasicMaterial({ color: "#71869b", side: THREE.DoubleSide });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(w, h), coverMaterial);
    back.position.set(0, h / 2, -0.024);
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.008, h, 0.024), coverMaterial);
    spine.position.set(-w / 2, h / 2, -0.012);
    shell.add(back, spine);
    shell.visible = false;
    m.inner.add(shell);
    m.parts.bookShell = shell;
    addBookPages(m, w, h, 0, 0.004);
  } else {
    const geo = new THREE.PlaneGeometry(w, h, 12, 8);
    geo.translate(0, h / 2, 0);
    const sprite = new THREE.Mesh(geo, mat);
    // A flat hoop picture (no 3D rim could be built) hangs just in front of the board, as before.
    if (opts.label === "hoop") sprite.position.z = HOOP_BOARD_CLEARANCE - HOOP_BOARD_BEHIND_ROOT;
    m.inner.add(sprite);
    m.parts.sprite = sprite;
  }
  if (opts.glow) {
    const g = renderArt(art, 256, { glowOnly: "#ffd54f" });
    const gt = new THREE.CanvasTexture(g.canvas);
    gt.colorSpace = THREE.SRGBColorSpace;
    const gw = w * (g.canvas.width / (g.canvas.width - Math.ceil(256 * 0.16)));
    const gh = gw / g.aspect;
    const glowGeo = new THREE.PlaneGeometry(gw, gh);
    glowGeo.translate(0, h / 2, (opts.label === "hoop" && !volume ? HOOP_BOARD_CLEARANCE - HOOP_BOARD_BEHIND_ROOT : 0) - 0.004);
    const glow = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ map: gt, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, toneMapped: false }));
    m.inner.add(glow);
    m.parts.glow = glow;
  }
  if (opts.shadow) m.root.add(blobShadow(Math.max(0.12, w * 0.35)));
  m.art = art;
  m.fx = fx;
  m.w = w;
  m.h = h;
  return m;
}

function setGlow(m: Living, v: number) {
  m.fx.glow.value = v;
  const g = m.parts.glow as THREE.Mesh | undefined;
  if (g) (g.material as THREE.MeshBasicMaterial).opacity = v;
}

function setDepthTest(m: Living, on: boolean) {
  m.root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      (mesh.material as THREE.Material).depthTest = on;
      mesh.renderOrder = on ? 0 : 30;
    }
  });
}

export interface FromScreen {
  /** The drawing's own box on screen (CSS px). */
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The transformation, continuous from page to world: the drawing glows, lifts
 * off the page, gains movement, flies (sparkling) to its place and lands.
 * The object that flies is the object that stays.
 */
export async function bringToLife(engine: Engine, scene: THREE.Scene, effects: Effects, m: Living, from: FromScreen, at: THREE.Vector3, rot: THREE.Euler): Promise<void> {
  const dist = 3;
  const cx = from.x + from.w / 2;
  const cy = from.y + from.h / 2;
  const worldH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(engine.camera.fov / 2));
  const startScale = Math.max(0.2, ((from.h / window.innerHeight) * worldH) / m.h);
  // The root is at the bottom centre: start with the drawing's centre where it was on the page.
  const startCenter = engine.fromScreen(cx, cy, dist);
  const camQ = engine.camera.quaternion.clone();
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camQ);
  const start = startCenter.clone().addScaledVector(up, (-m.h * startScale) / 2);
  const endQ = new THREE.Quaternion().setFromEuler(rot);
  m.root.position.copy(start);
  m.root.quaternion.copy(camQ);
  m.root.scale.setScalar(startScale);
  setDepthTest(m, false);
  setGlow(m, 1);
  scene.add(m.root);
  effects.burst(startCenter, 30, { speed: 1.6, size: 0.08 });
  audio.sparkle(5);
  // Lift off the page.
  await animate(0.35, (k) => {
    m.root.scale.setScalar(startScale * (1 + 0.1 * ease.out(k)));
    m.root.position.copy(start).addScaledVector(new THREE.Vector3(0, 0, 1).applyQuaternion(camQ), 0.25 * ease.out(k));
    m.fx.uWave.value = 0.6 * k;
  });
  // Fly into the world, alive.
  audio.whoosh(0.9);
  const p0 = m.root.position.clone();
  const ctrl = p0.clone().lerp(at, 0.5);
  ctrl.y = Math.max(p0.y, at.y) + 1.2;
  const s0 = m.root.scale.x;
  const pos = new THREE.Vector3();
  await animate(1.0, (k) => {
    const e = ease.inOut(k);
    const a = (1 - e) * (1 - e);
    const b = 2 * (1 - e) * e;
    const c = e * e;
    pos.set(a * p0.x + b * ctrl.x + c * at.x, a * p0.y + b * ctrl.y + c * at.y, a * p0.z + b * ctrl.z + c * at.z);
    m.root.position.copy(pos);
    m.root.scale.setScalar(s0 + (1 - s0) * e);
    m.root.quaternion.slerpQuaternions(camQ, endQ, e);
    m.inner.rotation.z = Math.sin(k * Math.PI * 2) * 0.25 * (1 - k);
    m.fx.uWave.value = 0.6 * (1 - k);
    for (let i = 0; i < 3; i++) effects.emit(pos.clone().add(new THREE.Vector3(0, m.h * 0.5, 0)), { spread: 0.25, life: 0.7, size: 0.09, gravity: -0.4 });
  });
  m.root.position.copy(at);
  m.root.quaternion.copy(endQ);
  m.root.scale.setScalar(1);
  m.inner.rotation.z = 0;
  setDepthTest(m, true);
  audio.magic();
  effects.burst(at.clone().add(new THREE.Vector3(0, m.h * 0.5, 0)), 40, { speed: 2.2, size: 0.11 });
  await animate(0.6, (k) => setGlow(m, 1 - k));
  const g = m.parts.glow as THREE.Mesh | undefined;
  if (g) {
    m.inner.remove(g);
    g.geometry.dispose();
    (g.material as THREE.MeshBasicMaterial).map?.dispose();
    (g.material as THREE.Material).dispose();
    delete m.parts.glow;
  }
}

// ---------------------------------------------------------------- entrances in displays

async function squash(m: Living, amount = 0.14, dur = 0.16) {
  const sx = Math.sign(m.inner.scale.x) || 1;
  await animate(dur, (k) => {
    const s = Math.sin(k * Math.PI) * amount;
    m.inner.scale.set(sx * (1 + s), 1 - s, 1);
  });
}

async function hopIn(m: Living, heights: number[]) {
  for (const h of heights) {
    await animate(0.18 + h * 0.6, (k) => (m.inner.position.y = arc(k) * h));
    audio.bounce(1.3 + h);
    await squash(m, 0.25 * (h + 0.3), 0.12);
  }
}

/** How each display's drawing settles into place. */
export const ENTRANCES: Record<string, (m: Living) => Promise<void>> = {
  // Pencils and rulers spin into place.
  spin: async (m) => {
    await animate(0.85, (k) => {
      m.inner.position.y = arc(k) * 0.5;
      m.inner.rotation.y = ease.inOut(k) * Math.PI * 4;
    });
    audio.bounce(1.6);
    await squash(m, 0.1);
  },
  bounce: (m) => hopIn(m, [0.45, 0.2, 0.08]),
  snip,
  drop: async (m) => {
    await animate(0.5, (k) => {
      m.inner.position.y = 0.5 * (1 - k * k);
      m.inner.rotation.y = k * Math.PI * 3;
    });
    m.inner.rotation.y = 0;
    audio.bounce(2);
    await squash(m, 0.12);
  },
  book: (m) => playBookOpen(m, { shell: "bookShell" }),
  flutter: async (m) => {
    audio.flap();
    await animate(0.9, (k) => {
      m.inner.position.y = 0.6 * (1 - ease.out(k));
      m.inner.rotation.z = Math.sin(k * Math.PI * 4) * 0.25 * (1 - k);
      m.fx.uFlap.value = 0.3 * (1 - k);
    });
    m.fx.uFlap.value = 0;
    audio.bounce(1.8);
  },
  hop: (m) => hopIn(m, [0.3, 0.12])
};

// ---------------------------------------------------------------- free behaviour by category

export interface Roam {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface PlayContext {
  effects: Effects;
  roam: Roam;
  camera: THREE.Vector3;
  /** Seconds to play. */
  seconds?: number;
}

export type Behaviour = "swim" | "fly" | "hop" | "walk" | "waddle" | "jump" | "bounce" | "drive" | "rise" | "grow" | "wobble";

const CATEGORY: Record<string, Behaviour> = {};
const add = (b: Behaviour, labels: string) => labels.split(",").forEach((l) => (CATEGORY[l.trim()] = b));
add("swim", "fish,whale,shark,dolphin,octopus,sea turtle,crab,mermaid");
add("fly", "bird,duck,owl,parrot,flamingo,swan,butterfly,bee,airplane,helicopter,dragon");
add("hop", "rabbit,frog,kangaroo,mouse");
add("jump", "monkey,squirrel,teddy-bear");
add("waddle", "penguin");
add("walk", "cat,dog,lion,tiger,bear,elephant,giraffe,zebra,panda,camel,crocodile,rhinoceros,horse,cow,pig,sheep,snake,snail,spider,hedgehog");
add("bounce", "basketball,soccer ball,baseball,apple,orange,circle,donut,smiley face,cookie,watermelon,grapes,strawberry,blueberry,pear,onion,potato");
add("drive", "car,bus,train,bicycle,skateboard,sailboat");
add("rise", "sun,moon,star,cloud,rainbow,lightning,snowflake,light bulb,crown,umbrella");
add("grow", "flower,tree,palm tree,cactus,bush,grass,leaf,mushroom,broccoli,carrot,house plant");

export function behaviourOf(label: string): Behaviour {
  return CATEGORY[label] ?? "wobble";
}

/** Size box for a free creature by behaviour (it keeps its own proportions inside). */
export function fitFor(b: Behaviour): Fit {
  switch (b) {
    case "bounce":
      return { w: 0.4, h: 0.4 };
    case "fly":
    case "swim":
      return { w: 0.75, h: 0.5 };
    case "rise":
      return { w: 0.6, h: 0.6 };
    case "grow":
      return { w: 0.5, h: 0.7 };
    default:
      return { w: 0.85, h: 0.65 };
  }
}

function clampToRoam(v: THREE.Vector3, r: Roam, margin = 0.3) {
  v.x = Math.min(r.maxX - margin, Math.max(r.minX + margin, v.x));
  v.z = Math.min(r.maxZ - margin, Math.max(r.minZ + margin, v.z));
}

function randomIn(r: Roam): THREE.Vector3 {
  const v = new THREE.Vector3(r.minX + Math.random() * (r.maxX - r.minX), 0, r.minZ + Math.random() * (r.maxZ - r.minZ));
  clampToRoam(v, r);
  return v;
}

/** Keep facing the camera; mirror the drawing to face the way it moves across the screen. */
function face(m: Living, ctx: PlayContext, across: number) {
  const o = m.root;
  o.rotation.set(0, Math.atan2(ctx.camera.x - o.position.x, ctx.camera.z - o.position.z), 0);
  if (Math.abs(across) > 1e-4) {
    // Turn by mirroring towards full width (never towards the current width, which can be ~0 mid-turn).
    const target = Math.sign(across);
    m.inner.scale.x += (target - m.inner.scale.x) * 0.25;
  }
}

async function travel(m: Living, ctx: PlayContext, to: THREE.Vector3, speed: number, each?: (k: number, dist: number) => void) {
  const from = m.root.position.clone();
  const dist = Math.max(0.01, from.distanceTo(to));
  // Direction across the screen decides which way the drawing faces.
  const camRight = new THREE.Vector3().subVectors(ctx.camera, from).setY(0).normalize();
  const side = new THREE.Vector3(camRight.z, 0, -camRight.x).negate();
  const across = new THREE.Vector3().subVectors(to, from).dot(side);
  await animate(dist / speed, (k) => {
    m.root.position.lerpVectors(from, to, k);
    face(m, ctx, across);
    each?.(k, dist);
  });
}

export async function play(m: Living, b: Behaviour, ctx: PlayContext): Promise<void> {
  const T = ctx.seconds ?? 4.5;
  const t0 = performance.now();
  const timeLeft = () => T - (performance.now() - t0) / 1000;
  const r = ctx.roam;
  m.fx.uSway.value = 0.12;
  switch (b) {
    case "swim": {
      m.fx.uWave.value = 1;
      const base = m.root.position.y;
      const startY = base + 0.7;
      await animate(0.5, (k) => (m.root.position.y = base + 0.7 * ease.out(k)));
      while (timeLeft() > 0) {
        const to = randomIn(r);
        to.y = startY + (Math.random() - 0.5) * 0.5;
        await travel(m, ctx, to, 0.9, (k) => (m.inner.position.y = Math.sin(k * Math.PI * 3) * 0.05));
      }
      m.fx.uWave.value = 0;
      break;
    }
    case "fly": {
      m.fx.uFlap.value = 1;
      audio.animal("bird");
      const base = m.root.position.y;
      while (timeLeft() > 0) {
        const to = randomIn(r);
        to.y = base + 1.0 + Math.random() * 0.7;
        await travel(m, ctx, to, 1.6, (k) => (m.inner.rotation.z = Math.sin(k * Math.PI) * 0.15));
      }
      m.fx.uFlap.value = 0;
      break;
    }
    case "hop":
    case "jump": {
      const hgt = b === "jump" ? 0.6 : 0.32;
      while (timeLeft() > 0) {
        const to = m.root.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.6, 0, (Math.random() - 0.5) * 0.8));
        clampToRoam(to, r);
        await travel(m, ctx, to, 1.6, (k) => {
          m.inner.position.y = arc(k) * hgt;
          m.inner.scale.y = 1 + Math.sin(k * Math.PI) * 0.12;
        });
        audio.bounce(1.7);
        await squash(m, 0.18, 0.12);
      }
      break;
    }
    case "walk":
    case "waddle": {
      audio.animal(m.kind);
      while (timeLeft() > 0) {
        const to = randomIn(r);
        await travel(m, ctx, to, 0.7, (k, dist) => {
          const steps = k * dist * 6;
          m.inner.position.y = Math.abs(Math.sin(steps * Math.PI)) * 0.04;
          m.inner.rotation.z = (b === "waddle" ? 0.18 : 0.05) * Math.sin(steps * Math.PI);
        });
        await wait(0.3);
      }
      break;
    }
    case "bounce": {
      // Simple sphere physics on a collision proxy; the picture rolls as it moves.
      const rad = Math.min(m.w, m.h) / 2;
      // Pivot at the picture's centre so it rolls instead of tipping over its base.
      const sprite = m.parts.sprite;
      sprite.position.y = -m.h / 2;
      m.inner.position.y = m.h / 2;
      const v = new THREE.Vector3((Math.random() - 0.5) * 3, 3.4, (Math.random() - 0.5) * 2);
      const o = m.root;
      await animate(T, (_k, dt) => {
        v.y -= 9.8 * dt;
        o.position.addScaledVector(v, dt);
        if (o.position.y < 0) {
          o.position.y = 0;
          if (v.y < -0.6) {
            audio.bounce(1.2 + Math.random() * 0.2);
            m.inner.scale.set(1.15, 0.85, 1);
          }
          v.y = -v.y * 0.72;
          v.x *= 0.93;
          v.z *= 0.93;
        }
        m.inner.scale.x += (1 - m.inner.scale.x) * 0.2;
        m.inner.scale.y += (1 - m.inner.scale.y) * 0.2;
        if (o.position.x < r.minX + rad || o.position.x > r.maxX - rad) v.x = -v.x;
        if (o.position.z < r.minZ + rad || o.position.z > r.maxZ - rad) v.z = -v.z;
        clampToRoam(o.position, r, rad);
        face(m, ctx, 0);
        m.inner.rotation.z -= (v.x * dt) / rad;
      });
      sprite.position.y = 0;
      m.inner.rotation.z = 0;
      break;
    }
    case "drive": {
      audio.animal("car");
      while (timeLeft() > 0) {
        const to = randomIn(r);
        await travel(m, ctx, to, 1.8, (k) => (m.inner.position.y = Math.abs(Math.sin(k * 40)) * 0.01));
      }
      audio.animal("car");
      break;
    }
    case "rise": {
      const y0 = m.root.position.y;
      audio.sparkle(6, 784);
      await animate(T, (k) => {
        m.root.position.y = y0 + ease.out(Math.min(1, k * 2)) * 1.4 + Math.sin(k * 10) * 0.04;
        m.inner.rotation.z = Math.sin(k * Math.PI * 3) * 0.2;
        face(m, ctx, 0);
        if (Math.random() < 0.3) ctx.effects.twinkle({ x: m.root.position.x, y: m.root.position.y + m.h * 0.5, z: m.root.position.z }, m.w * 0.5, "#fff59d");
      });
      break;
    }
    case "grow": {
      face(m, ctx, 0);
      await animate(0.8, (k) => m.inner.scale.setScalar(0.2 + 0.8 * ease.elastic(k)));
      audio.sparkle(4, 1318);
      m.fx.uSway.value = 1;
      await wait(Math.max(0.5, T - 0.8));
      m.fx.uSway.value = 0.12;
      break;
    }
    default: {
      while (timeLeft() > 0) {
        const to = m.root.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 0, (Math.random() - 0.5) * 0.6));
        clampToRoam(to, r);
        await travel(m, ctx, to, 1.4, (k) => {
          m.inner.position.y = arc(k) * 0.25;
          m.inner.rotation.z = Math.sin(k * Math.PI * 2) * 0.15;
        });
        audio.bounce(1.6);
        await squash(m, 0.14, 0.12);
      }
    }
  }
  m.inner.position.y = 0;
  m.inner.rotation.z = 0;
}
