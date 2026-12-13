import * as THREE from "three";
import type { SceneAssets } from "../scenery.ts";
import { SEASON_PALETTE, type Season } from "./season.ts";
import { applyTimeOfDayLighting, eveningBlend, presetFor, type TimeOfDay, type TimeOfDayLook } from "./timeOfDay.ts";

type CloudPosition = readonly [x: number, y: number, z: number, width: number];

const SKY_TOP = new THREE.Color("#67aeca");
const OVERCAST_HORIZON = new THREE.Color("#aeb8c3");
const OVERCAST_TOP = new THREE.Color("#788897");
const SNOW_HORIZON = new THREE.Color("#e0e7ef");
const SNOW_TOP = new THREE.Color("#bccbdc");
const CLOUD_GREY = new THREE.Color("#85929f");
const FLASH = new THREE.Color("#ffffff");
const FAR_CLOUDS: readonly CloudPosition[] = [
  [-70, 23, -121, 46], [-15, 27, -125, 34], [32, 31, -124, 44], [68, 24, -116, 36], [-132, 26, -122, 40], [124, 29, -126, 38],
];
const HIGH_CLOUDS: readonly CloudPosition[] = [
  [-39, 34, -76, 34], [36, 36, -83, 40], [-112, 33, -80, 36], [104, 35, -78, 34],
];
/**
 * Clouds drift east to west across a band wider than any view and wrap at its ends, fading out and in there so
 * nothing pops (2026-12-13 fs8). World units per second at cloud pace 1; the time-lapse raises the pace.
 */
const CLOUD_BAND = 170;
const CLOUD_FADE = 48;
const CLOUD_DRIFT = 1.1;

interface SkyLook {
  season: Season;
  /** A preset, or the time-lapse's blended look with its night share. */
  timeOfDay: TimeOfDay | (TimeOfDayLook & { night: number });
  darkness: number;
  rain: number;
  snow: number;
  cloudOpacity: number;
  flash: number;
  dt: number;
  wind: number;
  sun: THREE.DirectionalLight;
  hemisphere: THREE.HemisphereLight;
  fog: THREE.Fog;
}

function cloudTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const g = canvas.getContext("2d")!;
  const contour = new Path2D();
  contour.moveTo(8, 91);
  contour.bezierCurveTo(6, 74, 27, 67, 49, 70);
  contour.bezierCurveTo(53, 48, 78, 36, 98, 48);
  contour.bezierCurveTo(109, 21, 150, 16, 175, 54);
  contour.bezierCurveTo(196, 45, 213, 56, 223, 72);
  contour.bezierCurveTo(252, 72, 261, 91, 237, 99);
  contour.bezierCurveTo(196, 111, 58, 112, 8, 91);
  const colour = g.createLinearGradient(0, 30, 0, 107);
  colour.addColorStop(0, "#fffdf6");
  colour.addColorStop(0.55, "#f9fcff");
  colour.addColorStop(1, "#c7d8e9");
  g.fillStyle = colour;
  g.fill(contour);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class TownSky {
  private readonly dome = {
    horizon: { value: new THREE.Color("#d2ebf2") },
    zenith: { value: new THREE.Color("#79bddd") },
    haze: { value: new THREE.Color("#e7efed") },
  };
  private readonly clouds = {
    tint: { value: new THREE.Color("#ffffff") },
    haze: this.dome.haze,
    opacity: { value: 0.8 },
    drift: { value: 0 },
  };
  private readonly tint = new THREE.Color();
  private cloudPace = 1;
  private cloudPaceTarget = 1;

  /** The cinematic cloud speed multiplier; eases there (1 is ordinary drift). */
  setCloudPace(pace: number) { this.cloudPaceTarget = pace; }
  get cloudSpeed() { return this.cloudPace; }
  /** World units the clouds have drifted (evidence and tests). */
  get cloudDrift() { return this.clouds.drift.value; }

  constructor(root: THREE.Group, assets: SceneAssets, middleClouds: readonly CloudPosition[]) {
    const dome = new THREE.Mesh(
      assets.own(new THREE.SphereGeometry(1, 32, 16)),
      assets.own(new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthTest: false,
        depthWrite: false,
        uniforms: this.dome,
        vertexShader: `
          varying vec3 skyDirection;
          void main() {
            skyDirection = position;
            gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
            gl_Position.z = gl_Position.w;
          }`,
        fragmentShader: `
          varying vec3 skyDirection;
          uniform vec3 horizon;
          uniform vec3 zenith;
          uniform vec3 haze;
          void main() {
            float height = normalize(skyDirection).y;
            vec3 sky = mix(horizon, zenith, smoothstep(0.005, 0.38, height));
            float horizonHaze = 1.0 - smoothstep(0.0, 0.145, abs(height + 0.018));
            gl_FragColor = vec4(mix(sky, haze, horizonHaze * 0.86), 1.0);
            #include <colorspace_fragment>
          }`
      }))
    );
    dome.name = "seasons-sky-dome";
    dome.frustumCulled = false;
    dome.renderOrder = -10;
    root.add(dome);

    // Draw the far layer first. Its flatter shapes sit behind the larger, nearer clouds.
    const layers = [FAR_CLOUDS, middleClouds, HIGH_CLOUDS];
    const geometry = assets.own(new THREE.PlaneGeometry(1, 1));
    const style = new THREE.InstancedBufferAttribute(new Float32Array(layers.flat().length * 4), 4);
    geometry.setAttribute("cloudStyle", style);
    const material = assets.own(new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { ...this.clouds, cloudMap: { value: assets.own(cloudTexture()) } },
      vertexShader: `
        attribute vec4 cloudStyle;
        uniform float drift;
        varying vec2 cloudUv;
        varying vec2 layerLook;
        varying float edgeFade;
        void main() {
          vec4 center = instanceMatrix[3];
          // Steady drift with a per-cloud speed, wrapped across the band; fade near the wrap so nothing pops.
          center.x = mod(center.x + drift * cloudStyle.x + ${CLOUD_BAND.toFixed(1)}, ${(CLOUD_BAND * 2).toFixed(1)}) - ${CLOUD_BAND.toFixed(1)};
          edgeFade = 1.0 - smoothstep(${(CLOUD_BAND - CLOUD_FADE).toFixed(1)}, ${CLOUD_BAND.toFixed(1)}, abs(center.x));
          vec4 viewCenter = modelViewMatrix * center;
          vec2 dimensions = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
          viewCenter.xy += position.xy * dimensions;
          gl_Position = projectionMatrix * viewCenter;
          cloudUv = uv;
          layerLook = cloudStyle.zw;
        }`,
      fragmentShader: `
        uniform sampler2D cloudMap;
        uniform vec3 tint;
        uniform vec3 haze;
        uniform float opacity;
        varying vec2 cloudUv;
        varying vec2 layerLook;
        varying float edgeFade;
        void main() {
          vec4 cloud = texture2D(cloudMap, cloudUv);
          float density = mix(layerLook.y * 0.16, layerLook.y, opacity) * edgeFade;
          gl_FragColor = vec4(mix(cloud.rgb * tint, haze, layerLook.x), cloud.a * density);
          #include <colorspace_fragment>
        }`
    }));
    const clouds = assets.own(new THREE.InstancedMesh(geometry, material, style.count));
    clouds.name = "seasons-cloud-layers";
    clouds.renderOrder = -7;
    clouds.frustumCulled = false;
    const placement = new THREE.Object3D();
    let i = 0;
    layers.forEach((layer, depth) => {
      for (const [x, y, z, width] of layer) {
        placement.position.set(x, y, z);
        placement.scale.set(width, width * [0.31, 0.47, 0.38][depth], 1);
        placement.updateMatrix();
        clouds.setMatrixAt(i, placement.matrix);
        // x: drift speed (far layer slowest, for parallax; each cloud a little different).
        const speed = [0.62, 1, 1.32][depth] * (0.82 + 0.36 * ((i * 0.618) % 1));
        style.setXYZW(i, speed, 0, [0.53, 0.16, 0.25][depth], [0.5, 0.94, 0.62][depth]);
        i++;
      }
    });
    root.add(clouds);
  }

  update({ season, timeOfDay, darkness, rain, snow, cloudOpacity, flash, dt, wind, sun, hemisphere, fog }: SkyLook) {
    const palette = SEASON_PALETTE[season];
    // A named time goes through the summer evening blend (presetFor); a time-lapse look is used as it is.
    const preset = typeof timeOfDay === "string" ? presetFor(timeOfDay) : timeOfDay;
    const storm = Math.max(rain, darkness - snow * 0.43);
    const evening = Math.max(0, Math.min(1, (eveningBlend.value - 0.5) / 0.5));
    const night = typeof timeOfDay === "string" ? Math.max(Number(timeOfDay === "night"), evening) : timeOfDay.night;
    const weatherTint = 1 - 0.77 * night;
    const horizon = this.dome.horizon.value.set(palette.sky);
    const zenith = this.dome.zenith.value.copy(horizon).lerp(SKY_TOP, 0.72);
    horizon.lerp(this.tint.set(preset.horizon), preset.skyTint)
      .lerp(OVERCAST_HORIZON, storm * weatherTint).lerp(SNOW_HORIZON, snow * weatherTint * 0.75)
      .lerp(FLASH, flash * 0.27);
    zenith.lerp(this.tint.set(preset.zenith), preset.skyTint)
      .lerp(OVERCAST_TOP, storm * weatherTint).lerp(SNOW_TOP, snow * weatherTint * 0.85)
      .lerp(FLASH, flash * 0.27);
    fog.color.set(palette.fog).lerp(this.tint.set(preset.fog), preset.skyTint)
      .lerp(OVERCAST_HORIZON, storm * weatherTint * 0.84).lerp(SNOW_HORIZON, snow * weatherTint * 0.65);
    this.dome.haze.value.copy(horizon).lerp(fog.color, 0.68);
    this.clouds.tint.value.set(preset.cloud).lerp(CLOUD_GREY, storm * weatherTint * 0.83)
      .lerp(SNOW_HORIZON, snow * weatherTint * 0.5);
    this.clouds.opacity.value = cloudOpacity;
    this.cloudPace += (this.cloudPaceTarget - this.cloudPace) * (1 - Math.exp(-1.4 * dt));
    // Wrapped in the shader. Never wrapped here: per-cloud speeds differ, so a reset would jump them (float32 stays
    // well under a hundredth of a unit for hours of play).
    this.clouds.drift.value += dt * (CLOUD_DRIFT + wind * 1.6) * this.cloudPace;
    applyTimeOfDayLighting(timeOfDay, sun, hemisphere, fog, darkness, rain, flash);
  }
}

const skies = new WeakMap<THREE.Group, TownSky>();

export function addSky(root: THREE.Group, assets: SceneAssets, clouds: readonly CloudPosition[]) {
  skies.set(root, new TownSky(root, assets, clouds));
}

export function getSky(root: THREE.Group) {
  return skies.get(root);
}
