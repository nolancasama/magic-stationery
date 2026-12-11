import { Material, MeshBasicMaterial } from "three";
import type { Season } from "./season.ts";

export interface SnowUniform { value: number }
export const snowUniform: SnowUniform = { value: 0 };

const ACCUMULATION_SECONDS = 42;
const MELT_SECONDS = 45;
export const surfaceLevel = (value: number) => Math.max(0, Math.min(1, value));

/** Seasonal snow is saved. Snow carried into the next season melts in the scene only. */
export class SnowCover {
  private season: Season = "spring";
  private depth = 0;
  private carry = 0;

  get stored() { return this.depth; }
  get visible() { return Math.max(this.depth, this.carry); }

  setSeason(season: Season) {
    if (season === this.season) return;
    this.carry = this.visible;
    this.depth = 0;
    this.season = season;
  }

  restore(depth: number, clearCarry = false) {
    this.depth = surfaceLevel(depth);
    if (clearCarry) this.carry = 0;
  }

  update(dt: number, snowfall: number) {
    this.carry = surfaceLevel(this.carry - dt / MELT_SECONDS);
    if (snowfall > 0) this.depth = surfaceLevel(this.depth + dt * snowfall / ACCUMULATION_SECONDS);
    else if (this.season !== "winter") this.depth = surfaceLevel(this.depth - dt / MELT_SECONDS);
  }
}

export function updateWetness(wetness: number, dt: number, rain: number) {
  return surfaceLevel(wetness + dt * (rain > 0 ? rain / 8 : -1 / 32));
}

const coated = new WeakSet<Material>();

/** Apply once to a built-in mesh material. Update the uniform to change coverage. */
export function applySnowCover<M extends Material>(material: M, { uniform = snowUniform }: { uniform?: SnowUniform } = {}): M {
  if (coated.has(material)) return material;
  coated.add(material);

  const compile = material.onBeforeCompile;
  const cacheKey = material.customProgramCacheKey;
  const basic = material instanceof MeshBasicMaterial;
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    shader.uniforms.uSeasonSnow = uniform;
    // Basic computes its view-space normal only for skinning or environment maps.
    const basicNormal = basic ? `
      #if !defined(USE_ENVMAP) && !defined(USE_SKINNING)
        #include <beginnormal_vertex>
        #include <morphnormal_vertex>
        #include <defaultnormal_vertex>
      #endif
    ` : "";
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vSeasonSnowUp;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        ${basicNormal}
        vSeasonSnowUp = dot(normalize(transformedNormal), viewMatrix[1].xyz);
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uSeasonSnow;\nvarying float vSeasonSnowUp;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        float snowAmount = clamp(uSeasonSnow, 0.0, 1.0);
        float snowUp = vSeasonSnowUp;
        #ifdef DOUBLE_SIDED
          snowUp *= gl_FrontFacing ? 1.0 : -1.0;
        #endif
        float snowSlope = smoothstep(mix(0.82, 0.32, snowAmount), 1.0, snowUp);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), snowAmount * snowSlope);
      `);
  };
  material.customProgramCacheKey = function () {
    const original = cacheKey === Material.prototype.customProgramCacheKey ? compile.toString() : cacheKey.call(this);
    return `${original}|season-snow-cover`;
  };
  material.needsUpdate = true;
  return material;
}
