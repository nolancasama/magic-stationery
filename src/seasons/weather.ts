import * as THREE from "three";
import { artFromDrawing, renderArt, type Art, type ArtStroke } from "../draw/art.ts";
import { canvasTexture } from "../draw/artTexture.ts";
import type { Point } from "../recognition/strokes.ts";
import { artParticleTexture, ParticleField } from "./gen/particles.ts";
import { AmbientLife } from "./gen/ambient.ts";
import { Puddles } from "./gen/puddles.ts";
import type { Season } from "./gen/season.ts";
import { getSky, type TownSky } from "./gen/sky.ts";
import { SnowCover, snowUniform, updateWetness } from "./gen/snowCover.ts";
import { arcProgress, BlendedTimeOfDay, DAY_CLOCK, litUniform, type TimeOfDay } from "./gen/timeOfDay.ts";
import type { Weather } from "./save.ts";
import type { Path } from "./spring/land.ts";

const WEATHER_TRANSITION = 2.6;
const windClock = { value: 0 };
const windLevel = { value: 0 };
const swaying = new WeakSet<THREE.Material>();

/** For cloth and flags with their attached edge at UV y = 1. Strength is the maximum sway in local units. */
export function windSway<M extends THREE.Material>(material: M, strength: number): M {
  if (swaying.has(material)) return material;
  swaying.add(material);
  const compile = material.onBeforeCompile;
  const cacheKey = material.customProgramCacheKey;
  const amplitude = { value: strength };
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    shader.uniforms.uWindClock = windClock;
    shader.uniforms.uWindLevel = windLevel;
    shader.uniforms.uWindAmplitude = amplitude;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        uniform float uWindClock, uWindLevel, uWindAmplitude;`)
      .replace("#include <project_vertex>", `
        vec4 anchor = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          anchor = instanceMatrix * anchor;
        #endif
        vec3 windPoint = (modelMatrix * anchor).xyz;
        float sway = uWindAmplitude * uWindLevel * (1.0 - uv.y);
        transformed.z += sway * sin(uWindClock * 3.4 + windPoint.x * 1.3 + windPoint.z * 0.6);
        #include <project_vertex>
      `);
  };
  material.customProgramCacheKey = function () {
    const original = cacheKey === THREE.Material.prototype.customProgramCacheKey ? compile.toString() : cacheKey.call(this);
    return `${original}|seasons-cloth-wind`;
  };
  material.needsUpdate = true;
  return material;
}

type WeatherDrawings = Partial<Record<Weather, Art>>;
type SkyDrawing = "cloud" | "sun" | "rainbow" | "lightning" | "wind";
type TreePosition = Pick<THREE.Vector3, "x" | "y" | "z">;

export function defaultWeather(season: Season): Weather {
  return season === "autumn" || season === "winter" ? "cloud" : "sun";
}

export function weatherAllowed(kind: Weather, season: Season, freeWeather: boolean): boolean {
  return freeWeather || kind !== "snowflake" || season === "winter";
}

function strokeLength(stroke: ArtStroke) {
  let length = 0;
  for (let i = 2; i < stroke.p.length; i += 2) {
    length += Math.hypot(stroke.p[i] - stroke.p[i - 2], stroke.p[i + 1] - stroke.p[i - 1]);
  }
  return length;
}

/** Small separate marks look like drops when drawn here, even without a model label. */
function dropStrokes(art: Art) {
  const span = Math.max(art.w, art.h);
  return art.strokes.filter((stroke) => {
    const length = strokeLength(stroke);
    return length >= 6 && length <= Math.min(85, span * 0.76);
  });
}

export function acceptRainDrawing(art: Art, label?: string): boolean {
  if (Math.max(art.w, art.h) < 20 || !art.strokes.some((stroke) => strokeLength(stroke) >= 10)) return false;
  if (label === "cloud" || label === "line" || label === "squiggle") return true;
  if (art.strokes.length === 1) {
    const [stroke] = art.strokes;
    const { p } = stroke;
    return Math.hypot(p.at(-2)! - p[0], p.at(-1)! - p[1]) >= strokeLength(stroke) * 0.94;
  }
  return dropStrokes(art).length >= 3;
}

/** Wind has no model label: ask for a few long, open curves or swirls. */
export function acceptWindDrawing(art: Art): boolean {
  if (Math.max(art.w, art.h) < 50) return false;
  let curves = 0;
  for (const stroke of art.strokes) {
    const { p } = stroke;
    if (p.length < 8) continue;
    const length = strokeLength(stroke);
    const dx = p[p.length - 2] - p[0], dy = p[p.length - 1] - p[1];
    const chord = Math.hypot(dx, dy);
    if (length < 50 || chord < 12 || chord > length * 0.98) continue;
    let minX = Infinity, maxX = -Infinity, bend = 0;
    for (let i = 0; i < p.length; i += 2) {
      minX = Math.min(minX, p[i]);
      maxX = Math.max(maxX, p[i]);
      bend = Math.max(bend, Math.abs(dx * (p[i + 1] - p[1]) - dy * (p[i] - p[0])) / chord);
    }
    if (maxX - minX >= 35 && bend >= 5 && length <= (maxX - minX) * 4) curves++;
  }
  return curves >= 2;
}

function rainDropArt(art: Art): Art | null {
  const candidates = dropStrokes(art);
  // A single long downstroke can also be the whole rain drawing.
  if (!candidates.length && art.strokes.length === 1 && art.h > art.w * 1.35) candidates.push(art.strokes[0]);
  const stroke = candidates.find(({ p }) => Math.abs(p.at(-1)! - p[1]) >= Math.abs(p.at(-2)! - p[0]) * 0.6);
  if (!stroke) return null;
  const points: Point[] = [];
  for (let i = 0; i < stroke.p.length; i += 2) points.push([stroke.p[i], stroke.p[i + 1]]);
  return artFromDrawing({ strokes: [{ color: stroke.c, width: stroke.w ?? art.lw, points }] }, art.lw);
}

interface Cloud {
  sprite: THREE.Sprite;
  x: number;
}

interface SkyCard {
  art: Art;
  map: THREE.CanvasTexture;
  material: THREE.SpriteMaterial;
  clouds: Cloud[];
  sun?: { width: number; height: number; halo: THREE.Sprite; map: THREE.CanvasTexture };
}

const CLOUDS = [
  [-47, 24, -96, 31], [-15, 29, -116, 26], [26, 29, -108, 35], [53, 23, -88, 29]
] as const;

const clamp01 = (n: number) => THREE.MathUtils.clamp(n, 0, 1);
/** The sun's resting place in the sky when no cinematic owns it. */
const SUN_HOME = { x: -37, y: 27, z: -100 } as const;

/**
 * The sky arc for the sun and moon (2026-12-13 fs8): rising left, setting right behind the far hills, as seen from
 * the town panorama. SUN_HOME lies on it, so the lapse can end where the ordinary sun rests.
 */
export function skyArc(s: number, z = -100) {
  return { x: -95 + 190 * s, y: 2 + 30 * Math.sin(Math.PI * s), z };
}

function glowCanvas(size: number, draw: (g: CanvasRenderingContext2D, r: number) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!;
  draw(g, size / 2);
  return canvasTexture(canvas);
}

/** Soft sun rays around the child's sun: warm spokes fading outward (one small texture, rotated as a sprite). */
function raysTexture() {
  return glowCanvas(128, (g, r) => {
    g.translate(r, r);
    for (let i = 0; i < 12; i++) {
      g.rotate(Math.PI / 6);
      const ray = g.createLinearGradient(0, 0, r, 0);
      ray.addColorStop(0.3, "rgba(255,214,110,0.55)");
      ray.addColorStop(1, "rgba(255,226,150,0)");
      g.fillStyle = ray;
      g.beginPath();
      g.moveTo(r * 0.25, -r * 0.07);
      g.lineTo(r, 0);
      g.lineTo(r * 0.25, r * 0.07);
      g.fill();
    }
  });
}

/** A simple premade moon for the time-lapse nights: pale crescent with a cool glow (no drawing activity). */
function moonTexture() {
  return glowCanvas(128, (g, r) => {
    const glow = g.createRadialGradient(r, r, r * 0.3, r, r, r);
    glow.addColorStop(0, "rgba(214,228,255,0.55)");
    glow.addColorStop(1, "rgba(214,228,255,0)");
    g.fillStyle = glow;
    g.fillRect(0, 0, r * 2, r * 2);
    const disc = document.createElement("canvas");
    disc.width = disc.height = r * 2;
    const d = disc.getContext("2d")!;
    d.fillStyle = "#fff6d6";
    d.beginPath();
    d.arc(r, r, r * 0.42, 0, Math.PI * 2);
    d.fill();
    d.globalCompositeOperation = "destination-out";
    d.beginPath();
    d.arc(r + r * 0.22, r - r * 0.1, r * 0.36, 0, Math.PI * 2);
    d.fill();
    g.drawImage(disc, 0, 0);
  });
}

/** A plain sun for the lapse when the child never drew one. */
function fallbackSunTexture() {
  return glowCanvas(128, (g, r) => {
    const glow = g.createRadialGradient(r, r, r * 0.3, r, r, r);
    glow.addColorStop(0, "rgba(255,213,111,0.6)");
    glow.addColorStop(1, "rgba(255,224,151,0)");
    g.fillStyle = glow;
    g.fillRect(0, 0, r * 2, r * 2);
    g.fillStyle = "#ffcf3f";
    g.beginPath();
    g.arc(r, r, r * 0.4, 0, Math.PI * 2);
    g.fill();
  });
}
const WHITE = new THREE.Color("#ffffff");
const STORM_CLOUD = new THREE.Color("#718298");

interface Precipitation {
  field: ParticleField;
  fallback: THREE.Texture;
  source?: Art;
  map?: THREE.Texture;
}

/** Owns the changeable sky and particles in the Four Seasons scene. */
export class TownWeather {
  private season: Season = "spring";
  private kind: Weather = "sun";
  private timeOfDay: TimeOfDay = "day";
  private readonly cover = new SnowCover();
  private readonly surfaceWetness = { value: 0 };
  private readonly puddles: Puddles;
  private readonly ambient: AmbientLife;
  private elapsed = 0;
  private weatherAge = WEATHER_TRANSITION;
  private transitionDuration = WEATHER_TRANSITION;
  private clearing = false;
  private finaleSun: { x: number; y: number; z: number; width: number } | null = null;
  /** The time-lapse's day clock (see DAY_CLOCK), or null for the ordinary fixed time of day. */
  private dayClock: number | null = null;
  private lapseAge = 0;
  private readonly lapseFrom = new THREE.Vector3();
  private readonly blended = new BlendedTimeOfDay();
  private readonly sunAt = new THREE.Vector3(SUN_HOME.x, SUN_HOME.y, SUN_HOME.z);
  private sunPlaced = false;
  private sunSeen = false;
  private pulseClock = 0;
  private sunPulse = 0;
  private sunRays?: { sprite: THREE.Sprite; map: THREE.Texture };
  private lapseBodies?: { sun: THREE.Sprite; moon: THREE.Sprite; maps: THREE.Texture[] };
  private moonShown = false;
  private flash = 0;
  private rainMix = 0;
  private snowMix = 0;
  private windMix = 0;
  private darkness = 0;
  private startRain = 0;
  private startSnow = 0;
  private startWind = 0;
  private startDarkness = 0;
  private readonly sky = new THREE.Group();
  private readonly card = new Map<SkyDrawing, SkyCard>();
  private readonly startAlpha = new Map<SkyDrawing, number>();
  private readonly background?: TownSky;
  private readonly hemi: THREE.HemisphereLight;
  private readonly sunlight: THREE.DirectionalLight;
  private readonly fog: THREE.Fog;
  private readonly cloudTint = new THREE.Color();
  private readonly cloudAlpha = { previous: 0.88, current: 0.88 };
  private rain?: Precipitation;
  private snow?: Precipitation;
  private mountainSnow?: ParticleField;
  private mountainSnowArea?: THREE.Box3;
  private readonly emitter = new THREE.Vector3();
  private seasonal?: ParticleField;
  private trees: readonly TreePosition[] = [];
  private nextTree = 0;
  private seasonalCarry = 0;

  constructor(scene: THREE.Scene, root: THREE.Group) {
    this.background = getSky(root);
    this.hemi = scene.children.find((object): object is THREE.HemisphereLight => object instanceof THREE.HemisphereLight)!;
    this.sunlight = scene.children.find((object): object is THREE.DirectionalLight => object instanceof THREE.DirectionalLight)!;
    this.fog = scene.fog as THREE.Fog;
    this.sky.name = "seasons-weather";
    root.add(this.sky);
    this.puddles = new Puddles(this.sky);
    this.ambient = new AmbientLife(this.sky);
    snowUniform.value = 0;
    this.updateLook(1);
  }

  get wetness() { return this.surfaceWetness.value; }
  get wind() { return this.windMix; }
  get snowfall() { return this.snowMix; }
  get currentKind() { return this.kind; }
  get snowCoverage() { return this.cover.visible; }
  get seasonalSnowCoverage() { return this.cover.stored; }
  get currentTimeOfDay() { return this.timeOfDay; }

  setSeason(season: Season) {
    this.cover.setSeason(season);
    this.season = season;
    this.syncSeasonalField();
  }

  restoreSnowCoverage(value: number, clearCarry = false) {
    this.cover.restore(value, clearCarry);
    snowUniform.value = this.cover.visible;
  }

  setTimeOfDay(time: TimeOfDay) {
    if (this.timeOfDay === time) return;
    this.timeOfDay = time;
    this.updateLook(THREE.MathUtils.smoothstep(this.weatherAge, 0, this.transitionDuration));
  }

  updateAmbient(dt: number, player: THREE.Vector3) {
    this.ambient.update(dt, player, this.season, this.windMix);
  }

  /** Let the existing street mesh darken in place, with the same snow and lighting shaders. */
  bindStreetSurface(root: THREE.Group) {
    const streets = root.getObjectByName("seasons-streets");
    if (!(streets instanceof THREE.Mesh) || !(streets.material instanceof THREE.Material)) return;
    const material = streets.material;
    const compile = material.onBeforeCompile;
    const cacheKey = material.customProgramCacheKey;
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer);
      shader.uniforms.uStreetWetness = this.surfaceWetness;
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform float uStreetWetness;")
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= 1.0 - uStreetWetness * 0.37;");
    };
    material.customProgramCacheKey = () => `${cacheKey.call(material)}|seasons-wet-street`;
    material.needsUpdate = true;
  }

  setWeather(kind: Weather, drawings: WeatherDrawings, { immediate = false } = {}) {
    this.clearing = kind === "sun" && (this.kind === "rain" || this.kind === "lightning" || this.rainMix > 0.01);
    this.transitionDuration = this.clearing ? 6 : WEATHER_TRANSITION;
    this.kind = kind;
    this.weatherAge = immediate ? this.transitionDuration : 0;
    this.startRain = this.rainMix;
    this.startSnow = this.snowMix;
    this.startWind = this.windMix;
    this.startDarkness = this.darkness;
    this.cloudAlpha.previous = this.cloudAlpha.current;
    for (const id of ["cloud", "sun", "rainbow", "lightning", "wind"] as const) {
      const art = drawings[id];
      const existing = this.card.get(id);
      const previousAlpha = existing?.material.opacity ?? 0;
      if (existing && existing.art !== art) this.disposeCard(id, existing);
      if (art && this.card.get(id)?.art !== art) this.makeCard(id, art);
      this.startAlpha.set(id, previousAlpha);
    }
    if (kind === "rain" || kind === "lightning") this.setPrecipitation("rain", drawings.rain);
    if (kind === "snowflake") this.setPrecipitation("snow", drawings.snowflake);
    if (immediate) this.updateLook(1);
  }

  /** The cinematic owns this placement until its offer/time-lapse exits. */
  setFinaleSun(position: Readonly<{ x: number; y: number; z: number }> | null, width = 12) {
    this.finaleSun = position ? { x: position.x, y: position.y, z: position.z, width } : null;
    this.updateSun();
  }

  /**
   * The seasonal time-lapse's day clock (2026-12-13 fs8): sky colours, light, lit windows, the sun's arc and the
   * moon follow it, and the clouds race. Null hands the sky back to the fixed time of day; the sun then eases home.
   */
  setDayClock(clock: number | null) {
    if (clock !== null && this.dayClock === null) {
      this.lapseAge = 0;
      this.lapseFrom.copy(this.sunAt);
      this.ensureLapseBodies();
    }
    this.dayClock = clock;
    this.background?.setCloudPace(clock === null ? 1 : 22);
  }

  private ensureLapseBodies() {
    if (this.lapseBodies) return;
    const sprite = (map: THREE.Texture, name: string, order: number) => {
      const body = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false }));
      body.name = name;
      body.renderOrder = order;
      body.visible = false;
      this.sky.add(body);
      return body;
    };
    const sunMap = fallbackSunTexture(), moonMap = moonTexture();
    this.lapseBodies = { sun: sprite(sunMap, "seasons-lapse-sun", -4), moon: sprite(moonMap, "seasons-lapse-moon", -4),
      maps: [sunMap, moonMap] };
  }

  setSeasonalTrees(positions: readonly TreePosition[]) {
    this.trees = positions;
    this.syncSeasonalField();
  }

  setPaths(paths: readonly Path[]) { this.puddles.setPaths(paths); }

  /** Separate fixed particle storage keeps town snowfall dense while reaching the skyline. */
  setMountainSnowArea(bounds: THREE.Box3 | null) {
    this.mountainSnow?.dispose();
    this.mountainSnow = undefined;
    this.mountainSnowArea = bounds?.clone();
    this.syncMountainSnow();
  }

  private syncMountainSnow() {
    if (!this.snow || !this.mountainSnowArea) return;
    if (!this.mountainSnow) {
      const area = this.mountainSnowArea.clone();
      area.max.y += 5;
      this.mountainSnow = new ParticleField({ kind: "snow", max: 480,
        texture: this.snow.map ?? this.snow.fallback, area });
      this.mountainSnow.object.name = "particles-mountain-snow";
      this.mountainSnow.object.material.size = 2.1;
      this.sky.add(this.mountainSnow.object);
    }
    this.mountainSnow.object.material.map = this.snow.map ?? this.snow.fallback;
  }

  update(dt: number) {
    this.elapsed += dt;
    this.weatherAge += dt;
    if (this.dayClock !== null) this.lapseAge += dt;
    this.pulseClock += dt;
    const blend = THREE.MathUtils.smoothstep(this.weatherAge, 0, this.transitionDuration);
    this.updateLook(blend, dt);
    const raining = this.kind === "rain" || this.kind === "lightning";
    this.surfaceWetness.value = updateWetness(this.wetness, dt, raining ? this.rainMix : 0);
    this.cover.update(dt, this.kind === "snowflake" && this.snowMix > 0 ? this.snowMix : 0);
    snowUniform.value = this.cover.visible;
    this.puddles.update(dt, this.wetness, raining ? this.rainMix : 0);
    windClock.value = this.elapsed;
    windLevel.value = this.windMix;
    if (this.rain) {
      this.rain.field.setRate(1180 * this.rainMix);
      this.rain.field.setWind(this.windMix);
      this.rain.field.object.material.opacity = this.rainMix * 0.84;
      this.rain.field.update(dt);
    }
    if (this.snow) {
      this.snow.field.setRate(183 * this.snowMix);
      this.snow.field.object.material.opacity = this.snowMix;
      this.snow.field.update(dt);
    }
    if (this.mountainSnow) {
      this.mountainSnow.setRate(95 * this.snowMix);
      this.mountainSnow.object.material.opacity = this.snowMix;
      this.mountainSnow.update(dt);
    }
    this.updateSeasonalField(dt);
  }

  state() {
    const rainbow = this.card.get("rainbow");
    return {
      kind: this.kind,
      rainParticles: this.rain?.field.count ?? 0,
      snowParticles: this.snow?.field.count ?? 0,
      mountainSnowParticles: this.mountainSnow?.count ?? 0,
      snowCoverage: this.snowCoverage,
      seasonalSnowCoverage: this.seasonalSnowCoverage,
      wetness: this.wetness,
      rainfall: this.rainMix,
      snowfall: this.snowMix,
      timeOfDay: this.timeOfDay,
      lit: litUniform.value,
      wind: this.windMix,
      seasonalParticles: this.seasonal?.count ?? 0,
      transition: clamp01(this.weatherAge / this.transitionDuration),
      finaleSun: this.finaleSun !== null,
      finaleSunPlacement: this.finaleSun ? { ...this.finaleSun } : null,
      dayClock: this.dayClock,
      sunAt: { x: this.sunAt.x, y: this.sunAt.y, z: this.sunAt.z },
      sunPulse: this.sunPulse,
      moonVisible: this.moonShown,
      cloudPace: this.background?.cloudSpeed ?? 1,
      cloudDrift: this.background?.cloudDrift ?? 0,
      clearing: this.clearing && this.weatherAge < this.transitionDuration,
      flash: this.flash,
      rainbowVisible: (rainbow?.material.opacity ?? 0) > 0.04,
    };
  }

  dispose() {
    for (const body of [this.lapseBodies?.sun, this.lapseBodies?.moon, this.sunRays?.sprite]) body?.material.dispose();
    for (const map of [...this.lapseBodies?.maps ?? [], this.sunRays?.map]) map?.dispose();
    this.mountainSnow?.dispose();
    for (const [id, card] of this.card) this.disposeCard(id, card);
    for (const effect of [this.rain, this.snow]) {
      effect?.field.dispose();
      effect?.map?.dispose();
    }
    this.puddles.dispose();
    this.ambient.dispose();
    this.seasonal?.dispose();
    this.sky.removeFromParent();
    this.sky.clear();
    snowUniform.value = 0;
    windClock.value = 0;
    windLevel.value = 0;
    litUniform.value = 0;
  }

  private updateLook(blend: number, dt = 0) {
    const raining = this.kind === "rain" || this.kind === "lightning";
    this.rainMix = THREE.MathUtils.lerp(this.startRain, raining ? 1 : 0, blend);
    this.snowMix = THREE.MathUtils.lerp(this.startSnow, this.kind === "snowflake" ? 1 : 0, blend);
    this.windMix = THREE.MathUtils.lerp(this.startWind, this.kind === "wind" ? 1 : 0, blend);
    const dark = this.kind === "lightning" ? 1 : raining ? 0.8 : this.kind === "snowflake" ? 0.43 : this.kind === "cloud" ? 0.25 : 0;
    this.darkness = THREE.MathUtils.lerp(this.startDarkness, dark, blend);
    const flashAge = (this.weatherAge - 2.2) % 9;
    this.flash = this.kind === "lightning" && flashAge >= 0 && flashAge < 0.55
      ? Math.sin(flashAge / 0.55 * Math.PI) * blend : 0;
    this.cloudTint.copy(WHITE).lerp(STORM_CLOUD, clamp01((this.darkness - 0.25) / 0.75));
    const customCloud = this.card.has("cloud") && (this.kind === "cloud" || raining || this.kind === "snowflake");
    const defaultAlpha = customCloud ? 0.34 : this.kind === "sun" || this.kind === "rainbow" ? 0.48 : 0.98;
    this.cloudAlpha.current = THREE.MathUtils.lerp(this.cloudAlpha.previous, defaultAlpha, blend);
    const lapse = this.dayClock !== null;
    this.background?.update({ season: this.season, darkness: this.darkness, rain: this.rainMix, snow: this.snowMix,
      wind: this.windMix, dt, flash: this.flash, cloudOpacity: this.cloudAlpha.current,
      timeOfDay: lapse ? this.blended.at(this.dayClock!) : this.timeOfDay,
      sun: this.sunlight, hemisphere: this.hemi, fog: this.fog });

    for (const [id, card] of this.card) {
      // In the lapse the sun card stays on; its arc decides when it is above the horizon.
      const target = id === "cloud" ? Number(customCloud)
        : id === this.kind && (id !== "sun" || lapse || this.timeOfDay !== "night") ? 1 : 0;
      const alpha = THREE.MathUtils.lerp(this.startAlpha.get(id) ?? 0, target, blend);
      card.material.opacity = id === "lightning" ? alpha * this.flash : alpha;
      if (id === "cloud") card.material.color.copy(this.cloudTint);
      this.moveClouds(card.clouds, card.material.opacity, id === "cloud" || id === "wind");
      if (id === "cloud" && this.clearing) {
        for (let i = 0; i < card.clouds.length; i++) {
          const cloud = card.clouds[i];
          cloud.sprite.position.x += (cloud.x < 0 ? -1 : 1) * 16 * blend;
        }
      }
    }
    this.updateSun(dt);
  }

  /**
   * The living sun (2026-12-13 fs8; smooth since 2026-12-15 §14): the child's sun expands and contracts on one slow
   * sine with a gentle squash-and-stretch, and its brightness, halo, rays and the sunlight follow the same wave. No
   * flashing, no post-processing; the drawing keeps its shape (±6 % size, ±3.5 % stretch).
   */
  private pulse() {
    // 2026-12-15 §14: one smooth sinusoidal breath (about 3.2 s) instead of quick swells. `swell` (0..1) is the
    // same wave, so size, halo, rays and warmth rise and fall together; `stretch` is a quarter-period behind, so the
    // drawing widens a little as it shrinks in height and back (a living, squashy sun) without ever flickering.
    const phase = this.pulseClock * (Math.PI * 2 / 3.2);
    const breath = Math.sin(phase);
    const swell = 0.5 + 0.5 * breath;
    const stretch = Math.sin(phase - Math.PI / 2);
    return { swell, breath, stretch };
  }

  private updateSun(dt = 0) {
    const card = this.card.get("sun");
    const clock = this.dayClock;
    const bodies = this.lapseBodies;
    // Where the sun belongs, and how far above the horizon (fades at rise and set; the hills hide the rest).
    let above = 1;
    const target = this.finaleSun ?? SUN_HOME;
    if (clock !== null) {
      const s = arcProgress(clock, DAY_CLOCK.sunrise, DAY_CLOCK.sunset);
      const arc = skyArc(s ?? 1);
      above = s === null ? 0 : clamp01(s / 0.05) * clamp01((1 - s) / 0.05);
      // Glide from wherever the sun was onto the arc over the first second, then follow it exactly.
      const k = THREE.MathUtils.smoothstep(this.lapseAge, 0, 1.2);
      this.sunAt.set(arc.x, arc.y, arc.z).sub(this.lapseFrom).multiplyScalar(k).add(this.lapseFrom);
    } else if (this.sunPlaced && this.sunSeen && dt > 0) {
      // A visible sun glides to a new place (after the lapse, or when the finale takes it); a hidden one snaps.
      this.sunAt.lerp(this.lapseFrom.set(target.x, target.y, target.z), 1 - Math.exp(-2.2 * dt));
    } else this.sunAt.set(target.x, target.y, target.z);
    this.sunPlaced = true;
    const { swell, breath, stretch } = this.pulse();
    this.sunPulse = swell;
    let shown = false;
    if (card?.sun) {
      const sprite = card.clouds[0].sprite;
      const width = this.finaleSun?.width ?? card.sun.width;
      const height = width * card.sun.height / card.sun.width;
      // Expand and contract by ±6 %, with a ±3.5 % squash-and-stretch on top: the drawing keeps its shape.
      const scale = 1 + breath * 0.06;
      sprite.visible = (card.material.opacity *= above) > 0.005;
      sprite.position.copy(this.sunAt);
      sprite.scale.set(width * scale * (1 + stretch * 0.035), height * scale * (1 - stretch * 0.035), 1);
      // Brighter as it swells (the card material is the sun's own), dimmer as it contracts.
      sprite.material.color.setScalar(0.94 + swell * 0.06);
      const halo = card.sun.halo;
      halo.position.copy(this.sunAt);
      const glow = 1.6 + swell * 0.32;
      halo.scale.set(width * glow, height * glow, 1);
      halo.material.opacity = card.material.opacity * (0.18 + swell * 0.2);
      halo.visible = sprite.visible;
      if (!this.sunRays) {
        const map = raysTexture();
        const rays = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false }));
        rays.name = "seasons-weather-sun-rays";
        rays.renderOrder = -6;
        this.sky.add(rays);
        this.sunRays = { sprite: rays, map };
      }
      const rays = this.sunRays.sprite;
      rays.visible = sprite.visible;
      rays.position.copy(this.sunAt);
      const reach = Math.max(width, height) * (2.05 + swell * 0.3);
      rays.scale.set(reach, reach, 1);
      rays.material.rotation = this.elapsed * 0.05;
      rays.material.opacity = card.material.opacity * (0.12 + swell * 0.2);
      shown = sprite.visible;
    } else if (this.sunRays) this.sunRays.sprite.visible = false;
    if (bodies) {
      // The plain sun only stands in during the lapse when the child never drew one.
      bodies.sun.visible = clock !== null && !card?.sun && above > 0.005;
      if (bodies.sun.visible) {
        bodies.sun.position.copy(this.sunAt);
        bodies.sun.scale.set(16, 16, 1);
        bodies.sun.material.opacity = above;
        shown = true;
      }
      const m = clock === null ? null : arcProgress(clock, DAY_CLOCK.moonrise, DAY_CLOCK.moonset);
      this.moonShown = m !== null;
      bodies.moon.visible = this.moonShown;
      if (m !== null) {
        const at = skyArc(m, -104);
        bodies.moon.position.set(at.x, at.y, at.z);
        bodies.moon.scale.set(13, 13, 1);
        bodies.moon.material.opacity = clamp01(m / 0.06) * clamp01((1 - m) / 0.06);
      }
    }
    this.sunSeen = shown;
    // A little warmth reaches the town with each pulse (frame updates only, so it never compounds).
    if (shown && dt > 0) this.sunlight.intensity *= 1 + 0.06 * swell * above;
  }

  private moveClouds(clouds: Cloud[], opacity: number, drift = true) {
    for (const [index, { sprite, x }] of clouds.entries()) {
      sprite.visible = opacity > 0.005;
      if (drift) sprite.position.x = x + (3 + this.windMix * 3) * Math.sin(this.elapsed * 0.075 + index * 1.9);
    }
  }

  private makeCard(id: SkyDrawing, art: Art) {
    const { canvas, aspect } = renderArt(art, 384, { autoFill: id === "cloud" || id === "sun", category: id });
    if (id === "cloud") {
      // Keep the shape and pen lines while giving every cloud a pale base for the weather tint.
      const context = canvas.getContext("2d")!;
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < pixels.data.length; i += 4) {
        const shade = 173 + (pixels.data[i] * 0.21 + pixels.data[i + 1] * 0.72 + pixels.data[i + 2] * 0.07) * 0.32;
        pixels.data[i] = shade;
        pixels.data[i + 1] = shade;
        pixels.data[i + 2] = Math.min(255, shade + 7);
      }
      context.putImageData(pixels, 0, 0);
    }
    const map = canvasTexture(canvas);
    const material = new THREE.SpriteMaterial({ map, opacity: 0, transparent: true, depthWrite: false, fog: false });
    const placements = id === "cloud" ? CLOUDS : id === "wind" ? [[0, 19, -72, Math.min(42, aspect * 15)]] : id === "rainbow" ? [[0, 27, -106, Math.min(78, aspect * 23)]] :
      id === "sun" ? [[-37, 27, -100, Math.min(19, aspect * 19)]] : [[28, 23, -91, Math.min(32, aspect * 28)]];
    const clouds = placements.map(([x, y, z, width]) => {
      const sprite = new THREE.Sprite(material);
      sprite.name = `seasons-weather-${id}`;
      sprite.position.set(x, y, z);
      sprite.scale.set(width, width / aspect, 1);
      sprite.renderOrder = -4;
      sprite.visible = false;
      this.sky.add(sprite);
      return { sprite, x };
    });
    const card: SkyCard = { art, map, material, clouds };
    if (id === "sun") {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 64;
      const context = canvas.getContext("2d")!;
      const glow = context.createRadialGradient(32, 32, 3, 32, 32, 32);
      glow.addColorStop(0, "rgba(255,217,113,0.8)");
      glow.addColorStop(0.4, "rgba(255,213,111,0.45)");
      glow.addColorStop(1, "rgba(255,224,151,0)");
      context.fillStyle = glow;
      context.fillRect(0, 0, 64, 64);
      const haloMap = canvasTexture(canvas);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloMap, transparent: true,
        opacity: 0, depthWrite: false, fog: false }));
      halo.name = "seasons-weather-sun-halo";
      halo.renderOrder = -5;
      halo.visible = false;
      this.sky.add(halo);
      card.sun = { width: clouds[0].sprite.scale.x, height: clouds[0].sprite.scale.y, halo, map: haloMap };
    }
    this.card.set(id, card);
    if (id === "sun") this.updateSun();
  }

  private disposeCard(id: SkyDrawing, card: SkyCard) {
    if (card.sun) {
      card.sun.halo.removeFromParent();
      card.sun.halo.material.dispose();
      card.sun.map.dispose();
    }
    for (const { sprite } of card.clouds) sprite.removeFromParent();
    card.material.dispose();
    card.map.dispose();
    this.card.delete(id);
  }

  private setPrecipitation(kind: "rain" | "snow", art?: Art) {
    let effect = kind === "rain" ? this.rain : this.snow;
    if (!effect) {
      const field = new ParticleField({
        kind, max: kind === "rain" ? 1440 : 800,
        area: { min: new THREE.Vector3(-25, 0.05, -28), max: new THREE.Vector3(25, kind === "rain" ? 12 : 7, 14) },
      });
      field.object.material.size = kind === "rain" ? 0.86 : 1.6;
      effect = { field, fallback: field.object.material.map! };
      this.sky.add(field.object);
      if (kind === "rain") this.rain = effect;
      else this.snow = effect;
    }
    if (effect.source === art) {
      if (kind === "snow") this.syncMountainSnow();
      return;
    }
    effect.source = art;
    effect.map?.dispose();
    const particleArt = art && kind === "rain" ? rainDropArt(art) : art;
    effect.map = particleArt ? artParticleTexture(particleArt) : undefined;
    effect.field.object.material.map = effect.map ?? effect.fallback;
    if (kind === "snow") this.syncMountainSnow();
  }

  private syncSeasonalField() {
    const kind = this.trees.length && (this.season === "spring" ? "petals" : this.season === "autumn" ? "leaves" : null);
    if (kind && this.seasonal?.object.name === `particles-${kind}`) return;
    this.seasonal?.dispose();
    this.seasonal = undefined;
    this.seasonalCarry = 0;
    if (!kind) return;
    this.seasonal = new ParticleField({ kind, max: 200, area: { min: new THREE.Vector3(), max: new THREE.Vector3() } });
    this.seasonal.object.material.size = 1.55;
    this.sky.add(this.seasonal.object);
  }

  private updateSeasonalField(dt: number) {
    if (!this.seasonal || !this.trees.length) return;
    this.seasonalCarry += dt * Math.min(35, this.trees.length * 9) * (1 + this.windMix * 0.7);
    for (; this.seasonalCarry >= 1; this.seasonalCarry--) {
      const tree = this.trees[this.nextTree++ % this.trees.length];
      this.emitter.set(tree.x + (Math.random() - 0.5) * 1.7, tree.y + Math.random() * 0.9, tree.z + (Math.random() - 0.5) * 1.4);
      this.seasonal.burst(this.emitter, 1);
    }
    this.seasonal.setWind(this.windMix);
    this.seasonal.update(dt);
  }
}
