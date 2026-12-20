/**
 * Outdoor cutaways (2026-11-29). A level room cuts to the town scene for a short staged beat
 * (the gym's soccer and baseball are played outside in front of the school), then cuts back
 * with everyone where they were. The level stays the current area throughout: no
 * town strollers are active while the player is in a room. The camera is fixed, and the
 * broken school window stays visible after the baseball cutaway. A cutaway is never cut in
 * half by default: a wish to leave the room waits until everyone is back (`Game.hold`).
 * Longer interactive cutaways may opt out of the hold and unwind on leaving instead.
 */
import type { View } from "../world/areas/room.ts";
import type { Character } from "../world/characters.ts";
import type { Game } from "./game.ts";

export interface P2 {
  x: number;
  z: number;
}

/** Someone taking part: where they stand outside, and what they face. */
export interface Actor {
  c: Character;
  at: P2;
  face: P2;
}

export function cutaway<T>(g: Game, actors: Actor[], view: View, play: () => Promise<T>, options?: { interruptible?: boolean }): Promise<T> {
  const scene = () => cutAway(g, actors, view, play);
  return options?.interruptible ? scene() : g.hold(scene);
}

async function cutAway<T>(g: Game, actors: Actor[], view: View, play: () => Promise<T>): Promise<T> {
  const saved = actors.map(({ c }) => ({
    c, parent: c.root.parent, x: c.position.x, z: c.position.z, heading: c.heading, collide: c.collide, router: c.router
  }));
  g.dialogue.hide();
  await g.fadeTo(() => {
    g.town.setWindowBroken(g.save.gym.steps.includes("baseball"));
    g.town.setOnlooker(false);
    for (const { c, at, face } of actors) {
      c.stop();
      g.town.scene.add(c.root);
      // Staged positions on open ground: straight walks, no nav map needed.
      c.collide = null;
      c.router = null;
      c.place(at.x, at.z, Math.atan2(face.x - at.x, face.z - at.z));
    }
    g.engine.setScene(g.town.scene);
    g.town.scene.add(g.effects.points);
    g.cutaway = true;
    g.engine.setLensShift(0);
    g.focus(view, true);
    g.log("cutaway:start");
  });
  try {
    // A leave request during the opening fade must still restore the staged scene.
    g.checkVisit();
    return await play();
  } finally {
    g.dialogue.hide();
    await g.fadeTo(() => {
      g.cutaway = false;
      for (const s of saved) {
        s.c.stop();
        if (s.parent) s.parent.add(s.c.root);
        else s.c.root.removeFromParent();
        s.c.place(s.x, s.z, s.heading);
        s.c.collide = s.collide;
        s.c.router = s.router;
      }
      g.engine.setScene(g.room.scene);
      g.room.scene.add(g.effects.points);
      g.log("cutaway:end");
    });
  }
}
