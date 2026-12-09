import { Material, MeshBasicMaterial, MeshLambertMaterial, ShaderLib, type WebGLRenderer } from "three";
import { expect, it, vi } from "vitest";
import { applySnowCover, snowUniform } from "./snowCover.ts";

it("shares coverage across materials while preserving their existing shader hooks", () => {
  const ground = new MeshLambertMaterial(), bench = new MeshBasicMaterial();
  const prior = vi.fn();
  ground.onBeforeCompile = prior;
  ground.customProgramCacheKey = () => "ground";
  applySnowCover(ground);
  applySnowCover(bench);
  applySnowCover(bench);

  const renderer = {} as WebGLRenderer;
  const lambert = { ...ShaderLib.lambert, uniforms: {} } as Parameters<Material["onBeforeCompile"]>[0];
  const basic = { ...ShaderLib.basic, uniforms: {} } as Parameters<Material["onBeforeCompile"]>[0];
  ground.onBeforeCompile(lambert, renderer);
  bench.onBeforeCompile(basic, renderer);
  expect(prior).toHaveBeenCalledOnce();
  expect(ground.customProgramCacheKey()).toContain("ground");
  expect(lambert.uniforms.uSeasonSnow).toBe(snowUniform);
  expect(basic.uniforms.uSeasonSnow).toBe(snowUniform);
  expect(basic.fragmentShader.match(/uniform float uSeasonSnow;/g)).toHaveLength(1);
  expect(basic.vertexShader).toContain("dot(normalize(transformedNormal), viewMatrix[1].xyz)");
});
