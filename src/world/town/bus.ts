/**
 * The child's bus (2026-12-04 postgame). The child's drawing covers both long sides of the
 * body (never mirrored: the far side is the same panel turned round, read from its own side);
 * the game supplies chassis, wheels, windows, headlights and a working front door on the
 * bus's left (south) side. The bus's front is its -x end.
 */
import * as THREE from "three";
import type { Art } from "../../draw/art.ts";
import { BUS_LENGTH as L, BUS_WIDTH as W, DOOR_FROM_CENTRE } from "../../game/town/busCycle.ts";
import { Parts } from "../parts.ts";
import { artTexture } from "./artSprite.ts";

const BODY_BOTTOM = 0.35, BODY_TOP = 2.2;
const PANEL = { minX: -L / 2 + 1.45, maxX: L / 2 - 0.2, minY: 0.42, maxY: 1.6 };
const WHEEL_R = 0.42;

export class DrawnBus {
  readonly root = new THREE.Group();
  private readonly wheels: THREE.Mesh[] = [];
  private readonly leaves: THREE.Mesh[] = [];
  private readonly panels: THREE.Mesh[] = [];
  private readonly owned: { dispose(): void }[] = [];
  private spin = 0;
  art: Art;

  constructor(art: Art) {
    this.art = art;
    this.root.name = "drawn-bus";
    const p = new Parts();
    p.box(L, 0.3, W - 0.1, "#37474f", { p: [0, 0.4, 0] });
    p.box(L, BODY_TOP - BODY_BOTTOM, W, "#f6f0df", { p: [0, (BODY_TOP + BODY_BOTTOM) / 2, 0] });
    p.box(L + 0.06, 0.12, W + 0.06, "#e0d6bd", { p: [0, BODY_TOP + 0.06, 0] });
    for (const s of [1, -1]) {
      // Side windows above the child's panel (the door has its own glass).
      const z = s * (W / 2 + 0.012);
      p.box(L - 0.5, 0.44, 0.02, "#40596b", { p: [0.15, 1.88, z] });
    }
    // Front (-x): windscreen, headlights, destination board.
    p.box(0.02, 0.9, W - 0.3, "#40596b", { p: [-L / 2 - 0.012, 1.62, 0] });
    p.box(0.03, 0.22, W - 0.5, "#263238", { p: [-L / 2 - 0.02, 2.2, 0] });
    for (const z of [-0.68, 0.68]) p.box(0.04, 0.16, 0.3, "#fff59d", { p: [-L / 2 - 0.02, 0.72, z] });
    p.box(0.04, 0.12, W - 0.2, "#90a4ae", { p: [-L / 2 - 0.02, 0.45, 0] });
    for (const z of [-0.7, 0.7]) p.box(0.04, 0.14, 0.26, "#e57373", { p: [L / 2 + 0.02, 0.75, z] });
    const body = p.mesh(new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.root.add(body);
    this.owned.push(body.geometry, body.material as THREE.Material);

    const wheelGeo = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.3, 14);
    wheelGeo.rotateX(Math.PI / 2);
    const wheelMat = new THREE.MeshLambertMaterial({ color: "#263238" });
    this.owned.push(wheelGeo, wheelMat);
    for (const x of [-L / 2 + 1.0, L / 2 - 1.0]) for (const z of [-W / 2 + 0.12, W / 2 - 0.12]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(x, WHEEL_R, z);
      this.wheels.push(w);
      this.root.add(w);
    }

    // The front door on the left (south, +z) side: two glass leaves that slide apart.
    const leafGeo = new THREE.BoxGeometry(0.45, 1.75, 0.04);
    const leafMat = new THREE.MeshLambertMaterial({ color: "#7fa7bd" });
    const frameMat = new THREE.MeshLambertMaterial({ color: "#546e7a" });
    this.owned.push(leafGeo, leafMat, frameMat);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.85, 0.02), frameMat);
    frame.position.set(DOOR_FROM_CENTRE, BODY_BOTTOM + 0.95, W / 2 + 0.005);
    this.owned.push(frame.geometry);
    this.root.add(frame);
    for (const s of [-1, 1]) {
      const leaf = new THREE.Mesh(leafGeo, leafMat);
      leaf.userData.closedX = DOOR_FROM_CENTRE + s * 0.225;
      leaf.userData.side = s;
      leaf.position.set(leaf.userData.closedX, BODY_BOTTOM + 0.92, W / 2 + 0.03);
      this.leaves.push(leaf);
      this.root.add(leaf);
    }
    this.setArt(art);
  }

  /** The child's drawing on both sides, as large as the panel allows at its own proportions. */
  setArt(art: Art) {
    this.art = art;
    for (const m of this.panels) { m.removeFromParent(); m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    this.panels.length = 0;
    const { texture, aspect } = artTexture(art, 512);
    const maxW = PANEL.maxX - PANEL.minX, maxH = PANEL.maxY - PANEL.minY;
    const h = Math.min(maxH, maxW / aspect), w = h * aspect;
    const cx = (PANEL.minX + PANEL.maxX) / 2, cy = (PANEL.minY + PANEL.maxY) / 2;
    for (const s of [1, -1]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.04 }));
      m.name = s > 0 ? "bus-art-south" : "bus-art-north";
      m.position.set(cx, cy, s * (W / 2 + 0.014));
      // The north panel is the same picture turned round: read from the north it is not reversed.
      if (s < 0) m.rotation.y = Math.PI;
      this.panels.push(m);
      this.root.add(m);
    }
  }

  /** Place at x in the lane (front towards -x); `door` 0..1; wheels roll with distance. */
  pose(x: number, z: number, door: number, moved: number) {
    this.root.position.set(x, 0, z);
    this.spin += moved / WHEEL_R;
    for (const w of this.wheels) w.rotation.z = this.spin;
    for (const leaf of this.leaves) leaf.position.x = leaf.userData.closedX + leaf.userData.side * 0.42 * door;
  }

  /** World position of the door threshold (on the kerb side). */
  doorWorld(): THREE.Vector3 {
    return new THREE.Vector3(this.root.position.x + DOOR_FROM_CENTRE, 0, this.root.position.z + W / 2);
  }

  dispose() {
    this.root.removeFromParent();
    for (const m of this.panels) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    for (const o of this.owned) o.dispose();
  }
}

/** The faint bus outline on the design paper (never part of the drawing). */
export function drawBusGuide(g: CanvasRenderingContext2D, Wd: number, Hd: number) {
  const x0 = Wd * 0.08, x1 = Wd * 0.92, y0 = Hd * 0.25, y1 = Hd * 0.75;
  g.save();
  g.strokeStyle = "rgba(80, 110, 140, 0.35)";
  g.lineWidth = Math.max(2, Wd * 0.006);
  g.setLineDash([Wd * 0.02, Wd * 0.015]);
  g.beginPath();
  g.roundRect(x0, y0, x1 - x0, y1 - y0, Hd * 0.05);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = "rgba(80, 110, 140, 0.18)";
  for (const x of [x0 + (x1 - x0) * 0.18, x1 - (x1 - x0) * 0.18]) {
    g.beginPath();
    g.arc(x, y1, Hd * 0.08, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}
