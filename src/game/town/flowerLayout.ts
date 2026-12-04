/** Where a bed's flowers grow (pure, deterministic; 2026-12-04). */

export interface FlowerPlace { x: number; z: number; height: number; phase: number }

/** Copies spread across the bed inside a 0.1 m margin, a few per metre, at varied heights. */
export function flowerLayout(x: number, z: number, w: number, d: number): FlowerPlace[] {
  const n = Math.max(4, Math.min(8, Math.round(w * 3.2)));
  const rows = d >= 0.8 ? 2 : 1;
  const out: FlowerPlace[] = [];
  const iw = w - 0.2, id = d - 0.2;
  for (let i = 0; i < n; i++) {
    const row = rows === 2 ? i % 2 : 0;
    const fx = x - iw / 2 + iw * ((i + 0.5) / n);
    const fz = rows === 2 ? z - id / 4 + row * (id / 2) : z + ((i % 2) - 0.5) * Math.min(0.12, id / 3);
    out.push({ x: fx, z: fz, height: 0.42 + ((i * 7) % 5) * 0.05, phase: i * 1.7 });
  }
  return out;
}
