/**
 * Saved snowmen (2026-12-28 winter): sanitized here, free of three.js (the save module runs in Node for the browser
 * specs). Up to MAX_SNOWMEN, inside the snow field, 2–3 balls each no larger than the one below.
 */
import { SNOWMAN_ARMS, SNOWMAN_EYES, SNOWMAN_HATS, SNOWMAN_MOUTHS, SNOWMAN_NOSES, type SnowmanDesign, type SnowmanScarf } from "./api.ts";
import { MAX_SNOWMEN, SNOW_FIELD } from "./layout.ts";

const COLOUR = /^#[0-9a-f]{6}$/i;
export const BALL_RADIUS = { min: 0.22, max: 0.9 } as const;

function pick<T extends string>(list: readonly T[], value: unknown, fallback: T): T {
  return list.find((item) => item === value) ?? fallback;
}

export function sanitizeSnowman(raw: unknown): SnowmanDesign | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const s = raw as Record<string, unknown>;
  if (s.v !== 1 || !Array.isArray(s.balls)) return null;
  const balls: number[] = [];
  for (const value of s.balls.slice(0, 3)) {
    if (typeof value !== "number" || !Number.isFinite(value)) return null;
    const radius = Math.min(BALL_RADIUS.max, Math.max(BALL_RADIUS.min, value));
    balls.push(balls.length ? Math.min(radius, balls[balls.length - 1]) : radius);
  }
  if (balls.length < 2) return null;
  const num = (n: unknown) => typeof n === "number" && Number.isFinite(n);
  if (!num(s.x) || !num(s.z)) return null;
  const x = Math.min(SNOW_FIELD.maxX, Math.max(SNOW_FIELD.minX, s.x as number));
  const z = Math.min(SNOW_FIELD.maxZ, Math.max(SNOW_FIELD.minZ, s.z as number));
  const scarf: SnowmanScarf = s.scarf === "autumn" || s.scarf === "none" ? s.scarf
    : typeof s.scarf === "string" && COLOUR.test(s.scarf) ? s.scarf as `#${string}` : "none";
  return {
    v: 1, balls, x, z, heading: num(s.heading) ? (s.heading as number) % (Math.PI * 2) : 0,
    eyes: pick(SNOWMAN_EYES, s.eyes, "coal"),
    nose: pick(SNOWMAN_NOSES, s.nose, "carrot"),
    mouth: pick(SNOWMAN_MOUTHS, s.mouth, "smile"),
    hat: pick(SNOWMAN_HATS, s.hat, "none"),
    hatColour: typeof s.hatColour === "string" && COLOUR.test(s.hatColour) ? s.hatColour : "#c0392b",
    arms: pick(SNOWMAN_ARMS, s.arms, "sticks"),
    scarf
  };
}

export function sanitizeSnowmen(raw: unknown): SnowmanDesign[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_SNOWMEN).map(sanitizeSnowman).filter((s): s is SnowmanDesign => s !== null);
}
