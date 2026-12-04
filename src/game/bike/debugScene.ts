import * as THREE from "three";
import { buildDrawnBike, type DrawnBike } from "../../objects/drawnBike.ts";
import { openBikeDesigner } from "../../ui/bikeDesigner.ts";
import { h } from "../../ui/dom.ts";
import { Character } from "../../world/characters.ts";
import { Parts } from "../../world/parts.ts";
import { CAST } from "../cast.ts";
import { bikeWheelbase } from "./layout.ts";
import { BIKE_FIXED_STEP, BIKE_RUN_DISTANCE, createBikeSim, sample } from "./physics.ts";
import { BIKE_SAMPLE_WHEELS, sampleBikeDesign } from "./samples.ts";

function seatRider(bike: DrawnBike) {
  const character = new Character(CAST.player.look);
  const pivot = new THREE.Group();
  bike.seatAnchor.add(pivot);
  pivot.add(character.model);
  pivot.rotation.z = -0.18;
  const model = character.model;
  model.rotation.set(0, Math.PI / 2, 0);
  model.position.y = -0.355 * model.scale.y;
  character.head.rotation.y = -0.18;

  const down = new THREE.Vector3(0, -1, 0);
  const target = new THREE.Vector3();
  function reach(limb: THREE.Group, anchor: THREE.Object3D, length: number, z = 0) {
    target.set(0, 0, z);
    anchor.localToWorld(target);
    model.worldToLocal(target);
    target.sub(limb.position);
    limb.scale.y = target.length() / length;
    limb.quaternion.setFromUnitVectors(down, target.normalize());
  }
  reach(character.armL, bike.barsAnchor, 0.29, 0.126);
  reach(character.armR, bike.barsAnchor, 0.29, -0.126);

  const legL = character.legL;
  const legR = character.legR;
  const riderGeometries = new Set<THREE.BufferGeometry>();
  model.traverse((node) => {
    if (node instanceof THREE.Mesh) riderGeometries.add(node.geometry);
  });
  return {
    pose() {
      // Stretch the stock character's simple one-piece legs to the pedals.
      reach(legL, bike.pedalAnchors[0], 0.34);
      reach(legR, bike.pedalAnchors[1], 0.34);
    },
    dispose() {
      for (const riderGeometry of riderGeometries) riderGeometry.dispose();
    }
  };
}

/** Standalone debug cutaway. The town and save lifecycle are handled by the game. */
export function openBikeScene(app: HTMLElement, params: URLSearchParams) {
  const kind = BIKE_SAMPLE_WHEELS.find((name) => name === params.get("wheel")) ?? "circle";
  let design = sampleBikeDesign(kind);
  let sim = createBikeSim(design);
  let bike = buildDrawnBike(design);
  let rider = seatRider(bike);
  let run = sample(design);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#e5f4fc");
  scene.add(bike.group, new THREE.HemisphereLight(0xfff6e5, 0xb4a6be, 2.15));
  const light = new THREE.DirectionalLight(0xfff3df, 1.45);
  light.position.set(-2, 4, 5);
  scene.add(light);

  const track = new Parts();
  const stripLength = BIKE_RUN_DISTANCE + 12;
  track.box(stripLength, 0.11, 3.1, "#b6c4d5", { p: [BIKE_RUN_DISTANCE / 2, -0.055, 0] });
  track.box(stripLength, 0.08, 1.4, "#a1c6a8", { p: [BIKE_RUN_DISTANCE / 2, -0.042, -2.25] });
  // Fixed marks on the shoulder give a visible reference as the camera follows.
  for (let x = -3; x <= BIKE_RUN_DISTANCE + 4; x += 0.5) {
    track.box(0.24, 0.004, 0.035, "#f2f6f7", { p: [x, 0.003, 0.38] });
  }
  const groundMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
  const ground = track.mesh(groundMaterial);
  scene.add(ground);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.domElement.style.cssText = "display:block;width:100%;height:100%";
  const gl = renderer.getContext();
  const rendererInfo = gl.getExtension("WEBGL_debug_renderer_info");
  const rendererName = rendererInfo ? String(gl.getParameter(rendererInfo.UNMASKED_RENDERER_WEBGL)) : "not available";
  const camera = new THREE.OrthographicCamera();
  const view = h("div", { "data-test": "bike-scene", style: { position: "absolute", inset: 0 } }, renderer.domElement);
  const heading = h("div", {
    class: "card",
    style: { position: "absolute", left: "24px", top: "24px", padding: "16px 20px" }
  }, h("h2", {}, "Test Ride!", h("span", { class: "ja", style: { display: "block", fontSize: "15px" } }, "ためしてみよう！")));
  const feedback = h("p", { "data-test": "bike-feedback" });
  const controls = h("div", {
    style: { position: "absolute", right: "24px", bottom: "24px", display: "flex", gap: "12px" }
  });
  const edit = h("button", { class: "tool", type: "button", onclick: () => { void editDesign(); } },
    "Design", h("span", { class: "ja" }, "デザイン"));
  const replay = h("button", { class: "tool", type: "button", onclick: () => { sim.reset(); draw(); schedule(); } },
    "Ride again", h("span", { class: "ja" }, "もういちど のる"));
  controls.append(edit, replay);
  heading.append(feedback);
  view.append(heading, controls);
  app.append(view);

  let frame = 0;
  let last = 0;
  let designing = false;
  let disposed = false;
  const poseTime = params.has("t") ? Number(params.get("t")) : null;
  const editor = new AbortController();

  function draw() {
    const { state } = sim;
    bike.applyState(state);
    rider.pose();
    const centre = state.x + bikeWheelbase(design) / 2;
    camera.position.set(centre, 0.79, 5);
    camera.lookAt(centre, 0.79, 0);
    if (feedback.hidden === state.done) feedback.hidden = !state.done;
    renderer.render(scene, camera);
  }

  function tick(now: number) {
    frame = 0;
    if (last) sim.step((now - last) / 1000);
    last = now;
    draw();
    schedule();
  }

  function schedule() {
    if (!frame && !disposed && !document.hidden && !designing && !sim.state.done) frame = requestAnimationFrame(tick);
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = last = 0;
  }

  function visibility() {
    if (document.hidden) stop();
    else if (poseTime === null) schedule();
  }

  function resize() {
    const width = Math.max(1, app.clientWidth);
    const height = Math.max(1, app.clientHeight);
    const aspect = width / height;
    const extent = Math.max(0.96, 1.28 / aspect);
    renderer.setSize(width, height, false);
    camera.left = -extent * aspect;
    camera.right = extent * aspect;
    camera.top = extent;
    camera.bottom = -extent;
    camera.updateProjectionMatrix();
    draw();
  }

  function setFeedback() {
    feedback.replaceChildren(run.feedback.en, h("span", { class: "ja", style: { display: "block" } }, run.feedback.ja));
  }

  async function editDesign(stage?: 1 | 2 | 3, incomplete = false) {
    if (designing) return;
    designing = true;
    stop();
    const draft = incomplete ? { ...design, seat: { x: design.seat.x - 90, y: 25 } } : design;
    const result = await openBikeDesigner(app, { design: draft, stage, showProblems: incomplete, signal: editor.signal });
    designing = false;
    if (disposed) return;
    if (result) {
      rider.dispose();
      bike.dispose();
      design = result;
      sim = createBikeSim(design);
      bike = buildDrawnBike(design);
      rider = seatRider(bike);
      scene.add(bike.group);
      run = sample(design);
      setFeedback();
    }
    draw();
    if (result || poseTime === null) schedule();
  }

  function dispose() {
    disposed = true;
    stop();
    editor.abort();
    removeEventListener("resize", resize);
    document.removeEventListener("visibilitychange", visibility);
    rider.dispose();
    bike.dispose();
    ground.geometry.dispose();
    groundMaterial.dispose();
    renderer.dispose();
    view.remove();
  }

  if (poseTime !== null && Number.isFinite(poseTime)) {
    const ticks = Math.floor(Math.max(0, Math.min(run.time, poseTime)) / BIKE_FIXED_STEP);
    for (let i = 0; i < ticks; i++) sim.step(BIKE_FIXED_STEP);
  }
  setFeedback();
  resize();
  addEventListener("resize", resize);
  addEventListener("pagehide", dispose, { once: true });
  document.addEventListener("visibilitychange", visibility);

  if (params.has("e2e")) {
    const snapshot = () => ({ ...sim.state, seat: { ...sim.state.seat }, contactR: { ...sim.state.contactR }, contactF: { ...sim.state.contactF } });
    Object.assign(window, { __ms_bike: Object.freeze({ state: snapshot, renderer: rendererName, sample: kind }) });
  }
  const stage = params.get("designer");
  if (stage === "1" || stage === "2" || stage === "3") void editDesign(Number(stage) as 1 | 2 | 3);
  else if (stage === "incomplete") void editDesign(3, true);
  else if (poseTime === null) schedule();
  view.dataset.ready = "true";
}
