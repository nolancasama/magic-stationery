import * as THREE from "three";
import { audio } from "../audio/audio.ts";
import { animate, arc, clamp01, ease } from "../world/tween.ts";
import type { Made } from "./made.ts";

export const BOOK_OPEN_DURATION = 2.4;
export const BOOK_PAGE_PARTS = ["page0", "page1", "page2", "page3"] as const;
const radians = (degrees: number) => degrees * Math.PI / 180;

/** Seconds from the start; pure, absolute poses also make skipped frames safe. */
export function bookOpenPose(t: number) {
  const cover = t <= 0 || t >= 2.05 ? 0 : t < 0.45
    ? radians(115) * ease.inOut(t / 0.45)
    : radians(115) * (1 - ease.inOut(clamp01((t - 1.6) / 0.45)));
  const pages = BOOK_PAGE_PARTS.map((_, i) => {
    const local = t - (0.45 + i * 0.12);
    if (local <= 0 || local >= 0.76) return 0;
    const fraction = local < 0.22 ? ease.inOut(local / 0.22)
      : 1 - ease.inOut(clamp01((local - 0.4) / 0.36));
    return radians(100 - i * 15) * fraction;
  });
  const settle = t > 2.05 && t < BOOK_OPEN_DURATION ? (t - 2.05) / 0.35 : 0;
  const squash = Math.sin(settle * Math.PI) * (1 - settle) * 0.07;
  const hop = t > 0 && t < 0.65 ? arc(t / 0.65) * 0.12 : 0;
  // Books stand in display bins: lift while open so the cover and sheets swing clear of the bin's
  // front lip, and sit back down as the cover closes.
  const lift = 0.1 * cover / radians(115);
  return {
    cover, pages,
    shellVisible: t > 0 && t < 2.05,
    y: Math.max(hop, lift) + (settle ? arc(settle) * 0.025 : 0),
    scaleX: 1 + squash, scaleY: 1 - squash
  };
}

/** Four inset sheets. Negative Y rotation takes the free edge toward +Z (the viewer). */
export function addBookPages(m: Made, w: number, h: number, frontZ: number, spacing: number) {
  const geometry = new THREE.PlaneGeometry(w * 0.94, h * 0.88);
  geometry.translate(w * 0.47, h / 2, 0);
  const material = new THREE.MeshBasicMaterial({ color: "#fffaf0", side: THREE.DoubleSide, toneMapped: false });
  BOOK_PAGE_PARTS.forEach((name, i) => {
    const pivot = new THREE.Group();
    pivot.position.set(-w / 2, 0, frontZ - spacing * (i + 1));
    pivot.add(new THREE.Mesh(geometry, material));
    pivot.visible = false;
    m.inner.add(pivot);
    m.parts[name] = pivot;
  });
}

export interface BookOpenOptions {
  cover?: string;
  pages?: readonly string[];
  sign?: number;
  shell?: string;
}

export function applyBookOpenPose(m: Made, t: number, opts: BookOpenOptions = {}) {
  const pose = bookOpenPose(t);
  const sign = opts.sign ?? -1;
  m.parts[opts.cover ?? "front"].rotation.y = pose.cover === 0 ? 0 : sign * pose.cover;
  (opts.pages ?? BOOK_PAGE_PARTS).forEach((name, i) => {
    m.parts[name].rotation.y = pose.pages[i] === 0 ? 0 : sign * pose.pages[i];
    // A drawn book has no page block of its own: while open, the sheets lying flat are its pages.
    m.parts[name].visible = pose.pages[i] !== 0 || (!!opts.shell && pose.shellVisible);
  });
  if (opts.shell) m.parts[opts.shell].visible = pose.shellVisible;
  m.inner.position.set(0, pose.y, 0);
  m.inner.scale.set(pose.scaleX, pose.scaleY, pose.scaleX);
}

export async function playBookOpen(m: Made, opts: BookOpenOptions = {}) {
  audio.flap();
  let landed = false;
  await animate(BOOK_OPEN_DURATION, (k) => {
    const t = k * BOOK_OPEN_DURATION;
    applyBookOpenPose(m, t, opts);
    if (!landed && t >= 2.05) {
      landed = true;
      audio.bounce(1.4);
    }
  });
}
