import type { SlopeKind, SlopeLevel } from "../api.ts";

const levels = {
  easy: { length: 260, speed: 9, gates: 6, opening: 4.4, obstacles: 0 },
  normal: { length: 360, speed: 12, gates: 9, opening: 3.3, obstacles: 3 },
  hard: { length: 460, speed: 15, gates: 12, opening: 2.5, obstacles: 5 }
};
const sledCourse = { length: 120, speed: 7, gates: 0, opening: 0, obstacles: 3 };
const fallback = [[0, 0], [0.3, 0.65], [0.48, 1], [0.72, 0.4], [1, 0]];
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

function crest(profile: readonly (readonly number[])[], t: number) {
  const next = profile.findIndex(([x]) => x >= t);
  if (next < 0) return profile[profile.length - 1][1];
  if (next === 0) return profile[0][1];
  const [a, y] = profile[next - 1], [b, h] = profile[next];
  return y + (h - y) * (t - a) / (b - a);
}

export function makeCourse(kind: SlopeKind, level: SlopeLevel, profile: readonly (readonly number[])[] = []) {
  const sled = kind === "sled";
  const { length, speed, gates: count, opening, obstacles: rocks } = sled ? sledCourse : levels[level];
  const halfWidth = sled ? 6.5 : 5.5;
  const gates = Array.from({ length: count }, (_, i) => ({
    z: Math.round(length * (i + 1) / (count + 1)),
    x: (i % 2 ? -1 : 1) * (4.8 - opening),
    halfWidth: opening
  }));
  const obstacles = Array.from({ length: rocks }, (_, i) => ({
    z: sled ? 30 + i * 30 : Math.round((gates[2 * i].z + gates[2 * i + 1].z) / 2),
    x: i === 0 ? 0 : i % 2 ? 2.7 : -2.7,
    radius: sled ? 0.65 : 0.8
  }));
  const bumps = Array.from({ length: sled ? 6 : count }, (_, i) =>
    sled ? 15 + 18 * i : gates[i].z - 9);
  const heights = [0], centers = [0];
  const ridge = profile.length ? profile : fallback;
  for (let z = 1; z <= length; z++) {
    const t = z / length;
    const steepness = crest(ridge, t);
    // The first 90 m bow below the straight lift cable. Bound the influence
    // of the drawn crest so a jagged stroke cannot make a vertical step.
    const base = 0.25 - 0.1 * Math.min(1, z / 90) + 0.09 * clamp((z - 90) / 35, 0, 1);
    const slope = sled ? 0.09 : base + 0.045 * steepness;
    heights.push(heights[z - 1] - slope);
    centers.push(sled ? Math.sin(z / 19) : 1.5 * (1 - Math.cos(z / 15)));
  }
  for (const bump of bumps) {
    for (let d = -3; d <= 3; d++) {
      heights[bump + d] += (sled ? 0.46 : 0.23) * (1 + Math.cos(d * Math.PI / 4)) / 2;
    }
  }
  function sample(values: number[], z: number) {
    const i = Math.floor(clamp(z, 0, length - 1));
    return values[i] + (values[i + 1] - values[i]) * clamp(z - i, 0, 1);
  }
  const height = (z: number) => sample(heights, z);
  return {
    sled, length, speed, halfWidth, gates, obstacles, bumps, height,
    center: (z: number) => sample(centers, z),
    grade: (z: number) => (height(z - 1) - height(z + 1)) / 2
  };
}

export type Course = ReturnType<typeof makeCourse>;

function rider(lateral: number) {
  return { z: 0, lateral, speed: 0, heading: 0, steer: 0, air: 0, vertical: 0, fallen: 0, falls: 0, gates: 0 };
}

export type Rider = ReturnType<typeof rider>;
export const FALL_TIME = 1.2;

export class Run {
  readonly player = rider(0);
  readonly companions: Rider[];
  time = 0;
  place = 1;

  constructor(readonly course: Course, count: number) {
    this.companions = Array.from({ length: Math.min(count, course.sled ? 2 : 1) },
      (_, i) => rider(i ? 2.2 : -2.2));
  }

  get finished() { return this.player.z >= this.course.length; }

  step(dt: number, steer: number) {
    const { player, course } = this;
    if (!this.finished) {
      player.steer = steer;
      if (player.fallen > 0) {
        player.fallen = Math.max(0, player.fallen - dt);
      } else {
        this.advance(player, dt, course.speed);
      }
      this.time += dt;
      if (this.finished) this.stop(player);
    }
    for (const [i, ai] of this.companions.entries()) {
      if (ai.z >= course.length) continue;
      const lane = (i ? 1 : -1) * 2.2 + 0.65 * Math.sin(ai.z / 8 + i);
      ai.steer = clamp((ai.lateral - lane) * 0.6, -1, 1);
      const gap = player.z - ai.z - (course.sled ? 1 + i : 4);
      const pace = this.finished ? course.speed : clamp(player.speed + gap * 0.65, 0.6, course.speed * 1.12);
      this.advance(ai, dt, pace);
      if (ai.z >= course.length) {
        this.stop(ai);
        if (course.sled && !this.finished) this.place++;
      }
    }
  }

  private advance(r: Rider, dt: number, pace: number) {
    const { course } = this;
    const from = r.z;
    const turn = course.sled ? 0.42 : 0.52;
    // The chase camera looks along +Z, so screen right is world -X.
    r.heading += (-r.steer * turn - r.heading) * (1 - Math.exp(-dt * (course.sled ? 2.4 : 5)));
    const target = pace * (1 - 0.12 * Math.abs(r.heading));
    const acceleration = 1.8 + 8 * course.grade(from);
    r.speed += clamp(target - r.speed, -dt * 5, dt * acceleration);
    r.z = Math.min(course.length, from + dt * r.speed * Math.cos(r.heading));
    r.lateral += dt * r.speed * Math.sin(r.heading);
    const edge = course.halfWidth - 0.42;
    if (Math.abs(r.lateral) >= edge) {
      r.lateral = Math.sign(r.lateral) * (edge - 0.35);
      r.heading = -Math.sign(r.lateral) * 0.24;
      r.speed *= 0.78;
    }
    for (const gate of course.gates) {
      if (from < gate.z && r.z >= gate.z && Math.abs(r.lateral - gate.x) <= gate.halfWidth) r.gates++;
    }
    for (const bump of course.bumps) {
      if (from < bump && r.z >= bump) r.vertical = course.sled ? 3.8 : 2.1;
    }
    r.air = Math.max(0, r.air + r.vertical * dt);
    r.vertical = r.air ? r.vertical - 9.8 * dt : 0;
    for (const rock of course.obstacles) {
      const offset = r.lateral - rock.x;
      if (from >= rock.z || r.z < rock.z || Math.abs(offset) > rock.radius + 0.24) continue;
      const side = offset < 0 ? -1 : 1;
      if (!course.sled && Math.abs(offset) < rock.radius * 0.8 && r === this.player) {
        r.falls++;
        r.fallen = FALL_TIME;
        r.air = r.vertical = r.speed = r.heading = 0;
      } else {
        r.heading = side * 0.64;
        r.speed *= 0.75;
        r.vertical = 2.5;
      }
    }
  }

  private stop(r: Rider) {
    r.z = this.course.length;
    r.speed = r.fallen = r.air = r.vertical = r.steer = r.heading = 0;
  }

  finish() {
    for (const r of [this.player, ...this.companions]) this.stop(r);
  }
}
