import { Texture, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ParticleField, type ParticleFieldOptions } from "./particles.ts";

const area = { min: new Vector3(-2, 0, -2), max: new Vector3(2, 1, 2) };

function makeField(kind: ParticleFieldOptions["kind"], options: Partial<ParticleFieldOptions> = {}) {
  return new ParticleField({ kind, area, max: 8, ...options });
}

afterEach(() => vi.restoreAllMocks());

describe("ParticleField", () => {
  it("caps both continuous emission and bursts at max", () => {
    const field = makeField("snow");
    field.setRate(4);
    field.update(0.125);
    expect(field.count).toBe(0);
    field.update(0.125);
    expect(field.count).toBe(1);
    field.burst(new Vector3(0, 2, 0), 1_000);
    expect(field.count).toBe(8);
    field.setRate(1_000);
    field.update(0.1);
    expect(field.object.geometry.drawRange).toEqual({ start: 0, count: 8 });
    field.setRate(0);
    field.update(12);
    expect(field.count).toBe(0);
    field.dispose();
  });

  it("moves and respawns particles in the original buffers", () => {
    const field = makeField("petals");
    const geometry = field.object.geometry;
    const attrs = ["position", "color", "particleStyle"].map((name) => geometry.getAttribute(name));
    const arrays = attrs.map((attr) => attr.array);
    const range = geometry.drawRange;
    const replaceAttribute = vi.spyOn(geometry, "setAttribute");

    field.setRate(80);
    field.update(0.1);
    expect(field.count).toBe(8);
    expect(attrs[0].getY(0)).toBe(1);
    field.update(0.1);
    expect(attrs[0].getY(0)).toBeLessThan(1);
    field.update(8);
    expect(attrs[0].getY(0)).toBe(1);

    expect(replaceAttribute).not.toHaveBeenCalled();
    expect(geometry.drawRange).toBe(range);
    for (const [index, name] of ["position", "color", "particleStyle"].entries()) {
      expect(geometry.getAttribute(name)).toBe(attrs[index]);
      expect(geometry.getAttribute(name).array).toBe(arrays[index]);
    }
    field.dispose();
  });

  it("pushes petals and leaves sideways in wind without replacing their buffers", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    for (const kind of ["petals", "leaves"] as const) {
      const calm = makeField(kind);
      const windy = makeField(kind);
      const position = windy.object.geometry.getAttribute("position");
      windy.setWind(1);
      calm.burst(new Vector3(0, 2, 0), 1);
      windy.burst(new Vector3(0, 2, 0), 1);
      calm.update(0.2);
      windy.update(0.2);
      expect(position.getX(0)).toBeGreaterThan(calm.object.geometry.getAttribute("position").getX(0) + 0.4);
      expect(windy.object.geometry.getAttribute("position")).toBe(position);
      calm.dispose();
      windy.dispose();
    }
  });

  it("reverses hail at the floor once before clearing it", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.25);
    const field = makeField("hail");
    const positions = field.object.geometry.getAttribute("position");
    field.setRate(1);
    field.update(1);
    field.setRate(0);
    expect(positions.getY(0)).toBe(1);
    field.update(0.15);
    expect(positions.getY(0)).toBe(0);
    field.update(0.05);
    expect(positions.getY(0)).toBeGreaterThan(0);
    field.update(0.3);
    expect(field.count).toBe(0);
    field.dispose();
  });

  it("moves sparks outward, fades them out, and leaves borrowed textures with the caller", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const texture = new Texture();
    const disposeTexture = vi.spyOn(texture, "dispose");
    const field = makeField("sparks", { texture });
    const positions = field.object.geometry.getAttribute("position");
    const styles = field.object.geometry.getAttribute("particleStyle");
    field.burst(new Vector3(0, 2, 0), 1, ["#ea6900"]);
    expect(positions.getX(0)).toBe(0);
    field.update(1.1);
    expect(Math.abs(positions.getX(0))).toBeGreaterThan(1);
    expect(positions.getY(0)).toBeLessThan(2);
    expect(styles.getZ(0)).toBeLessThan(0.6);
    field.update(0.4);
    expect(field.count).toBe(0);
    field.dispose();
    expect(disposeTexture).not.toHaveBeenCalled();
  });
});
