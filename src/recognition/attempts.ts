import { bounds, inkLength, type Box, type Stroke } from "./strokes.ts";

/** A snapshot of meaningful geometry, independent of colour and pen width. */
export interface InkSignature {
  readonly box: Box;
  readonly points: Float64Array;
  readonly ends: Uint32Array;
}

// A small grid scales with the drawings' union, rather than asking a child to
// make a small drawing bigger. Retain strokes only when they reach both 12
// canvas pixels and 6% of the drawing's larger side. The initial 20-cell grid,
// square dilation and 15% threshold hid loop closures and a moved crossbar in
// two-character writing. The measured 28-cell grid, one-cell Manhattan dilation
// and 10% threshold retain those corrections while ignoring one-pixel jitter.
const GRID = 28;
const MIN_LENGTH = 12;
const MIN_LENGTH_RATIO = 0.06;
const MIN_CHANGED = 6;
const CHANGED_RATIO = 0.10;

export function inkSignature(strokes: readonly Stroke[]): InkSignature | null {
  const all = bounds(strokes);
  if (!all) return null;
  const cutoff = Math.max(MIN_LENGTH, Math.max(all.maxX - all.minX, all.maxY - all.minY) * MIN_LENGTH_RATIO);
  const usable = strokes.filter((stroke) => inkLength([stroke]) >= cutoff);
  const box = bounds(usable);
  if (!box) return null;
  const points = new Float64Array(usable.reduce((total, stroke) => total + stroke.length * 2, 0));
  const ends = new Uint32Array(usable.length);
  let offset = 0;
  usable.forEach((stroke, index) => {
    for (const [x, y] of stroke) {
      points[offset++] = x;
      points[offset++] = y;
    }
    ends[index] = offset;
  });
  return { box, points, ends };
}

function raster(signature: InkSignature, box: Box): Uint8Array {
  const grid = new Uint8Array(GRID * GRID);
  const scale = (GRID - 1) / Math.max(box.maxX - box.minX, box.maxY - box.minY, 1);
  const mark = (x: number, y: number) => {
    const cx = Math.round(x);
    const cy = Math.round(y);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (Math.abs(dx) + Math.abs(dy) > 1) continue;
        const gx = cx + dx;
        const gy = cy + dy;
        if (gx >= 0 && gx < GRID && gy >= 0 && gy < GRID) grid[gy * GRID + gx] = 1;
      }
    }
  };
  let start = 0;
  for (const end of signature.ends) {
    for (let i = start; i < end - 2; i += 2) {
      const ax = (signature.points[i] - box.minX) * scale;
      const ay = (signature.points[i + 1] - box.minY) * scale;
      const bx = (signature.points[i + 2] - box.minX) * scale;
      const by = (signature.points[i + 3] - box.minY) * scale;
      // Each segment crosses at most 28 cells; work stays O(points), with a
      // small fixed bound even for a long segment sampled with only two ends.
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 2));
      for (let step = 0; step <= steps; step++) {
        const t = step / steps;
        mark(ax + (bx - ax) * t, ay + (by - ay) * t);
      }
    }
    start = end;
  }
  return grid;
}

export function meaningfulChange(prev: InkSignature | null, next: InkSignature | null): boolean {
  if (!prev || !next) return prev !== next;
  const box = {
    minX: Math.min(prev.box.minX, next.box.minX),
    minY: Math.min(prev.box.minY, next.box.minY),
    maxX: Math.max(prev.box.maxX, next.box.maxX),
    maxY: Math.max(prev.box.maxY, next.box.maxY),
  };
  const before = raster(prev, box);
  const after = raster(next, box);
  let occupied = 0;
  let changed = 0;
  for (let i = 0; i < before.length; i++) {
    occupied += before[i];
    if (before[i] !== after[i]) changed++;
  }
  // Count additions AND removals, so erasing and correcting a feature counts.
  return changed >= Math.max(MIN_CHANGED, Math.ceil(occupied * CHANGED_RATIO));
}

export class AttemptTracker {
  private baseline: InkSignature | null = null;
  private submitted = false;
  private missCount = 0;
  private hintLevel: 0 | 1 | 2 = 0;

  constructor(private readonly opts: { extraHelp: boolean; strict: boolean }) {}

  submit(strokes: readonly Stroke[], countsAsMiss: boolean): { genuine: boolean } {
    const next = inkSignature(strokes);
    const genuine = !this.submitted || meaningfulChange(this.baseline, next);
    this.submitted = true;
    if (genuine) {
      this.baseline = next;
      if (countsAsMiss) this.missCount++;
    }
    return { genuine };
  }

  useHint(level: number): void {
    this.hintLevel = Math.max(this.hintLevel, Math.min(2, Math.max(0, Math.floor(level)))) as 0 | 1 | 2;
  }

  get misses(): number { return this.missCount; }

  get helpLevel(): 0 | 1 | 2 {
    return Math.max(this.opts.extraHelp ? 2 : 0, Math.min(2, this.missCount), this.hintLevel) as 0 | 1 | 2;
  }

  get assistUnlocked(): boolean {
    return !this.opts.strict && (this.misses >= 3 || (this.misses >= 2 && this.helpLevel >= 2) || (this.opts.extraHelp && this.misses >= 1));
  }
}
