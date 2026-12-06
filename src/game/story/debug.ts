import * as THREE from "three";
import { artFromDrawing } from "../../draw/art.ts";
import { buildStoryBook, storyBookMapping, type BookPage } from "../../objects/storyBook.ts";
import { DrawPanel } from "../../ui/drawPanel.ts";
import { h } from "../../ui/dom.ts";
import { openPageEditor } from "../../ui/storyPageEditor.ts";
import { BookBrowser } from "./browse.ts";
import { STORY_PAGE_SIZE, renderEndPage, renderPage, renderTitlePage } from "./compose.ts";
import { sampleBookstore } from "./debugArt.ts";
import type { Story } from "./lostBalloon.ts";
import { STORY_ID, STORY_IDS, type StoryId } from "../postgame.ts";
import { storyById, storyCoverColor } from "./registry.ts";

type SampleStore = ReturnType<typeof sampleBookstore>;
const pageSize = { ...STORY_PAGE_SIZE, scale: 1 };

export function showStoryDebug(app: HTMLElement, scene: "book" | "pageEditor", params: URLSearchParams) {
  const requested = params.get("story");
  const id = STORY_IDS.includes(requested as StoryId) ? requested as StoryId : STORY_ID;
  const story = storyById(id);
  const sample = sampleBookstore(id);
  if (scene === "book") return showBook(app, sample, params, story);
  const initial = Number(params.get("page") ?? 3);
  const index = Number.isInteger(initial) && initial >= 1 && initial <= story.pages.length ? initial - 1 : 2;
  if (params.has("missing")) {
    const required = story.pages[index].draw;
    if (required) delete sample.art[required];
  }
  return editPages(app, sample, index, story);
}

async function editPages(app: HTMLElement, sample: SampleStore, initial: number, story: Story) {
  app.style.background = "#e7efe7";
  const draw = new DrawPanel(app, {
    guess: () => null, japanese: () => true, onTouchpadToggle: () => {}, confirmDiscard: async () => true
  });
  const drawDeco = async () => {
    draw.open({
      word: "Decorate", wordWithArticle: "Decorate", ja: "かざる", help: 0, touchpadPen: false, example: null,
      free: { title: "Decorate your picture", ja: "えを かざろう", say: "Decorate your picture!" }
    });
    const result = await draw.next();
    draw.hide();
    return result.kind === "finish" && result.drawing.strokes.length ? artFromDrawing(result.drawing) : null;
  };
  let index = initial;
  while (index >= 0 && index < story.pages.length) {
    const action = await openPageEditor(story, index, sample, { container: app, drawDeco });
    if (action === "cancel") break;
    index += action === "next" ? 1 : -1;
  }
  draw.veil.remove();
  app.append(h("a", { href: `?scene=pageEditor&story=${story.id}`, style: { position: "absolute", left: "24px", top: "24px" } }, "Open page editor"));
}

function textureFor(page: BookPage, sample: SampleStore, story: Story, cover = false) {
  const canvas = h("canvas", { width: pageSize.w, height: pageSize.h });
  const ctx = canvas.getContext("2d")!;
  if (typeof page === "number") renderPage(ctx, story, page, sample, pageSize);
  else if (page === "end") renderEndPage(ctx, pageSize);
  else if (page === "title") {
    renderTitlePage(ctx, story, sample, pageSize, "Sample drawings");
    if (cover) {
      ctx.strokeStyle = storyCoverColor(story.id);
      ctx.lineWidth = 15;
      ctx.strokeRect(7.5, 7.5, pageSize.w - 15, pageSize.h - 15);
      ctx.strokeStyle = "#d69a55";
      ctx.lineWidth = 2;
      ctx.strokeRect(23, 23, pageSize.w - 46, pageSize.h - 46);
    }
  } else {
    ctx.fillStyle = "#e0eee0";
    ctx.fillRect(0, 0, pageSize.w, pageSize.h);
    ctx.strokeStyle = "#789b83";
    ctx.lineWidth = 3;
    ctx.strokeRect(26, 26, pageSize.w - 52, pageSize.h - 52);
    ctx.lineWidth = 1;
    ctx.strokeRect(34, 34, pageSize.w - 68, pageSize.h - 68);
    for (const x of [50, pageSize.w - 50]) for (const y of [50, pageSize.h - 50]) {
      ctx.beginPath();
      ctx.moveTo(x, y - 7); ctx.lineTo(x + 7, y); ctx.lineTo(x, y + 7); ctx.lineTo(x - 7, y);
      ctx.closePath(); ctx.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function showBook(app: HTMLElement, sample: SampleStore, params: URLSearchParams, story: Story) {
  const world = new THREE.Scene();
  world.background = new THREE.Color("#e8efdf");
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.domElement.className = "scene-canvas";
  renderer.domElement.dataset.test = "story-book-canvas";
  renderer.domElement.setAttribute("aria-label", `${story.title}, sample storybook`);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  app.append(renderer.domElement);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 30);
  const stage = new THREE.Group();
  stage.rotation.x = 0.20;
  stage.position.y = 0.22;
  world.add(stage);
  const { sheets } = storyBookMapping(story.pages.length);
  const book = buildStoryBook({
    sheetCount: sheets.length, pageCount: story.pages.length,
    size: { w: 0.96, h: 0.96 * pageSize.h / pageSize.w },
    coverColor: storyCoverColor(story.id), coverTexture: textureFor("title", sample, story, true),
    pages: (page) => textureFor(page, sample, story)
  });
  stage.add(book.root);

  const wood = new THREE.MeshStandardMaterial({ color: "#ba815b", roughness: 0.85 });
  const trim = new THREE.MeshStandardMaterial({ color: "#875a47", roughness: 0.83 });
  const ground = new THREE.MeshStandardMaterial({ color: "#e2e9d8", roughness: 1 });
  function box(parent: THREE.Object3D, w: number, height: number, d: number, x: number, y: number, z: number, material: THREE.Material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, height, d), material);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    mesh.castShadow = parent === stage;
    parent.add(mesh);
  }
  box(stage, 2.20, 0.13, 1.46, 0, -0.115, 0, wood);
  box(stage, 2.22, 0.055, 0.09, 0, -0.03, 0.71, trim);
  box(world, 1.64, 0.22, 0.35, 0, 0.0, -0.36, wood);
  box(world, 30, 0.06, 30, 0, -0.14, 0, ground);

  world.add(new THREE.HemisphereLight("#fff9eb", "#9baba0", 2.4));
  const sun = new THREE.DirectionalLight("#fff3dc", 2.1);
  sun.position.set(-2.8, 5, 2.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -2.6;
  sun.shadow.camera.right = sun.shadow.camera.top = 2.6;
  sun.shadow.normalBias = 0.012;
  world.add(sun);

  const clamp = (value: number, fallback: number) => Number.isFinite(value) ? THREE.MathUtils.clamp(value, 0, 1) : fallback;
  const cover = clamp(Number(params.get("cover") ?? 1), 1);
  const turns = Number(params.get("spread") ?? 0);
  const [sheetText, turnText] = (params.get("turn") ?? "").split(":");
  const sheet = Number(sheetText) - 1;
  const poseTurn = Number.isInteger(sheet) && sheet >= 0 && sheet < sheets.length && turnText !== undefined;
  if (cover > 0) book.openCover(cover);
  const turnCount = poseTurn ? sheet : turns;
  if (cover === 1 && Number.isInteger(turnCount)) {
    for (let i = 0; i < Math.min(turnCount, sheets.length); i++) book.setTurn(i, 1);
    if (poseTurn) book.setTurn(sheet, clamp(Number(turnText), 0));
  }

  const render = () => renderer.render(world, camera);
  const resize = () => {
    const w = app.clientWidth;
    const height = app.clientHeight;
    camera.aspect = w / Math.max(1, height);
    const portrait = Math.max(1, 1.27 / camera.aspect);
    camera.position.set(0.19, 0.46 + 2.78 * portrait, 1.68 * portrait);
    camera.lookAt(0, 0.46, 0);
    camera.updateProjectionMatrix();
    renderer.setSize(w, height);
    render();
  };
  const browser = params.get("browse") === "1" ? new BookBrowser({ book, canvas: renderer.domElement, container: app, onChange: render }) : null;
  window.addEventListener("resize", resize);
  window.addEventListener("pagehide", () => {
    window.removeEventListener("resize", resize);
    browser?.dispose();
    book.dispose();
    world.traverse((object) => { if (object instanceof THREE.Mesh) object.geometry.dispose(); });
    wood.dispose(); trim.dispose(); ground.dispose(); sun.shadow.dispose(); renderer.dispose();
  }, { once: true });
  resize();

  Object.defineProperty(window, "__ms_storyBook", { value: Object.freeze({
    state: () => ({ cover: book.coverProgress, spread: book.spreadIndex, turning: book.turning, t: book.turnProgress, browser: browser?.state ?? null })
  }) });
}
