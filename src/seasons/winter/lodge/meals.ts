import * as THREE from "three";
import { PHRASES } from "../../../speech/phrases.ts";
import { h } from "../../../ui/dom.ts";
import type { Character } from "../../../world/characters.ts";
import { Parts } from "../../../world/parts.ts";
import { animate, wait } from "../../../world/tween.ts";
import { walkTo } from "../../stories/spring/world.ts";
import type { StoryContext } from "../../stories/types.ts";
import { LODGE_FOODS, type LodgeFood, type LodgeSeat } from "../api.ts";
import { LODGE_MENU, lodgeFoodModel } from "./food.ts";
import type { LodgeInterior } from "./interior.ts";

const occupants = new WeakMap<LodgeSeat, Character>();

function sit(character: Character, seat: LodgeSeat) {
  character.sitAt(seat.x, seat.z, seat.table.x, seat.table.z, seat.y);
  occupants.set(seat, character);
}

/** Returns the stop callback for the resident's occasional bites. */
export function seatResident(character: Character, seat: LodgeSeat) {
  sit(character, seat);
  let elapsed = 0;
  const loop = animate(Infinity, (_, dt) => {
    if (!character.seated || character.pose !== "sit") return;
    elapsed += dt;
    if (elapsed >= 4) {
      character.emote("eat", .9);
      elapsed = 0;
    }
  });
  return () => {
    loop.cancel();
    if (occupants.get(seat) === character) occupants.delete(seat);
  };
}

function free(seat: LodgeSeat) {
  const person = occupants.get(seat);
  return !person?.seated || Math.hypot(person.position.x-seat.x, person.position.z-seat.z) > .1;
}

export class LodgeMeals {
  private heldFood: LodgeFood | null = null;
  private bites = 0;
  private eating = false;
  private ordered = false;
  private saidHot = false;
  private disposed = false;
  private seat?: LodgeInterior["seats"][number];
  private button?: HTMLButtonElement;
  private tray?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  private food?: ReturnType<typeof lodgeFoodModel>;

  constructor(private readonly ctx: StoryContext, private readonly lodge: LodgeInterior,
    private readonly keeperId: string, private readonly onFinished?: () => void) {}

  state() {
    return { heldFood: this.heldFood, bites: this.bites, eating: this.eating,
      seated: !!this.seat && this.ctx.g.player.seated };
  }

  get serving() { return this.ordered || !!this.heldFood || this.eating; }

  async order() {
    if (this.disposed || this.ordered || this.heldFood || this.eating) return;
    this.ordered = true;
    try {
      const { ctx } = this;
      const { player } = ctx.g;
      if (this.seat) {
        occupants.delete(this.seat);
        this.seat = undefined;
        player.standUp();
      }
      const front = this.lodge.counterFront;
      if (Math.hypot(player.position.x - front.x, player.position.z - front.z) > 0.5) {
        await walkTo(player, front);
        if (this.disposed) return;
        if (Math.hypot(player.position.x - front.x, player.position.z - front.z) > 0.5) player.place(front.x, front.z);
      }
      player.faceTo(this.lodge.keeper.x, this.lodge.keeper.z);
      const who = `guest:${this.keeperId}` as const;
      const question = { who, en: "What do you want?", ja: "なにに する？" };
      await ctx.say(who, question.en, question.ja);
      if (this.disposed) return;
      const answer = await ctx.ask({ kind: "choice", options: LODGE_FOODS.map(id => LODGE_MENU[id].phrase),
        question, briefRetry: true });
      const id = LODGE_FOODS.find(food => LODGE_MENU[food].phrase === answer);
      if (!id || this.disposed) return;
      const keeper = ctx.resident(this.keeperId);
      keeper.emote("give");
      const offer = { who, en: "Here you are.", ja: "はい、どうぞ。" };
      await Promise.all([ctx.say(who, offer.en, offer.ja), this.handOver(id, keeper)]);
      if (this.disposed) return;
      await ctx.ask({ kind: "command", options: ["thankYou"], briefRetry: true,
        question: offer, goal: { en: PHRASES.thankYou.en, ja: "ありがとう。" } });
      if (this.disposed) return;
      await this.takeSeat();
      if (!this.disposed) this.showButton();
    } finally {
      this.ordered = false;
    }
  }

  private async handOver(id: LodgeFood, keeper: Character) {
    const { player } = this.ctx.g;
    const geometry = new Parts().rbox(.43,.026,.35,.012,"#904528",{ p: [0,0,0] })
      .box(.39,.008,.31,"#edb369",{ p: [0,.015,0] })
      .build();
    const tray = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.tray = tray;
    this.food = lodgeFoodModel(id, this.ctx.save.creations["autumn-sweet-potato"]);
    this.food.position.y = .02;
    tray.add(this.food);
    this.lodge.scene.add(tray);
    const from = keeper.hand.getWorldPosition(new THREE.Vector3());
    const to = player.root.localToWorld(new THREE.Vector3(0,.84,.45));
    await animate(.65, t => {
      tray.position.lerpVectors(from,to,t);
      tray.position.y += .25*Math.sin(t*Math.PI);
    });
    if (this.disposed) return;
    player.root.add(tray);
    tray.position.set(0,.84,.45);
    this.heldFood = id;
    this.bites = 0;
  }

  private async takeSeat() {
    const { player } = this.ctx.g;
    const distance = (seat: LodgeSeat) => Math.hypot(player.position.x-seat.x, player.position.z-seat.z);
    const candidates = this.lodge.seats.filter(free).sort((a,b) => distance(a)-distance(b));
    const speed = player.speed;
    try {
      for (const seat of candidates) {
        if (this.disposed) return;
        if (!await walkTo(player, seat.approach) || this.disposed || !free(seat)) continue;
        if (Math.hypot(player.position.x - seat.approach.x, player.position.z - seat.approach.z) > 0.5) continue;
        sit(player, seat);
        this.seat = seat;
        if (this.tray) this.tray.position.set(0,.78,.62);
        return;
      }
    } finally {
      player.speed = speed;
    }
  }

  private showButton() {
    const { g } = this.ctx;
    if (!g.ui) return;
    this.button = h("button", { type: "button", class: "seasons-view", "data-test": "lodge-eat",
      style: { top: "auto", right: "auto", bottom: "68px", left: "50%", transform: "translateX(-50%)",
        minWidth: "100px", minHeight: "56px", zIndex: "6" },
      onclick: () => {
        if (g.canInteractInSeasons && !this.ctx.busy && !this.eating) void this.ctx.scene(() => this.eat());
      }
    }, h("span", {}, "Eat", h("small", { lang: "ja" }, "たべる")));
    g.ui.append(this.button);
  }

  async eat() {
    if (!this.heldFood || this.eating || this.ordered) return;
    this.eating = true;
    if (this.button) this.button.disabled = true;
    try {
      const { player, hud } = this.ctx.g;
      player.emote("eat", .9);
      await animate(.45, t => this.food?.steam(t));
      if (this.disposed || !this.food) return;
      this.food.scale.setScalar(1 - ++this.bites*.18);
      if (this.bites === 3) this.clearTray();
      await wait(.45);
      if (this.disposed) return;
      this.food?.steam(0);
      if (this.bites === 1 && !this.saidHot) {
        this.saidHot = true;
        // The Eat button would sit on top of the answer panel: hidden while the child answers.
        if (this.button) this.button.hidden = true;
        try {
          await this.ctx.ask({ kind: "command", options: ["itsHot"], briefRetry: true,
            question: { who: `guest:${this.keeperId}`, en: "How is it?", ja: "どう？" } });
        } finally {
          if (this.button) this.button.hidden = false;
        }
      }
      if (this.bites === 3) {
        if (this.seat) {
          occupants.delete(this.seat);
          player.standUp();
          player.place(this.seat.approach.x, this.seat.approach.z);
          this.seat = undefined;
        }
        hud.say("Yum!", "おいしい！");
        this.onFinished?.();
      }
    } finally {
      this.eating = false;
      if (this.button) this.button.disabled = false;
    }
  }

  private clearTray() {
    this.button?.remove();
    this.button = undefined;
    this.food?.dispose();
    this.food = undefined;
    this.tray?.removeFromParent();
    this.tray?.geometry.dispose();
    this.tray?.material.dispose();
    this.tray = undefined;
    this.heldFood = null;
  }

  dispose() {
    this.disposed = true;
    this.clearTray();
    if (this.seat) {
      occupants.delete(this.seat);
      this.ctx.g.player.standUp();
      this.seat = undefined;
    }
  }
}
