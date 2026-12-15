import * as THREE from "three";
import { h } from "../ui/dom.ts";
import { petShopLayout } from "../world/areas/petShop.ts";
import { NavMap } from "../world/nav.ts";
import type { Pose } from "../world/characters.ts";
import type { Game } from "./game.ts";
import { NekoPanic, nekoPanicLevel, nekoRng } from "./nekoPanic.ts";
import { PET_IDS, type PetId } from "./pets.ts";
import { chooseNekoWalk, type NekoWalkPoint } from "./nekoWalk.ts";

/** Room-only presentation. The director itself has no rendering or browser dependencies. */
export class PetShopNeko {
  private readonly panic = new NekoPanic();
  private readonly rng = nekoRng(0x4e454b4f);
  private readonly projected = new THREE.Vector3();
  private bubble: HTMLDivElement | null = null;
  private en: HTMLElement | null = null;
  private ja: HTMLElement | null = null;
  private cue: THREE.Sprite | null = null;
  private bubbleLeft = 0;
  private walkLeft = 0;
  private revision = -1;
  private paused = false;
  private nav: NavMap | null = null;
  private target: NekoWalkPoint | null = null;

  /** Current destination for controller-owned evidence; not part of the debug state. */
  get walkTarget(): Readonly<NekoWalkPoint> | null { return this.target; }

  constructor(private readonly g: Game) {}

  enter() {
    const c = this.g.cast.neko, at = petShopLayout.counter;
    this.g.petShop.scene.add(c.root);
    c.stop(); c.place(at.x, at.z, petShopLayout.ownerStation.facing);
    this.nav ??= new NavMap(petShopLayout.bounds, petShopLayout.obstacles, c.radius);
    const nav = this.nav;
    c.router = (ax, az, bx, bz) => nav.route(ax, az, bx, bz);
    c.holdPosition = true;
    this.revision = -1;
    if (!this.bubble) {
      this.en = h("span", { class: "en" });
      this.ja = h("span", { class: "ja" });
      this.bubble = h("div", { class: "door-bubble passthrough", "data-test": "neko-bark", role: "status" }, this.en, this.ja);
      this.bubble.style.width = "auto";
      this.bubble.hidden = true;
      this.g.ui.append(this.bubble);
      // One pooled marker, one texture for the game's lifetime, never one per bark.
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 64;
      const ctx = canvas.getContext("2d")!;
      ctx.font = "bold 56px sans-serif"; ctx.textAlign = "center";
      ctx.lineWidth = 5; ctx.strokeStyle = "#fff"; ctx.fillStyle = "#258caf";
      ctx.strokeText("!", 32, 53); ctx.fillText("!", 32, 53);
      this.cue = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthTest: false }));
      this.cue.scale.set(0.3, 0.3, 1);
      this.cue.position.set(0.38, 1.9, 0);
      c.root.add(this.cue);
    }
    this.cue!.visible = false;
  }

  leave() {
    this.g.cast.neko.stop();
    this.g.cast.neko.speed = 1.7;
    this.g.cast.neko.emote("idle", 0.1);
    this.bubbleLeft = this.walkLeft = 0;
    this.target = null;
    if (this.bubble) this.bubble.hidden = true;
    if (this.cue) this.cue.visible = false;
  }

  release(id: PetId) { this.panic.release(id); }

  pause() {
    this.g.cast.neko.stop();
    this.walkLeft = this.bubbleLeft = 0;
    this.target = null;
    if (this.bubble) this.bubble.hidden = true;
    this.paused = true;
    this.revision = -1;
  }

  update(dt: number, exiting: boolean) {
    const g = this.g, c = g.cast.neko;
    const modal = g.scripting || g.asker.open || g.draw.isOpen || g.leavingRoom ||
      !g.dialogue.el.classList.contains("hidden");
    if (modal && !this.paused) this.pause();
    if (!modal) this.paused = false;
    const state = this.panic.update(nekoPanicLevel(g.save.postgame.pets), dt, this.rng, modal, !modal);
    if (this.cue) this.cue.visible = !modal && state.level >= 2;
    if (modal) { c.faceTo(g.player.position.x, g.player.position.z); return; }
    if (exiting && c.moving) { c.stop(); this.walkLeft = 0; }
    if (state.revision !== this.revision) {
      this.revision = state.revision;
      c.stop(); this.walkLeft = 0; this.target = null;
      const pose: Pose = state.action === "surprise" ? "surprised" :
        state.action === "run" || state.action === "frenzy" ? "cheer" :
        state.action === "slump" || state.action === "sigh" ? "sad" :
        state.action === "tidy" ? "give" : state.action === "glance" ? "think" : "idle";
      c.emote(pose, state.action === "surprise" ? 3 : 0);
      c.speed = state.level >= 3 ? 2.7 : 1.2;
      if (!exiting && state.target !== undefined && (state.action === "pace" || state.action === "run" || state.action === "frenzy")) {
        const cages: NekoWalkPoint[] = [];
        for (const id of PET_IDS) if (g.save.postgame.pets[id].released) cages.push(petShopLayout.cages[id].front);
        let preferred: NekoWalkPoint = petShopLayout.counter;
        if (typeof state.target === "number") {
          preferred = cages[state.target] ?? preferred;
        }
        // The counter-side point is on the shop floor, clear of the doorway and pet exit route.
        const counterSide = petShopLayout.counterSide;
        const target = chooseNekoWalk(this.nav!, c.position, c.radius,
          [preferred, ...cages, petShopLayout.counter, counterSide]);
        if (target) { this.target = target; void c.go(target.x, target.z); this.walkLeft = 5; }
      } else if (state.action === "glance") {
        c.faceTo(this.revision % 2 ? -3 : 3, -2);
        for (const id of PET_IDS) if (g.save.postgame.pets[id].released) {
          const at = petShopLayout.plots[id].inside; c.faceTo(at.x, at.z); break;
        }
      } else if (state.level === 0) c.faceTo(petShopLayout.counter.look.x, petShopLayout.counter.look.z);
    }
    if (this.walkLeft > 0 && (this.walkLeft -= dt) <= 0) c.stop();
    this.bubbleLeft = Math.max(0, this.bubbleLeft - dt);
    if (state.line && this.bubble) {
      this.en!.textContent = state.line.en; this.ja!.textContent = state.line.ja;
      this.bubbleLeft = 2.1;
    }
    if (this.bubble) {
      this.projected.copy(c.position).setY(2.1).project(g.engine.camera);
      this.bubble.hidden = this.bubbleLeft <= 0 || this.projected.z < -1 || this.projected.z > 1;
      if (!this.bubble.hidden) {
        this.bubble.style.setProperty("--door-x", `${(this.projected.x + 1) * innerWidth / 2}px`);
        this.bubble.style.top = `${(1 - this.projected.y) * innerHeight / 2}px`;
      }
    }
  }

  state() { return { level: nekoPanicLevel(this.g.save.postgame.pets), action: this.panic.state.action }; }
}
