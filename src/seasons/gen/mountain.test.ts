import { Mesh, Line, InstancedMesh, PerspectiveCamera, Vector3, Float32BufferAttribute, BufferGeometry, Color } from "three";
import { describe, expect, it } from "vitest";
import { buildRidge, buildMountain, checkMountainGeometry, MOUNTAIN_SIZE_FLOOR } from "./mountain.ts";
import { ridgeArt, mountainFixtures } from "./ridgeFixture.ts";
import { MOUNTAIN_VIEW, WINTER_MOUNTAIN, WIDE_VIEW } from "../layout.ts";
import { seasonPalette } from "./season.ts";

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

function mainPeaks(profile: [number, number][]) {
  return profile.filter(([, y], i) => i > 0 && i < profile.length - 1 && y > 0.45 &&
    y >= profile[i - 1][1] && y > profile[i + 1][1]).map(([x]) => x);
}

describe("permanent winter mountain", () => {
  it("enforces both size floors by uniform scaling without changing the crest or depth ratio", () => {
    const small = buildMountain(mountainFixtures.twin, { width: 10, height: 4, depth: 3 });
    const large = buildMountain(mountainFixtures.twin, { width: 40, height: 16, depth: 12 });
    try {
      expect(small.validation.ok).toBe(true);
      expect(small.validation.width).toBeGreaterThanOrEqual(34);
      expect(small.validation.height).toBeGreaterThanOrEqual(16);
      expect(small.validation.width / small.validation.height).toBeCloseTo(10 / 4);
      expect(small.validation.depth / small.validation.width).toBeCloseTo(3 / 10);
      expect(small.profile).toEqual(large.profile);
      const smallMesh = small.group.children[0] as Mesh, largeMesh = large.group.children[0] as Mesh;
      expect(smallMesh.geometry.getAttribute("position").array).toEqual(largeMesh.geometry.getAttribute("position").array);
    } finally { small.dispose(); large.dispose(); }
  });

  for (const [name, art] of Object.entries(mountainFixtures)) {
    it(`makes ${name} ink into one finite, closed solid above the visibility floors`, () => {
      const mountain = buildMountain(art, { width: 20, height: 7, depth: 12 });
      try {
        expect(mountain.validation).toMatchObject({ ok: true });
        expect(mountain.validation.width).toBeGreaterThanOrEqual(MOUNTAIN_SIZE_FLOOR.width);
        expect(mountain.validation.height).toBeGreaterThanOrEqual(MOUNTAIN_SIZE_FLOOR.height);
        expect(mountain.validation.depth).toBeGreaterThan(mountain.validation.width * 0.25);
        expect(mountain.validation.triangles).toBeLessThan(20000);
        const landforms = mountain.group.children.filter((child) => child instanceof Mesh && !(child instanceof InstancedMesh));
        expect(landforms).toHaveLength(1);
        expect(mountain.group.children.filter((child) => child instanceof InstancedMesh)).toHaveLength(1);
        expect(mountain.group.children.some((child) => child instanceof Line)).toBe(false);
        const mesh = landforms[0] as Mesh;
        expect(Array.isArray(mesh.material)).toBe(false);
        expect((mesh.material as { transparent: boolean }).transparent).toBe(false);
        // Each directed edge has exactly one opposite: no open base/end caps,
        // mismatched winding or coincident but disconnected front/back walls.
        const index = mesh.geometry.getIndex()!;
        const edges = new Map<string, number>();
        let volume = 0;
        const p = mesh.geometry.getAttribute("position");
        for (let i = 0; i < index.count; i += 3) {
          const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
          for (let e = 0; e < 3; e++) {
            const key = `${ids[e]}:${ids[(e + 1) % 3]}`;
            edges.set(key, (edges.get(key) ?? 0) + 1);
          }
          const a = new Vector3().fromBufferAttribute(p, ids[0]);
          const b = new Vector3().fromBufferAttribute(p, ids[1]);
          const c = new Vector3().fromBufferAttribute(p, ids[2]);
          volume += a.dot(b.cross(c)) / 6;
        }
        for (const [key, count] of edges) {
          const [a, b] = key.split(":");
          expect(count).toBe(1);
          expect(edges.get(`${b}:${a}`)).toBe(1);
        }
        expect(volume).toBeGreaterThan(100);
      } finally { mountain.dispose(); }
    });
  }

  it("preserves one/two main peak counts and their horizontal positions", () => {
    for (const [name, expected] of [["single", [0.5]], ["twin", [0.25, 0.75]], ["flat", [0.5]], ["flatTwin", [0.25, 0.75]]] as const) {
      const mountain = buildMountain(mountainFixtures[name], WINTER_MOUNTAIN);
      try {
        const peaks = mainPeaks(mountain.profile);
        expect(peaks).toHaveLength(expected.length);
        expected.forEach((x, i) => expect(Math.abs(peaks[i] - x)).toBeLessThan(0.045));
        if (name === "twin") {
          const valley = mountain.profile.filter(([x]) => Math.abs(x - 0.5) < 0.025);
          expect(Math.min(...valley.map(([, y]) => y))).toBeLessThan(0.4);
        }
      } finally { mountain.dispose(); }
    }
  });

  it("uses the ink fallback for flat/degenerate/scribbled marks and rejects empty art", () => {
    for (const name of ["flat", "flatTwin", "dot", "scribble"] as const) {
      const mountain = buildMountain(mountainFixtures[name], WINTER_MOUNTAIN);
      try {
        expect(mountain.profileSource).toBe("ink-fallback");
        expect(mountain.validation.ok).toBe(true);
      } finally { mountain.dispose(); }
    }
    const empty = buildMountain({ w: 20, h: 20, lw: 4, strokes: [] }, WINTER_MOUNTAIN);
    try { expect(empty.validation.ok).toBe(false); expect(empty.validation.reason).toContain("clear peak"); }
    finally { empty.dispose(); }
  });

  it("occupies a clearly visible fraction of the skyline in the normal and cinematic camera", () => {
    for (const view of [WIDE_VIEW, MOUNTAIN_VIEW]) {
      const camera = new PerspectiveCamera(38, 1366 / 768, 0.1, 200);
      camera.position.copy(view.pos); camera.lookAt(view.look); camera.updateMatrixWorld();
      for (const name of ["single", "twin", "flat", "flatTwin"] as const) {
        const mountain = buildMountain(mountainFixtures[name], WINTER_MOUNTAIN);
        try {
          const points = mountain.profile.map(([x, y]) => new Vector3(
            WINTER_MOUNTAIN.x + (x - 0.5) * mountain.validation.width,
            y * mountain.validation.height, WINTER_MOUNTAIN.z
          ).project(camera));
          const base = new Vector3(WINTER_MOUNTAIN.x, 0, WINTER_MOUNTAIN.z + WINTER_MOUNTAIN.depth / 2).project(camera);
          const peak = points.reduce((a, b) => a.y > b.y ? a : b);
          const widthFraction = (Math.max(...points.map((p) => p.x)) - Math.min(...points.map((p) => p.x))) / 2;
          expect(widthFraction).toBeGreaterThan(0.35);
          expect((peak.y - base.y) / 2).toBeGreaterThan(0.29);
          expect(peak.y).toBeLessThan(0.97);
          expect(peak.z).toBeLessThan(1);
        } finally { mountain.dispose(); }
      }
    }
  });

  it("changes colours on the same geometry, seeds conifers and whites the snow cap", () => {
    const mountain = buildMountain(mountainFixtures.twin, WINTER_MOUNTAIN);
    const other = buildMountain(mountainFixtures.twin, WINTER_MOUNTAIN);
    try {
      const mesh = mountain.group.children[0] as Mesh;
      const geometry = mesh.geometry, colours = geometry.getAttribute("color");
      const spring = Array.from(colours.array);
      mountain.setSeason("summer", 0); const summer = Array.from(colours.array);
      mountain.setSeason("autumn", 0); const autumn = Array.from(colours.array);
      mountain.setSeason("winter", 1);
      expect(mesh.geometry).toBe(geometry);
      expect(spring).not.toEqual(summer); expect(summer).not.toEqual(autumn);
      const p = geometry.getAttribute("position");
      let peak = 0;
      for (let i = 1; i < p.count; i++) if (p.getY(i) > p.getY(peak)) peak = i;
      expect([colours.getX(peak), colours.getY(peak), colours.getZ(peak)]).toEqual([1, 1, 1]);
      mountain.setSeason("winter", 0.17);
      expect([colours.getX(peak), colours.getY(peak), colours.getZ(peak)]).toEqual([1, 1, 1]);
      const trees = mountain.group.children[1] as InstancedMesh, otherTrees = other.group.children[1] as InstancedMesh;
      expect(trees.count).toBe(64); expect(trees.instanceMatrix.array).toEqual(otherTrees.instanceMatrix.array);
      mountain.setSeason("summer", 0);
      expect(Array.from(colours.array)).toEqual(summer);
    } finally { mountain.dispose(); other.dispose(); }
  });

  it("shades both feet like their visible slopes and blends the colours into the foothills", () => {
    const mountain = buildMountain(mountainFixtures.twin, WINTER_MOUNTAIN);
    try {
      const { geometry } = mountain.group.children[0] as Mesh;
      const positions = geometry.getAttribute("position");
      const normals = geometry.getAttribute("normal");
      const colours = geometry.getAttribute("color");
      const feet = Array.from({ length: positions.count }, (_, i) => i).filter((i) =>
        positions.getY(i) === 0 && Math.abs(positions.getX(i)) < WINTER_MOUNTAIN.width * 0.4
      );
      expect(feet.length).toBeGreaterThan(0);
      for (const season of ["spring", "summer", "autumn", "winter"] as const) {
        mountain.setSeason(season, season === "winter" ? 1 : 0);
        const foothill = new Color(seasonPalette(season).mountainFoothill);
        for (const i of feet) {
          expect(normals.getY(i)).toBeGreaterThan(0);
          expect(normals.getZ(i) * positions.getZ(i)).toBeGreaterThan(0);
          expect(colours.getX(i)).toBeCloseTo(foothill.r);
          expect(colours.getY(i)).toBeCloseTo(foothill.g);
          expect(colours.getZ(i)).toBeCloseTo(foothill.b);
        }
      }
    } finally { mountain.dispose(); }
  });

  it("rejects non-finite or undersized generated geometry with a redraw instruction", () => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute([0, 0, 0], 3));
    try { expect(checkMountainGeometry(geometry)).toMatchObject({ ok: false }); }
    finally { geometry.dispose(); }
  });
});
