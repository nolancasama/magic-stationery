import * as THREE from "three";

/** Story pages are zero-based. The last right-hand face is built into the back cover. */
export type BookPage = number | "insideFront" | "title" | "end" | "insideBack";

export function storyBookMapping(pageCount: number) {
  const order: BookPage[] = ["insideFront", "title"];
  for (let page = 0; page < pageCount; page++) order.push(page);
  order.push("end");
  if (order.length % 2 !== 0) order.push("insideBack");
  const spreads = [];
  const sheets = [];
  for (let i = 0; i < order.length; i += 2) {
    spreads.push({ left: order[i], right: order[i + 1] });
    if (i + 2 < order.length) sheets.push({ front: order[i + 1], back: order[i + 2] });
  }
  return { sheets, spreads };
}

export interface StoryBookOptions {
  /** Returns a new texture owned by the book, or null for a blank face. */
  pages: (page: BookPage, version: number) => THREE.Texture | null;
  sheetCount: number;
  /** Defaults to 2 * sheetCount - 1. Specify explicitly for an even-length story. */
  pageCount?: number;
  /** One sheet's width and height in world units. The spine is x=0, the top is z<0. */
  size: { w: number; h: number };
  coverColor?: THREE.ColorRepresentation;
  /** Optional outside front design, owned by the book. */
  coverTexture?: THREE.Texture;
}

interface HandTarget { point: THREE.Vector3; normal: THREE.Vector3 }

export interface StoryBook {
  readonly root: THREE.Group;
  readonly sheetCount: number;
  /** While a sheet is in motion, this is the lower of the two adjacent spread indices. */
  readonly spreadIndex: number;
  readonly turning: number | null;
  readonly turnProgress: number | null;
  readonly coverProgress: number;
  /** Absolute pose. Earlier sheets are on the left and later ones are on the right. */
  setTurn(sheetIndex: number, t: number): void;
  /** 0 = shut; 1 = completely open. Return to the title spread before closing. */
  openCover(t: number): void;
  /** 0 = open; 1 = shut. */
  closeCover(t: number): void;
  /** World-space outer top corner and front normal. The default result is reused. */
  handTarget(sheetIndex: number, t: number, target?: HandTarget): HandTarget;
  setPageVersion(page: BookPage, version?: number): void;
  dispose(): void;
}

const SEGMENTS = 16;
const PAPER = "#fff8e9";
const unit = (t: number) => THREE.MathUtils.clamp(t, 0, 1);
type PageMaterial = THREE.MeshLambertMaterial;

function paperMaterial(color: THREE.ColorRepresentation): PageMaterial {
  return new THREE.MeshLambertMaterial({ color, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
}

function faceGeometry(reverse: boolean) {
  const geometry = new THREE.BufferGeometry();
  const size = (SEGMENTS + 1) * 2;
  const uv = new Float32Array(size * 2);
  const indices = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    const u = i / SEGMENTS;
    uv.set([reverse ? 1 - u : u, 1, reverse ? 1 - u : u, 0], i * 4);
    if (i === SEGMENTS) break;
    const a = i * 2;
    if (reverse) indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    else indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  geometry.setIndex(indices);
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(size * 3), 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(size * 3), 3).setUsage(THREE.DynamicDrawUsage));
  return geometry;
}

/** Integrate the tangents of a gently curled strip rather than stretching a flat sheet. */
function sampleStrip(w: number, t: number, bend: number, out: Float64Array) {
  const hingeAngle = Math.PI * t;
  const curl = bend * Math.sin(hingeAngle);
  const step = w / SEGMENTS;
  let x = 0;
  let y = 0;
  for (let i = 0; i <= SEGMENTS; i++) {
    const at = i / SEGMENTS;
    const angle = hingeAngle + curl * (2 * at - 1);
    const atSegment = angle + curl / SEGMENTS;
    const p = i * 4;
    out[p] = x;
    out[p + 1] = y;
    out[p + 2] = -Math.sin(angle);
    out[p + 3] = Math.cos(angle);
    x += step * Math.cos(atSegment);
    y += step * Math.sin(atSegment);
  }
}

function movingHinge(right: number, left: number, t: number) {
  // During the swing, keep the root of the strip above the stack it is leaving or approaching.
  return THREE.MathUtils.lerp(right, left, t) + Math.abs(right - left) * Math.sin(Math.PI * t) * 0.6;
}

class Strip {
  readonly group = new THREE.Group();
  readonly front: THREE.Mesh<THREE.BufferGeometry, PageMaterial>;
  readonly back: THREE.Mesh<THREE.BufferGeometry, PageMaterial>;
  private readonly samples = new Float64Array((SEGMENTS + 1) * 4);
  private readonly edge: THREE.Mesh<THREE.BufferGeometry, PageMaterial> | null;
  private lastPose = NaN;

  constructor(readonly w: number, readonly h: number, private readonly half: number,
    private readonly bend: number, frontColor: THREE.ColorRepresentation, backColor: THREE.ColorRepresentation,
    edgeColor?: THREE.ColorRepresentation) {
    this.front = new THREE.Mesh(faceGeometry(false), paperMaterial(frontColor));
    this.back = new THREE.Mesh(faceGeometry(true), paperMaterial(backColor));
    for (const face of [this.front, this.back]) {
      face.frustumCulled = false;
      face.receiveShadow = true;
    }
    this.front.name = "front";
    this.back.name = "back";
    this.group.add(this.front, this.back);
    this.edge = edgeColor === undefined ? null : this.makeEdge(edgeColor);
  }

  private makeEdge(color: THREE.ColorRepresentation) {
    const geometry = new THREE.BufferGeometry();
    const indices = [];
    const count = 2 * SEGMENTS + 2;
    for (let i = 0; i < count; i++) {
      const a = i * 2;
      const b = (a + 2) % (count * 2);
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
    geometry.setIndex(indices);
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 6), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(count * 6), 3).setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
    const edge = new THREE.Mesh(geometry, material);
    edge.frustumCulled = false;
    edge.castShadow = true;
    edge.receiveShadow = true;
    this.group.add(edge);
    this.front.castShadow = this.back.castShadow = true;
    return edge;
  }

  pose(t: number, hinge: number) {
    this.group.position.y = hinge;
    if (t === this.lastPose) return;
    this.lastPose = t;
    sampleStrip(this.w, t, this.bend, this.samples);
    this.poseFace(this.front.geometry, 1);
    this.poseFace(this.back.geometry, -1);
    if (this.edge) this.poseEdge(this.edge.geometry);
  }

  private poseFace(geometry: THREE.BufferGeometry, side: 1 | -1) {
    const positions = geometry.getAttribute("position");
    const normals = geometry.getAttribute("normal");
    for (let i = 0; i <= SEGMENTS; i++) {
      const p = i * 4;
      const nx = this.samples[p + 2] * side;
      const ny = this.samples[p + 3] * side;
      const x = this.samples[p] + nx * this.half;
      const y = this.samples[p + 1] + ny * this.half;
      positions.setXYZ(i * 2, x, y, -this.h / 2);
      positions.setXYZ(i * 2 + 1, x, y, this.h / 2);
      normals.setXYZ(i * 2, nx, ny, 0);
      normals.setXYZ(i * 2 + 1, nx, ny, 0);
    }
    positions.needsUpdate = normals.needsUpdate = true;
  }

  private poseEdge(geometry: THREE.BufferGeometry) {
    const positions = geometry.getAttribute("position");
    const normals = geometry.getAttribute("normal");
    const front = this.front.geometry.getAttribute("position");
    const back = this.back.geometry.getAttribute("position");
    for (let i = 0; i <= SEGMENTS * 2 + 1; i++) {
      const top = i <= SEGMENTS;
      const column = top ? i : SEGMENTS * 2 + 1 - i;
      const faceVertex = column * 2 + (top ? 0 : 1);
      positions.setXYZ(i * 2, front.getX(faceVertex), front.getY(faceVertex), front.getZ(faceVertex));
      positions.setXYZ(i * 2 + 1, back.getX(faceVertex), back.getY(faceVertex), back.getZ(faceVertex));
      const rim = column === 0 ? -Math.SQRT1_2 : column === SEGMENTS ? Math.SQRT1_2 : 0;
      const nx = this.samples[column * 4 + 3] * rim;
      const ny = -this.samples[column * 4 + 2] * rim;
      const nz = (top ? -1 : 1) * (rim === 0 ? 1 : Math.SQRT1_2);
      normals.setXYZ(i * 2, nx, ny, nz);
      normals.setXYZ(i * 2 + 1, nx, ny, nz);
    }
    positions.needsUpdate = normals.needsUpdate = true;
  }

  /** Uses the same vertex sampling as the two surfaces without changing the pose. */
  sampleCorner(t: number, hinge: number, target: HandTarget, scratch: Float64Array) {
    sampleStrip(this.w, t, this.bend, scratch);
    const p = SEGMENTS * 4;
    target.normal.set(scratch[p + 2], scratch[p + 3], 0);
    target.point.set(scratch[p] + target.normal.x * this.half,
      hinge + scratch[p + 1] + target.normal.y * this.half, -this.h / 2);
  }

  dispose() {
    this.front.geometry.dispose();
    this.back.geometry.dispose();
    this.front.material.dispose();
    this.back.material.dispose();
    this.edge?.geometry.dispose();
    this.edge?.material.dispose();
  }
}

export function buildStoryBook(options: StoryBookOptions): StoryBook {
  const { sheetCount, size: { w, h }, pages, coverTexture } = options;
  const coverColor = options.coverColor ?? "#296358";
  const mapping = storyBookMapping(options.pageCount ?? 2 * sheetCount - 1);
  if (!sheetCount || mapping.sheets.length !== sheetCount) throw new RangeError("Story pages do not fit the sheet count");

  const root = new THREE.Group();
  root.name = "Story book";
  const paperStep = w * 0.007;
  const coverHalf = w * 0.017;
  const coverWidth = w * 1.034;
  const coverHeight = h * 1.043;
  const sheets = mapping.sheets.map((_, i) => {
    const strip = new Strip(w, h, paperStep * 0.08, 0.57, PAPER, PAPER);
    strip.group.name = `sheet-${i}`;
    root.add(strip.group);
    return strip;
  });
  const frontCover = new Strip(coverWidth, coverHeight, coverHalf, 0.11, coverTexture ? "#ffffff" : coverColor, PAPER, coverColor);
  const backCover = new Strip(coverWidth, coverHeight, coverHalf, 0, PAPER, coverColor, coverColor);
  frontCover.group.name = "front-cover";
  backCover.group.name = "back-cover";
  frontCover.front.material.map = coverTexture ?? null;
  backCover.pose(0, -coverHalf);
  root.add(frontCover.group, backCover.group);

  // The leather spine is slightly recessed from the seam between the printed faces.
  const spine = new THREE.Mesh(new THREE.BoxGeometry(w * 0.045, sheetCount * paperStep + coverHalf * 2, coverHeight),
    new THREE.MeshLambertMaterial({ color: coverColor }));
  spine.name = "spine";
  spine.position.set(0, -coverHalf * 0.8, 0);
  spine.castShadow = spine.receiveShadow = true;
  root.add(spine);

  const stackGeometry = new THREE.BoxGeometry(w * 0.998, 1, h * 0.998);
  const stackMaterial = new THREE.MeshLambertMaterial({ color: "#ece1cc" });
  const leftStack = new THREE.Mesh(stackGeometry, stackMaterial);
  const rightStack = new THREE.Mesh(stackGeometry, stackMaterial);
  leftStack.name = "left-stack";
  rightStack.name = "right-stack";
  leftStack.receiveShadow = rightStack.receiveShadow = true;
  leftStack.position.x = -w / 2;
  rightStack.position.x = w / 2;
  root.add(leftStack, rightStack);

  let spreadIndex = 0;
  let turning: number | null = null;
  let turnProgress: number | null = null;
  let coverProgress = 0;
  let disposed = false;
  const versions = new Map<BookPage, number>();
  const textures = new Map<BookPage, { version: number; texture: THREE.Texture | null }>();
  const paperFaces = [frontCover.back.material, backCover.front.material];
  for (const sheet of sheets) paperFaces.push(sheet.front.material, sheet.back.material);
  const hand = { point: new THREE.Vector3(), normal: new THREE.Vector3() };
  const handSamples = new Float64Array((SEGMENTS + 1) * 4);
  const normalMatrix = new THREE.Matrix3();

  function hinge(i: number, t: number) {
    return movingHinge((sheetCount - i - 0.5) * paperStep, (i + 0.5) * paperStep, t);
  }

  function setMap(material: PageMaterial, map: THREE.Texture | null) {
    if (material.map === map) return;
    if ((material.map === null) !== (map === null)) material.needsUpdate = true;
    material.map = map;
    material.color.set(map ? "#ffffff" : PAPER);
  }

  function syncTextures() {
    const faces = new Map<BookPage, PageMaterial>();
    function addLeft(index: number) {
      faces.set(mapping.spreads[index].left, index > 0 ? sheets[index - 1].back.material : frontCover.back.material);
    }
    function addRight(index: number) {
      faces.set(mapping.spreads[index].right, index < sheetCount ? sheets[index].front.material : backCover.front.material);
    }
    if (coverProgress > 0) {
      addLeft(spreadIndex);
      addRight(spreadIndex);
      if (spreadIndex < sheetCount) addLeft(spreadIndex + 1);
      if (turning !== null) addRight(turning + 1);
    }
    const active = new Set(faces.values());
    for (const material of paperFaces) if (!active.has(material)) setMap(material, null);
    for (const [page, cached] of textures) {
      if (faces.has(page) && cached.version === (versions.get(page) ?? 0)) continue;
      cached.texture?.dispose();
      textures.delete(page);
    }
    for (const [page, material] of faces) {
      let cached = textures.get(page);
      if (!cached) {
        const version = versions.get(page) ?? 0;
        cached = { version, texture: pages(page, version) };
        textures.set(page, cached);
      }
      setMap(material, cached.texture);
    }
  }

  function stack(mesh: typeof leftStack, sheetsOnSide: number) {
    mesh.visible = sheetsOnSide > 0;
    // Leave the real top sheet and its back surface clear of the stack's top.
    const height = (sheetsOnSide - 0.65) * paperStep;
    mesh.scale.y = height;
    mesh.position.y = height / 2;
  }

  function poseSpread() {
    const right = spreadIndex + (turning === null ? 0 : 1);
    stack(leftStack, spreadIndex);
    stack(rightStack, sheetCount - right);
    for (let i = 0; i < sheetCount; i++) {
      const t = i < spreadIndex ? 1 : i === turning ? turnProgress! : 0;
      sheets[i].pose(t, hinge(i, t));
      sheets[i].group.visible = i === spreadIndex - 1 || i === right || i === turning;
    }
  }

  function openCover(t: number) {
    if (disposed) return;
    const wasClosed = coverProgress === 0;
    coverProgress = unit(t);
    const lift = (sheetCount + 0.25) * paperStep + coverHalf;
    frontCover.pose(coverProgress, movingHinge(lift, -coverHalf, coverProgress));
    if (wasClosed !== (coverProgress === 0)) syncTextures();
  }

  poseSpread();
  openCover(0);

  return {
    root,
    sheetCount,
    get spreadIndex() { return spreadIndex; },
    get turning() { return turning; },
    get turnProgress() { return turnProgress; },
    get coverProgress() { return coverProgress; },
    setTurn(sheetIndex, t) {
      if (disposed || !sheets[sheetIndex]) return;
      const progress = unit(t);
      const spread = sheetIndex + (progress === 1 ? 1 : 0);
      const active = progress > 0 && progress < 1 ? sheetIndex : null;
      const changed = spreadIndex !== spread || turning !== active;
      if (!changed && turnProgress === (active === null ? null : progress)) return;
      spreadIndex = spread;
      turning = active;
      turnProgress = active === null ? null : progress;
      poseSpread();
      if (changed) syncTextures();
    },
    openCover,
    closeCover(t) { openCover(1 - unit(t)); },
    handTarget(sheetIndex, t, target = hand) {
      const progress = unit(t);
      sheets[sheetIndex].sampleCorner(progress, hinge(sheetIndex, progress), target, handSamples);
      root.updateWorldMatrix(true, false);
      target.point.applyMatrix4(root.matrixWorld);
      target.normal.applyNormalMatrix(normalMatrix.getNormalMatrix(root.matrixWorld));
      return target;
    },
    setPageVersion(page, version = (versions.get(page) ?? 0) + 1) {
      if (disposed || versions.get(page) === version) return;
      versions.set(page, version);
      syncTextures();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      root.removeFromParent();
      for (const sheet of sheets) sheet.dispose();
      frontCover.dispose();
      backCover.dispose();
      spine.geometry.dispose();
      spine.material.dispose();
      stackGeometry.dispose();
      stackMaterial.dispose();
      for (const cached of textures.values()) cached.texture?.dispose();
      textures.clear();
      coverTexture?.dispose();
    }
  };
}
