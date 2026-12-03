import * as THREE from "three";
import { audio } from "../../audio/audio.ts";
import { canvasTexture } from "../../draw/artTexture.ts";
import { kiteBows, kiteSprite } from "../../toys/toyArt.ts";
import { h } from "../../ui/dom.ts";
import { KITE, MEADOW_KITE } from "../../world/areas/townLayout.ts";
import { cutaway, type Actor } from "../cutaway.ts";
import type { Game, NpcId } from "../game.ts";
import type { Design } from "../save.ts";
import { registerActivity } from "./harness.ts";
import "./kite.css";

const STEP = 1 / 60;
const LIMIT = 60;
const RING_RADIUS = 0.72;
const X_INSET = 0.56;

export const KITE_RINGS: readonly Readonly<{ x: number; y: number }>[] = [
  { x: -22.64, y: 3.48 },
  { x: -20.02, y: 4.88 },
  { x: -21.72, y: 6.28 }
];

type Direction = -1 | 0 | 1;
type FlightPhase = "flying" | "miss" | "won";

export interface KiteFlight {
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly elapsed: number;
  readonly target: number;
  readonly phase: FlightPhase;
}

export function startKite(): KiteFlight {
  return { x: KITE.player.x, y: 2.65, vx: 0, elapsed: 0, target: 0, phase: "flying" };
}

/** Alternate directions. The streaks start before the push so a player can react. */
export function kiteWind(elapsed: number): { direction: -1 | 1; phase: "warning" | "gust"; age: number } | null {
  const sinceStart = elapsed - 3.8;
  if (sinceStart < 0) return null;
  const age = sinceStart % 7.4;
  if (age >= 2.15) return null;
  return { direction: Math.floor(sinceStart / 7.4) % 2 === 0 ? 1 : -1, phase: age < 0.8 ? "warning" : "gust", age };
}

export function stepKite(state: KiteFlight, steer: Direction): KiteFlight {
  if (state.phase !== "flying") return state;
  const elapsed = Math.min(LIMIT, state.elapsed + STEP);
  const wind = kiteWind(elapsed);
  const push = wind?.phase === "gust" ? wind.direction * 0.68 : 0;
  const vx = state.vx + (steer * 1.65 + push - state.vx) * (6.8 * STEP);
  const { minX, maxX, minY, maxY } = KITE.plane;
  const attemptedX = state.x + vx * STEP;
  const x = THREE.MathUtils.clamp(attemptedX, minX + X_INSET, maxX - X_INSET);
  const ring = KITE_RINGS[state.target];
  // The air holds the kite at the next ring's height so a missed approach can be corrected.
  const y = THREE.MathUtils.clamp(Math.min(state.y + 0.26 * STEP, ring.y), minY, maxY);
  const target = Math.hypot(x - ring.x, y - ring.y) <= RING_RADIUS ? state.target + 1 : state.target;
  const phase = target === KITE_RINGS.length ? "won" : elapsed >= LIMIT - 1e-8 ? "miss" : "flying";
  return { x, y, vx: x === attemptedX ? vx : 0, elapsed, target, phase };
}

function directionOf(key: string): Direction {
  switch (key.toLowerCase()) {
    case "arrowleft":
    case "a":
    case "keya":
      return -1;
    case "arrowright":
    case "d":
    case "keyd":
      return 1;
    default:
      return 0;
  }
}

function flightScene(design: Design) {
  const root = new THREE.Group();
  root.name = "kite-flight";
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const maps: THREE.Texture[] = [];
  const { z } = KITE.plane;
  const mat = (params: THREE.MeshBasicMaterialParameters) => {
    const m = new THREE.MeshBasicMaterial(params);
    materials.push(m);
    return m;
  };
  const flat = (canvas: HTMLCanvasElement, w: number, height: number) => {
    const map = canvasTexture(canvas);
    maps.push(map);
    const geometry = new THREE.PlaneGeometry(w, height);
    geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, mat({ map, alphaTest: 0.13, side: THREE.DoubleSide }));
    root.add(mesh);
    return mesh;
  };

  const sprite = kiteSprite(design);
  const height = 1.32;
  const w = height * sprite.canvas.width / sprite.canvas.height;
  const kite = flat(sprite.canvas, w, height);
  kite.name = "flying-kite";
  const tail = kiteBows().slice(0, 3).map((bow) => flat(bow, 0.23, 0.134));
  const bridle = new THREE.Vector3();
  const tailStart = new THREE.Vector3();
  const hand = new THREE.Vector3(KITE.hand.x, KITE.hand.y, KITE.hand.z);
  const stringDirection = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const stringGeometry = new THREE.CylinderGeometry(0.007, 0.007, 1, 5);
  const string = new THREE.Mesh(stringGeometry, mat({ color: "#514047" }));
  geometries.push(stringGeometry);
  root.add(string);

  const tailGeometry = new THREE.BufferGeometry();
  const tailPoints = new THREE.BufferAttribute(new Float32Array((tail.length + 1) * 3), 3).setUsage(THREE.DynamicDrawUsage);
  tailGeometry.setAttribute("position", tailPoints);
  geometries.push(tailGeometry);
  const tailMat = new THREE.LineBasicMaterial({ color: "#514047" });
  const tailLine = new THREE.Line(tailGeometry, tailMat);
  tailLine.frustumCulled = false;
  materials.push(tailMat);
  root.add(tailLine);

  const rim = new THREE.RingGeometry(RING_RADIUS - 0.06, RING_RADIUS + 0.06, 36);
  const trim = new THREE.RingGeometry(RING_RADIUS - 0.028, RING_RADIUS + 0.028, 36);
  const outline = mat({ color: "#425775" });
  const waiting = mat({ color: "#f5f9ff" });
  const active = mat({ color: "#ffce48" });
  geometries.push(rim, trim);
  const rings = KITE_RINGS.map(({ x, y }) => {
    const group = new THREE.Group();
    const fill = new THREE.Mesh(trim, waiting);
    fill.position.z = 0.008;
    group.add(new THREE.Mesh(rim, outline), fill);
    group.position.set(x, y, z - 0.08);
    root.add(group);
    return { group, fill };
  });

  const streakGeometry = new THREE.PlaneGeometry(1, 0.025);
  const streakMaterial = mat({ color: "#ffffff", transparent: true, depthWrite: false, opacity: 0.8 });
  geometries.push(streakGeometry);
  const streaks = Array.from({ length: 5 }, () => new THREE.Mesh(streakGeometry, streakMaterial));
  root.add(...streaks);

  function render(state: KiteFlight) {
    const t = state.elapsed;
    kite.position.set(state.x, state.y, z);
    kite.rotation.set(0, 0.1 * Math.sin(t * 5), -0.13 * state.vx + 0.055 * Math.sin(t * 4));
    bridle.set(w * (sprite.bridle.x - 0.5), height * (0.5 - sprite.bridle.y), 0.015).applyQuaternion(kite.quaternion).add(kite.position);
    string.position.copy(hand).lerp(bridle, 0.5);
    stringDirection.subVectors(bridle, hand);
    string.scale.y = stringDirection.length();
    string.quaternion.setFromUnitVectors(up, stringDirection.normalize());

    tailStart.set(w * (sprite.tail.x - 0.5), height * (0.5 - sprite.tail.y), 0.01).applyQuaternion(kite.quaternion).add(kite.position);
    tailPoints.setXYZ(0, tailStart.x, tailStart.y, tailStart.z);
    tail.forEach((bow, i) => {
      const distance = (i + 1) * 0.25;
      const sway = Math.sin(t * 5.2 - i * 0.7);
      bow.position.set(tailStart.x + (0.2 * sway - 0.34 * state.vx) * distance, tailStart.y - distance, tailStart.z);
      bow.rotation.z = 0.26 * sway - state.vx * 0.12;
      tailPoints.setXYZ(i + 1, bow.position.x, bow.position.y, bow.position.z);
    });
    tailPoints.needsUpdate = true;

    rings.forEach(({ group, fill }, i) => {
      group.visible = i >= state.target;
      fill.material = i === state.target ? active : waiting;
      group.scale.setScalar(i === state.target ? 1 + 0.04 * Math.sin(t * 6) : 1);
    });

    const wind = state.phase === "flying" ? kiteWind(t) : null;
    if (wind) streakMaterial.opacity = wind.phase === "warning" ? 0.46 : 0.83;
    streaks.forEach((streak, i) => {
      streak.visible = wind !== null;
      if (!wind) return;
      const side = wind.direction;
      const progress = (wind.age * (wind.phase === "warning" ? 0.38 : 0.95) + i * 0.13) % 1;
      streak.position.set(KITE.player.x + side * (progress * 8 - 4), state.y - 0.25 + 0.28 * i, z - 0.13);
      streak.scale.x = (wind.phase === "warning" ? 0.65 : 1.35) + i * 0.1;
      streak.rotation.z = side * (0.04 - i * 0.02);
    });
  }

  function dispose() {
    root.removeFromParent();
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    for (const map of maps) map.dispose();
  }

  return { root, render, dispose };
}

interface KiteResult { seconds: number }

function runFlight(
  g: Game, scene: ReturnType<typeof flightScene>, customer?: NpcId, confirmStop?: () => Promise<boolean>
): Promise<KiteResult | null> {
  return new Promise((resolve) => {
    const controls = new AbortController();
    const signal = controls.signal;
    const japanese = g.save.settings.japanese;
    const hint = h("strong");
    const hintJa = h("span", { class: "ja" });
    const progress = h("span", { class: "kite-progress", role: "status" });
    const windLabel = h("span", { class: "kite-wind", hidden: true });
    const clock = h("span", { class: "kite-clock" });
    const help = h("div", { class: "kite-help" }, "Hold ← / → or either side to steer.",
      japanese && h("span", { class: "ja" }, "← → キーか、がめんの ひだり・みぎを おしてね。"));
    const button = (en: string, ja: string, id: string, label?: string) => h("button",
      { class: "round-btn", type: "button", "data-test": id, "aria-label": label },
      en, japanese && h("span", { class: "ja" }, ja));
    const left = button("←", "", "toy-kite-left", "Go left");
    const right = button("→", "", "toy-kite-right", "Go right");
    const retry = button("Retry", "もういちど", "toy-kite-retry");
    const done = button(confirmStop ? "Stop" : "Done ✕", confirmStop ? "やめる" : "おわる", "toy-kite-done");
    const overlay = h("section", { class: "kite-flight-ui", role: "dialog", "aria-modal": true, "aria-label": "Kite flying", tabindex: -1 },
      h("div", { class: "kite-flight-card" },
        h("div", { class: "kite-flight-status" }, progress, windLabel, clock),
        hint, japanese && hintJa, help),
      h("div", { class: "kite-flight-steer" }, left, right),
      h("div", { class: "kite-flight-actions" }, retry, done));
    g.ui.append(overlay);
    overlay.focus({ preventScroll: true });

    let state = startKite();
    let remainder = 0;
    let previousTime: number | undefined;
    let raf = 0;
    let pointer: number | null = null;
    let steeringButton = false;
    let touchDirection: Direction = 0;
    let tapUntil = 0;
    let confirming = false;
    let announcedHint = "";
    const held = new Set<string>();

    function labelDone() {
      const stop = confirmStop && state.phase !== "won";
      done.replaceChildren(stop ? "Stop" : "Done ✕");
      if (japanese) done.append(h("span", { class: "ja" }, stop ? "やめる" : "おわる"));
    }

    function input(key: string, down: boolean) {
      const normalized = key.toLowerCase();
      if (down) held.add(normalized);
      else held.delete(normalized);
    }

    function steer(): Direction {
      if (pointer !== null || state.elapsed < tapUntil) return touchDirection;
      let total = 0;
      for (const key of held) total += directionOf(key);
      return total < 0 ? -1 : total > 0 ? 1 : 0;
    }

    function draw() {
      scene.render(state);
      const aim = KITE_RINGS[state.target];
      const [en, ja] = state.phase === "won" ? ["You did it!", "やったね！"]
        : state.phase === "miss" ? ["Let's try again!", "もういちど やってみよう！"]
        : state.x < aim.x - 0.38 ? ["Go right!", "みぎへ！"]
        : state.x > aim.x + 0.38 ? ["Go left!", "ひだりへ！"] : ["Go up!", "うえへ！"];
      if (en !== announcedHint) {
        announcedHint = en;
        hint.textContent = en;
        hintJa.textContent = ja;
      }
      const clockText = `${Math.max(0, Math.ceil(LIMIT - state.elapsed))} s`;
      if (clock.textContent !== clockText) clock.textContent = clockText;
      const count = `${state.target} / ${KITE_RINGS.length}`;
      if (progress.textContent !== count) progress.textContent = count;
      const wind = state.phase === "flying" ? kiteWind(state.elapsed) : null;
      const hideWind = !wind;
      if (windLabel.hidden !== hideWind) windLabel.hidden = hideWind;
      const windText = wind?.direction === 1 ? "Wind →" : "← Wind";
      if (windLabel.textContent !== windText) windLabel.textContent = windText;
      if (overlay.dataset.phase !== state.phase) overlay.dataset.phase = state.phase;
    }

    function advance(seconds: number) {
      if (confirming) return;
      remainder += seconds;
      while (remainder >= STEP && state.phase === "flying") {
        remainder -= STEP;
        const next = stepKite(state, steer());
        if (next.target !== state.target) {
          const hit = KITE_RINGS[state.target];
          g.effects.burst(new THREE.Vector3(hit.x, hit.y, KITE.plane.z), 12, {
            colors: ["#ffca28", "#fff8e1", "#81d4fa"], speed: 0.9, size: 0.045
          });
          audio.sparkle(4);
        }
        if (kiteWind(next.elapsed)?.phase === "gust" && kiteWind(state.elapsed)?.phase !== "gust") audio.whoosh(0.55);
        state = next;
        if (state.phase === "won") {
          labelDone();
          g.player.emote("cheer", 1.5);
          if (customer) g.cast[customer].emote("cheer", 1.5);
          done.focus({ preventScroll: true });
        } else if (state.phase === "miss") retry.focus({ preventScroll: true });
      }
      draw();
    }

    function tick(now: number) {
      if (state.phase === "flying") advance(previousTime === undefined ? 0 : Math.min((now - previousTime) / 1000, 0.05));
      previousTime = now;
      raf = requestAnimationFrame(tick);
    }

    const unregister = registerActivity("kite", {
      state: () => ({
        ...state, rings: KITE_RINGS.length,
        aim: state.target < KITE_RINGS.length ? { ...KITE_RINGS[state.target] } : null
      }),
      advance,
      input
    });

    function finish() {
      audio.click();
      cancelAnimationFrame(raf);
      controls.abort();
      unregister();
      overlay.remove();
      resolve(state.phase === "won" ? { seconds: Math.round(state.elapsed * 10) / 10 } : null);
    }

    async function requestFinish() {
      if (confirming || signal.aborted) return;
      if (state.phase === "won" || !confirmStop) {
        finish();
        return;
      }
      confirming = true;
      held.clear();
      if (pointer !== null && overlay.hasPointerCapture(pointer)) overlay.releasePointerCapture(pointer);
      pointer = null;
      tapUntil = 0;
      try {
        if (await confirmStop()) finish();
      } finally {
        confirming = false;
        previousTime = undefined;
      }
    }

    function reset() {
      audio.click();
      state = startKite();
      remainder = 0;
      previousTime = undefined;
      tapUntil = 0;
      held.clear();
      pointer = null;
      labelDone();
      overlay.focus({ preventScroll: true });
      draw();
    }

    window.addEventListener("keydown", (event) => {
      if (confirming || event.ctrlKey || event.altKey || event.metaKey) return;
      if (event.key === "Escape") void requestFinish();
      else if (directionOf(event.key)) input(event.key, true);
      else return;
      event.preventDefault();
      event.stopPropagation();
    }, { signal, capture: true });
    window.addEventListener("keyup", (event) => {
      if (!directionOf(event.key)) return;
      input(event.key, false);
      event.preventDefault();
      event.stopPropagation();
    }, { signal, capture: true });
    window.addEventListener("blur", () => {
      held.clear();
      pointer = null;
      tapUntil = 0;
    }, { signal });
    const point = (direction: Direction) => {
      touchDirection = direction;
      tapUntil = state.elapsed + 0.21;
    };
    const half = (event: PointerEvent) => event.clientX < window.innerWidth / 2 ? -1 : 1;
    overlay.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || pointer !== null || state.phase !== "flying" || !(event.target instanceof Element)) return;
      const button = event.target.closest("button");
      if (button === retry || button === done) return;
      pointer = event.pointerId;
      steeringButton = button === left || button === right;
      overlay.setPointerCapture(pointer);
      point(button === left ? -1 : button === right ? 1 : half(event));
      event.preventDefault();
    }, { signal });
    overlay.addEventListener("pointermove", (event) => {
      if (pointer === event.pointerId && !steeringButton) point(half(event));
    }, { signal });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
      overlay.addEventListener(type, (event) => {
        if (pointer === event.pointerId) pointer = null;
      }, { signal });
    }
    for (const [el, side] of [[left, -1], [right, 1]] as const) {
      el.addEventListener("click", (event) => {
        if (event.detail !== 0) return;
        point(side);
      }, { signal });
    }
    retry.addEventListener("click", reset, { signal });
    done.addEventListener("click", () => { void requestFinish(); }, { signal });
    draw();
    raf = requestAnimationFrame(tick);
  });
}

export async function playKite(
  g: Game, design: Design, customer?: NpcId, confirmStop?: () => Promise<boolean>
): Promise<KiteResult | null> {
  const north = ({ x, z }: { x: number; z: number }) => ({ x, z: z - 1 });
  const actors: Actor[] = [{ c: g.player, at: KITE.player, face: north(KITE.player) }];
  if (customer) actors.push({ c: g.cast[customer], at: KITE.customer, face: north(KITE.customer) });
  const backdrop = g.town.places.toys.group;
  const backdropVisible = backdrop.visible;
  // The frozen town places its decorative kite at this anchor. Hide the copy during flight.
  const decorationAt = new THREE.Vector3(MEADOW_KITE.x, MEADOW_KITE.y, MEADOW_KITE.z);
  const decoration = g.town.scene.children.find((child) => child.position.equals(decorationAt));
  const decorationVisible = decoration?.visible;
  const camera = g.engine.camera;
  const fov = camera.fov;
  const shopView = { pos: g.engine.goalPos.clone(), look: g.engine.goalLook.clone() };
  const meadowView = { pos: new THREE.Vector3().copy(KITE.view.pos), look: new THREE.Vector3().copy(KITE.view.look) };
  g.objective(null);
  try {
    return await cutaway(g, actors, meadowView, async () => {
      // The fixed camera sits inside the shop footprint. Open the meadow view for this beat.
      backdrop.visible = false;
      if (decoration) decoration.visible = false;
      // Keep the kite and the children in the low-angle view as the kite climbs.
      camera.fov = 58;
      camera.updateProjectionMatrix();
      const scene = flightScene(design);
      g.town.scene.add(scene.root);
      try {
        scene.render(startKite());
        await g.say(customer ?? "player", "Let's fly!", "たこを あげよう！");
        g.dialogue.hide();
        g.engine.setLensShift(0.18);
        const result = await runFlight(g, scene, customer, confirmStop);
        if (result) await g.say(customer ?? "player", "Wow! It can fly!", "わあ！ とべるね！");
        return result;
      } finally {
        scene.dispose();
      }
    });
  } finally {
    backdrop.visible = backdropVisible;
    if (decoration && decorationVisible !== undefined) decoration.visible = decorationVisible;
    camera.fov = fov;
    camera.updateProjectionMatrix();
    g.engine.setLensShift(0);
    g.focus(shopView, true);
  }
}
