import * as THREE from "three";
import { artFromDrawing } from "../draw/art.ts";
import { buildLiving, type Living } from "../objects/living.ts";
import { PHRASES, type PhraseId } from "../speech/phrases.ts";
import { h } from "../ui/dom.ts";
import { enclosurePetHeight, petShopLayout } from "../world/areas/petShop.ts";
import type { Game } from "./game.ts";
import { buildPetExitRoute, finishPetRelease, PetCards } from "./petShopWalk.ts";
import { cageAction, petState, PET_IDS, PETS, pendingExits, replacePetArt, type PetId } from "./pets.ts";
import { petActivitiesOpen } from "./save.ts";
import { PetShopNeko } from "./petShopNeko.ts";

interface RoomPet {
  card: Living;
  route: { x: number; z: number }[] | null;
  next: number;
  pause: number;
  door: number;
  baseY: number;
  exitDistance: number;
}

/** One visit owns one card per kind; leaving finishes any release in progress. */
export class PetShopActivity {
  private readonly cards = new PetCards<RoomPet>((pet) => {
    pet.card.root.removeFromParent();
    // Textures belong to living.ts's art cache; dispose only this card's geometry/material.
    pet.card.root.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const material = object.material;
        if (Array.isArray(material)) material.forEach((m) => m.dispose());
        else material.dispose();
      }
    });
  });
  private active = false;
  private busy = false;
  private generation = 0;
  private prompt: PetId | null = null;
  private readonly pencil = h("button", {
    type: "button", "data-test": "pet-redraw", "aria-label": "Redraw animal / どうぶつを かきなおす", title: "Redraw animal / どうぶつを かきなおす", hidden: true,
    style: { position: "absolute", left: "calc(100% + 8px)", top: "8px", width: "44px", minWidth: "44px", height: "44px", minHeight: "44px", padding: "0", borderRadius: "14px", fontSize: "23px", background: "var(--panel)" }
  }, "✎");
  private roomDoor = 0;
  private readonly projected = new THREE.Vector3();
  private readonly screen = { x: 0, y: 0 };

  readonly neko: PetShopNeko;
  constructor(private readonly g: Game) {
    this.neko = new PetShopNeko(g);
    this.pencil.addEventListener("pointerdown", (event) => event.stopPropagation());
    this.pencil.addEventListener("keydown", (event) => event.stopPropagation());
    this.pencil.addEventListener("click", (event) => {
      event.stopPropagation();
      if (this.prompt) this.click(this.prompt, true);
    });
  }

  enter() {
    this.leave();
    this.active = true;
    this.roomDoor = this.g.petFollow.nearShopDoor() ? 1 : 0;
    this.g.ui.querySelector('[data-test="town-spot"]')?.append(this.pencil);
    this.neko.enter();
    for (const id of PET_IDS) {
      const saved = this.g.save.postgame.pets[id];
      this.g.petShop.setEnclosureDoor(id, saved.released ? 1 : 0);
      if (saved.art && !saved.released) this.show(id);
    }
  }

  private show(id: PetId, door = 0) {
    const art = this.g.save.postgame.pets[id].art;
    if (!art || this.g.save.postgame.pets[id].released) return;
    const card = buildLiving(art, { w: id === "snake" ? 1 : 0.72, h: id === "bird" ? 0.5 : 0.65 }, { label: id });
    const inside = petShopLayout.plots[id].inside;
    card.root.position.set(inside.x, enclosurePetHeight[id], inside.z);
    card.fx.uFlap.value = id === "bird" ? 0.45 : 0;
    card.fx.uWave.value = id === "snake" ? 0.65 : 0;
    card.fx.uSway.value = id === "snake" ? 0.8 : 0.25;
    this.cards.set(id, { card, route: null, next: 1, pause: 0, door, baseY: enclosurePetHeight[id], exitDistance: 1 });
    this.g.petShop.scene.add(card.root);
    this.g.petFollow.assertInstances();
  }

  hasPet(id: PetId) { return !!this.cards.get(id); }
  petBlocked(x: number, z: number) {
    for (const id of PET_IDS) {
      const pet = this.cards.get(id);
      if (pet && Math.hypot(pet.card.root.position.x - x, pet.card.root.position.z - z) < 0.65) return true;
    }
    return false;
  }

  leave() {
    if (!this.active) return;
    this.active = false;
    this.neko.leave();
    this.generation++;
    this.pencil.hidden = true;
    this.pencil.remove();
    this.busy = false;
    for (const id of PET_IDS) if (this.cards.get(id)?.route) this.finish(id);
    this.cards.clear();
    this.roomDoor = 0;
    this.g.petShop.setDoor(0);
    this.prompt = null;
    this.g.hud.setTownSpotPrompt(null);
  }

  private save(drawing = false) {
    const saved = this.g.persist();
    if (saved && drawing) this.g.markDrawingSaved();
    if (!saved) this.g.hud.say("We couldn't save. You can keep playing!", "ほぞん できなかったよ。あそびは つづけられるよ！");
    this.g.updateRoomHud();
  }

  private faceNeko() {
    this.neko.pause();
    const view = this.g.petShop.views.counter;
    this.g.cast.neko.faceTo(this.g.player.position.x, this.g.player.position.z);
    this.g.focus(view);
  }

  async welcome() {
    this.faceNeko();
    this.g.cast.neko.emote("wave", 1.5);
    await this.g.say("neko", "Welcome to the Pet Shop!", "ペットショップへ ようこそ！");
    if (!petActivitiesOpen(this.g.save)) {
      await this.g.say("neko", "Come back later!", "うんどうかいの あとで また きてね！");
      this.freeWalk();
      return;
    }
    if (PET_IDS.some((id) => !this.g.save.postgame.pets[id].art)) await this.drawPet();
    this.freeWalk();
  }

  private async playerSays(options: PhraseId[], question: { en: string; ja?: string }): Promise<PhraseId> {
    for (;;) {
      const phrase = await this.g.ask({ kind: "choice", options, question: { who: "neko", ...question }, briefRetry: true });
      this.g.checkVisit();
      if (options.includes(phrase)) return phrase;
      await this.g.say("neko", "Hmm?", "うん？");
    }
  }

  private async drawPet(id?: PetId) {
    this.faceNeko();
    if (!id) {
      const undrawn = PET_IDS.filter((pet) => !this.g.save.postgame.pets[pet].art);
      if (!undrawn.length) return;
      const question = PHRASES.whatAnimal;
      await this.g.say("neko", question.en, question.ja);
      const phrase = await this.playerSays(undrawn.map((pet) => PETS[pet].phrase), question);
      id = undrawn.find((pet) => PETS[pet].phrase === phrase)!;
    }
    const pet = PETS[id];
    const question = { en: `Can you draw a ${pet.en}?`, ja: `${pet.ja}を かけるかな？` };
    await this.g.say("neko", question.en, question.ja);
    await this.playerSays(["yesICan"], question);
    const out = await this.g.drawFor(pet.word, this.g.petShop.enclosureSpots[id], { strict: true, allowCancel: true });
    if (!out) return;
    this.g.checkVisit();
    replacePetArt(this.g.save.postgame.pets, id, artFromDrawing(out.drawing));
    this.save(true);
    if (this.g.save.postgame.pets[id].released) this.g.petFollow.redraw(id);
    else this.show(id);
    this.g.focus(this.g.petShop.views[id]);
    await this.g.say("neko", `What a nice ${pet.en}!`, `すてきな ${pet.ja}だね！`);
  }

  private freeWalk() {
    if (!this.active || this.g.leavingRoom) return;
    this.g.dialogue.hide();
    this.g.engine.setLensShift(0);
    this.g.objective(null);
    this.g.focus(this.g.petShop.views.overview);
  }

  /** Hotspots are active only during free walk; repeated taps cannot start another flow. */
  click(id: PetId, redraw = false) {
    if (!this.ready || this.cards.get(id)?.route) return;
    if (!petActivitiesOpen(this.g.save)) {
      this.g.hud.say("Come back after the sports festival!", "うんどうかいの あとで また きてね！");
      return;
    }
    this.busy = true;
    this.g.scripting = true;
    this.prompt = null;
    this.pencil.hidden = true;
    this.g.hud.setTownSpotPrompt(null);
    this.g.player.stop();
    const generation = this.generation;
    void (redraw ? this.drawPet(id) : this.interact(id)).catch((error: unknown) => {
      if (this.g.leavingRoom || generation !== this.generation) return;
      console.error("Pet Shop activity", error);
      this.g.hud.say("Please try again!", "もういちど やってみよう！");
    }).finally(() => {
      if (generation !== this.generation) return;
      this.busy = false;
      this.g.scripting = false;
      this.freeWalk();
    });
  }

  private async interact(id: PetId) {
    const saved = this.g.save.postgame.pets[id];
    if (!saved.art) await this.drawPet(id);
    else if (this.g.petFollow.inShop(id)) {
      this.g.petShop.setEnclosureDoor(id, 1);
      if (await this.g.petFollow.returnToCage(id)) {
        if (!this.active) return;
        this.show(id, 1);
        this.g.updateRoomHud();
      }
    } else if (saved.released) {
      this.g.petFollow.find(id);
      this.faceNeko();
      await this.g.say("neko", `Your ${PETS[id].en} is in town! Let's find it.`, `${PETS[id].ja}は まちに いるよ！ さがしに いこう。`);
    } else this.release(id);
  }

  private get ready() {
    return this.active && !this.busy && !this.g.scripting && !this.g.leavingRoom && !this.g.draw.isOpen && !this.g.asker.open;
  }

  talk() {
    if (!this.ready) return;
    this.busy = true;
    this.g.scripting = true;
    this.g.player.stop();
    this.neko.pause();
    const generation = this.generation;
    void this.welcome().catch((error: unknown) => {
      if (generation === this.generation && !this.g.leavingRoom) console.error("Pet Shop greeting", error);
    }).finally(() => {
      if (generation !== this.generation) return;
      this.busy = false;
      this.g.scripting = false;
      this.freeWalk();
    });
  }

  openPrompt(): boolean {
    if (!petActivitiesOpen(this.g.save) || !this.ready || !this.prompt) return false;
    this.click(this.prompt);
    return true;
  }

  private release(id: PetId) {
    const pet = this.cards.get(id);
    if (!pet || pet.route) return;
    pet.route = buildPetExitRoute(id, petShopLayout.plots, this.g.petShop.nav, this.g.petShop.door).points;
    pet.next = 1;
    const a = pet.route[0], b = pet.route[1];
    pet.exitDistance = Math.hypot(b.x - a.x, b.z - a.z);
    pet.pause = 0;
    this.neko.release(id);
    this.prompt = null;
    this.g.hud.setTownSpotPrompt(null);
  }

  private finish(id: PetId) {
    if (finishPetRelease(this.g.save.postgame.pets, id, pendingExits)) this.save();
    this.cards.delete(id);
    // Released enclosures settle open, including on subsequent visits.
    this.g.petShop.setEnclosureDoor(id, 1);
  }

  update(dt: number, t: number) {
    if (!this.active) return;
    let nearest: PetId | null = null;
    let distance = 1.25;
    let atRoomDoor = this.g.petFollow.nearShopDoor();
    for (const id of PET_IDS) {
      const pet = this.cards.get(id);
      if (!pet?.route && this.ready && petActivitiesOpen(this.g.save)) {
        const at = petShopLayout.cages[id].front;
        const d = Math.hypot(this.g.player.position.x - at.x, this.g.player.position.z - at.z);
        if (d < distance) { nearest = id; distance = d; }
      }
      if (!pet) continue;
      const card = pet.card;
      if (pet.route) {
        pet.door = Math.min(1, pet.door + dt * 1.8);
        this.g.petShop.setEnclosureDoor(id, pet.door);
        const p = card.root.position;
        const doorDistance = Math.hypot(p.x - this.g.petShop.door.x, p.z - this.g.petShop.door.z);
        if (doorDistance < 1.5) atRoomDoor = true;
        if (pet.door === 1 && (pet.pause -= dt) <= 0) {
          const target = pet.route[pet.next];
          const dx = target.x - p.x, dz = target.z - p.z;
          const dist = Math.hypot(dx, dz);
          const speed = doorDistance < 0.65 && this.roomDoor < 0.95 ? 0 : id === "bird" ? 1.1 : id === "snake" ? 0.65 : 0.85;
          const step = Math.min(dist, dt * speed);
          if (dist > 0) { p.x += dx / dist * step; p.z += dz / dist * step; }
          const floorY = id === "bird" ? 0.4 : 0.05;
          p.y = pet.next === 1 ? floorY + (pet.baseY - floorY) * Math.max(0, (dist - step) / pet.exitDistance) : floorY;
          if (step === dist) {
            pet.next++;
            pet.pause = 0.35;
            // The route ends at the doorway; if nav snapped its last point short, the end still releases.
            if (pet.next >= pet.route.length) { this.finish(id); continue; }
          }
        }
      } else if (pet.door > 0) {
        pet.door = Math.max(0, pet.door - dt * 1.8);
        this.g.petShop.setEnclosureDoor(id, pet.door);
      }
      const p = card.root.position;
      card.root.rotation.y = Math.atan2(this.g.engine.camPos.x - p.x, this.g.engine.camPos.z - p.z);
      card.inner.position.y = id === "snake" ? 0 : Math.abs(Math.sin(t * (pet.route ? 7 : 2.5))) * 0.025;
      card.inner.rotation.z = Math.sin(t * (id === "snake" ? 2.5 : 3)) * (id === "snake" ? 0.035 : 0.02);
    }
    this.roomDoor = Math.max(0, Math.min(1, this.roomDoor + dt * (atRoomDoor ? 2.5 : -2)));
    this.g.petShop.setDoor(this.roomDoor);
    this.prompt = nearest;
    if (nearest) {
      const at = petShopLayout.cages[nearest].door;
      this.projected.set(at.x, 1.2, at.z).project(this.g.engine.camera);
      this.screen.x = (this.projected.x + 1) * 0.5 * window.innerWidth;
      this.screen.y = (1 - this.projected.y) * 0.5 * window.innerHeight;
      const saved = this.g.save.postgame.pets[nearest];
      const action = cageAction(this.g.save.postgame.pets, this.g.petFollow.inShop(nearest) ? nearest : null, nearest);
      this.g.hud.setTownSpotPrompt(this.projected.z <= 1 ? this.screen : null, action);
      this.pencil.hidden = this.projected.z > 1 || !saved.art;
      this.pencil.dataset.pet = nearest;
    } else {
      this.g.hud.setTownSpotPrompt(null);
      this.pencil.hidden = true;
    }
    let exiting = false;
    for (const id of PET_IDS) if (this.cards.get(id)?.route) { exiting = true; break; }
    this.neko.update(dt, exiting);
  }

  state() {
    return {
      pets: Object.fromEntries(PET_IDS.map((id) => {
        const saved = this.g.save.postgame.pets[id], pet = this.cards.get(id);
        return [id, { state: petState(this.g.save.postgame.pets, this.g.petFollow.following, id), drawn: !!saved.art,
          released: saved.released, inRoom: !!pet || this.g.petFollow.inShop(id), walking: !!pet?.route,
          doorOpen: pet?.door ?? (saved.released ? 1 : 0) }];
      })),
      prompt: this.prompt,
      following: this.g.petFollow.following,
      neko: this.neko.state()
    };
  }
}
