import type { Game } from "../game.ts";
import { wait } from "../../world/tween.ts";

export async function run(g: Game, _index: number): Promise<void> {
  g.hud.say("Coming soon!", "もうすぐ あそべるよ！", 1200);
  await wait(1.2);
}

export function enterTown(_g: Game): void {}
export function leaveTown(_g: Game): void {}
export function townUpdate(_g: Game, _dt: number): void {}
