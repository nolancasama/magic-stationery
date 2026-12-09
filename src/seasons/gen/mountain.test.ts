import { Mesh, Line } from "three";
import { describe, expect, it } from "vitest";
import { buildRidge } from "./mountain.ts";
import { ridgeArt } from "./ridgeFixture.ts";

const dimensions = { width: 10, height: 4, depth: 3, seed: 81 };

describe("drawn mountain ridges", () => {
  it("keeps the highest drawn peak in place and colours it white under winter snow", () => {
    const ridge = buildRidge(ridgeArt, dimensions);
    try {
      const mesh = ridge.group.children.find((child) => child instanceof Mesh);
      if (!mesh) throw new Error("The ridge should contain terrain.");
      const geometry = mesh.geometry;
      const position = geometry.getAttribute("position");
      const colours = geometry.getAttribute("color");
      let peak = 0;
      for (let i = 1; i < position.count; i++) {
        if (position.getY(i) > position.getY(peak)) peak = i;
      }
      const left = 10 - ridgeArt.lw / 2, right = 211 + ridgeArt.lw / 2;
      expect(position.getX(peak)).toBeCloseTo(((148 - left) / (right - left) - 0.5) * dimensions.width, 2);
      expect(position.getY(peak)).toBeCloseTo(dimensions.height);
      const peakColour = () => [colours.getX(peak), colours.getY(peak), colours.getZ(peak)];
      const spring = peakColour();
      ridge.setSeason("winter", 1);
      expect(geometry.getAttribute("color")).toBe(colours);
      expect(peakColour()).toEqual([1, 1, 1]);
      expect(peakColour()).not.toEqual(spring);
      expect([colours.getX(0), colours.getY(0), colours.getZ(0)]).not.toEqual([1, 1, 1]);
      expect(ridge.group.children.filter((child) => child.visible)).toEqual([mesh]);
    } finally {
      ridge.dispose();
    }
  });

  it("keeps an empty mountain as a togglable outline", () => {
    const ridge = buildRidge(null, dimensions);
    try {
      const [outline] = ridge.group.children;
      expect(ridge.group.children).toHaveLength(1);
      expect(outline).toBeInstanceOf(Line);
      expect(outline.visible).toBe(true);
      ridge.setOutline(false);
      expect(outline.visible).toBe(false);
      ridge.setOutline(true);
      expect(outline.visible).toBe(true);
    } finally {
      ridge.dispose();
    }
  });
});
