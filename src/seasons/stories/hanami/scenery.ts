import * as THREE from "three";
import { renderArt, type Art } from "../../../draw/art.ts";
import type { Season } from "../../calendar.ts";
import { avenuePlacements } from "../hanamiGeometry.ts";
import { seasonalSakuraArt, separateSakura } from "../../tree.ts";

const FOOD_KINDS = ["sandwich", "strawberry", "juice", "rice-ball"] as const;

/** All picnic scenery is owned here, including the resources shared by hand props. */
export class HanamiScenery {
  readonly root = new THREE.Group();
  private readonly picnic = new THREE.Group();
  private readonly placements = avenuePlacements();
  private readonly plane = new THREE.PlaneGeometry(1, 1);
  private readonly treePlane = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  /** Per-instance visibility (1 solid .. 0 gone) for trees between the camera and the people. */
  private readonly fade = new THREE.InstancedBufferAttribute(new Float32Array(16).fill(1), 1);
  private readonly fadeGoal = new Float32Array(8).fill(1);
  private readonly dummy = new THREE.Object3D();
  private readonly colour = new THREE.Color();
  private readonly textures = new Set<THREE.Texture>();
  private readonly materials = new Set<THREE.Material>();
  private readonly food = new Map<string, { art: Art; group: THREE.Group; map: THREE.Texture; material: THREE.Material }>();
  private readonly canopyGeometry = new THREE.ConeGeometry(0.53, 0.23, 12, 1, true);
  private readonly shaftGeometry = new THREE.CylinderGeometry(0.016, 0.016, 0.83, 6);
  private readonly canopyMaterial = new THREE.MeshLambertMaterial({ color: "#d27baf", side: THREE.DoubleSide });
  private readonly shaftMaterial = new THREE.MeshLambertMaterial({ color: "#786258" });
  private readonly umbrellas: THREE.Group[] = [];
  private readonly petalGeometry = new THREE.CircleGeometry(0.038, 5);
  private readonly petalMaterial = new THREE.MeshBasicMaterial({ color: "#ffd1e3", side: THREE.DoubleSide });
  private readonly petals = new THREE.InstancedMesh(this.petalGeometry, this.petalMaterial, 48);
  private readonly petalX = new Float32Array(48);
  private readonly petalY = new Float32Array(48);
  private readonly petalZ = new Float32Array(48);
  private trees?: THREE.InstancedMesh;
  private treeArt?: Art;
  /** The season the avenue texture was drawn for (2026-12-11: trunk kept, canopy changes per season). */
  private treeSeason?: Season;
  private treeMap?: THREE.Texture;
  private treeMaterial?: THREE.MeshLambertMaterial;
  private treeHeight = 3;
  private treeAspect = 1;
  private growth = 10;
  private time = 0;

  constructor(scene: THREE.Scene) {
    this.root.name = "hanami-scenery";
    this.picnic.name = "hanami-picnic";
    this.petals.name = "hanami-petals";
    this.petals.frustumCulled = false;
    this.petals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < 48; i++) {
      this.petalX[i] = 3.8 + ((i * 37) % 101) / 101 * 3.6;
      this.petalY[i] = ((i * 29) % 97) / 97 * 3.5;
      this.petalZ[i] = -15.7 + ((i * 17) % 103) / 103 * 7.5;
    }
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const paint = canvas.getContext("2d")!;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      paint.fillStyle = (x + y) % 2 ? "#f3d2c0" : "#d67588";
      paint.fillRect(x * 8, y * 8, 8, 8);
    }
    const map = this.texture(canvas);
    const material = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide });
    this.materials.add(material);
    const blanket = new THREE.Mesh(this.plane, material);
    blanket.name = "hanami-blanket";
    blanket.rotation.x = -Math.PI / 2;
    blanket.scale.set(2, 1.8, 1);
    blanket.position.set(7.25, 0.025, -11.65);
    this.picnic.add(blanket);
    this.root.add(this.picnic, this.petals);
    scene.add(this.root);
    this.picnic.visible = this.petals.visible = false;
  }

  sync(creations: Record<string, Art>, season: Season, picnic: boolean) {
    const art = creations["hanami-sakura"];
    if (art && (art !== this.treeArt || season !== this.treeSeason)) this.buildTrees(art, season);
    this.picnic.visible = picnic && !!art;
    this.petals.visible = !!art && season === "spring";
    for (const kind of FOOD_KINDS) {
      const saved = creations[`hanami-${kind}`];
      if (saved && saved !== this.food.get(kind)?.art) this.buildFood(kind, saved);
    }
  }

  grow() { this.growth = 0; this.updateTrees(); }

  update(dt: number, camera?: THREE.Vector3, people: readonly THREE.Vector3[] = []) {
    this.time += dt;
    if (this.growth < 4) { this.growth += dt; this.updateTrees(); }
    if (camera && this.trees) this.updateFade(dt, camera, people);
    if (!this.petals.visible) return;
    for (let i = 0; i < 48; i++) {
      this.petalY[i] -= dt * (0.22 + (i % 5) * 0.035);
      this.petalX[i] += dt * 0.09;
      if (this.petalY[i] < 0.05) { this.petalY[i] = 3.1 + (i % 7) * 0.08; this.petalX[i] = 3.8 + ((i * 37) % 101) / 101 * 3.6; }
      this.dummy.position.set(this.petalX[i] + Math.sin(this.time * 0.9 + i) * 0.12, this.petalY[i], this.petalZ[i]);
      this.dummy.rotation.set(this.time + i, i * 0.8, this.time * 0.4);
      this.dummy.scale.set(1, 0.65, 1);
      this.dummy.updateMatrix();
      this.petals.setMatrixAt(i, this.dummy.matrix);
    }
    this.petals.instanceMatrix.needsUpdate = true;
  }

  /** Caller attaches the group to a hand; geometry and materials remain owned here. */
  umbrella(): THREE.Object3D {
    const group = new THREE.Group();
    group.name = "hanami-umbrella";
    const canopy = new THREE.Mesh(this.canopyGeometry, this.canopyMaterial);
    canopy.position.y = 0.8;
    const shaft = new THREE.Mesh(this.shaftGeometry, this.shaftMaterial);
    shaft.position.y = 0.4;
    group.add(canopy, shaft);
    this.umbrellas.push(group);
    return group;
  }

  dispose() {
    this.root.removeFromParent();
    for (const umbrella of this.umbrellas) umbrella.removeFromParent();
    for (const texture of this.textures) texture.dispose();
    for (const material of this.materials) material.dispose();
    this.treeMaterial?.dispose();
    this.trees?.dispose();
    this.petals.dispose();
    this.plane.dispose();
    this.treePlane.dispose();
    this.canopyGeometry.dispose();
    this.shaftGeometry.dispose();
    this.canopyMaterial.dispose();
    this.shaftMaterial.dispose();
    this.petalGeometry.dispose();
    this.petalMaterial.dispose();
    this.root.clear();
  }

  private texture(canvas: HTMLCanvasElement) {
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    this.textures.add(map);
    return map;
  }

  private buildTrees(art: Art, season: Season) {
    this.trees?.removeFromParent();
    this.trees?.dispose();
    this.treeMaterial?.dispose();
    if (this.treeMap) { this.treeMap.dispose(); this.textures.delete(this.treeMap); }
    this.treeArt = art;
    this.treeSeason = season;
    const drawn = season === "spring" ? art : seasonalSakuraArt(separateSakura(art), season).art;
    const { canvas, aspect } = renderArt(drawn);
    this.treeAspect = aspect;
    this.treeHeight = Math.min(3.1, 3.5 / aspect);
    this.treeMap = this.texture(canvas);
    this.treeMaterial = new THREE.MeshLambertMaterial({ map: this.treeMap, alphaTest: 0.22, side: THREE.DoubleSide });
    // Screen-door fade: one draw call and no transparency sorting (the camera must never sit inside a tree).
    this.treeMaterial.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float instanceFade;\nvarying float vFade;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFade = instanceFade;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vFade;")
        .replace("#include <alphatest_fragment>", `#include <alphatest_fragment>
          if (vFade < 0.995 && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) > vFade) discard;`);
    };
    if (!this.treePlane.getAttribute("instanceFade")) this.treePlane.setAttribute("instanceFade", this.fade);
    this.trees = new THREE.InstancedMesh(this.treePlane, this.treeMaterial, this.placements.length * 2);
    this.trees.name = "seasons-hanami-avenue";
    this.trees.frustumCulled = false;
    this.trees.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.root.add(this.trees);
    this.updateTrees();
  }

  /** Trees on the line from the camera to anyone in view dissolve, and come back when the line clears. */
  private updateFade(dt: number, camera: THREE.Vector3, people: readonly THREE.Vector3[]) {
    let changed = false;
    const half = this.treeHeight * this.treeAspect * 0.5;
    for (let i = 0; i < this.placements.length; i++) {
      const p = this.placements[i];
      let blocks = false;
      for (const person of people) {
        // Closest approach of the camera->head segment to the tree's crown centre, in the ground plane and in height.
        const hx = person.x, hy = person.y + 1.0, hz = person.z;
        const dx = hx - camera.x, dy = hy - camera.y, dz = hz - camera.z;
        const len2 = dx * dx + dy * dy + dz * dz || 1;
        const cy = this.treeHeight * 0.55;
        const t = THREE.MathUtils.clamp(((p.x - camera.x) * dx + (cy - camera.y) * dy + (p.z - camera.z) * dz) / len2, 0, 1);
        if (t > 0.96) continue; // the tree is at or behind the person
        const qx = camera.x + dx * t - p.x, qy = camera.y + dy * t - cy, qz = camera.z + dz * t - p.z;
        if (Math.hypot(qx, qz) < half + 0.35 && Math.abs(qy) < this.treeHeight * 0.6) { blocks = true; break; }
      }
      this.fadeGoal[i] = blocks ? 0 : 1;
      for (let face = 0; face < 2; face++) {
        const k = i * 2 + face;
        const now = this.fade.getX(k);
        const next = now + THREE.MathUtils.clamp(this.fadeGoal[i] - now, -dt * 3, dt * 3);
        if (next !== now) { this.fade.setX(k, next); changed = true; }
      }
    }
    if (changed) this.fade.needsUpdate = true;
  }

  private updateTrees() {
    if (!this.trees) return;
    for (let i = 0; i < this.placements.length; i++) {
      const p = this.placements[i];
      const progress = THREE.MathUtils.clamp((this.growth - i * 0.19) / 1.5, 0.001, 1);
      const grown = 1 - (1 - progress) ** 3;
      const pop = Math.sin(THREE.MathUtils.clamp((this.growth - i * 0.19 - 1.5) / 0.4, 0, 1) * Math.PI);
      const scale = p.scale * (1 + pop * 0.045);
      for (let face = 0; face < 2; face++) {
        this.dummy.position.set(p.x, 0.025, p.z + (face ? -0.034 : 0.034));
        // Turning a double-sided plane mirrors the drawing without negative instance scales.
        this.dummy.rotation.set(-0.29, (p.flip ? Math.PI : 0) + 0.025, p.lean);
        this.dummy.scale.set(this.treeHeight * this.treeAspect * scale, this.treeHeight * scale * grown, 1);
        this.dummy.updateMatrix();
        this.trees.setMatrixAt(i * 2 + face, this.dummy.matrix);
        this.colour.setScalar((face ? 0.82 : 1) * (1 + pop * 0.18));
        this.trees.setColorAt(i * 2 + face, this.colour);
      }
    }
    this.trees.instanceMatrix.needsUpdate = true;
    if (this.trees.instanceColor) this.trees.instanceColor.needsUpdate = true;
  }

  private buildFood(kind: string, art: Art) {
    const previous = this.food.get(kind);
    if (previous) {
      previous.group.removeFromParent();
      previous.map.dispose(); this.textures.delete(previous.map);
      previous.material.dispose(); this.materials.delete(previous.material);
    }
    const { canvas, aspect } = renderArt(art, 128);
    const map = this.texture(canvas);
    const material = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.18 });
    this.materials.add(material);
    const group = new THREE.Group();
    group.name = `hanami-food-${kind}`;
    const index = ["sandwich", "strawberry", "juice", "rice-ball"].indexOf(kind);
    const count = kind === "strawberry" ? 4 : 1;
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.plane, material);
      const height = kind === "strawberry" ? 0.2 + i * 0.014 : 0.34;
      mesh.scale.set(height * aspect, height, 1);
      mesh.position.set(6.7 + (index % 2) * 0.8 + (i % 2) * 0.23, 0.04 + height * 0.5, -11.35 - Math.floor(index / 2) * 0.5 - Math.floor(i / 2) * 0.21);
      mesh.rotation.set(-0.2, (i - 1.5) * 0.12, (i % 2 ? 1 : -1) * 0.04);
      group.add(mesh);
    }
    this.picnic.add(group);
    this.food.set(kind, { art, group, map, material });
  }
}
