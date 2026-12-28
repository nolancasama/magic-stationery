import { Mesh, type BufferGeometry, type Object3D } from "three";
import { registerGuestSpeaker } from "../../ui/dialogue.ts";
import { Character } from "../../world/characters.ts";
import type { ResidentInstance, Story, StoryContext, StoryEngineOptions, StoryMarker, StoryProgress } from "./types.ts";
import { summerAvailable, summerBorrowedResident } from "./summer/progress.ts";
import { autumnAvailable, autumnBorrowedResident } from "./autumn/progress.ts";
import { winterAvailable, winterBorrowedResident } from "./winter/progress.ts";

/** Handles resident lifecycle and story progress; the expansion owns the activity/input lock. */
export class StoryEngine {
  private readonly residents = new Map<string, ResidentInstance>();
  private readonly contexts = new Map<string, StoryContext>();
  private readonly unregister: (() => void)[] = [];
  private interacting: string | null = null;
  private syncing = false;
  private busy = false;

  constructor(private readonly stories: readonly Story[], private readonly options: StoryEngineOptions) {
    for (const story of stories) {
      if (this.contexts.has(story.id)) throw new Error(`Duplicate Seasons story: ${story.id}`);
      this.contexts.set(story.id, this.context(story));
      for (const def of story.residents) {
        if (this.residents.has(def.id)) throw new Error(`Duplicate Seasons resident: ${def.id}`);
        const character = new Character(def.look);
        character.root.name = `seasons-resident-${def.id}`;
        character.place(def.home.x, def.home.z, def.home.heading);
        character.collide = (x, z, r) => options.town.nav.collides(x, z, r);
        character.router = (ax, az, bx, bz) => options.town.nav.route(ax, az, bx, bz);
        character.speed = 0.65;
        this.unregister.push(registerGuestSpeaker(def.id, { name: def.name, look: def.look, voice: def.voice }));
        this.residents.set(def.id, { def, character, story, root: character.root, nextStroll: 4 + this.residents.size, active: false });
      }
    }
    this.sync();
  }

  private progress(storyId: string): StoryProgress {
    return this.options.save().stories[storyId] ??= { stage: "start", done: false };
  }

  private context(story: Story): StoryContext {
    const engine = this;
    const o = this.options;
    return {
      g: o.g, town: o.town,
      get save() { return o.save(); },
      get season() { return o.season(); },
      get weather() { return o.weather(); },
      get progress() { return engine.progress(story.id); },
      get busy() { return engine.busy || engine.interacting !== null; },
      resident: (id) => engine.resident(id),
      say: (speaker, en, ja) => o.say(speaker, en, ja),
      ask: (spec) => o.ask(spec),
      setStage(stage, data) {
        const progress = engine.progress(story.id);
        progress.stage = stage;
        if (data !== undefined) progress.data = data;
        o.persist();
        engine.sync();
      },
      complete() {
        const progress = engine.progress(story.id);
        progress.done = true;
        progress.stage = "complete";
        o.persist();
        engine.sync();
      },
      persist: () => o.persist(),
      requestWeather: (kind, request) => o.requestWeather(kind, request),
      cinematic: (views, hold, action) => action ? o.cinematic(views, hold, action) : o.cinematic(views, hold),
      scene: (action) => o.scene(action),
      setWeather: (kind) => o.setWeather(kind)
    };
  }

  resident(id: string): Character {
    const resident = this.residents.get(id);
    if (!resident) throw new Error(`Unknown Seasons resident: ${id}`);
    return resident.character;
  }

  private borrowed(id: string) {
    return summerBorrowedResident(this.options.season(), this.options.save(), id)
      || autumnBorrowedResident(this.options.season(), this.options.save(), id)
      || winterBorrowedResident(this.options.season(), this.options.save(), id);
  }

  /** Which seasonal story drives a borrowed resident now. */
  private borrower(id: string) {
    const season = this.options.season(), save = this.options.save();
    return winterBorrowedResident(season, save, id) ? "winter" : autumnBorrowedResident(season, save, id) ? "autumn" : "summer";
  }

  private fromScenery(resident: ResidentInstance) {
    return resident.def.interactFromScenery && !this.borrowed(resident.def.id);
  }

  roots(): Object3D[] {
    return [...this.residents.values()].filter((resident) => resident.active && resident.root.visible && !this.fromScenery(resident))
      .map((resident) => resident.root);
  }

  activeCharacters(): Character[] {
    return [...this.residents.values()].filter((resident) => resident.active).map((resident) => resident.character);
  }

  hit(object: Object3D): string | null {
    for (let node: Object3D | null = object; node; node = node.parent) {
      for (const [id, resident] of this.residents) {
        if (resident.active && resident.root.visible && !this.fromScenery(resident) && node === resident.root) return id;
      }
    }
    return null;
  }

  sync() {
    if (this.syncing) return;
    this.syncing = true;
    try {
      // Release summer swimmers and clothes (and autumn scarves) before other routines take over their characters.
      const season = this.options.season(), save = this.options.save();
      const leaving = this.stories.filter((story) => (story.id === "summer" && !summerAvailable(season, save))
        || (story.id === "autumn" && !autumnAvailable(season, save)) || (story.id === "winter" && !winterAvailable(season, save)));
      for (const story of leaving) story.sync?.(this.contexts.get(story.id)!);
      // A sync hook may initialize its stage. Refresh residents after all hooks have run.
      for (const story of this.stories) {
        if (!leaving.includes(story)) story.sync?.(this.contexts.get(story.id)!);
      }
      for (const story of this.stories) {
        const ctx = this.contexts.get(story.id)!;
        const available = story.available(ctx);
        for (const def of story.residents) {
          const resident = this.residents.get(def.id)!;
          const active = this.borrowed(def.id) || (available && (!def.seasons || def.seasons.includes(ctx.season))
            && (story.residentActive?.(ctx, def.id) ?? true));
          if (active && !resident.active) this.options.town.scene.add(resident.root);
          if (!active && resident.active) { resident.character.stop(); resident.root.removeFromParent(); }
          resident.active = active;
        }
      }
    } finally { this.syncing = false; }
  }

  markerRequests(): StoryMarker[] {
    const markers: StoryMarker[] = [];
    for (const story of this.stories) {
      const ctx = this.contexts.get(story.id)!;
      if (!story.available(ctx)) continue;
      const primary = story.marker(ctx);
      const ids = new Set([...(primary ? [primary] : []), ...(story.extraMarkers?.(ctx) ?? [])]);
      for (const id of ids) {
        const resident = this.residents.get(id);
        if (!resident?.active || !resident.root.visible) continue;
        markers.push({ storyId: story.id, residentId: resident.def.id, character: resident.character,
          name: resident.def.name, request: story.request?.(ctx) ?? resident.def.request });
      }
    }
    return markers;
  }

  /** The first available story's interim objective (only used when no story has a marker). */
  hint(): { en: string; ja: string } | null {
    for (const story of this.stories) {
      const ctx = this.contexts.get(story.id)!;
      if (!story.available(ctx)) continue;
      const hint = story.hint?.(ctx);
      if (hint) return hint;
    }
    return null;
  }

  async run(residentId: string, storyId?: string) {
    const resident = this.residents.get(residentId);
    if (!resident?.active || this.interacting) return;
    this.interacting = residentId;
    if (!this.fromScenery(resident)) {
      resident.character.stop();
      resident.character.holdPosition = true;
    }
    const owner = storyId ?? (this.borrowed(residentId) ? this.borrower(residentId) : resident.story.id);
    const story = this.stories.find((entry) => entry.id === owner) ?? resident.story;
    try { await story.run(this.contexts.get(story.id)!, residentId); }
    finally {
      resident.character.holdPosition = false;
      this.interacting = null;
      this.sync();
    }
  }

  update(dt: number, busy = false) {
    this.busy = busy;
    for (const resident of this.residents.values()) {
      if (!resident.active) continue;
      const character = resident.character;
      if (resident.def.interactFromScenery && !character.root.visible) continue;
      if (!busy && !this.interacting && !character.holdPosition && resident.def.stroll !== false) {
        resident.nextStroll -= dt;
        if (resident.nextStroll <= 0 && !character.moving) {
          resident.nextStroll = 7 + Math.random() * 6;
          const angle = Math.random() * Math.PI * 2;
          const x = resident.def.home.x + Math.cos(angle) * 0.65;
          const z = resident.def.home.z + Math.sin(angle) * 0.65;
          if (!this.options.town.nav.collides(x, z, character.radius)) void character.go(x, z);
        }
      }
      character.update(dt);
    }
    for (const story of this.stories) {
      const ctx = this.contexts.get(story.id)!;
      if (story.available(ctx)) story.update?.(ctx, dt);
    }
  }

  private availableStories() {
    return this.stories.filter((story) => story.available(this.contexts.get(story.id)!)).map((story) => ({ story, ctx: this.contexts.get(story.id)! }));
  }

  valleyOpen() { return this.availableStories().some(({ story, ctx }) => story.valleyOpen?.(ctx) ?? false); }
  enterValley() { for (const { story, ctx } of this.availableStories()) story.enterValley?.(ctx); }
  leaveValley() { for (const { story, ctx } of this.availableStories()) story.leaveValley?.(ctx); }
  valleyUpdate(dt: number, busy: boolean) {
    this.busy = busy;
    for (const { story, ctx } of this.availableStories()) story.valleyUpdate?.(ctx, dt);
  }
  /** The winter lodge (2026-12-28): the same hooks as the valley, for the lodge interior. */
  enterLodge() { for (const { story, ctx } of this.availableStories()) story.enterLodge?.(ctx); }
  leaveLodge() { for (const { story, ctx } of this.availableStories()) story.leaveLodge?.(ctx); }
  lodgeUpdate(dt: number, busy: boolean) {
    this.busy = busy;
    for (const { story, ctx } of this.availableStories()) story.lodgeUpdate?.(ctx, dt);
  }
  /** The first story with a resident to greet the child on entering the lodge. */
  lodgeArrival(): { residentId: string; storyId: string } | null {
    for (const { story, ctx } of this.availableStories()) {
      const id = story.lodgeArrival?.(ctx);
      if (id) return { residentId: id, storyId: story.id };
    }
    return null;
  }
  /** The first story with a resident to greet the child on arrival in the valley. */
  valleyArrival(): { residentId: string; storyId: string } | null {
    for (const { story, ctx } of this.availableStories()) {
      const id = story.valleyArrival?.(ctx);
      if (id) return { residentId: id, storyId: story.id };
    }
    return null;
  }

  sceneryTargets(): Object3D[] {
    return this.availableStories().flatMap(({ story, ctx }) => story.sceneryTargets?.(ctx) ?? []);
  }

  /** Run the story that owns a tapped scenery object; false when none does. */
  async clickScenery(object: Object3D): Promise<boolean> {
    for (const { story, ctx } of this.availableStories()) {
      const targets = story.sceneryTargets?.(ctx) ?? [];
      for (let node: Object3D | null = object; node; node = node.parent) {
        if (!targets.includes(node)) continue;
        this.interacting = `scenery:${story.id}`;
        try { await story.clickScenery?.(ctx, node); }
        finally { this.interacting = null; this.sync(); }
        return true;
      }
    }
    return false;
  }

  debugSetStage(storyId: string, stage: string, data?: Record<string, unknown>): boolean {
    if (!this.contexts.has(storyId) || !stage.trim() || stage.length > 80 || this.interacting) return false;
    this.options.save().stories[storyId] = { stage, done: stage === "complete", ...(data === undefined ? {} : { data }) };
    this.options.persist();
    this.sync();
    return true;
  }

  state() {
    return this.stories.map((story) => {
      const ctx = this.contexts.get(story.id)!;
      const marker = story.available(ctx) ? story.marker(ctx) : null;
      const resident = marker ? this.residents.get(marker) : null;
      const progress = this.options.save().stories[story.id];
      const activity = story.activityState?.(ctx);
      return { id: story.id, stage: progress?.stage ?? "start", done: progress?.done ?? false,
        marker: resident?.active && resident.root.visible ? marker : null, ...(activity && { activity }) };
    });
  }

  dispose() {
    for (const story of this.stories) story.dispose?.(this.contexts.get(story.id)!);
    for (const resident of this.residents.values()) {
      resident.character.stop();
      resident.root.removeFromParent();
      const geometries = new Set<BufferGeometry>();
      resident.character.model.traverse((object) => { if (object instanceof Mesh) geometries.add(object.geometry); });
      geometries.forEach((geometry) => geometry.dispose());
    }
    for (const unregister of this.unregister) unregister();
    this.residents.clear();
    this.contexts.clear();
  }
}
