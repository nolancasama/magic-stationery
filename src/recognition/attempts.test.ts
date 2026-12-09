import { describe, expect, it } from "vitest";
import { AttemptTracker, inkSignature, meaningfulChange } from "./attempts.ts";
import type { Stroke } from "./strokes.ts";

const line = (ax: number, ay: number, bx: number, by: number): Stroke => [[ax, ay], [bx, by]];
const circle = (start = 0, end = Math.PI * 2): Stroke => Array.from({ length: 61 }, (_, i) => {
  const angle = start + (end - start) * i / 60;
  return [100 + 70 * Math.cos(angle), 100 + 70 * Math.sin(angle)];
});
const drawing: Stroke[] = [circle()];
const letter = (bar: number): Stroke[] => [line(30, 180, 100, 20), line(100, 20, 170, 180), line(60, bar, 140, bar)];
const number: Stroke[] = [[[30, 50], [70, 20], [140, 20], [160, 60], [30, 180], [170, 180]]];
const changed = (before: Stroke[], after: Stroke[]) => meaningfulChange(inkSignature(before), inkSignature(after));
const tracker = (extraHelp = false, strict = false) => new AttemptTracker({ extraHelp, strict });

describe("meaningful drawing changes", () => {
  it("ignores ten identical submissions after the first", () => {
    const attempts = tracker();
    expect(attempts.submit(drawing, false).genuine).toBe(true);
    for (let i = 0; i < 10; i++) expect(attempts.submit(drawing, true).genuine).toBe(false);
    expect(attempts.misses).toBe(0);
  });

  it("ignores a dot, a very short stroke and ten accumulated dots", () => {
    const attempts = tracker();
    attempts.submit(drawing, false);
    expect(attempts.submit([...drawing, line(70, 80, 74, 85)], true).genuine).toBe(false);
    const marks: Stroke[] = [];
    for (let i = 0; i < 10; i++) {
      marks.push([[40 + i * 10, 90]]);
      expect(attempts.submit([...drawing, ...marks], true).genuine).toBe(false);
    }
    expect(attempts.misses).toBe(0);
  });

  it("takes immutable geometry snapshots, so recolouring, width and identical redraws do not count", () => {
    const original = drawing.map((points) => ({ points, color: "red", width: 2 }));
    const repainted = original.map((stroke) => ({ ...stroke, color: "blue", width: 12 }));
    expect(changed(original.map((s) => s.points), repainted.map((s) => s.points))).toBe(false);
    const signature = inkSignature(drawing);
    const redrawn = drawing.map((stroke) => stroke.map(([x, y]) => [x, y] as [number, number]));
    expect(meaningfulChange(signature, inkSignature(redrawn))).toBe(false);
    redrawn[0][0][0] += 50;
    expect(signature?.points[0]).toBe(170);
  });

  it("ignores one-pixel point jitter", () => {
    const jittered = drawing.map((stroke) => stroke.map(([x, y], i) => [x + (i % 2 ? 1 : -1), y + (i % 3 ? -1 : 1)] as [number, number]));
    expect(changed(drawing, jittered)).toBe(false);
  });

  it("counts ears and whiskers added to a circle", () => {
    const features: Stroke[] = [[[45, 60], [35, 15], [85, 32]], [[115, 32], [165, 15], [155, 60]], line(40, 100, 5, 85), line(160, 100, 195, 85)];
    expect(changed(drawing, [...drawing, ...features])).toBe(true);
  });

  it("counts erasing and moving a letter crossbar and closing an open loop", () => {
    expect(changed(letter(90), letter(130))).toBe(true);
    expect(changed([circle(0.5, Math.PI * 2 - 0.5)], drawing)).toBe(true);
  });

  it("counts a full redraw at a smaller size without requiring bigger marks", () => {
    const smaller = drawing.map((stroke) => stroke.map(([x, y]) => [100 + (x - 100) * 0.5, 100 + (y - 100) * 0.5] as [number, number]));
    expect(changed(drawing, smaller)).toBe(true);
  });

  it("compares against the last genuine baseline", () => {
    const attempts = tracker();
    attempts.submit(letter(90), false);
    expect(attempts.submit(letter(91), true).genuine).toBe(false);
    expect(attempts.submit(letter(130), true).genuine).toBe(true);
    expect(attempts.misses).toBe(1);
  });

  it("works for a single letter, number and whole two-character drawing", () => {
    const second = number.map((stroke) => stroke.map(([x, y]) => [x + 200, y] as [number, number]));
    expect(changed(letter(90), letter(130))).toBe(true);
    expect(changed(number, [line(100, 20, 100, 180)])).toBe(true);
    expect(changed([...letter(90), ...second], [...letter(130), ...second])).toBe(true);
  });
});

describe("attempt help", () => {
  it("only counts genuine misses and keeps too-little submissions out of the count", () => {
    const attempts = tracker();
    expect(attempts.submit([], false).genuine).toBe(true);
    attempts.submit(drawing, true);
    attempts.submit(drawing, true);
    expect(attempts.misses).toBe(1);
    expect(attempts.helpLevel).toBe(1);
    expect(attempts.assistUnlocked).toBe(false);
  });

  it("unlocks after genuine misses, including two misses with level-two help", () => {
    const attempts = tracker();
    attempts.submit(drawing, true);
    expect(attempts.assistUnlocked).toBe(false);
    attempts.submit(letter(90), true);
    expect(attempts.helpLevel).toBe(2);
    expect(attempts.assistUnlocked).toBe(true);
    attempts.submit(number, true);
    expect(attempts.misses).toBe(3);
    expect(attempts.assistUnlocked).toBe(true);
    const stencil = tracker();
    stencil.useHint(2);
    stencil.submit(drawing, true);
    expect(stencil.assistUnlocked).toBe(false);
    stencil.submit(letter(90), true);
    expect(stencil.assistUnlocked).toBe(true);
  });

  it("supports extra help after one genuine miss", () => {
    const attempts = tracker(true);
    expect(attempts.helpLevel).toBe(2);
    expect(attempts.assistUnlocked).toBe(false);
    attempts.submit(drawing, true);
    expect(attempts.assistUnlocked).toBe(true);
  });

  it("never unlocks from hints or repeated Finish alone", () => {
    const attempts = tracker();
    for (let i = 0; i < 10; i++) attempts.useHint(i);
    expect(attempts.helpLevel).toBe(2);
    expect(attempts.assistUnlocked).toBe(false);
    for (let i = 0; i < 10; i++) attempts.submit(drawing, true);
    expect(attempts.misses).toBe(1);
    expect(attempts.assistUnlocked).toBe(false);
  });

  it("never unlocks strict tasks", () => {
    const attempts = tracker(true, true);
    attempts.useHint(2);
    for (const strokes of [drawing, letter(90), number]) attempts.submit(strokes, true);
    expect(attempts.misses).toBe(3);
    expect(attempts.assistUnlocked).toBe(false);
  });
});
