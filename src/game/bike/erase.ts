import type { Art, ArtStroke } from "../../draw/art.ts";
import type { P } from "../postgame.ts";

type Interval = [number, number];
const EPS = 1e-10;

function disk(a: P, b: P, c: P, radius: number): Interval | null {
  const dx = b.x - a.x, dy = b.y - a.y, x = a.x - c.x, y = a.y - c.y;
  const aa = dx * dx + dy * dy, cc = x * x + y * y - radius * radius;
  if (aa === 0) return cc <= 0 ? [0, 1] : null;
  const bb = 2 * (x * dx + y * dy), d = bb * bb - 4 * aa * cc;
  if (d < 0) return null;
  const root = Math.sqrt(d), lo = Math.max(0, (-bb - root) / (2 * aa)), hi = Math.min(1, (-bb + root) / (2 * aa));
  return lo <= hi ? [lo, hi] : null;
}

function band(range: Interval, value: number, slope: number, low: number, high: number): Interval | null {
  if (slope === 0) return value >= low && value <= high ? range : null;
  const a = (low - value) / slope, b = (high - value) / slope;
  const lo = Math.max(range[0], Math.min(a, b)), hi = Math.min(range[1], Math.max(a, b));
  return lo <= hi ? [lo, hi] : null;
}

function cuts(a: P, b: P, path: P[], radius: number): Interval[] {
  const ranges: Interval[] = [];
  for (let i = 0; i < path.length; i++) {
    const circle = disk(a, b, path[i], radius);
    if (circle) ranges.push(circle);
    if (!i) continue;
    const c = path[i - 1], d = path[i], dx = d.x - c.x, dy = d.y - c.y, len = dx * dx + dy * dy;
    if (!len) continue;
    const x = a.x - c.x, y = a.y - c.y, sx = b.x - a.x, sy = b.y - a.y;
    const along = band([0, 1], x * dx + y * dy, sx * dx + sy * dy, 0, len);
    const reach = radius * Math.sqrt(len);
    const strip = along && band(along, x * dy - y * dx, sx * dy - sy * dx, -reach, reach);
    if (strip) ranges.push(strip);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: Interval[] = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1] + EPS) last[1] = Math.max(last[1], range[1]);
    else merged.push([...range]);
  }
  return merged;
}

function length(p: number[]) {
  let n = 0;
  for (let i = 2; i < p.length; i += 2) n += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
  return n;
}

/** Cut the saved ink itself; disconnected fragments remain separate strokes. */
export function eraseArt(art: Art, path: P[], radius: number): Art {
  if (!path.length || !Number.isFinite(radius) || radius < 0) return art;
  const strokes: ArtStroke[] = [];
  let touched = false;
  for (const stroke of art.strokes) {
    const reach = radius + (stroke.w ?? art.lw) / 2, points = stroke.p;
    if (points.length === 2) {
      const p = { x: points[0], y: points[1] };
      if (cuts(p, p, path, reach).length) touched = true;
      else strokes.push(stroke);
      continue;
    }
    const fragments: number[][] = [];
    let fragment: number[] = [], changed = false;
    const finish = () => {
      if (fragment.length >= 4 && length(fragment) >= 0.25) fragments.push(fragment);
      fragment = [];
    };
    for (let i = 2; i < points.length; i += 2) {
      const a = { x: points[i - 2], y: points[i - 1] }, b = { x: points[i], y: points[i + 1] };
      const removed = cuts(a, b, path, reach);
      const append = (t: number) => {
        const p = t === 0 ? a : t === 1 ? b : { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        const { x, y } = p;
        if (fragment.length && fragment[fragment.length - 2] === x && fragment[fragment.length - 1] === y) return;
        fragment.push(x, y);
      };
      let start = 0;
      for (const [lo, hi] of removed) {
        changed = true;
        if (lo > start) { append(start); append(lo); }
        finish();
        start = hi;
      }
      if (start < 1) { append(start); append(1); }
    }
    finish();
    if (!changed) strokes.push(stroke);
    else {
      touched = true;
      // Share a boundary point when a fragment exceeds the saved point limit.
      for (const p of fragments) for (let i = 0; i < p.length - 2; i += 3998) strokes.push({ ...stroke, p: p.slice(i, i + 4000) });
    }
  }
  if (!touched) return art;
  if (strokes.length > 200) {
    const keep = new Set(strokes.map((stroke, i) => ({ i, length: length(stroke.p) })).sort((a, b) => b.length - a.length || a.i - b.i).slice(0, 200).map(({ i }) => i));
    return { ...art, strokes: strokes.filter((_, i) => keep.has(i)) };
  }
  return { ...art, strokes };
}
