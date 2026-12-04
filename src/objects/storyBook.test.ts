import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildStoryBook, storyBookMapping, type BookPage, type StoryBook } from "./storyBook.ts";

const w = 0.6;
const h = 0.8;
const poses = [0, 0.25, 0.5, 0.75, 1];

function sheetFace(book: StoryBook, sheet: number, side: "front" | "back") {
  return book.root.getObjectByName(`sheet-${sheet}`)!.getObjectByName(side) as THREE.Mesh<THREE.BufferGeometry>;
}

function vertices(mesh: THREE.Mesh<THREE.BufferGeometry>) {
  mesh.updateWorldMatrix(true, false);
  const position = mesh.geometry.getAttribute("position");
  return Array.from({ length: position.count }, (_, i) => new THREE.Vector3(
    position.getX(i), position.getY(i), position.getZ(i)
  ).applyMatrix4(mesh.matrixWorld));
}

describe("physical story book", () => {
  it.each([
    [5, ["insideFront", "title", 0, 1, 2, 3, 4, "end"]],
    [4, ["insideFront", "title", 0, 1, 2, 3, "end", "insideBack"]]
  ] as const)("maps all %i story pages in reading order without duplicates", (pageCount, order) => {
    const mapping = storyBookMapping(pageCount);
    expect(mapping.spreads.flatMap(({ left, right }) => [left, right])).toEqual(order);
    expect(mapping.sheets.flatMap(({ front, back }) => [front, back])).toEqual(order.slice(1, -1));
  });

  it("bends both faces in reusable buffers, rises over the spine and settles on the left", () => {
    const book = buildStoryBook({ size: { w, h }, sheetCount: 3, pages: () => null });
    book.openCover(1);
    const front = sheetFace(book, 0, "front");
    const back = sheetFace(book, 0, "back");
    const buffer = front.geometry.getAttribute("position");
    const right = vertices(front);
    for (const t of poses) {
      book.setTurn(0, t);
      expect(front.geometry.getAttribute("position")).toBe(buffer);
      const points = vertices(front);
      expect([...points, ...vertices(back)].every((p) => p.toArray().every(Number.isFinite))).toBe(true);
      if (t === 0.5) {
        expect(Math.max(...points.map((p) => Math.abs(p.x)))).toBeLessThan(w / 5);
        expect(Math.max(...points.map((p) => p.y))).toBeGreaterThan(w * 0.9);
      }
      if (t === 1) {
        for (const [i, p] of points.entries()) {
          expect(p.x).toBeCloseTo(-right[i].x, 6);
          expect(p.y).toBeCloseTo(points[0].y, 6);
          expect(p.z).toBeCloseTo(right[i].z, 6);
        }
      }
    }
    book.dispose();
  });

  it("reads UVs from the left to right on both settled faces", () => {
    const book = buildStoryBook({ size: { w, h }, sheetCount: 3, pages: () => null });
    book.openCover(1);
    for (const side of ["front", "back"] as const) {
      book.setTurn(0, side === "front" ? 0 : 1);
      const face = sheetFace(book, 0, side);
      const points = vertices(face);
      const uv = face.geometry.getAttribute("uv");
      const top = points.map((p, i) => ({ p, i })).filter(({ p }) => p.z < 0).sort((a, b) => a.p.x - b.p.x);
      for (const [column, { i }] of top.entries()) {
        expect(uv.getX(i)).toBeCloseTo(column / (top.length - 1), 6);
        expect(uv.getY(i)).toBe(1);
      }
    }
    book.dispose();
  });

  it("keeps the hand target on the outer top corner in world space across the turn", () => {
    const book = buildStoryBook({ size: { w, h }, sheetCount: 3, pages: () => null });
    const stand = new THREE.Group();
    stand.position.set(3, 0.5, -2);
    stand.rotation.set(-0.22, 0.35, 0.1);
    stand.scale.set(1.3, 0.8, 1);
    stand.add(book.root);
    book.openCover(1);
    const front = sheetFace(book, 1, "front");
    for (const t of poses) {
      book.setTurn(1, t);
      const { point, normal } = book.handTarget(1, t);
      const points = vertices(front);
      expect(point.distanceTo(points.at(-2)!)).toBeLessThan(0.01);
      const normals = front.geometry.getAttribute("normal");
      const expected = new THREE.Vector3().fromBufferAttribute(normals, normals.count - 2)
        .applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(front.matrixWorld));
      expect(normal.distanceTo(expected)).toBeLessThan(1e-6);
    }
    book.dispose();
  });

  it("restores the original pose after consecutive forward and reverse turns", () => {
    const book = buildStoryBook({ size: { w, h }, sheetCount: 3, pages: () => null });
    book.openCover(1);
    const positions = () => [0, 1, 2].map((i) => vertices(sheetFace(book, i, "front")));
    const original = positions();
    for (const sheet of [0, 1, 2]) for (const t of poses) book.setTurn(sheet, t);
    expect(book.spreadIndex).toBe(3);
    const reversePoses = [...poses].reverse();
    for (const sheet of [2, 1, 0]) for (const t of reversePoses) book.setTurn(sheet, t);
    expect(book.spreadIndex).toBe(0);
    expect(book.turning).toBeNull();
    expect(positions()).toEqual(original);
    book.dispose();
  });

  it("loads only the current faces and turn, replacing edited textures and disposing on exit", () => {
    const live = new Map<BookPage, number>();
    const book = buildStoryBook({ size: { w, h }, sheetCount: 3, pages: (page, version) => {
      const texture = new THREE.Texture();
      expect(live.has(page)).toBe(false);
      live.set(page, version);
      texture.addEventListener("dispose", () => live.delete(page));
      return texture;
    } });
    expect(live.size).toBe(0);
    book.openCover(1);
    expect([...live.keys()]).toEqual(["insideFront", "title", 0]);
    book.setTurn(0, 0.25);
    expect([...live.keys()]).toEqual(["insideFront", "title", 0, 1]);
    book.setTurn(0, 0.5);
    expect(live.size).toBe(4);
    book.setTurn(0, 1);
    expect([...live.keys()]).toEqual([0, 1, 2]);
    book.setPageVersion(0);
    expect(live.get(0)).toBe(1);
    book.setTurn(2, 1);
    expect([...live.keys()]).toEqual([4, "end"]);
    book.dispose();
    expect(live.size).toBe(0);
  });
});
