/**
 * The child's artwork fitted into a fixed frame (toys, printed products, signs; 2026-12-02).
 * Always the real strokes and fills (renderArt), letterboxed so proportions never change.
 * Textures are made once per design and reused (never per frame).
 */
import * as THREE from "three";
import { renderArt, type Art } from "./art.ts";

export interface FitOpts {
  /** Empty margin on every side, as a share of the frame's shorter side. */
  pad?: number;
  /** Frame background (null = transparent). */
  bg?: string | null;
  /** Soft fill of closed areas the child left empty (renderArt's default). */
  autoFill?: boolean;
}

/** Draw `art` centred into the box (x, y, w, h) of `g`, as large as fits, proportions kept. */
export function drawArtInto(g: CanvasRenderingContext2D, art: Art, x: number, y: number, w: number, h: number, opts: FitOpts = {}) {
  const pad = (opts.pad ?? 0.06) * Math.min(w, h);
  const bw = Math.max(1, w - pad * 2), bh = Math.max(1, h - pad * 2);
  const r = renderArt(art, Math.ceil(Math.max(bw, bh)), { autoFill: opts.autoFill });
  const s = Math.min(bw / r.canvas.width, bh / r.canvas.height);
  const dw = r.canvas.width * s, dh = r.canvas.height * s;
  g.drawImage(r.canvas, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

/** A new canvas of w x h with the art fitted in it. */
export function artCanvas(art: Art, w: number, h: number, opts: FitOpts = {}): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(2, Math.round(w));
  c.height = Math.max(2, Math.round(h));
  const g = c.getContext("2d")!;
  g.lineCap = "round";
  g.lineJoin = "round";
  if (opts.bg) {
    g.fillStyle = opts.bg;
    g.fillRect(0, 0, c.width, c.height);
  }
  drawArtInto(g, art, 0, 0, c.width, c.height, opts);
  return c;
}

export function canvasTexture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** The art as a texture of the given aspect (width / height); the longer side is `px`. */
export function artTexture(art: Art, aspect: number, px = 256, opts: FitOpts = {}): THREE.CanvasTexture {
  const w = aspect >= 1 ? px : px * aspect;
  const h = aspect >= 1 ? px / aspect : px;
  return canvasTexture(artCanvas(art, w, h, opts));
}
