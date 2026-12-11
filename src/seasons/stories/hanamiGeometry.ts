import type { Art } from "../../draw/art.ts";
import { rdp, type Point } from "../../recognition/strokes.ts";

/** Positions beside the north-south park path, with reproducible variation. */
export function avenuePlacements(seed = 127) {
  let state = seed >>> 0;
  const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 0x100000000; };
  return Array.from({ length: 8 }, (_, i) => ({
    x: 5.6 + (i % 2 ? 0.95 : -0.95),
    z: -15.1 + Math.floor(i / 2) * 2.15 + (random() - 0.5) * 0.2,
    scale: 0.85 + random() * 0.3,
    lean: (random() - 0.5) * 0.12,
    flip: random() < 0.5
  }));
}

/** A single reasonably sized, closed outline with rice-ball-like proportions. */
export function isRiceBall(art: Art): boolean {
  if (art.w < 35 || art.h < 35 || art.w / art.h < 0.55 || art.w / art.h > 1.8) return false;
  return art.strokes.some(({ p }) => {
    if (p.length < 8) return false;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, length = 0, area = 0;
    const points: Point[] = [];
    for (let i = 0; i + 1 < p.length; i += 2) {
      minX = Math.min(minX, p[i]); maxX = Math.max(maxX, p[i]);
      minY = Math.min(minY, p[i + 1]); maxY = Math.max(maxY, p[i + 1]);
      points.push([p[i], p[i + 1]]);
      if (i) length += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
      const next = (i + 2) % p.length;
      area += p[i] * p[next + 1] - p[next] * p[i + 1];
    }
    const w = maxX - minX, h = maxY - minY;
    const close = Math.hypot(p[0] - p[p.length - 2], p[1] - p[p.length - 1]);
    if (!(w >= 30 && h >= 30 && w / h >= 0.55 && w / h <= 1.8 &&
      close <= Math.max(w, h) * 0.2 && length >= 2 * (w + h) * 0.65 && length <= 2 * (w + h) * 1.8)) return false;
    area = Math.abs(area) / 2;
    const perimeter = length + close;
    const round = 4 * Math.PI * area / (perimeter * perimeter) >= 0.81;
    // Snap a small hand-drawn closing gap before counting broad corners.
    points[points.length - 1] = points[0];
    const triangle = rdp(points, Math.hypot(w, h) * 0.055).length === 4 && area >= w * h * 0.32;
    return round || triangle;
  });
}
