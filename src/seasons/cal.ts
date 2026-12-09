import * as THREE from "three";
import { CAL } from "./layout.ts";
import type { Month } from "./calendar.ts";

/** Cal's torso display is one texture with an actual calendar grid for the target month. */
export class CalendarRobot {
  readonly root = new THREE.Group();
  private readonly cube = new THREE.BoxGeometry();
  private readonly round = new THREE.SphereGeometry(1, 8, 6);
  private readonly canvas = document.createElement("canvas");
  private readonly display = new THREE.CanvasTexture(this.canvas);
  private readonly enamel = new THREE.MeshLambertMaterial({ color: "#50a9b3" });
  private readonly cream = new THREE.MeshLambertMaterial({ color: "#fff0c9" });
  private readonly dark = new THREE.MeshLambertMaterial({ color: "#213447" });
  private readonly light = new THREE.MeshBasicMaterial({ color: "#ffce6b" });
  private readonly screen = new THREE.MeshBasicMaterial({ map: this.display });

  constructor(month: Month) {
    this.root.name = "cal-calendar-robot";
    this.root.position.set(CAL.x, 0, CAL.z);
    this.canvas.width = 256;
    this.canvas.height = 192;
    this.display.colorSpace = THREE.SRGBColorSpace;
    this.box(this.enamel, 0, 0.86, 0, 0.86, 0.67, 0.48);
    this.box(this.dark, 0, 0.87, 0.239, 0.72, 0.53, 0.046);
    this.box(this.screen, 0, 0.87, 0.267, 0.65, 0.46, 0.013);
    this.box(this.cream, 0, 1.21, 0, 0.26, 0.13, 0.27);
    this.box(this.enamel, 0, 1.51, 0, 0.80, 0.50, 0.49);
    this.box(this.cream, 0, 1.51, 0.242, 0.68, 0.35, 0.035);
    this.box(this.dark, 0, 1.465, 0.269, 0.14, 0.021, 0.014);
    this.box(this.dark, 0.23, 1.84, 0, 0.055, 0.19, 0.055);
    this.mesh(this.round, this.light, 0.23, 1.96, 0, 0.076, 0.076, 0.076);
    for (const side of [-1, 1]) {
      this.box(this.dark, side * 0.158, 1.565, 0.27, 0.077, 0.086, 0.022);
      this.box(this.light, side * 0.175, 1.59, 0.287, 0.021, 0.023, 0.006);
      this.box(this.dark, side * 0.18, 0.29, 0, 0.17, 0.43, 0.22);
      this.box(this.enamel, side * 0.19, 0.10, 0.06, 0.31, 0.20, 0.49);
      this.box(this.cream, side * 0.52, 0.88, 0, 0.18, 0.47, 0.23).rotation.z = side * 0.24;
      this.mesh(this.round, this.enamel, side * 0.57, 0.63, 0.035, 0.121, 0.129, 0.129);
    }
    this.setMonth(month);
  }

  private mesh(geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    this.root.add(mesh);
    return mesh;
  }

  private box(material: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) {
    return this.mesh(this.cube, material, x, y, z, w, h, d);
  }

  setMonth(month: Month) {
    const ctx = this.canvas.getContext("2d")!;
    const year = new Date().getFullYear();
    const start = new Date(year, month - 1, 1).getDay();
    const days = new Date(year, month, 0).getDate();
    ctx.fillStyle = "#e4fff2";
    ctx.fillRect(0, 0, 256, 192);
    ctx.fillStyle = "#1a554e";
    ctx.fillRect(0, 0, 256, 68);
    ctx.font = "bold 60px system-ui";
    ctx.textAlign = "center";
    ctx.fillStyle = "#dcffcd";
    ctx.fillText(String(month), 128, 56);
    ctx.font = "bold 13px system-ui";
    ctx.fillStyle = "#357b70";
    for (const [index, day] of [..."SMTWTFS"].entries()) ctx.fillText(day, 23 + index * 35, 86);
    ctx.fillStyle = "#235d54";
    for (let i = 0; i < days; i++) {
      const cell = start + i;
      ctx.fillText(String(i + 1), 23 + (cell % 7) * 35, 102 + Math.floor(cell / 7) * 16);
    }
    this.display.needsUpdate = true;
  }

  dispose() {
    this.root.removeFromParent();
    for (const resource of [this.cube, this.round, this.display, this.enamel, this.cream, this.dark, this.light, this.screen]) resource.dispose();
  }
}
