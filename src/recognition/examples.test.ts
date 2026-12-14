/**
 * The hand-made hint drawings must be accepted as their word by the real sketch model (the
 * child traces them; the e2e playthroughs draw them).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { exampleFor } from "./examples.ts";
import { parseModel } from "./model.ts";
import { judge } from "./policy.ts";
import { Recognizer } from "./recognizer.ts";

const file = path.resolve(__dirname, "../../public/models/sketch-model.bin");
const present = fs.existsSync(file);

describe.skipIf(!present)("hint drawings", () => {
  const buf = present ? fs.readFileSync(file) : null;
  const r = buf ? new Recognizer(parseModel(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))) : null;

  it.each(["racket", "bat", "soccerBall", "basketball"] as const)("the %s hint is accepted on the first try", (word) => {
    const ex = exampleFor(word);
    expect(ex).not.toBeNull();
    const strokes = ex!.strokes.map((s) => s.points);
    const v = judge((r as Recognizer).recognize(strokes), word);
    expect(v.kind, JSON.stringify(v)).toBe("accept");
  });

  it("is not just accepting anything: the racket hint is not a bat or a basketball", () => {
    const strokes = exampleFor("racket")!.strokes.map((s) => s.points);
    for (const other of ["bat", "basketball"] as const) {
      expect(judge((r as Recognizer).recognize(strokes), other).kind, other).not.toBe("accept");
    }
  });

  const strict = { strict: true };

  it.each(["dog", "bird", "snake"] as const)("the %s pet hint is accepted only as its own kind", (word) => {
    const example = exampleFor(word);
    expect(example).not.toBeNull();
    const recognized = r!.recognize(example!.strokes.map((stroke) => stroke.points));
    expect(judge(recognized, word, strict).kind, JSON.stringify(recognized.ranked.slice(0, 5))).toBe("accept");
    for (const other of ["dog", "bird", "snake"] as const) {
      if (other !== word) expect(judge(recognized, other, strict).kind, other).not.toBe("accept");
    }
  });

  it.each(["cat", "rabbit", "balloon", "tree", "bird", "animal"] as const)("the %s postgame hint is accepted in strict mode", (word) => {
    const example = exampleFor(word);
    expect(example).not.toBeNull();
    const recognized = r!.recognize(example!.strokes.map((stroke) => stroke.points));
    expect(judge(recognized, word, strict).kind, JSON.stringify(recognized.ranked.slice(0, 3))).toBe("accept");
  });

  it.each([["balloon", "tree"], ["cat", "balloon"]] as const)("the %s hint is rejected as %s in strict mode", (word, other) => {
    const recognized = r!.recognize(exampleFor(word)!.strokes.map((stroke) => stroke.points));
    expect(judge(recognized, other, strict).kind).not.toBe("accept");
  });
});
