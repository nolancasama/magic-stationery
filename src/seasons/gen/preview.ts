import * as THREE from "three";
import { houseExamples, petalExample, snowflakeExample } from "./fixtures.ts";
import { buildHouse, checkHouse } from "./house.ts";
import { buildRidge } from "./mountain.ts";
import { artParticleTexture, ParticleField } from "./particles.ts";
import { ridgeArt } from "./ridgeFixture.ts";
import { SEASON_PALETTE, type Season } from "./season.ts";
import { applySnowCover } from "./snowCover.ts";

interface View {
  panel: HTMLElement;
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;
  verticalSpan: number;
  backdropCalls: number;
  sizePoints?: (viewportRatio: number) => void;
}

function view(container: string, caption: string, background: string, verticalSpan: number): View {
  const figure = document.createElement("figure");
  const panel = document.createElement("div");
  panel.className = "view";
  const label = document.createElement("figcaption");
  label.textContent = caption;
  figure.append(panel, label);
  document.getElementById(container)!.append(figure);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(background);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 60);
  return { panel, scene, camera, verticalSpan, backdropCalls: 0 };
}

function houseViews() {
  const captions = ["Rectangular door", "Arched door", "Round door · freeform windows"];
  const seasons: Season[] = ["spring", "autumn", "winter"];
  return houseExamples().map((parts, index) => {
    const season = seasons[index];
    const palette = SEASON_PALETTE[season];
    const shot = view("houses", captions[index], palette.sky, 6.8);
    shot.camera.position.set(0, 6.8, 13);
    shot.camera.lookAt(0, 2, 0);
    shot.scene.add(new THREE.HemisphereLight("#fff9e9", "#a2b9a6", 2.1));
    const sun = new THREE.DirectionalLight("#fff3df", 1.6);
    sun.position.set(-4, 8, 8);
    shot.scene.add(sun);
    const terrain = new THREE.MeshLambertMaterial({ color: palette.ground });
    if (season === "winter") applySnowCover(terrain, { uniform: { value: 0.62 } });
    const plot = new THREE.Mesh(new THREE.CircleGeometry(4.35, 36), terrain);
    plot.rotation.x = -Math.PI / 2;
    plot.position.y = -0.025;
    shot.scene.add(plot);
    shot.backdropCalls = 1;

    const check = checkHouse(parts);
    const house = buildHouse(parts);
    house.group.rotation.y = Math.PI / 6;
    house.setSeason(season, season === "winter" ? 0.86 : 0);
    house.setNight(season === "winter");
    house.windows.at(-1)?.setOpen(index === 0 ? 0.32 : 0);
    shot.scene.add(house.group);
    const door = house.door;
    door?.mesh.updateWorldMatrix(true, false);
    const closed = door?.mesh.matrixWorld.clone();
    door?.open(1);
    door?.mesh.updateWorldMatrix(true, false);
    return {
      shot,
      state: {
        fit: check.ok,
        problems: check.problems.map(problem => problem.code),
        mechanism: door?.mechanism,
        opened: !!closed && !closed.equals(door!.mesh.matrixWorld),
        windows: house.windows.length,
        depth: house.size.d,
        rotation: house.group.rotation.y,
      },
    };
  });
}

function ridgeViews() {
  const seasons: Season[] = ["spring", "summer", "autumn", "winter"];
  return seasons.map(season => {
    const palette = SEASON_PALETTE[season];
    const shot = view("ridges", season[0].toUpperCase() + season.slice(1), palette.sky, 5.05);
    shot.camera.position.set(0, 4.5, 15);
    shot.camera.lookAt(0, 1.85, 0);
    shot.scene.fog = new THREE.Fog(palette.fog, 15.5, 25);
    const ridge = buildRidge(ridgeArt, { width: 10.1, height: 3.65, depth: 2.9, seed: 11 });
    ridge.setSeason(season, season === "winter" ? 1 : 0);
    shot.scene.add(ridge.group);
    return { shot, season };
  });
}

function weatherViews() {
  const kinds = ["snow", "petals"] as const;
  return kinds.map(kind => {
    const snow = kind === "snow";
    const shot = view("weather", snow ? "Drawn snowflakes" : "Drawn petals", snow ? "#536887" : "#576f64", 4.1);
    shot.camera.position.set(0, 2.3, 13);
    shot.camera.lookAt(0, 2.3, 0);
    const field = new ParticleField({
      kind, max: 160, texture: artParticleTexture(snow ? snowflakeExample() : petalExample()),
      area: { min: new THREE.Vector3(-9.2, 0.15, -1.5), max: new THREE.Vector3(9.2, 4.5, 1.5) },
      colors: snow ? ["#ffffff", "#dcecfe"] : ["#ffe9f4", "#ffffff", "#ffbad7"],
    });
    field.setRate(snow ? 32 : 39);
    shot.scene.add(field.object);
    // Three sets its point-size uniform from the whole canvas height.
    shot.sizePoints = ratio => { field.object.material.size = ratio * 1.35; };
    return { shot, field, kind };
  });
}

export function mountPreview() {
  const houses = houseViews();
  const ridges = ridgeViews();
  const weather = weatherViews();
  const views = [...houses, ...ridges, ...weather].map(({ shot }) => shot);
  const board = document.querySelector("main")!;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.info.autoReset = false;
  renderer.domElement.setAttribute("aria-hidden", "true");
  board.append(renderer.domElement);
  const gl = renderer.getContext();
  const extension = gl.getExtension("WEBGL_debug_renderer_info");
  const gpu = extension ? String(gl.getParameter(extension.UNMASKED_RENDERER_WEBGL)) : "not available";

  // Fill the fields before the first frame. The capture URL keeps that frame still.
  for (let frame = 0; frame < 330; frame++) for (const { field, shot } of weather) field.update(1 / 60, shot.camera);

  const calls: number[] = [];
  let ready = false;
  function draw() {
    const { width, height, left, bottom } = board.getBoundingClientRect();
    const canvas = renderer.domElement;
    if (canvas.width !== Math.round(width) || canvas.height !== Math.round(height)) {
      renderer.setSize(Math.round(width), Math.round(height));
    }
    renderer.setScissorTest(false);
    renderer.setClearColor(0, 0);
    renderer.clear();
    renderer.setScissorTest(true);
    for (const [index, { panel, scene, camera, verticalSpan, backdropCalls, sizePoints }] of views.entries()) {
      const bounds = panel.getBoundingClientRect();
      const x = Math.round(bounds.left - left), y = Math.round(bottom - bounds.bottom);
      const w = Math.round(bounds.width), h = Math.round(bounds.height);
      camera.top = verticalSpan / 2;
      camera.bottom = -camera.top;
      camera.right = camera.top * w / h;
      camera.left = -camera.right;
      camera.updateProjectionMatrix();
      sizePoints?.(h / canvas.height);
      renderer.setViewport(x, y, w, h);
      renderer.setScissor(x, y, w, h);
      renderer.info.reset();
      renderer.render(scene, camera);
      calls[index] = renderer.info.render.calls - backdropCalls;
    }
    ready = true;
  }

  Object.defineProperty(window, "seasonsGenPreview", {
    get: () => ({
      ready, gpu,
      houses: houses.map(({ state }, index) => ({ ...state, problems: [...state.problems], calls: calls[index] })),
      ridges: ridges.map(({ season }, index) => ({ season, calls: calls[houses.length + index] })),
      weather: weather.map(({ field, kind }, index) => ({ kind, count: field.count, calls: calls[houses.length + ridges.length + index] })),
    }),
  });

  draw();
  window.addEventListener("resize", draw);
  if (!new URLSearchParams(location.search).has("capture")) {
    let previous = performance.now();
    function animate(now: number) {
      const dt = Math.min(0.05, (now - previous) / 1000);
      previous = now;
      for (const { field, shot } of weather) field.update(dt, shot.camera);
      draw();
      requestAnimationFrame(animate);
    }
    requestAnimationFrame(animate);
  }
}
