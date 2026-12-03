import { describe, expect, it } from "vitest";
import { canUseDoorShortcut, movingTowardDoor } from "./doorExit.ts";

describe("door shortcut", () => {
  const idle = {
    dialogue: false,
    speech: false,
    drawing: false,
    modal: false,
    wardrobe: false,
    map: false,
    scripting: false,
    afterTalk: false,
    taroTalk: false,
    transition: false,
    focus: false
  };

  it("allows an idle game", () => {
    expect(canUseDoorShortcut(idle)).toBe(true);
  });

  it.each(Object.keys(idle))("defers to %s", (blocker) => {
    expect(canUseDoorShortcut({ ...idle, [blocker]: true })).toBe(false);
  });

  it("allows standing still and approaching, but blocks walking across or away", () => {
    expect(movingTowardDoor(0, 0, 0, -1)).toBe(true);
    expect(movingTowardDoor(1, -1, 0, -1)).toBe(true);
    expect(movingTowardDoor(1, 0, 0, -1)).toBe(false);
    expect(movingTowardDoor(1, 1, 0, -1)).toBe(false);
  });
});
