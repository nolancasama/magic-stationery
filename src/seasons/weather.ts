import * as THREE from "three";
import { artFromDrawing, renderArt, type Art, type ArtStroke } from "../draw/art.ts";
import { canvasTexture } from "../draw/artTexture.ts";
import type { Point } from "../recognition/strokes.ts";
import { artParticleTexture, ParticleField } from "./gen/particles.ts";
import { SEASON_PALETTE, type Season } from "./gen/season.ts";
import { snowUniform } from "./gen/snowCover.ts";
import type { Weather } from "./save.ts";

const WEATHER_TRANSITION = 2.6;
const SNOW_ACCUMULATION = 42;
const SPLASH_COUNT = 56;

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
}

const CLOUDS = [
  [-52, 20, -91, 36], [-20, 22, -99, 25], [19, 27, -108, 39], [46, 19, -81, 28]
] as const;

const clamp01 = (n: number) => THREE.MathUtils.clamp(n, 0, 1);
const WHITE = new THREE.Color("#ffffff");
const STORM_CLOUD = new THREE.Color("#718298");
const OVERCAST_HORIZON = new THREE.Color("#afbcc7");
const OVERCAST_ZENITH = new THREE.Color("#708399");
const CLEAR_ZENITH = new THREE.Color("#67aeca");

interface Precipitation {
  field: ParticleField;
  fallback: THREE.Texture;
  source?: Art;
  map?: THREE.Texture;
}

interface Splash {
  x: number;
  z: number;
  age: number;
  duration: number;
}

/** Owns the changeable sky and particles in the Four Seasons scene. */
export class TownWeather {
  private season: Season = "spring";
  private kind: Weather = "sun";
  private elapsed = 0;
  private weatherAge = WEATHER_TRANSITION;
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
  private readonly defaultClouds: Cloud[];
  private readonly defaultCloudMaterial?: THREE.SpriteMaterial;
  private readonly dome: THREE.ShaderMaterial;
  private readonly hemi: THREE.HemisphereLight;
  private readonly sunlight: THREE.DirectionalLight;
  private readonly fog: THREE.Fog;
  private readonly clearHorizon = new THREE.Color();
  private readonly clearTop = new THREE.Color();
  private readonly clearFog = new THREE.Color();
  private readonly cloudTint = new THREE.Color();
  private readonly cloudAlpha = { previous: 0.88, current: 0.88 };
  private rain?: Precipitation;
  private snow?: Precipitation;
  private mountainSnow?: ParticleField;
  private mountainSnowArea?: THREE.Box3;
  private splashes?: THREE.InstancedMesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly splashLife: Splash[] = Array.from({ length: SPLASH_COUNT }, () => ({ x: 0, z: 0, age: 1, duration: 0.5 }));
  private readonly transform = new THREE.Object3D();
  private readonly emitter = new THREE.Vector3();
  private seasonal?: ParticleField;
  private trees: readonly TreePosition[] = [];
  private nextTree = 0;
  private seasonalCarry = 0;

  constructor(scene: THREE.Scene, root: THREE.Group) {
    this.dome = (root.getObjectByName("seasons-sky-dome") as THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>).material;
    this.hemi = scene.children.find((object): object is THREE.HemisphereLight => object instanceof THREE.HemisphereLight)!;
    this.sunlight = scene.children.find((object): object is THREE.DirectionalLight => object instanceof THREE.DirectionalLight)!;
    this.fog = scene.fog as THREE.Fog;
    this.defaultClouds = root.children.filter((object): object is THREE.Sprite => object instanceof THREE.Sprite)
      .map((sprite) => ({ sprite, x: sprite.position.x }));
    this.defaultCloudMaterial = this.defaultClouds[0]?.sprite.material;
    this.sky.name = "seasons-weather";
    root.add(this.sky);
    snowUniform.value = 0;
    this.setSeason("spring");
  }

  get wetness() { return this.rainMix; }
  get wind() { return this.windMix; }
  get snowfall() { return this.snowMix; }
  get currentKind() { return this.kind; }
  get snowCoverage() { return snowUniform.value; }

  setSeason(season: Season) {
    if (season !== this.season) snowUniform.value = 0;
    this.season = season;
    const palette = SEASON_PALETTE[season];
    this.clearHorizon.set(palette.sky);
    this.clearTop.copy(this.clearHorizon).lerp(CLEAR_ZENITH, 0.72);
    this.clearFog.set(palette.fog);
    this.syncSeasonalField();
  }

  setWeather(kind: Weather, drawings: WeatherDrawings, { immediate = false } = {}) {
    this.kind = kind;
    this.weatherAge = immediate ? WEATHER_TRANSITION : 0;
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

  setSeasonalTrees(positions: readonly TreePosition[]) {
    this.trees = positions;
    this.syncSeasonalField();
  }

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
    const blend = THREE.MathUtils.smoothstep(this.weatherAge, 0, WEATHER_TRANSITION);
    this.updateLook(blend);
    const snowChange = this.kind === "snowflake" ? dt * this.snowMix / SNOW_ACCUMULATION : -dt / 5;
    snowUniform.value = clamp01(snowUniform.value + snowChange);
    if (this.rain) {
      this.rain.field.setRate(1350 * this.rainMix);
      this.rain.field.object.material.opacity = this.rainMix;
      this.rain.field.update(dt);
      this.updateSplashes(dt);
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
      snowCoverage: snowUniform.value,
      wind: this.windMix,
      seasonalParticles: this.seasonal?.count ?? 0,
      transition: clamp01(this.weatherAge / WEATHER_TRANSITION),
      flash: this.flash,
      rainbowVisible: (rainbow?.material.opacity ?? 0) > 0.04,
    };
  }

  dispose() {
    this.mountainSnow?.dispose();
    for (const [id, card] of this.card) this.disposeCard(id, card);
    for (const effect of [this.rain, this.snow]) {
      effect?.field.dispose();
      effect?.map?.dispose();
    }
    this.splashes?.geometry.dispose();
    this.splashes?.material.dispose();
    this.splashes?.dispose();
    this.seasonal?.dispose();
    this.sky.removeFromParent();
    this.sky.clear();
    snowUniform.value = 0;
  }

  private updateLook(blend: number) {
    const raining = this.kind === "rain" || this.kind === "lightning";
    this.rainMix = THREE.MathUtils.lerp(this.startRain, raining ? 1 : 0, blend);
    this.snowMix = THREE.MathUtils.lerp(this.startSnow, this.kind === "snowflake" ? 1 : 0, blend);
    this.windMix = THREE.MathUtils.lerp(this.startWind, this.kind === "wind" ? 1 : 0, blend);
    const dark = this.kind === "lightning" ? 1 : raining ? 0.8 : this.kind === "snowflake" ? 0.43 : this.kind === "cloud" ? 0.25 : 0;
    this.darkness = THREE.MathUtils.lerp(this.startDarkness, dark, blend);
    const flashAge = (this.weatherAge - 2.2) % 9;
    this.flash = this.kind === "lightning" && flashAge >= 0 && flashAge < 0.55
      ? Math.sin(flashAge / 0.55 * Math.PI) * blend : 0;
    const { horizon, zenith } = this.dome.uniforms;
    (horizon.value as THREE.Color).copy(this.clearHorizon).lerp(OVERCAST_HORIZON, this.darkness).lerp(WHITE, this.flash * 0.27);
    (zenith.value as THREE.Color).copy(this.clearTop).lerp(OVERCAST_ZENITH, this.darkness).lerp(WHITE, this.flash * 0.27);
    this.fog.color.copy(this.clearFog).lerp(OVERCAST_HORIZON, this.darkness * 0.85);
    this.hemi.intensity = 2 - this.darkness * 0.58 + this.flash * 0.25;
    this.sunlight.intensity = 1.35 - this.darkness * 1.17 + this.flash * 0.65;
    this.cloudTint.copy(WHITE).lerp(STORM_CLOUD, clamp01((this.darkness - 0.25) / 0.75));
    const customCloud = this.card.has("cloud") && (this.kind === "cloud" || raining || this.kind === "snowflake");
    const defaultAlpha = customCloud ? 0 : this.kind === "sun" || this.kind === "rainbow" ? 0.8 : 0.98;
    this.cloudAlpha.current = THREE.MathUtils.lerp(this.cloudAlpha.previous, defaultAlpha, blend);
    if (this.defaultCloudMaterial) {
      this.defaultCloudMaterial.opacity = this.cloudAlpha.current;
      this.defaultCloudMaterial.color.copy(this.cloudTint);
      this.moveClouds(this.defaultClouds, this.cloudAlpha.current);
    }

    for (const [id, card] of this.card) {
      const target = id === "cloud" ? Number(customCloud) : id === this.kind ? 1 : 0;
      const alpha = THREE.MathUtils.lerp(this.startAlpha.get(id) ?? 0, target, blend);
      card.material.opacity = id === "lightning" ? alpha * this.flash : alpha;
      if (id === "cloud") card.material.color.copy(this.cloudTint);
      this.moveClouds(card.clouds, card.material.opacity, id === "cloud" || id === "wind");
    }
  }

  private moveClouds(clouds: Cloud[], opacity: number, drift = true) {
    for (const [index, { sprite, x }] of clouds.entries()) {
      sprite.visible = opacity > 0.005;
      if (drift) sprite.position.x = x + 4.3 * Math.sin(this.elapsed * 0.075 + index * 1.9);
    }
  }

  private makeCard(id: SkyDrawing, art: Art) {
    const { canvas, aspect } = renderArt(art, 384, { autoFill: id === "cloud" || id === "sun" });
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
    const placements = id === "cloud" ? CLOUDS : id === "wind" ? [[0, 15, -72, Math.min(42, aspect * 15)]] : id === "rainbow" ? [[0, 17, -106, Math.min(100, aspect * 29)]] :
      id === "sun" ? [[-37, 27, -100, Math.min(19, aspect * 19)]] : [[28, 15.5, -91, Math.min(32, aspect * 28)]];
    const clouds = placements.map(([x, y, z, width]) => {
      const sprite = new THREE.Sprite(material);
      sprite.name = `seasons-weather-${id}`;
      sprite.position.set(x, y, z);
      sprite.scale.set(width, width / aspect, 1);
      sprite.renderOrder = id === "rainbow" ? -6 : -5;
      sprite.visible = false;
      this.sky.add(sprite);
      return { sprite, x };
    });
    this.card.set(id, { art, map, material, clouds });
  }

  private disposeCard(id: SkyDrawing, card: SkyCard) {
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
        area: { min: new THREE.Vector3(-24, 0.05, -23), max: new THREE.Vector3(24, kind === "rain" ? 12 : 7, 19) },
      });
      field.object.material.size = kind === "rain" ? 1.28 : 1.6;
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

  private updateSplashes(dt: number) {
    if (!this.rain?.field.count || this.rainMix < 0.03) {
      if (this.splashes) this.splashes.visible = false;
      return;
    }
    if (!this.splashes) {
      const geometry = new THREE.RingGeometry(0.55, 0.75, 8).rotateX(-Math.PI / 2);
      const material = new THREE.MeshBasicMaterial({ color: "#d8edf4", transparent: true, opacity: 0, depthWrite: false });
      this.splashes = new THREE.InstancedMesh(geometry, material, SPLASH_COUNT);
      this.splashes.name = "seasons-rain-splashes";
      this.splashes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.splashes.frustumCulled = false;
      this.sky.add(this.splashes);
    }
    this.splashes.visible = true;
    this.splashes.material.opacity = this.rainMix * 0.32;
    for (const [index, splash] of this.splashLife.entries()) {
      splash.age += dt;
      if (splash.age >= splash.duration) {
        splash.age = 0;
        splash.duration = 0.17 + Math.random() * 0.45;
        splash.x = Math.random() * 39 - 19.5;
        splash.z = Math.random() * 24 - 16;
      }
      const life = splash.age / splash.duration;
      this.transform.position.set(splash.x, 0.062, splash.z);
      this.transform.scale.setScalar(0.016 + life * 0.14);
      this.transform.updateMatrix();
      this.splashes.setMatrixAt(index, this.transform.matrix);
    }
    this.splashes.instanceMatrix.needsUpdate = true;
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
