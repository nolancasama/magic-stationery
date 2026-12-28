/**
 * The game controller: owns the engine, the places, the cast, the UI and the
 * recogniser, and offers the shared helpers every level script uses
 * (say / ask / yesNo / waitSlot / drawFor / restore / npcEnter ...).
 * Level scripts (levels/*.ts) contain only content and order.
 */
import * as THREE from "three";
import { audio } from "../audio/audio.ts";
import { music } from "../audio/music.ts";
import { INK, dominantCrayon, strokesOf, type Crayon, type Drawing } from "../draw/drawing.ts";
import { buildMagicPen } from "../objects/stationery.ts";
import type { Made } from "../objects/made.ts";
import { WORD_KINDS, buildSurprise } from "../objects/registry.ts";
import { copyFrom, flySketch, materialize, poof } from "../objects/transform.ts";
import { ENTRANCES, behaviourOf, bringToLife, buildLiving, fitFor, play as playLiving, type Fit, type Living } from "../objects/living.ts";
import { artFromDrawing, uprightArt, type Art } from "../draw/art.ts";
import { artMode } from "./config.ts";
import { judge, liveGuess, POLICY, type Verdict } from "../recognition/policy.ts";
import { AttemptTracker } from "../recognition/attempts.ts";
import type { Recognizer } from "../recognition/recognizer.ts";
import { exampleFor } from "../recognition/examples.ts";
import { WORDS, withArticle, wordWithArticle, type TargetId, type WordId } from "../recognition/vocab.ts";
import { hasMinimumInk, simplifyLikeQuickDraw } from "../recognition/strokes.ts";
import { PHRASES, type PhraseId } from "../speech/phrases.ts";
import { tts } from "../speech/tts.ts";
import { AskPrompt, type AskSpec } from "../ui/ask.ts";
import { Dialogue, plain, type Speaker } from "../ui/dialogue.ts";
import { h } from "../ui/dom.ts";
import { DrawPanel, type FreeDrawing, type PaperSpec } from "../ui/drawPanel.ts";
import { Hud } from "../ui/hud.ts";
import { chooseShirt, normalizeBodyClothes, toggleWardrobeReward, Wardrobe } from "../ui/wardrobe.ts";
import { placeLabel, settingsDialog } from "../ui/screens.ts";
import { PENNY_SPOT, StoreArea } from "../world/areas/store.ts";
import { createDoorHotspot, doorHeading, doorInside, doorOutside, positionDoorHotspot, type RoomArea, type Slot, type Spot, type View } from "../world/areas/room.ts";
import { ClassroomArea } from "../world/areas/classroom.ts";
import { ZooArea } from "../world/areas/zoo.ts";
import { PANDA_FIT } from "../world/areas/zooLayout.ts";
import { MarketArea } from "../world/areas/market.ts";
import { GymArea } from "../world/areas/gym.ts";
import { ToyStoreArea } from "../world/areas/toyStore.ts";
import { GraphicsArea } from "../world/areas/graphics.ts";
import { BookstoreArea } from "../world/areas/bookstore.ts";
import { PetShopArea } from "../world/areas/petShop.ts";
import { PetShopActivity } from "./petShopActivity.ts";
import { PetFollow } from "./petFollow.ts";
import { TownArea, type PlaceId } from "../world/areas/town.ts";
import { FOLLOW as TOWN_FOLLOW, MAP_VIEW as TOWN_MAP, SPAWN as TOWN_SPAWN, STROLL as TOWN_STROLL, OWNER_STATIONS, SHRINE, type P2 } from "../world/areas/townLayout.ts";
import { freeSeats, releaseSeat, reserveSeat, seatById, sitPoint } from "../world/town/seats.ts";
import { awayCount, chooseOuting, OWNER_LIFE, shouldReturn, type OwnerState, type Outing } from "./town/ownerLife.ts";
import { sparkleSpots, TownSparkles } from "./town/sparkles.ts";
import { bodyBlocked, routeAroundBus } from "./town/bus.ts";
import { GLYPH_POLICY, glyphExample, glyphName, glyphNameJa, glyphScore, judgeGlyph, splitGlyphs, type GlyphVerdict } from "../recognition/glyphs.ts";
import { Character, type Pose } from "../world/characters.ts";
import { Effects } from "../world/effects.ts";
import { Engine } from "../world/engine.ts";
import { worldUniforms } from "../world/materials.ts";
import { animate, arc, ease, wait } from "../world/tween.ts";
import { STAGE_MS, STAGE_R, inStage, pickAside, stageWalk, type P as StagePoint } from "./staging.ts";
import { ObstructionFade } from "./obstruction.ts";
import { CAST, syncTaroBag, type CastId } from "./cast.ts";
import { canUseDoorShortcut, DOOR_CLICK_DISTANCE, movingTowardDoor, TOWN_DOOR_APPROACH, TOWN_DOOR_RESET, updateDoorExit, type DoorExitState } from "./doorExit.ts";
import { isBuilt, isOpen } from "./levels/index.ts";
import { townGuide, townGuideSuggestion } from "./townGuide.ts";
import { schoolClockTime } from "./schoolClock.ts";
import { discoveries } from "./discovery.ts";
import { worldRestoration } from "./progress.ts";
import { SPOT_IDS, bookstoreUnits, spotRestored, type FlowerBook } from "./postgame.ts";
import { PET_IDS, petsDrawn } from "./pets.ts";
import { createTownSpots, type TownSpot, type TownSpotId } from "./townSpots.ts";
import { TOWN_ACTIVITIES, TOWN_ACTIVITY_MODULES, TOWN_ACTIVITY_NAMES } from "./town/activities.ts";
import * as townPets from "./town/pets.ts";
import { pickTalk, rewardExtras, SHOP_APRON_COLOR, TOWN_TALK } from "./afterTalk.ts";
import { followSignals, Visit } from "./visit.ts";
import { shopMenu } from "./toys/shopMenu.ts";
import { clearTownCarry, dressCast, dressPlayer, syncClassroomDecor, syncGraphicsDisplays, syncToyDisplays, syncTownDecor } from "./shopDecor.ts";
import type { SeasonsExpansion } from "../seasons/seasons.ts";
import {
  festivalOpen,
  mainStoryDone,
  newShops,
  middleOpen,
  postGameOpen,
  petShopOpen,
  GLYPH_CHARS,
  GYM_SLOT_KEYS,
  GYM_STEPS,
  gymUnits,
  TOY_STEPS,
  toyUnits,
  GRAPHICS_STEPS,
  graphicsUnits,
  MARKET_SLOT_KEYS,
  MARKET_STEPS,
  marketUnits,
  SCHOOL_SLOT_KEYS,
  SCHOOL_STEPS,
  ZOO_SLOT_KEYS,
  ZOO_STEPS,
  zooUnits,
  STORE_STEPS,
  SLOT_KEYS,
  expandSlotSave,
  load,
  placeProgress,
  saveFlowerBook,
  schoolUnits,
  listEn,
  store as persist,
  unlockReward,
  type GlyphKey,
  type SaveData,
  type SlotSave,
  type Step,
} from "./save.ts";

export type NpcId = Exclude<CastId, "player" | "pen">;
/** Non-slot rooms keep their hosts inside and stay open after their scripts return. */
export const FREE_ROOM_PLACES = ["books", "pets"] as const;
type FreeRoomPlace = typeof FREE_ROOM_PLACES[number];
export function isFreeRoomPlace(place: PlaceId): place is FreeRoomPlace {
  return (FREE_ROOM_PLACES as readonly PlaceId[]).includes(place);
}
/** Rooms with an optional after-talk challenge. */
export type RoomPlace = Exclude<PlaceId, FreeRoomPlace>;
export const ROOM_PLACES: PlaceId[] = ["store", "school", "zoo", "market", "gym", "toys", "graphics", "books", "pets"];
/** sessionStorage flag: the page was reloaded by New Game and starts without the title (once). */
export const AUTO_START_KEY = "ms-auto-start";

/** Read and clear the New Game auto-start flag. */
export function takeAutoStart(): boolean {
  try {
    const on = window.sessionStorage.getItem(AUTO_START_KEY) === "1";
    window.sessionStorage.removeItem(AUTO_START_KEY);
    return on;
  } catch {
    return false;
  }
}
export const HOSTS: Record<PlaceId, NpcId> = { store: "penny", school: "mori", zoo: "oka", market: "green", gym: "kato", toys: "tomo", graphics: "iro", books: "shiori", pets: "neko" };
const ROOM_STEPS: Record<RoomPlace, readonly Step[]> = {
  store: STORE_STEPS, school: SCHOOL_STEPS, zoo: ZOO_STEPS, market: MARKET_STEPS, gym: GYM_STEPS, toys: TOY_STEPS, graphics: GRAPHICS_STEPS
};
const CLASSMATES: readonly NpcId[] = ["ken", "yui", "taro"];
/** Where a visitor stands before the shrine: on the approach, just inside the torii. */
const SHRINE_STAND: P2 = { x: SHRINE.x, z: SHRINE.z + 1.4 };

interface AfterTalkSession {
  id: NpcId;
  controller: AbortController;
  phase: "approaching" | "line" | "answer" | "reward" | "thanks";
  seatedHeading: number | null;
  resumeFollow: boolean;
  /** The place's host (turns back to the counter afterwards). */
  host: boolean;
}

export interface WriteOutcome {
  /** One drawing per character written (two for "12"). */
  drawings: Drawing[];
  rect: DOMRect;
  how: "model" | "assist" | "nomodel";
}

export interface DrawOutcome {
  drawing: Drawing;
  rect: DOMRect;
  crayon: Crayon | null;
  how: "model" | "rule" | "assist" | "nomodel";
}

export interface DrawOptions {
  firstTime?: boolean;
  /** Help level at the first attempt (the ladder can raise it). */
  help?: number;
  starColor?: string | null;
  color?: string;
  /** The colour asked for (crayon task). */
  colorWord?: Crayon | null;
  /** The product's colour under the drawing (toy store / graphics shop). */
  paper?: PaperSpec;
  /** Postgame checks (2026-12-04): no acceptance on misses alone, no surprise scene; the outline hint helps. */
  strict?: boolean;
  /** Let the caller end the drawing instead of waiting at the slot again. */
  allowCancel?: true;
  /**
   * What the accepted drawing is celebrated as, instead of the target word (2026-12-06: the
   * plush says "Rabbit!" rather than "Animal!"). Return null for a neutral "Great".
   */
  celebrateAs?: (drawing: Drawing) => string | null;
}

/** A local picture prompt using the shared drawing loop without a world-object slot. */
export interface GuidedDrawingTarget {
  en: string;
  ja: string;
  name: string;
  promptJa: string;
  example: Drawing | null;
  reference: string;
  judge: ((strokes: ReturnType<typeof strokesOf>) => Verdict) | null;
}

/** Copy colours used when the magic fills a display. */
const COPY_TINTS: Partial<Record<WordId, (string | null)[]>> = {
  pencil: ["#64b5f6", "#81c784"],
  eraser: ["#ef5350", "#66bb6a"],
  scissors: ["#42a5f5"],
  ruler: ["#80deea", "#ffab91"],
  book: ["#42a5f5", "#66bb6a", "#ffa726", "#ab47bc", "#ef5350"],
  notebook: ["#81c784", "#ffb74d"],
  schoolbag: ["#263238", "#6d4c41"],
  desk: ["#d9a86c", "#c8955a", "#e0b47c"],
  chair: ["#d9a86c", "#c8955a", "#e0b47c"],
  apple: ["#e53935", "#7cb342", "#c62828", "#fdd835"],
  milk: ["#42a5f5", "#ef5350", "#66bb6a"]
};

/** How the child's drawing is shown in each display (drawing mode). */
const uprightDisplayArt = new WeakMap<Art, Art>();
const DISPLAY: Record<WordId, { fit: Fit; upright?: boolean; hinge?: boolean; entrance: keyof typeof ENTRANCES; tilt: number }> = {
  pencil: { fit: { w: 0.16, h: 0.5 }, upright: true, entrance: "spin", tilt: 0 },
  pen: { fit: { w: 0.16, h: 0.5 }, upright: true, entrance: "spin", tilt: 0 },
  crayon: { fit: { w: 0.12, h: 0.34 }, upright: true, entrance: "drop", tilt: -0.18 },
  ruler: { fit: { w: 0.16, h: 0.66 }, upright: true, entrance: "spin", tilt: 0 },
  eraser: { fit: { w: 0.3, h: 0.2 }, entrance: "bounce", tilt: 0 },
  scissors: { fit: { w: 0.32, h: 0.44 }, hinge: true, entrance: "snip", tilt: 0 },
  book: { fit: { w: 0.3, h: 0.4 }, hinge: true, entrance: "book", tilt: -0.16 },
  // Leans back at the notebook board's slope (store NOTEBOOK_SLOPE: pi/2 - 0.95).
  notebook: { fit: { w: 0.34, h: 0.38 }, entrance: "flutter", tilt: -(Math.PI / 2 - 0.95) },
  schoolbag: { fit: { w: 0.5, h: 0.55 }, entrance: "hop", tilt: 0 },
  desk: { fit: { w: 0.85, h: 0.68 }, entrance: "bounce", tilt: 0 },
  elephant: { fit: { w: 2.55, h: 2.0 }, entrance: "hop", tilt: 0 },
  monkey: { fit: { w: 0.6, h: 0.66 }, entrance: "hop", tilt: 0 },
  panda: { fit: PANDA_FIT, entrance: "hop", tilt: 0 },
  penguin: { fit: { w: 0.42, h: 0.58 }, entrance: "hop", tilt: 0 },
  banana: { fit: { w: 0.26, h: 0.22 }, entrance: "drop", tilt: 0 },
  bamboo: { fit: { w: 0.34, h: 1.5 }, upright: true, entrance: "spin", tilt: 0 },
  chair: { fit: { w: 0.5, h: 0.78 }, entrance: "hop", tilt: 0 },
  // The supermarket's food: a little bigger than life so it reads from the overview camera.
  apple: { fit: { w: 0.26, h: 0.26 }, entrance: "bounce", tilt: 0 },
  orange: { fit: { w: 0.26, h: 0.26 }, entrance: "bounce", tilt: 0 },
  tomato: { fit: { w: 0.26, h: 0.24 }, entrance: "bounce", tilt: 0 },
  carrot: { fit: { w: 0.16, h: 0.4 }, upright: true, entrance: "drop", tilt: 0 },
  egg: { fit: { w: 0.15, h: 0.2 }, entrance: "drop", tilt: 0 },
  milk: { fit: { w: 0.24, h: 0.36 }, entrance: "hop", tilt: 0 },
  // The gym's equipment.
  soccerBall: { fit: { w: 0.3, h: 0.3 }, entrance: "bounce", tilt: 0 },
  basketball: { fit: { w: 0.3, h: 0.3 }, entrance: "bounce", tilt: 0 },
  hoop: { fit: { w: 0.5, h: 0.5 }, entrance: "drop", tilt: 0 },
  racket: { fit: { w: 0.3, h: 0.62 }, upright: true, entrance: "spin", tilt: 0 },
  bat: { fit: { w: 0.14, h: 0.8 }, upright: true, entrance: "spin", tilt: 0 }
};

/**
 * Where the hand grips each held object, as a fraction of its length from its
 * origin end (models and drawings both stand on their origin, +y up). `flip`
 * points the origin end forward (the magic pen's tip).
 */
const GRIPS: Partial<Record<WordId | "magicPen", { grip: number; flip?: boolean }>> = {
  pencil: { grip: 0.32 },
  pen: { grip: 0.32 },
  crayon: { grip: 0.38 },
  ruler: { grip: 0.14 },
  eraser: { grip: 0.5 },
  scissors: { grip: 0.25 },
  book: { grip: 0.12 },
  notebook: { grip: 0.12 },
  schoolbag: { grip: 0.85 },
  magicPen: { grip: 0.28, flip: true },
  banana: { grip: 0.5 },
  bamboo: { grip: 0.3 },
  racket: { grip: 0.14 },
  bat: { grip: 0.12 }
};

const WORD_SLOT: Partial<Record<WordId, string>> = {
  pencil: "pencilCup", eraser: "erasers", scissors: "scissors", ruler: "rulers", crayon: "crayons", book: "books", notebook: "notebooks", schoolbag: "schoolbags", desk: "desks", chair: "chairs",
  elephant: "elephants", monkey: "monkeys", panda: "pandas", penguin: "penguins", banana: "bananas", bamboo: "bamboo",
  apple: "apples", orange: "oranges", tomato: "tomatoes", carrot: "carrots", egg: "eggs", milk: "milk",
  soccerBall: "soccerBalls", basketball: "basketballs", hoop: "hoops", racket: "rackets", bat: "bats"
};

export class Game {
  readonly engine: Engine;
  readonly effects = new Effects();
  readonly store = new StoreArea();
  readonly town = new TownArea();
  seasons: SeasonsExpansion | null = null;
  /** A level room's outdoor cutaway is showing the town scene (see cutaway.ts). */
  cutaway = false;
  /** A town activity's own camera (2026-12-04); null = follow the player. */
  townView: View | null = null;
  readonly ui: HTMLDivElement;
  readonly hud: Hud;
  private readonly wardrobe: Wardrobe;
  readonly dialogue: Dialogue;
  readonly asker: AskPrompt;
  readonly draw: DrawPanel;
  readonly player: Character;
  readonly cast: Record<NpcId, Character>;
  readonly storage: Storage | null;
  save: SaveData;
  recognizer: Recognizer | null = null;
  /** Digits and letters (Level 2). */
  glyphs: Recognizer | null = null;
  area: PlaceId | "town" | null = null;
  /** The level room the player is in (or was last in). */
  room: RoomArea = this.store;
  place: PlaceId = "store";
  /** Frozen for this visit: completion during the visit leaves the host indoors. Never saved. */
  hostAway = false;
  private schoolArea: ClassroomArea | null = null;
  private zooArea: ZooArea | null = null;
  private marketArea: MarketArea | null = null;
  private gymArea: GymArea | null = null;
  private toyArea: ToyStoreArea | null = null;
  private graphicsArea: GraphicsArea | null = null;
  private bookstoreArea: BookstoreArea | null = null;
  private petShopArea: PetShopArea | null = null;
  readonly petShopActivity = new PetShopActivity(this);
  readonly petFollow = new PetFollow(this);
  private marker: THREE.Vector3 | null = null;
  /**
   * `idle`: a restored optional shop waiting for a display click in free roam (2026-12-02): people,
   * the owner included, can still be clicked and talked to while it waits.
   */
  private slotWait: { ids: string[]; resolve: (id: string) => void; pick?: boolean; idle?: boolean } | null = null;
  private pickedIndex: number | undefined;
  private pickFlight: Slot | null = null;
  private readonly characters: Character[];
  /** Read-only iteration includes any extra characters registered by a scene. */
  townCharacters(): readonly Character[] { return this.characters; }
  private readonly obstruction: ObstructionFade;
  private entrance: { id: NpcId; phase: "door" | "follow" | "custom" } | null = null;
  /** How open each room's door is, so a group's next entrance never snaps it shut first. */
  private doorOpen = new WeakMap<RoomArea, number>();
  private doorSwing = 0;
  private doorClose = 0;
  private placeWait: { resolve: (id: PlaceId) => void } | null = null;
  private townLoopStarted = false;
  private labels = new Map<PlaceId, HTMLDivElement>();
  private ambient = new Map<NpcId, symbol>();
  private ambientBusy = new Set<NpcId>();
  private fade: HTMLDivElement;
  private readonly doorHotspot = createDoorHotspot();
  private doorAnchor: THREE.Vector3 | null = null;
  private doorExit: DoorExitState = "ready";
  /** Where a scene left the player standing: the exit bubble waits until they have moved from there. */
  private readonly doorRest = new THREE.Vector3(NaN, 0, NaN);
  /** The current stay in a level room (null in town): every shared wait below ends when it does. */
  private visit: Visit | null = null;
  private askingToLeave = false;
  /** What leaving now would lose: a visitor being helped, or a finished drawing not kept yet. */
  private readonly unsaved = new Set<"visitor" | "drawing">();
  /** Things taken off displays or made for a scene: gone when the player leaves the room. */
  private readonly props = new Set<THREE.Object3D>();
  private doorWalk: Promise<boolean> | null = null;
  private townDoor: PlaceId | null = null;
  private readonly townDoorAnchor = new THREE.Vector3();
  private readonly townMovement = new THREE.Vector2();
  private readonly townSpots = createTownSpots();
  private readonly townSpotPoint = new THREE.Vector3();
  private townSpotPrompt: TownSpot | null = null;
  private townActivity: TownSpot | null = null;
  scripting = false;
  readonly events: string[] = [];
  /** The child's artwork per display: arts, and which art each place shows. */
  readonly slotArt: Partial<Record<string, { arts: Art[]; src: number[] }>> = {};
  readonly drawingMode = artMode() === "drawing";

  constructor(container: HTMLElement) {
    this.storage = (() => {
      try {
        return window.localStorage;
      } catch {
        return null;
      }
    })();
    this.save = load(this.storage);
    this.engine = new Engine(container);
    this.ui = h("div", { id: "ui" });
    container.appendChild(this.ui);
    this.applySettings();
    this.hud = new Hud(this.ui, () => this.save.settings.japanese);
    this.hud.setWorldRestoration(worldRestoration(this.save).percent);
    const changeClothes = () => {
      this.player.setAccessories(rewardExtras(this.save.rewards?.worn ?? []), SHOP_APRON_COLOR);
      dressPlayer(this.save, this.player);
      this.wardrobe.sync(this.save);
      if (!this.persist()) this.hud.say("We couldn't save your outfit. You can still wear it now!", "きがえを ほぞん できなかったよ。いまは きられるよ！");
    };
    this.wardrobe = new Wardrobe(this.ui, (id) => {
      toggleWardrobeReward(this.save, id);
      changeClothes();
    }, (index) => {
      chooseShirt(this.save, index);
      changeClothes();
    });
    this.hud.buttons.insertBefore(this.wardrobe.button, this.hud.soundBtn);
    this.dialogue = new Dialogue(this.ui);
    this.asker = new AskPrompt(this.ui, {
      micAllowed: () => this.save.settings.mic,
      japanese: () => this.save.settings.japanese,
      practice: (id) => this.save.english?.phrases[id],
      recordPractice: (id, support) => {
        // Four Seasons Town keeps its own save; its prompts never count toward ms.save.v1.
        if (this.seasons?.asking) return;
        const { phrases } = this.save.english ??= { phrases: {} };
        const record = phrases[id] ??= { full: 0, partial: 0, none: 0 };
        record[support] = Math.min(Number.MAX_SAFE_INTEGER, record[support] + 1);
        this.persist();
      }
    });
    this.draw = new DrawPanel(this.ui, {
      guess: (d) => this.guess(d),
      japanese: () => this.save.settings.japanese,
      onTouchpadToggle: (on) => {
        this.save.settings.touchpadPen = on;
        this.persist();
      },
      confirmDiscard: async () => await shopMenu(this.ui, ["Stop drawing?", "おえかきを やめる？"], [
        { value: false, test: "draw-keep", label: ["Keep drawing", "つづける"] },
        { value: true, test: "draw-stop", label: ["Stop", "やめる"] }
      ], { cancel: false }) === true
    });
    this.fade = h("div", { class: "passthrough", style: { position: "absolute", inset: "0", background: "#fff", opacity: "0", transition: "opacity .45s" } });
    this.ui.appendChild(this.fade);
    this.player = new Character(CAST.player.look);
    normalizeBodyClothes(this.save);
    if (this.save.rewards?.worn.length) this.player.setAccessories(rewardExtras(this.save.rewards.worn), SHOP_APRON_COLOR);
    this.wardrobe.sync(this.save);
    this.cast = {
      penny: new Character(CAST.penny.look),
      mori: new Character(CAST.mori.look),
      oka: new Character(CAST.oka.look),
      green: new Character(CAST.green.look),
      kato: new Character(CAST.kato.look),
      ken: new Character(CAST.ken.look),
      yui: new Character(CAST.yui.look),
      taro: new Character(CAST.taro.look),
      tomo: new Character(CAST.tomo.look),
      iro: new Character(CAST.iro.look),
      shiori: new Character(CAST.shiori.look),
      neko: new Character(CAST.neko.look),
      sato: new Character(CAST.sato.look),
      hana: new Character(CAST.hana.look)
    };
    this.cast.taro.root.addEventListener("added", () => syncTaroBag(this.cast.taro.back, this.save.store, this.drawingMode,
      undefined, (art, tint) => this.makeItem("schoolbag", 0, art, tint)));
    this.characters = [this.player, ...Object.values(this.cast)];
    dressCast(this.save, this.cast);
    dressPlayer(this.save, this.player);
    this.obstruction = new ObstructionFade(this.characters);
    this.player.onStep = () => audio.step();
    this.dialogue.onSpeaking = (who, on) => {
      const c = this.charOf(who);
      // Someone seated (on a bench, at a desk) talks without standing up.
      if (c && !c.seated) c.setBase(on ? "talk" : "idle");
      audio.duck(on);
    };
    tts.onSpeakingChange((on) => audio.duck(on));
    this.effects.setViewHeight(window.innerHeight);
    window.addEventListener("resize", () => this.effects.setViewHeight(window.innerHeight));
    this.bindInput();
    this.hud.settingsBtn.addEventListener("click", () => {
      audio.click();
      settingsDialog(this.ui, this.save.settings, () => {
        this.applySettings();
        this.persist();
      }, () => this.resetProgress());
    });
    this.hud.soundBtn.addEventListener("click", () => {
      const on = !(this.save.settings.music || this.save.settings.sfx);
      this.save.settings.music = on;
      this.save.settings.sfx = on;
      this.applySettings();
      this.persist();
      this.hud.soundBtn.textContent = on ? "🔊" : "🔇";
    });
    this.engine.onUpdate((dt, t) => this.update(dt, t));
  }

  // ------------------------------------------------------------ settings & save
  applySettings() {
    const s = this.save.settings;
    document.body.classList.toggle("hide-ja", !s.japanese);
    tts.setRate(s.slowVoice ? 0.8 : 1);
    audio.setMusicOn(s.music);
    audio.setSfxOn(s.sfx);
  }

  persist() {
    this.hud.setWorldRestoration(worldRestoration(this.save).percent);
    return persist(this.storage, this.save);
  }

  persistFlowerBook(flowers: FlowerBook) {
    const saved = saveFlowerBook(this.storage, this.save, flowers);
    this.hud.setWorldRestoration(worldRestoration(this.save).percent);
    return saved;
  }

  /** Extra people a scene brings in (the Reading Time children): updated like the cast while added. */
  addExtra(c: Character) {
    if (!this.characters.includes(c)) this.characters.push(c);
    c.obstacleCollide = (x, z, r) => this.area === "town" && c.root.parent === this.town.scene &&
      !this.seasons?.active && bodyBlocked(c, x, z, r);
  }

  removeExtra(c: Character) {
    const i = this.characters.indexOf(c);
    if (i >= 0 && !Object.values(this.cast).includes(c) && c !== this.player) this.characters.splice(i, 1);
    c.root.removeFromParent();
  }

  /** Fresh progress (settings kept), then a clean reload: the world in memory was built from the old save.
   * `autoStart` (New Game on the title) makes the reloaded page skip the title once (main.ts). */
  resetProgress(autoStart = false) {
    const settings = this.save.settings;
    this.save = load(null);
    this.save.settings = settings;
    this.persist();
    if (autoStart) {
      try { window.sessionStorage.setItem(AUTO_START_KEY, "1"); } catch { /* the title shows once more */ }
    }
    window.location.reload();
  }

  /** The classroom scene is built the first time it is needed. */
  get school(): ClassroomArea {
    return (this.schoolArea ??= new ClassroomArea());
  }

  /** The zoo scene is built the first time it is needed. */
  get zoo(): ZooArea {
    return (this.zooArea ??= new ZooArea());
  }

  /** The supermarket scene is built the first time it is needed. */
  get market(): MarketArea {
    return (this.marketArea ??= new MarketArea());
  }

  /** The gym scene is built the first time it is needed. */
  get gym(): GymArea {
    return (this.gymArea ??= new GymArea());
  }

  /** The toy store scene is built the first time it is needed. */
  get toys(): ToyStoreArea {
    return (this.toyArea ??= new ToyStoreArea());
  }

  /** The graphics shop scene is built the first time it is needed. */
  get graphics(): GraphicsArea {
    return (this.graphicsArea ??= new GraphicsArea());
  }

  get bookstore(): BookstoreArea {
    return (this.bookstoreArea ??= new BookstoreArea());
  }

  get petShop(): PetShopArea {
    return (this.petShopArea ??= new PetShopArea());
  }

  areaOf(place: PlaceId): RoomArea {
    if (place === "toys") return this.toys;
    if (place === "graphics") return this.graphics;
    if (place === "books") return this.bookstore;
    if (place === "pets") return this.petShop;
    if (place === "store") return this.store;
    if (place === "school") return this.school;
    if (place === "zoo") return this.zoo;
    return place === "market" ? this.market : this.gym;
  }

  /** The room's host: Ms. Penny in the shop, Ms. Mori in the classroom, Mr. Oka at the zoo, Mr. Green at the supermarket. */
  get host(): Character {
    return this.cast[this.hostId];
  }

  get hostId(): NpcId {
    return HOSTS[this.place];
  }

  /** Steps and saved displays of each level room. */
  private levelSave(place: PlaceId): { steps: string[]; slots: Partial<Record<string, SlotSave>>; order: readonly string[]; keys: readonly string[] } {
    if (isFreeRoomPlace(place)) return { steps: [], slots: {}, order: [], keys: [] };
    if (place === "store") return { steps: this.save.store.steps, slots: this.save.store.slots, order: STORE_STEPS, keys: SLOT_KEYS };
    if (place === "school") return { steps: this.save.school.steps, slots: this.save.school.slots, order: SCHOOL_STEPS, keys: SCHOOL_SLOT_KEYS };
    if (place === "zoo") return { steps: this.save.zoo.steps, slots: this.save.zoo.slots, order: ZOO_STEPS, keys: ZOO_SLOT_KEYS };
    if (place === "market") return { steps: this.save.market.steps, slots: this.save.market.slots, order: MARKET_STEPS, keys: MARKET_SLOT_KEYS };
    if (place === "toys") return { steps: this.save.toys.steps, slots: this.save.toys.slots, order: TOY_STEPS, keys: [] };
    if (place === "graphics") return { steps: this.save.graphics.steps, slots: this.save.graphics.slots, order: GRAPHICS_STEPS, keys: [] };
    return { steps: this.save.gym.steps, slots: this.save.gym.slots, order: GYM_STEPS, keys: GYM_SLOT_KEYS };
  }

  /** Step names are unique across levels, so a step tells its level. */
  private placeOfStep(step: Step): RoomPlace {
    if ((STORE_STEPS as Step[]).includes(step)) return "store";
    if ((SCHOOL_STEPS as Step[]).includes(step)) return "school";
    if ((ZOO_STEPS as Step[]).includes(step)) return "zoo";
    if ((TOY_STEPS as Step[]).includes(step)) return "toys";
    if ((GRAPHICS_STEPS as Step[]).includes(step)) return "graphics";
    return (MARKET_STEPS as Step[]).includes(step) ? "market" : "gym";
  }

  stepDone(step: Step): boolean {
    return this.levelSave(this.placeOfStep(step)).steps.includes(step);
  }

  completeStep(step: Step) {
    const ls = this.levelSave(this.placeOfStep(step));
    if (!ls.steps.includes(step)) ls.steps.push(step);
    ls.steps.sort((a, b) => ls.order.indexOf(a) - ls.order.indexOf(b));
    const saved = this.persist();
    this.unsaved.clear();
    this.log("step:" + step);
    if (this.area === this.place) this.updateRoomHud();
    return saved;
  }

  /** Saved displays of a room. */
  slotSaves(place: PlaceId = this.place): Partial<Record<string, SlotSave>> {
    return this.levelSave(place).slots;
  }

  slotKeys(place: PlaceId = this.place): string[] {
    return [...this.levelSave(place).keys];
  }

  slotDone(id: string): boolean {
    return ROOM_PLACES.some((p) => !!this.levelSave(p).slots[id]);
  }

  log(e: string) {
    this.events.push(e);
  }

  // ------------------------------------------------------------ frame
  /** In one of the level rooms (shop, classroom, zoo, …) rather than the town or the title. */
  private get inLevelRoom(): boolean {
    return this.area !== null && this.area !== "town";
  }

  private update(dt: number, t: number) {
    this.hud.showWorldRestoration(!!this.area && !this.seasons?.active && !this.scripting && !this.cutaway &&
      !this.townActivity && !this.draw.isOpen && !this.asker.open && this.dialogue.el.classList.contains("hidden"));
    this.effects.update(dt);
    this.updateDrive();
    if (this.seasons?.active) {
      this.petFollow.end();
      this.seasons.update(dt);
      return;
    }
    this.updateGaze(dt);
    // Every level room, not a list of names: the zoo was missing from such a list and stood frozen.
    if (this.inLevelRoom) {
      this.room.update(t);
      if (this.area === "pets") this.petShopActivity.update(dt, t);
      for (const c of this.characters) if (c.root.parent === this.room.scene) c.update(dt);
      if (this.cutaway) {
        // A level's outdoor cutaway (cutaway.ts) plays in the town scene.
        this.town.update(t);
        for (const c of [this.player, ...Object.values(this.cast)]) if (c.root.parent === this.town.scene) c.update(dt);
      }
      if (this.followingRoom === this.room) this.updateFollow(this.room);
      if (!this.cutaway) this.updateDoorBubble();
      this.updateAmbientTalkBubble();
    } else if (this.area === "town") {
      this.town.update(t);
      for (const activity of TOWN_ACTIVITY_MODULES) activity.townUpdate(this, dt);
      const { x, z } = this.player.position;
      for (const c of this.characters) if (c.root.parent === this.town.scene) c.update(dt);
      this.townMovement.set(this.player.position.x - x, this.player.position.z - z);
      if (!this.townMap) {
        if (this.townView) this.engine.focus(this.townView.pos, this.townView.look);
        else this.updateTownFollow(false);
      }
      this.updateTownPrompts();
      this.updateSparkles(dt);
      if (this.townSpotPrompt) {
        this.taroPromptOpen = false;
        this.hud.setTalkBubble(null);
      } else {
        this.updateTaroBubble();
        if (!this.taroPromptOpen) this.updateAmbientTalkBubble();
      }
      this.placeLabels();
      if (this.townMap) {
        this.hud.positionDiscoveryMarkers(({ x, z }) => this.engine.toScreen(this.labelWall.set(x, 0.9, z)));
      }
    }
    this.updateApproachBubble();
    this.petFollow.update(dt);
    this.obstruction.update(dt,this.engine.camPos, this.cutaway || !this.inLevelRoom ? this.town.scene : this.room.scene,
      this.room.slots, this.inLevelRoom && !this.cutaway && this.slotWait?.pick ? this.slotWait.ids : undefined,
      this.inLevelRoom && !this.cutaway ? this.pickFlight : null);
    if (this.marker) {
      const p = this.engine.toScreen(this.marker.clone().add(new THREE.Vector3(0, Math.sin(t * 3) * 0.03, 0)));
      this.hud.setMarker(p);
      if (Math.random() < 0.15) this.effects.twinkle(this.marker, 0.25, "#fff59d");
    } else this.hud.setMarker(null);
  }

  private labelWall = new THREE.Vector3();
  /**
   * Town labels sit on their building's roof anchor, but slide down (towards the building) rather
   * than under the top HUD row; they hide only when the building itself is off screen.
   */
  private placeLabels() {
    const hudBottom = 96;
    // Labels would float over a dialogue box or the drawing panel: hide them meanwhile.
    const covered = this.draw.isOpen || !this.dialogue.el.classList.contains("hidden");
    for (const [id, el] of this.labels) {
      const place = this.town.places[id];
      const anchor = place.label;
      const p = this.engine.toScreen(anchor);
      const wall = this.engine.toScreen(this.labelWall.copy(anchor).setY(1.6));
      const h = el.offsetHeight || 60;
      const shown = !covered && !!p && !!wall && wall.y > hudBottom + 12 && wall.y < window.innerHeight &&
        p.x > 40 && p.x < window.innerWidth - 40;
      el.style.visibility = shown ? "" : "hidden";
      if (!p || !wall) continue;
      // The label's bottom edge: at the anchor, pushed below the HUD, never below the wall point.
      const y = Math.min(Math.max(p.y, hudBottom + h), Math.max(wall.y, p.y));
      // A door-anchored label follows the entrance's own screen x: perspective tilts the vertical
      // line from the door up to the roof, so the roof anchor alone drifts off the door at an angle.
      const door = place.entrance && this.engine.toScreen(place.entrance);
      el.style.left = (door ? door.x : p.x) + "px";
      el.style.top = y + "px";
    }
  }

  // ------------------------------------------------------------ input
  /** Movement keys held (WASD and arrows). */
  private keys = new Set<"f" | "b" | "l" | "r">();

  get canInteractInSeasons(): boolean {
    return !!this.seasons?.canInteract && this.doorShortcutAllowed();
  }

  /** Free walking is allowed whenever clicking the floor would be. */
  get canWalk(): boolean {
    if (this.seasons?.active) return this.seasons.canWalk && this.doorShortcutAllowed();
    if (this.seasons?.inputLocked) return false;
    if (!this.area || this.draw.isOpen || this.asker.open) return false;
    if (this.area === "town") return !!this.placeWait && !this.taroTalk && !this.townActivity;
    return !this.scripting || !!this.slotWait;
  }

  /** A level script is waiting for a click on a display: the child can walk about, and leave. */
  private get atChoice(): boolean {
    return !!this.slotWait && !this.slotWait.pick;
  }

  private get canUseDoor(): boolean {
    return this.townLoopStarted && this.inLevelRoom && (!this.scripting || this.atChoice) && !this.visit?.leaving &&
      !this.draw.isOpen && !this.asker.open && this.fade.style.opacity === "0";
  }

  private doorDistance(): number {
    const { door } = this.room;
    const { x, z } = this.player.position;
    const inside = doorInside(door);
    return Math.hypot(x - inside.x, z - inside.z);
  }

  private doorShortcutAllowed(focus: EventTarget | null = null): boolean {
    return canUseDoorShortcut({
      dialogue: !this.dialogue.el.classList.contains("hidden"),
      speech: this.asker.open,
      drawing: this.draw.isOpen,
      modal: !!this.ui.querySelector("dialog[open], [aria-modal=true]:not([hidden]), .modal-veil:not([hidden])"),
      wardrobe: this.wardrobe.button.getAttribute("aria-expanded") === "true",
      map: this.townMap,
      scripting: this.scripting && !this.atChoice && !this.seasons?.rollingSnowball,
      afterTalk: !!this.afterTalk,
      taroTalk: !!this.taroTalk,
      transition: this.cutaway || this.fade.style.opacity !== "0",
      focus: focus instanceof HTMLElement &&
        (focus.isContentEditable || !!focus.closest("input, textarea, select, button"))
    });
  }

  private nearestTownDoor(): PlaceId | null {
    const player = this.player.position;
    let nearest: PlaceId | null = null;
    let best = Infinity;
    for (const id of ROOM_PLACES) {
      if (!isBuilt(id) || !isOpen(id, this.save)) continue;
      const { door } = this.town.places[id];
      const distance = Math.hypot(door.x - player.x, door.z - player.z);
      const limit = id === this.townDoor ? TOWN_DOOR_RESET : TOWN_DOOR_APPROACH;
      if (distance > limit || distance > best || (distance === best && id !== this.townDoor)) continue;
      nearest = id;
      best = distance;
    }
    return nearest;
  }

  /** Stars over unfinished outdoor postgame activities (hidden while one runs or a scene plays). */
  readonly sparkles = new TownSparkles();
  private updateSparkles(dt: number) {
    if (this.sparkles.group.parent !== this.town.scene) this.town.scene.add(this.sparkles.group);
    // While the player walks to a spot, only that spot's star stays (the tap's target); none once it opens.
    const approach = this.townApproach;
    if ((this.townActivity || this.scripting) && !approach) {
      this.sparkles.hideAll();
      return;
    }
    const ids = sparkleSpots(this.save, this.townSpots.map((s) => s.id)).filter((id) => !approach || id === approach);
    this.sparkles.update(dt, ids.map((id) => {
      const spot = this.townSpots.find((s) => s.id === id)!;
      const { x, z } = spot.anchor();
      return { id, x, z, height: spot.promptHeight };
    }), this.player.position);
  }

  private updateTownPrompts() {
    const ready = this.townInteractionReady;
    this.townDoor = ready ? this.nearestTownDoor() : null;
    if (this.townDoor) {
      const { door, name } = this.town.places[this.townDoor];
      const anchor = this.engine.toScreen(this.townDoorAnchor.set(door.x, 1.85, door.z));
      this.hud.setTownDoorPrompt(anchor, name);
    } else this.hud.setTownDoorPrompt(null);
    const spot = ready && !this.townDoor ? this.nearestTownSpot() : null;
    this.townSpotPrompt = spot;
    if (spot) {
      const { x, z } = spot.anchor();
      this.hud.setTownSpotPrompt(this.engine.toScreen(this.townSpotPoint.set(x, spot.promptHeight, z)), spot.prompt);
    } else this.hud.setTownSpotPrompt(null);
    townPets.updateCallPrompt(this);
  }

  /** Read-only door interaction state for browser coverage via __ms.game. */
  get doorShortcutState() {
    return { entrance: this.townDoor, exit: this.inLevelRoom && !this.hud.doorBubble.hidden };
  }

  private useDoorShortcut(e: KeyboardEvent) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || !this.doorShortcutAllowed(e.target)) return;
    if (this.seasons?.active) return;
    if (this.area === "pets" && !e.repeat && this.petShopActivity.openPrompt()) {
      e.preventDefault();
      return;
    }
    if (this.area === "town" && townPets.callPrompt()) {
      e.preventDefault();
      if (!e.repeat) void this.petFollow.call(townPets.callPrompt()!);
      return;
    }
    if (this.area === "town" && this.placeWait) {
      const id = this.nearestTownDoor();
      const spot = id ? null : this.nearestTownSpot();
      if (spot) {
        e.preventDefault();
        if (!e.repeat) void this.runTownActivity(spot);
        return;
      }
      if (!id) return;
      e.preventDefault();
      const { x, z } = this.player.position;
      const { door } = this.town.places[id];
      const movement = this.keys.size && this.player.drive.lengthSq() ? this.player.drive : this.townMovement;
      if (!e.repeat && movingTowardDoor(movement.x, movement.y, door.x - x, door.z - z)) this.enterTownBuilding(id);
    } else if (this.canUseDoor && this.doorShortcutState.exit) {
      e.preventDefault();
      if (!e.repeat) this.hud.onDoorExit?.(true);
    }
  }

  private updateDoorBubble() {
    const enabled = this.canUseDoor;
    if (!enabled) this.doorWalk = null;
    const { position } = this.player;
    if (!enabled) this.doorRest.copy(position);
    // A scene may end beside the door; asking "Do you want to leave?" then would be nobody's idea.
    else if (position.distanceTo(this.doorRest) > 0.15) this.doorRest.set(NaN, 0, NaN);
    const rested = enabled && !Number.isNaN(this.doorRest.x) && this.doorExit === "ready";
    if (!this.doorWalk && !rested) this.doorExit = updateDoorExit(this.doorExit, this.doorDistance(), enabled);
    const anchor = this.doorExit === "open" ? this.doorAnchor : null;
    this.hud.setDoorBubble(anchor ? this.engine.toScreen(anchor) : null, !!anchor && this.doorShortcutAllowed());
  }

  private async clickDoor() {
    const distance = this.doorDistance();
    this.doorExit = updateDoorExit(this.doorExit, distance, true, "click");
    if (this.doorExit === "dismissed") return;
    if (distance <= DOOR_CLICK_DISTANCE) {
      this.player.stop();
      this.doorWalk = null;
    } else {
      if (this.doorWalk) return;
      const inside = doorInside(this.room.door);
      const walk = this.player.go(inside.x, inside.z);
      this.doorWalk = walk;
      const arrived = await walk;
      if (this.doorWalk !== walk) return;
      this.doorWalk = null;
      // go() also resolves if a waypoint was blocked. Check the actual arrival.
      if (!arrived || !this.canUseDoor || this.doorDistance() > 0.2) return;
    }
    this.updateDoorBubble();
  }

  /** Keys -> a direction on the floor, relative to the camera (W = away from the camera). */
  private updateDrive() {
    const d = this.player.drive;
    if (!this.canWalk || !this.keys.size) {
      d.set(0, 0);
      return;
    }
    const fx = this.engine.camLook.x - this.engine.camPos.x;
    const fz = this.engine.camLook.z - this.engine.camPos.z;
    const fl = Math.hypot(fx, fz) || 1;
    const f = { x: fx / fl, z: fz / fl };
    const r = { x: -f.z, z: f.x };
    let x = 0;
    let z = 0;
    if (this.keys.has("f")) (x += f.x), (z += f.z);
    if (this.keys.has("b")) (x -= f.x), (z -= f.z);
    if (this.keys.has("r")) (x += r.x), (z += r.z);
    if (this.keys.has("l")) (x -= r.x), (z -= r.z);
    const len = Math.hypot(x, z);
    if (len && this.townMap) this.setTownMap(false);
    if (len && d.lengthSq() === 0) this.startFollow();
    d.set(len ? x / len : 0, len ? z / len : 0);
  }

  private bindKeys() {
    const map: Record<string, "f" | "b" | "l" | "r"> = { KeyW: "f", ArrowUp: "f", KeyS: "b", ArrowDown: "b", KeyA: "l", ArrowLeft: "l", KeyD: "r", ArrowRight: "r" };
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    window.addEventListener("keydown", (e) => {
      if (e.code === "Space") {
        this.useDoorShortcut(e);
        return;
      }
      const k = map[e.code];
      if (!k || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!this.canWalk) return;
      e.preventDefault();
      if (!this.keys.has(k)) audio.unlock();
      this.keys.add(k);
    });
    window.addEventListener("keyup", (e) => {
      const k = map[e.code];
      if (k) this.keys.delete(k);
    });
    window.addEventListener("blur", () => this.keys.clear());
    // People are obstacles for a player steered by keys (routes keep their own planning).
    this.player.driveCollide = (x, z, r) => {
      if (this.seasons?.active) return false;
      const scene = this.area === "town" ? this.town.scene : this.room.scene;
      for (const c of Object.values(this.cast)) {
        if (c.root.parent !== scene) continue;
        if (Math.hypot(c.position.x - x, c.position.z - z) < r + c.radius * 0.9) return true;
      }
      return false;
    };
  }

  /**
   * Who looks at whom: the person talking (or just spoken to) and the room's
   * host keep their eyes on the player; anyone close by glances at them; the
   * player looks at whoever is talking. Bodies turn only when needed (Character).
   */
  private updateGaze(dt: number) {
    const inRoom = this.inLevelRoom;
    const playerFace = this.player.position.clone().setY(1.0 * (this.player.look.scale ?? 1));
    let partner: Character | null = null;
    if (inRoom && this.lastSpeaker && this.lastSpeaker.root.parent === this.room.scene && this.lastSpeakerAt > performance.now() - 15000) partner = this.lastSpeaker;
    for (const [id, c] of Object.entries(this.cast) as [NpcId, Character][]) {
      if (!inRoom || c.root.parent !== this.room.scene) {
        c.lookTarget = null;
        continue;
      }
      const d = Math.hypot(c.position.x - this.player.position.x, c.position.z - this.player.position.z);
      const isHost = !this.hostAway && c === this.host;
      const wandering = this.ambient.has(id);
      const engaged = c === partner || (isHost && d < 4.5) || (!wandering && d < 2.2) || (wandering && d < 1.5 && !c.moving);
      c.lookTarget = engaged ? playerFace : null;
      // The host works facing the shop; shoppers keep their own heading.
      c.bodyTurn = isHost ? 1.15 : wandering ? Infinity : c === partner ? 0.75 : 1.2;
      if (this.area === "pets" && id === "neko") {
        c.lookTarget = null;
        c.bodyTurn = Infinity;
        if (this.scripting) c.faceTo(this.player.position.x, this.player.position.z);
      }
      if (isHost && this.area !== "pets" && !engaged && !c.moving && !this.scripting) {
        this.hostIdle += dt;
        if (this.hostIdle > 1.5) c.faceHeading(this.room.hostSpot.facing);
      } else if (isHost) this.hostIdle = 0;
    }
    const talker = partner && partner !== this.player ? partner : null;
    this.player.lookTarget = talker && this.scripting ? talker.position.clone().setY(1.0 * (talker.look.scale ?? 1)) : null;
    this.player.bodyTurn = 1.2;
  }

  private lastSpeaker: Character | null = null;
  private lastSpeakerAt = 0;
  private hostIdle = 0;

  private bindInput() {
    this.bindKeys();
    this.hud.onTalkTaro = () => { void this.talkToTaro(); };
    this.hud.onTalkAmbient = () => { if (this.nearbyTalker) void this.talkToAmbient(this.nearbyTalker); };
    this.hud.onTownSpot = () => {
      if (this.area === "pets") this.petShopActivity.openPrompt();
      else if (townPets.callPrompt()) void this.petFollow.call(townPets.callPrompt()!);
      else if (this.townSpotPrompt) void this.runTownActivity(this.townSpotPrompt);
    };
    this.hud.onDoorExit = (yes) => {
      if (!this.canUseDoor || this.doorExit !== "open") return;
      this.doorExit = updateDoorExit(this.doorExit, this.doorDistance(), true, "dismiss");
      this.hud.setDoorBubble(null);
      if (yes) this.hud.townBtn.click();
    };
    const canvas = this.engine.canvas;
    canvas.addEventListener("pointerdown", (e) => {
      audio.unlock();
      if (this.draw.isOpen) return;
      if (this.seasons?.active) this.seasons.click(e.clientX, e.clientY);
      else if (this.area === "town") this.clickTown(e.clientX, e.clientY);
      else if (this.area) this.clickRoom(e.clientX, e.clientY);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (this.seasons?.active || this.seasons?.hitsOriginalBus(e.clientX, e.clientY)) {
        canvas.style.cursor = this.seasons.hits(e.clientX, e.clientY) ? "pointer" : "default";
        return;
      }
      if (!this.area) return;
      const objs = this.area === "town" ? this.townPickables() : this.roomPickables();
      const hit = this.engine.pick(e.clientX, e.clientY, objs);
      if (hit && this.isTaroObject(hit.object) && this.canTalkTaro) {
        this.taroHover = { x: e.clientX, y: e.clientY, at: performance.now() };
      } else if (this.taroHover && (performance.now() - this.taroHover.at >= 300 ||
        Math.hypot(e.clientX - this.taroHover.x, e.clientY - this.taroHover.y) >= 8)) this.taroHover = null;
      canvas.style.cursor = hit || (this.area === "town" && this.pickStar(e.clientX, e.clientY)) ? "pointer" : "default";
    });
    canvas.addEventListener("pointerleave", () => { this.taroHover = null; });
  }

  private roomPickables() {
    const props = this.canUseDoor ? [...this.room.pickables, this.doorHotspot] : this.room.pickables;
    return this.canAfterTalk ? [...props, ...this.afterTalkers().map((id) => this.cast[id].root)] : props;
  }

  private clickRoom(x: number, y: number) {
    if (this.afterTalk) return;
    // A person wins over a display hotspot they stand in front of (talks only when nothing else runs).
    if (this.canAfterTalk) {
      const talkers = this.afterTalkers();
      const person = this.engine.pick(x, y, talkers.map((id) => this.cast[id].root));
      for (let object: THREE.Object3D | null = person?.object ?? null; object; object = object.parent) {
        const id = talkers.find((who) => this.cast[who].root === object);
        if (!id) continue;
        void this.talkToAmbient(id);
        return;
      }
    }
    // A spot the game is waiting for wins over any other spot in front of it (desks and chairs overlap).
    const waited = this.slotWait ? this.room.pickables.filter((o) => this.slotWait?.ids.includes(o.userData.slot)) : [];
    const hit = (waited.length ? this.engine.pick(x, y, waited) : null) ?? this.engine.pick(x, y, this.roomPickables());
    if (hit?.object === this.doorHotspot) {
      void this.clickDoor();
      return;
    }
    const id = hit?.object.userData.slot as string | undefined;
    if (this.area === "pets" && id && (PET_IDS as readonly string[]).includes(id)) {
      this.petShopActivity.click(id as typeof PET_IDS[number]);
      return;
    }
    if (id && this.slotWait?.ids.includes(id)) {
      const slot = this.room.slots[id];
      const index = this.slotWait.pick && slot ? this.nearestPickedCopy(slot, x, y) : undefined;
      this.followingRoom = null;
      audio.click();
      this.resolveSlotPick(id, index);
      return;
    }
    const slot = id ? this.room.slots[id] : undefined;
    if (slot && id) {
      if (this.room.follow && this.canWalk) {
        const floor = this.engine.pick(x, y, [this.room.floor]);
        if (floor) {
          const point = floor.point;
          const local = slot.hotspot.worldToLocal(point.clone());
          const box = slot.hotspot.geometry.boundingBox;
          if (box && (local.x < box.min.x || local.x > box.max.x || local.z < box.min.z || local.z > box.max.z)
            && !this.room.nav.collides(point.x, point.z, 0.05)) {
            this.startFollow();
            void this.player.go(point.x, point.z);
            return;
          }
        }
      }
      const w = WORDS[slot.word];
      this.hud.say(this.slotDone(id) ? `${capital(w.plural)}!` : `${capital(w.plural)}… not now.`, this.slotDone(id) ? w.ja : `${w.ja}… あとでね`, 1600);
      return;
    }
    if (id) return;
    if (this.scripting && !this.slotWait) return;
    const floor = this.engine.pick(x, y, [this.room.floor]);
    if (floor && (!this.room.follow || this.canWalk)) {
      this.startFollow();
      void this.player.go(floor.point.x, floor.point.z);
    }
  }

  private clickTown(x: number, y: number) {
    if (this.seasons?.inputLocked) return;
    if (this.taroTalk || this.afterTalk || this.townActivity) return;
    if (this.seasons?.clickOriginalBus(x, y)) return;
    // A floating star wins over whatever is behind it (ground, buildings, people).
    const star = this.pickStar(x, y);
    if (star) {
      void this.runTownActivity(star, undefined, true);
      return;
    }
    // Things postgame activities left in town answer clicks.
    if (this.townInteractionReady) {
      for (const [n, m] of TOWN_ACTIVITY_MODULES.entries()) {
        const objects = m.townPickables(this);
        const hit = objects.length ? this.engine.pick(x, y, objects) : null;
        if (hit && m === townPets) {
          void m.townClick(this, hit.object);
          return;
        }
        const spot = hit && this.townSpots.find((s) => s.activity === TOWN_ACTIVITY_NAMES[n]);
        if (hit && spot) {
          void this.runTownActivity(spot, () => m.townClick(this, hit.object));
          return;
        }
      }
    }
    const spot = this.pickTownSpot(x, y);
    if (spot) {
      void this.runTownActivity(spot);
      return;
    }
    // A person wins over the (larger, invisible) building hotspot they stand in front of.
    if (this.canAfterTalk) {
      const talkers = this.afterTalkers();
      const person = this.engine.pick(x, y, talkers.map((id) => this.cast[id].root));
      for (let object: THREE.Object3D | null = person?.object ?? null; object; object = object.parent) {
        const id = talkers.find((who) => this.cast[who].root === object);
        if (!id) continue;
        void this.talkToAmbient(id);
        return;
      }
    }
    // Taro, too, wins over the building he stands in front of.
    if (this.canTalkTaro && this.engine.pick(x, y, [this.cast.taro.root])) {
      this.taroHover = null;
      void this.talkToTaro();
      return;
    }
    const hit = this.engine.pick(x, y, this.townPickables());
    // Preserve the target confirmed by hover across the short move/down interval:
    // the follow camera and a strolling NPC can both move between those events.
    const hover = this.taroHover;
    this.taroHover = null;
    if ((hit && this.isTaroObject(hit.object)) || (hover && this.canTalkTaro &&
      performance.now() - hover.at < 300 && Math.hypot(x - hover.x, y - hover.y) < 8)) {
      void this.talkToTaro();
      return;
    }
    const id = hit?.object.userData.place as PlaceId | undefined;
    if (id && this.placeWait) {
      if (!isBuilt(id)) {
        audio.click();
        const p = this.town.places[id];
        this.hud.say(`${p.name}: coming soon!`, `${p.ja}は もうすぐ オープン！`, 2200);
        return;
      }
      if (!isOpen(id, this.save)) {
        audio.click();
        const why = lockedWhy(id, this.save);
        this.hud.say(why.en + "!", why.ja, 2200);
        return;
      }
      this.enterTownBuilding(id);
      return;
    }
    if (this.townMap) {
      this.setTownMap(false);
      return;
    }
    const floor = this.engine.pick(x, y, [this.town.ground]);
    if (floor && this.placeWait) void this.player.go(floor.point.x, floor.point.z);
  }

  private enterTownBuilding(id: PlaceId) {
    audio.unlock();
    audio.click();
    this.player.stop();
    this.player.drive.set(0, 0);
    this.setTownMap(false);
    this.travelTo(id);
  }

  // ------------------------------------------------------------ town camera and map
  /** The map view of the town is up (every place in view; clicking one goes straight there). */
  townMap = false;
  private quickTravel = false;
  /**
   * Townsfolk standing aside for Hana's bike (2026-12-10, `town/bike.ts`): their stroll or outing
   * waits, as for a conversation, until the bike has passed. Never left set after a ride.
   */
  readonly bikeYield = new Set<Character>();
  /** Brief pet encounters share the existing stroller pause gate. */
  readonly petYield = new Set<Character>();
  /** Townsfolk strolling now (stopped on leaving the town). */
  private strollers = new Set<NpcId>();
  private strollToken = 0;
  private taroTalk: AbortController | null = null;
  private taroHover: { x: number; y: number; at: number } | null = null;
  private taroPaused = false;
  private taroPromptDismissed = false;
  private taroPromptOpen = false;

  private get townInteractionReady(): boolean {
    return this.area === "town" && !!this.placeWait && !this.townActivity && this.doorShortcutAllowed();
  }

  get seasonsBusReady(): boolean {
    return this.townInteractionReady;
  }

  /** Share the movement lock used by scripts while the expansion owns the input. */
  setSeasonsBusy(busy: boolean) {
    this.scripting = busy;
    this.wardrobe.button.disabled = busy;
    this.hud.settingsBtn.disabled = busy;
    if (!busy) return;
    this.wardrobe.close();
    this.keys.clear();
    this.player.drive.set(0, 0);
    this.player.stop();
  }

  /** Park Magic Town while the same renderer and player are used by the expansion. */
  suspendTownForSeasons() {
    this.petFollow.end();
    this.stopStrollers();
    this.area = null;
    this.objective(null);
    this.hud.setMarker(null);
    this.hud.setVisible(false);
    for (const el of this.labels.values()) el.remove();
    this.labels.clear();
  }

  /** Gameplay state for the test harness. Every read returns the current prompt and activity. */
  get townSpotState() {
    return { prompt: this.townSpotPrompt?.id ?? null, active: this.townActivity?.id ?? null };
  }

  /** Tappable-star state for tests: the spot being walked to and how many activities have started. */
  get townStarState() {
    return { active: this.townActivity?.id ?? null, approach: this.townApproach, starts: this.townActivityStarts };
  }

  /** The spot whose star the player is walking to after a tap (its star stays shown). */
  private townApproach: TownSpotId | null = null;
  /** Town activities started this session (tests: one tap, one start). */
  private townActivityStarts = 0;
  private readonly starUp = new THREE.Vector3();

  /** The town spot whose floating star is under a screen point, when stars can be tapped. */
  private pickStar(x: number, y: number): TownSpot | null {
    if (!this.townInteractionReady || this.townMap) return null;
    this.starUp.set(0, 1, 0).applyQuaternion(this.engine.camera.quaternion);
    const id = this.sparkles.pick(x, y, (p) => this.engine.toScreen(p), this.starUp);
    const spot = id ? this.townSpots.find((s) => s.id === id) : undefined;
    return spot && spot.available(this.save) ? spot : null;
  }

  private townSpotDistance(spot: TownSpot): number {
    const { x, z } = spot.anchor();
    return Math.hypot(this.player.position.x - x, this.player.position.z - z);
  }

  private nearestTownSpot(): TownSpot | null {
    if (!this.townInteractionReady || !postGameOpen(this.save) || this.player.moving || this.keys.size) return null;
    let nearest: TownSpot | null = null;
    let best = Infinity;
    for (const spot of this.townSpots) {
      if (!spot.available(this.save)) continue;
      const distance = this.townSpotDistance(spot);
      if (distance > spot.radius || distance >= best) continue;
      nearest = spot;
      best = distance;
    }
    return nearest;
  }

  private townSpotHotspots(): THREE.Object3D[] {
    if (!this.townInteractionReady || !postGameOpen(this.save)) return [];
    return this.townSpots.filter((spot) => spot.available(this.save)).map((spot) => {
      const { x, z } = spot.anchor();
      spot.hotspot.position.set(x, spot.hotspot.scale.y / 2, z);
      spot.hotspot.updateMatrixWorld();
      return spot.hotspot;
    });
  }

  private pickTownSpot(x: number, y: number): TownSpot | undefined {
    const hit = this.engine.pick(x, y, this.townSpotHotspots());
    if (hit) return this.townSpots.find((spot) => spot.hotspot === hit.object);
  }

  private async runTownActivity(spot: TownSpot, play?: () => Promise<void>, fromStar = false) {
    if (!this.townInteractionReady || !spot.available(this.save)) return;
    this.townActivity = spot;
    this.townActivityStarts++;
    if (fromStar) this.sparkles.pulse(spot.id);
    this.scripting = true;
    this.keys.clear();
    this.player.drive.set(0, 0);
    this.player.stop();
    for (const id of this.strollers) this.cast[id].stop();
    this.wardrobe.button.disabled = true;
    this.hud.settingsBtn.disabled = true;
    this.updateTownPrompts();
    this.hud.setTalkBubble(null);
    audio.unlock();
    audio.click();
    try {
      if (play) {
        await play();
        return;
      }
      const { x, z } = spot.anchor();
      if (this.townSpotDistance(spot) > spot.radius) {
        // A tap from afar: say where we're going, keep its star shown, walk there.
        if (fromStar) this.hud.say(spot.prompt.en, spot.prompt.ja, 1800);
        this.townApproach = spot.id;
        try {
          await this.player.go(x, z);
        } finally {
          this.townApproach = null;
        }
        if (this.townSpotDistance(spot) > spot.radius) {
          this.hud.say("Hmm, I can't get there. Try again!", "そこへ いけないよ。もう いちど！", 2200);
          return;
        }
      }
      this.player.faceTo(x, z);
      await TOWN_ACTIVITIES[spot.activity](this, spot.index);
    } finally {
      this.townView = null;
      this.dialogue.hide();
      this.engine.setLensShift(0);
      this.wardrobe.button.disabled = false;
      this.hud.settingsBtn.disabled = false;
      this.scripting = false;
      this.townActivity = null;
    }
  }

  /** Small read-only surface for semantic browser waits. */
  get townGuideState() {
    const c = this.cast.taro;
    return { talk: this.taroTalk ? "talking" : "idle", position: { x: c.position.x, z: c.position.z }, moving: c.moving };
  }

  private get canTalkTaro(): boolean {
    return this.area === "town" && !!this.placeWait && this.strollers.has("taro") &&
      !this.taroPaused && !this.scripting && !this.townMap && !this.draw.isOpen && !this.asker.open &&
      this.dialogue.el.classList.contains("hidden") && this.fade.style.opacity === "0";
  }

  private isTaroObject(object: THREE.Object3D): boolean {
    for (let o: THREE.Object3D | null = object; o; o = o.parent) if (o === this.cast.taro.root) return true;
    return false;
  }

  private townPickables(): THREE.Object3D[] {
    const people = this.canAfterTalk ? this.afterTalkers().map((id) => this.cast[id].root) : [];
    return [...this.town.pickables, ...this.townSpotHotspots(), ...townPets.townPickables(this), ...(this.canTalkTaro ? [this.cast.taro.root] : []), ...people];
  }

  /** Fill a reused buffer with residents free for a brief ambient pet encounter. */
  townPetResidents(out: Character[], reserved?: Character): void {
    out.length = 0;
    if (!this.townInteractionReady || this.scripting) return;
    for (const id of this.strollers) {
      const c = this.cast[id];
      const paused = c === reserved
        ? !!this.townActivity || this.bikeYield.has(c) || (id === "taro" ? this.taroPaused : this.afterTalk?.id === id)
        : this.strollPaused(id);
      if (!paused && !this.ownerChatting.has(id) && !c.seated && !c.holdPosition &&
        c.root.parent === this.town.scene) out.push(c);
    }
  }

  /** A stroller is stopped for a conversation (Taro: his guide talk; others: an optional talk). */
  private strollPaused(id: NpcId): boolean {
    return !!this.townActivity || this.bikeYield.has(this.cast[id]) || this.petYield.has(this.cast[id]) || (id === "taro" ? this.taroPaused : this.afterTalk?.id === id);
  }

  private updateTaroBubble() {
    const c = this.cast.taro;
    const distance = this.player.position.distanceTo(c.position);
    if (distance > 2.3) this.taroPromptDismissed = false;
    const enabled = this.canTalkTaro && !this.taroPromptDismissed && !this.player.moving && !c.moving;
    this.taroPromptOpen = enabled && distance <= (this.taroPromptOpen ? 2.3 : 1.8);
    this.hud.setTalkBubble(this.taroPromptOpen ? this.engine.toScreen(c.position.clone().add(new THREE.Vector3(0, 1.65, 0))) : null);
  }

  private async talkToTaro() {
    if (!this.canTalkTaro) return;
    const talk = new AbortController();
    this.taroTalk = talk;
    this.taroPaused = true;
    this.taroPromptDismissed = true;
    this.scripting = true;
    this.keys.clear();
    this.player.drive.set(0, 0);
    this.player.stop();
    const c = this.cast.taro;
    c.stop();
    c.holdPosition = true;
    this.hud.setTalkBubble(null);
    const active = () => !talk.signal.aborted && this.area === "town";
    this.acknowledgeTalk(c);
    this.taroApproaching = true;
    try {
      // Even if every approach is blocked, the talk starts from the closest reachable position.
      await this.walkUpTo(c, talk.signal);
      this.taroApproaching = false;
      if (!active()) return;
      this.player.faceTo(c.position.x, c.position.z);
      c.faceTo(this.player.position.x, this.player.position.z);
      const guide = townGuide(this.save);
      for (const line of guide.lines) {
        if (!active()) return;
        await this.say("taro", line.en, line.ja, talk.signal);
      }
      if (!active()) return;
      if (guide.stage === "MIDDLE") {
        const picked = await this.chooseGuidePlace(guide.places.slice(0, 3), talk.signal);
        if (!active()) return;
        if (picked) {
          const line = townGuideSuggestion(picked);
          const place = this.town.places[picked];
          this.objective(plain(line.en), line.ja, place.label.clone().add(new THREE.Vector3(0, 0.9, 0)));
          await this.say("taro", line.en, line.ja, talk.signal);
        }
      }
    } finally {
      this.taroApproaching = false;
      if (this.taroTalk === talk) {
        c.holdPosition = false;
        this.dialogue.hide();
        this.engine.setLensShift(0);
        this.scripting = false;
        this.taroTalk = null;
        if (active()) {
          c.emote("wave", 1.5);
          const token = this.strollToken;
          await wait(1.5);
          if (token === this.strollToken) this.taroPaused = false;
        } else this.taroPaused = false;
      }
    }
  }

  private chooseGuidePlace(places: PlaceId[], signal: AbortSignal): Promise<PlaceId | null> {
    return new Promise((resolve) => {
      const choices = h("div", { class: "guide-choices", "data-test": "guide-choices", role: "group", "aria-label": "Where do you want to go?" });
      const done = (place: PlaceId | null) => {
        choices.remove();
        signal.removeEventListener("abort", cancel);
        resolve(place);
      };
      const cancel = () => done(null);
      for (const id of places) {
        const p = this.town.places[id];
        choices.append(h("button", { type: "button", class: "round-btn", "data-place": id, onclick: () => done(id) }, p.name,
          this.save.settings.japanese ? h("span", { class: "ja" }, p.ja) : null));
      }
      choices.append(h("button", { type: "button", class: "round-btn", onclick: () => done(null) }, "Bye!",
        this.save.settings.japanese ? h("span", { class: "ja" }, "またね！") : null));
      this.dialogue.el.append(choices);
      signal.addEventListener("abort", cancel, { once: true });
      if (signal.aborted) cancel();
    });
  }

  /** Go straight into a place (map quick travel; also the debug panel). False if the town is not waiting. */
  travelTo(id: PlaceId): boolean {
    this.quickTravel = true;
    if (this.clickPlace(id)) return true;
    this.quickTravel = false;
    return false;
  }

  /** True once after quick travel: skip the walk to the door. */
  takeQuickTravel(): boolean {
    const q = this.quickTravel;
    this.quickTravel = false;
    return q;
  }

  setTownMap(on: boolean) {
    if ((this.taroTalk || this.townActivity) && on) return;
    if (this.area !== "town") on = false;
    this.townMap = on;
    this.town.setMapMode(on);
    this.hud.setMapOn(on);
    this.hud.setDiscoveries(on ? discoveries(this.save) : []);
    if (on) {
      this.player.stop();
      this.engine.focus(TOWN_MAP.pos, TOWN_MAP.look);
    } else if (this.area === "town") this.updateTownFollow(false);
  }

  private updateTownFollow(snap: boolean) {
    const f = TOWN_FOLLOW;
    const { x, z } = this.player.position;
    const lookX = THREE.MathUtils.clamp(x, f.look.minX, f.look.maxX);
    const lookZ = THREE.MathUtils.clamp(z - f.lookAhead, f.look.minZ, f.look.maxZ);
    this.engine.focus({ x: lookX, y: f.up, z: lookZ + f.back }, { x: lookX, y: f.lookUp, z: lookZ }, snap);
  }

  /** Compose town furniture navigation with the live bus body. */
  private setTownNavigation(c: Character, owner = false) {
    const inTown = () => this.area === "town" && c.root.parent === this.town.scene && !this.seasons?.active;
    c.obstacleCollide = (x, z, r) => inTown() && bodyBlocked(c, x, z, r);
    c.collide = (x, z, r) => bodyBlocked(c, x, z, r) ||
      this.town.nav.collides(x, z, owner ? Math.min(r, this.town.nav.agentRadius - 0.06) : r);
    c.router = (ax, az, bx, bz) => routeAroundBus(this.town.nav, c.radius, ax, az, bx, bz);
    c.rerouteOnBlock = inTown;
  }

  /** People out and about in restored districts (the town comes back to life). */
  private startStrollers() {
    this.stopStrollers();
    const token = ++this.strollToken;
    const p = (id: PlaceId) => placeProgress(this.save, id);
    const who: [NpcId, keyof typeof TOWN_STROLL][] = [];
    who.push(["taro", "shops"]);
    if (p("school") >= 1) who.push(["ken", "campus"], ["yui", "campus"]);
    for (const [i, [id, where]] of who.entries()) {
      const c = this.cast[id];
      const spots = TOWN_STROLL[where];
      const n = (i * 2) % spots.length;
      this.town.scene.add(c.root);
      this.setTownNavigation(c);
      c.place(spots[n].x, spots[n].z, Math.random() * Math.PI * 2);
      this.strollers.add(id);
      void this.stroll(id, spots, n, token);
    }
    for (const place of ROOM_PLACES) {
      if (isFreeRoomPlace(place) || p(place) < 1) continue;
      const id = HOSTS[place];
      const c = this.cast[id];
      const station = OWNER_STATIONS[place];
      c.stop();
      this.town.scene.add(c.root);
      c.holdPosition = true;
      // Walls are checked at the radius the routes are planned for, less the 5 cm a waypoint counts
      // as reached within: a tall owner (Penny is 1.38x) would otherwise be refused at the very
      // corners the route turns round.
      this.setTownNavigation(c, true);
      c.place(station.x, station.z, 0);
      this.strollers.add(id);
      this.ownerHomes.set(id, station);
      void this.ownerLife(id, token);
    }
  }

  // ------------------------------------------------------------ owners' outings (2026-12-06)
  /** Each restored owner's routine state in town (`game/town/ownerLife.ts`). */
  readonly ownerStates = new Map<NpcId, OwnerState>();
  private readonly ownerHomes = new Map<NpcId, P2>();
  /** Owners at their station who are chatting with a visiting owner. */
  private readonly ownerChatting = new Set<NpcId>();
  /** Tests/debug: the next outing for this owner (skips the dice, still respects the two-away cap). */
  ownerOutingNext: { id: NpcId; outing: Outing } | null = null;
  /** Tests/debug: scales the waits between and during outings (1 = normal). */
  ownerLifeScale = 1;
  /** Tests/debug: false = owners take only forced outings (deterministic browser tests). */
  ownerOutingsFree = true;
  /** The last few routine transitions ("penny:walking", "penny:end:interrupted"), for diagnosis. */
  private readonly ownerLog: string[] = [];
  private noteOwner(entry: string) {
    this.ownerLog.push(entry);
    if (this.ownerLog.length > 40) this.ownerLog.shift();
  }

  /**
   * An owner's day: little idle turns at the station, and now and then one short outing, then
   * home again. Findable throughout: a click interrupts (the talk runs, then they walk home), and
   * the player walking up to their shop sends them home.
   */
  private async ownerLife(id: NpcId, token: number) {
    const c = this.cast[id];
    const home = this.ownerHomes.get(id)!;
    const alive = () => token === this.strollToken && this.area === "town";
    const set = (s: OwnerState) => { this.ownerStates.set(id, s); this.noteOwner(`${id}:${s}`); };
    set("atStore");
    while (alive()) {
      // At the station: a few idle turns, then maybe an outing.
      const due = (OWNER_LIFE.waitMin + Math.random() * OWNER_LIFE.waitSpan) * this.ownerLifeScale;
      for (let t = 0; t < due && alive(); ) {
        const step = Math.min(due - t, (3 + Math.random() * 3) * Math.min(1, this.ownerLifeScale * 4));
        await wait(step);
        t += step;
        if (!alive() || this.strollPaused(id) || this.scripting || this.ownerChatting.has(id)) continue;
        if (this.ownerOutingNext?.id === id) break;
        c.faceHeading((Math.random() - 0.5) * 1.2);
        if (Math.random() < 0.35) c.emote("wave", 1.2);
      }
      if (!alive()) return;
      if (this.strollPaused(id) || this.scripting || this.ownerChatting.has(id) || c.root.parent !== this.town.scene) continue;
      const outing = this.pickOuting(id, home);
      if (!outing) continue;
      try {
        await this.runOuting(id, outing, alive);
      } finally {
        if (c.benchSeat !== null) c.standUp();
        releaseSeat(id);
      }
      // Home again, after any conversation that interrupted the outing.
      while (alive() && (this.strollPaused(id) || this.scripting)) await wait(0.2);
      if (!alive()) return;
      set("returning");
      await this.ownerWalkHome(id, home, alive);
      if (!alive()) return;
      c.faceHeading(0);
      set("atStore");
    }
  }

  /**
   * Walk home and make sure of it: `go` also ends without arriving (no route from a tight spot
   * beside a bench, a walk that ended blocked). Step a little towards home and try again; only
   * if that fails twice is the owner put back at the station (never left stranded).
   */
  private async ownerWalkHome(id: NpcId, home: P2, alive: () => boolean) {
    const c = this.cast[id];
    const far = () => Math.hypot(c.position.x - home.x, c.position.z - home.z) > 0.6;
    await c.go(home.x, home.z);
    for (let tries = 0; tries < 2 && alive() && far(); tries++) {
      while (alive() && (this.strollPaused(id) || this.scripting)) await wait(0.2);
      const d = Math.hypot(home.x - c.position.x, home.z - c.position.z) || 1;
      const collide = c.collide;
      c.collide = null;
      try {
        await c.walkTo(c.position.x + (home.x - c.position.x) / d * 0.8, c.position.z + (home.z - c.position.z) / d * 0.8);
      } finally {
        c.collide = collide;
      }
      if (alive()) await c.go(home.x, home.z);
    }
    if (alive() && far()) c.place(home.x, home.z, 0);
  }

  private pickOuting(id: NpcId, home: P2): Outing | null {
    const forced = this.ownerOutingNext?.id === id ? this.ownerOutingNext.outing : null;
    const away = awayCount(this.ownerStates.values());
    if (away >= OWNER_LIFE.maxAway) return null;
    if (forced) {
      this.ownerOutingNext = null;
      return forced;
    }
    if (!this.ownerOutingsFree) return null;
    const partners = [...this.ownerHomes].filter(([other]) => other !== id && this.ownerStates.get(other) === "atStore" &&
      !this.ownerChatting.has(other) && !this.strollPaused(other) && this.cast[other].root.parent === this.town.scene)
      .map(([other, at]) => ({ id: other, at }));
    return chooseOuting({
      home, away, partners, seats: freeSeats(), shrine: SHRINE_STAND,
      spots: [...TOWN_STROLL.shops, ...TOWN_STROLL.market, ...TOWN_STROLL.zoo, ...TOWN_STROLL.campus]
    });
  }

  /** One outing. Returns when it ends or is interrupted (a talk, a scene, the player at the shop). */
  private async runOuting(id: NpcId, outing: Outing, alive: () => boolean) {
    const c = this.cast[id];
    const home = this.ownerHomes.get(id)!;
    const set = (s: OwnerState) => { this.ownerStates.set(id, s); this.noteOwner(`${id}:${s}`); };
    const interrupted = () => !alive() || this.strollPaused(id) || this.scripting ||
      shouldReturn(this.ownerStates.get(id) ?? "atStore", home, this.player.position);
    /** Stay for `seconds` unless interrupted; false when interrupted. */
    const stay = async (seconds: number) => {
      for (let left = seconds * this.ownerLifeScale; left > 0; left -= 0.2) {
        await wait(0.2);
        if (interrupted()) return false;
      }
      return true;
    };
    const walk = async (to: P2) => {
      set("walking");
      const ok = await c.go(to.x, to.z);
      const arrived = Math.hypot(c.position.x - to.x, c.position.z - to.z) < 0.7;
      if (!ok || !arrived || interrupted()) {
        let at = `${c.position.x.toFixed(2)},${c.position.z.toFixed(2)}->${to.x.toFixed(2)},${to.z.toFixed(2)}`;
        if (ok && !arrived) {
          const route = this.town.nav.route(c.position.x, c.position.z, to.x, to.z);
          const next = route[0];
          const wall = next ? c.stepBlocker(Math.sign(next[0] - c.position.x) * 0.05, Math.sign(next[1] - c.position.z) * 0.05) : null;
          const near = Object.entries(this.cast).filter(([, o]) => o !== c && o.root.parent === this.town.scene && Math.hypot(o.position.x - c.position.x, o.position.z - c.position.z) < 1.2).map(([n]) => n);
          if (Math.hypot(this.player.position.x - c.position.x, this.player.position.z - c.position.z) < 1.2) near.push("player");
          at += ` end=${c.walkEnd} route=${route.length} next=${JSON.stringify(next)} wall=${wall} near=${near.join("/")}`;
        }
        this.noteOwner(`${id}:end:${!ok ? "stopped" : !arrived ? "no-route" : "interrupted"}@${at}`);
        return false;
      }
      return true;
    };
    if (outing.kind === "stroll") {
      if (!await walk({ x: outing.to.x + (Math.random() - 0.5) * 0.8, z: outing.to.z + (Math.random() - 0.5) * 0.6 })) return;
      c.faceHeading(Math.random() * Math.PI * 2);
      if (Math.random() < 0.5) c.emote(Math.random() < 0.5 ? "point" : "think", 1.3);
      await stay(2.5 + Math.random() * 2.5);
    } else if (outing.kind === "meet") {
      const other = outing.with as NpcId;
      const partner = this.cast[other];
      if (this.ownerStates.get(other) !== "atStore" || this.ownerChatting.has(other)) return;
      this.ownerChatting.add(other);
      try {
        if (!await walk(outing.to)) return;
        if (this.ownerStates.get(other) !== "atStore" || this.strollPaused(other)) return;
        set("talking");
        c.faceTo(partner.position.x, partner.position.z);
        partner.faceTo(c.position.x, c.position.z);
        c.emote("wave", 0.9);
        partner.emote("wave", 0.9);
        const beats: [Character, Pose][] = [[c, "talk"], [partner, "nod"], [partner, "talk"], [c, "laugh"], [c, "talk"], [partner, "laugh"]];
        const chat = OWNER_LIFE.chatMin + Math.random() * OWNER_LIFE.chatSpan;
        for (let i = 0, t = 0; t < chat; i++, t += 1.1) {
          const [who, pose] = beats[i % beats.length];
          who.emote(pose, 1.0);
          if (!await stay(1.1) || this.strollPaused(other)) return;
        }
        c.emote("wave", 0.9);
        partner.emote("wave", 0.9);
        await stay(0.8);
      } finally {
        this.ownerChatting.delete(other);
        if (this.ownerStates.get(other) === "atStore" && !this.strollPaused(other)) partner.faceHeading(0);
      }
    } else if (outing.kind === "bench") {
      const seat = seatById(outing.seat);
      if (!seat || !reserveSeat(seat.id, id)) return;
      const p = sitPoint(seat, c.look.scale ?? 1);
      // The bench is solid to the nav: stop at its approach spot, then step up to the seat without it.
      const front = seat.approach ?? { x: seat.x + seat.facing.x * 1.6, z: seat.z + seat.facing.z * 1.6 };
      if (!await walk(front)) return;
      const collide = c.collide;
      c.collide = null;
      try {
        await c.walkTo(p.x + seat.facing.x * 0.14, p.z + seat.facing.z * 0.14);
        if (interrupted()) return;
        c.faceTo(p.faceX, p.faceZ);
        await wait(0.35);
        if (interrupted()) return;
        c.sitAt(p.x, p.z, p.faceX, p.faceZ, p.seatY);
        set("sitting");
        await stay(OWNER_LIFE.sitMin + Math.random() * OWNER_LIFE.sitSpan);
        if (c.benchSeat !== null) {
          c.standUp();
          await wait(0.45);
        }
        if (alive() && !this.strollPaused(id)) await c.walkTo(front.x, front.z);
      } finally {
        c.collide = collide;
      }
    } else {
      if (!await walk(SHRINE_STAND)) return;
      set("shrine");
      c.faceTo(SHRINE.x, SHRINE.z);
      if (!await stay(0.5)) return;
      c.emote("bow", 1.6);
      if (!await stay(2.0)) return;
      c.emote("nod", 0.6);
      await stay(0.8);
    }
  }

  /** Read-only view for tests and the debug panel. */
  ownerLifeState() {
    return {
      states: Object.fromEntries(this.ownerStates) as Partial<Record<NpcId, OwnerState>>,
      chatting: [...this.ownerChatting],
      seated: [...this.ownerHomes.keys()].filter((id) => this.cast[id].benchSeat !== null),
      log: [...this.ownerLog]
    };
  }

  private async stroll(id: NpcId, spots: { x: number; z: number }[], n: number, token: number) {
    const c = this.cast[id];
    const alive = () => token === this.strollToken && this.area === "town";
    await wait(0.5 + Math.random() * 2);
    while (alive()) {
      if (this.strollPaused(id)) { await wait(0.15); continue; }
      n = (n + 1 + Math.floor(Math.random() * (spots.length - 1))) % spots.length;
      const s = spots[n];
      const ok = await c.go(s.x + (Math.random() - 0.5) * 0.8, s.z + (Math.random() - 0.5) * 0.6);
      if (!alive()) return;
      if (this.strollPaused(id)) continue;
      if (!ok) return;
      c.faceTo(this.player.position.x, this.player.position.z);
      if (Math.random() < 0.4) c.emote(Math.random() < 0.5 ? "wave" : "laugh", 1.2);
      // A conversation interrupts Taro's idle beat as well as his walk.
      if (id === "taro") {
        for (let left = 2.5 + Math.random() * 3.5; alive() && left > 0 && !this.taroPaused; left -= 0.15) await wait(0.15);
      } else await wait(2.5 + Math.random() * 3.5);
    }
  }

  private stopStrollers() {
    if (this.taroTalk) {
      const talk = this.taroTalk;
      this.taroTalk = null;
      talk.abort();
      tts.cancel();
      this.dialogue.hide();
      this.engine.setLensShift(0);
      this.scripting = false;
      this.player.stop();
    }
    this.taroPaused = false;
    this.taroHover = null;
    this.cast.taro.holdPosition = false;
    this.taroPromptOpen = false;
    this.taroPromptDismissed = false;
    this.hud.setTalkBubble(null);
    this.strollToken++;
    for (const id of this.strollers) {
      const c = this.cast[id];
      c.holdPosition = false;
      c.stop();
      if (c.benchSeat !== null) c.standUp();
      if (this.ownerHomes.has(id)) releaseSeat(id);
      c.root.removeFromParent();
    }
    this.strollers.clear();
    this.ownerStates.clear();
    this.ownerHomes.clear();
    this.ownerChatting.clear();
  }

  // ------------------------------------------------------------ leaving a place (visit.ts)
  /**
   * Play a level script until the child leaves, finished or not. The script is over when this resolves:
   * its waits throw `LeftRoom` once the child has left. Then `endVisit` tidies the room.
   */
  async runVisit(script: () => Promise<void>) {
    const visit = this.visit = new Visit();
    this.unsaved.clear();
    visit.signal.addEventListener("abort", () => {
      if (this.place === "pets") this.petShopActivity.leave();
      this.finishAfterTalk();
      this.scripting = true;
      this.dialogue.hide();
      tts.cancel();
      this.draw.cancel();
      // Walks end here, so the script reaches its next wait at once instead of after the walk.
      for (const c of this.characters) c.stop();
      this.log("leave:" + this.place);
    }, { once: true });
    try {
      await script();
      this.scripting = false;
    } catch (error) {
      if (!visit.leaving || error !== visit.signal.reason) throw error;
    }
    await visit.left;
  }

  /** 🏠, the door or Space: go back to town, at any time. Asks first only if something would be lost. */
  async requestLeave() {
    const visit = this.visit;
    if (!visit || visit.leaving || this.askingToLeave) return;
    if (this.unsaved.size) {
      this.askingToLeave = true;
      const leave = await shopMenu(this.ui, ["Leave now? You can do this part again later!", "いま でる？ ここは あとで もういちど できるよ！"], [
        { value: false, test: "leave-stay", label: ["Stay", "まだ いる"] },
        { value: true, test: "leave-go", label: ["Leave", "でる"] }
      ], { cancel: false });
      this.askingToLeave = false;
      if (!leave) return;
    }
    if (!visit.leave()) this.hud.say("Just a moment!", "ちょっと まってね！");
  }

  /** A short scene that is not cut in half: a wish to leave waits for its end. */
  hold<T>(scene: () => Promise<T>): Promise<T> {
    return this.visit ? this.visit.hold(scene) : scene();
  }

  /** Throws `LeftRoom` once the child has left (a no-op in town). */
  checkVisit() {
    this.visit?.check();
  }

  get leavingRoom(): boolean {
    return !!this.visit?.leaving;
  }

  /** Someone is being helped: leaving before the next saved step asks first. */
  markUnsaved() {
    this.unsaved.add("visitor");
  }

  /** The level has stored the child's drawing itself: leaving loses nothing. */
  markDrawingSaved() {
    this.unsaved.delete("drawing");
  }

  /** A scene's own object (a ball, a thing taken off a display): removed if the child leaves mid-scene. */
  prop<T extends THREE.Object3D>(object: T): T {
    this.props.add(object);
    return object;
  }

  /** The room as the next visit should find it: no half-played scene, open door or thing in a hand. */
  endVisit() {
    if (!this.visit) return;
    if (this.place === "pets") this.petShopActivity.leave();
    this.visit = null;
    this.unsaved.clear();
    this.arrivals.clear();
    this.slotWait = null;
    this.pickFlight = null;
    this.entrance = null;
    this.stage = null;
    this.lastSpeaker = null;
    this.ambientBusy.clear();
    for (const object of this.props) object.removeFromParent();
    this.props.clear();
    for (const c of this.characters) {
      c.stop();
      c.tuckArms = false;
      c.holdPosition = false;
      c.lookTarget = null;
      c.setPitch(null);
      c.setRegisterPress(null);
      c.setBase("idle");
      this.dropFromHand(c);
    }
    this.doorClose++;
    this.doorSwing++;
    this.doorOpen.set(this.room, 0);
    this.room.setDoor(0);
    this.draw.hide();
    this.drawingWord = null;
    this.writingTarget = null;
    this.engine.renderEvery = 1;
    this.dialogue.hide();
    this.objective(null);
    this.scripting = false;
  }

  // ------------------------------------------------------------ places
  async fadeTo(fn: () => void | Promise<void>) {
    this.fade.style.opacity = "1";
    if (this.doorWalk) this.player.stop();
    this.doorWalk = null;
    this.hud.setDoorBubble(null);
    this.townDoor = null;
    this.townSpotPrompt = null;
    this.hud.setTownDoorPrompt(null);
    this.hud.setTownSpotPrompt(null);
    await new Promise((r) => window.setTimeout(r, 470));
    await fn();
    this.fade.style.opacity = "0";
  }

  enterStore() {
    this.enterRoom("store");
  }

  enterSchool() {
    this.enterRoom("school");
  }

  /** Walk into a level room: the player at the door, the host at work, saved things in place. */
  enterRoom(place: PlaceId, keepHost = false) {
    this.finishAfterTalk();
    this.wardrobe.close();
    this.setTownMap(false);
    if (this.area === "town") for (const activity of TOWN_ACTIVITY_MODULES) activity.leaveTown(this);
    this.townDoor = null;
    this.townSpotPrompt = null;
    this.townView = null;
    this.hud.setTownDoorPrompt(null);
    this.hud.setTownSpotPrompt(null);
    this.stopStrollers();
    this.player.speed = 1.7;
    this.hud.showMap(false);
    this.area = place;
    this.place = place;
    this.hostAway = !isFreeRoomPlace(place) && !keepHost && placeProgress(this.save, place) >= 1;
    this.hostIdle = 0;
    this.room = this.areaOf(place);
    const room = this.room;
    this.doorAnchor = positionDoorHotspot(this.doorHotspot, room.door);
    this.doorExit = "ready";
    this.ambient.clear();
    // People belong to one scene at a time.
    this.player.root.removeFromParent();
    this.player.carry(null);
    for (const c of Object.values(this.cast)) {
      c.root.removeFromParent();
      this.dropFromHand(c);
    }
    this.engine.setScene(room.scene);
    room.scene.add(this.effects.points);
    for (const l of this.labels.values()) l.remove();
    this.labels.clear();
    const add = (c: Character) => {
      room.scene.add(c.root);
      c.collide = (x, z, r) => room.nav.collides(x, z, r);
      c.router = (ax, az, bx, bz) => room.nav.route(ax, az, bx, bz);
    };
    add(this.player);
    if (!this.hostAway) add(this.host);
    this.ensurePen();
    const entry = doorInside(room.door, place === "pets" && this.petFollow.following ? 1.25 : 0.6);
    this.player.place(entry.x, entry.z, doorHeading(room.door));
    this.petFollow.enterRoom(place);
    // Just arrived: do not ask about leaving until they have stepped away.
    this.doorRest.copy(this.player.position);
    if (!this.hostAway) this.host.place(room.hostSpot.x, room.hostSpot.z, room.hostSpot.facing);
    if (place === "pets") this.petShopActivity.enter();
    this.rebuildSlots();
    this.syncShops();
    clearTownCarry(this.cast.penny);
    this.setRoomLevel(this.roomLevel(), true);
    this.focus(room.views.overview, true);
    this.hud.setVisible(true);
    this.hud.showPen(this.stepDone("pen"));
    this.updateRoomHud();
    music.start();
    this.log(`enter:${place}`);
  }

  enterTown(from: PlaceId | null) {
    if (this.area === "pets") this.petShopActivity.leave();
    this.town.setPetShop(petShopOpen(this.save));
    const newlyComplete = from && !isFreeRoomPlace(from) && this.area === from && !this.hostAway && placeProgress(this.save, from) >= 1;
    this.finishAfterTalk();
    this.wardrobe.close();
    this.hud.setTalkBubble(null);
    this.area = "town";
    this.hud.setDoorBubble(null);
    // Baseball broke the school window: it stays broken, with a puzzled onlooker (free roam only).
    const baseball = this.save.gym.steps.includes("baseball");
    this.town.setWindowBroken(baseball);
    this.town.setOnlooker(baseball);
    // The tower clock shows the classroom clock's time (one source: the save).
    this.town.setSchoolClock(schoolClockTime(this.save));
    this.engine.setScene(this.town.scene);
    this.town.scene.add(this.effects.points);
    this.ambient.clear();
    for (const c of [this.player, ...Object.values(this.cast)]) c.root.removeFromParent();
    // Neko lives in the shop even while its scene is inactive, for every save.
    this.petShop.scene.add(this.cast.neko.root);
    this.cast.neko.place(this.petShop.hostSpot.x, this.petShop.hostSpot.z, this.petShop.hostSpot.facing);
    this.player.carry(null);
    this.town.scene.add(this.player.root);
    this.ensurePen();
    this.setTownNavigation(this.player);
    // Everyone else keeps their own (often scripted) map collision; the bus body is solid for all of them.
    for (const c of this.characters) {
      if (c === this.player) continue;
      c.obstacleCollide = (x, z, r) => this.area === "town" && c.root.parent === this.town.scene &&
        !this.seasons?.active && bodyBlocked(c, x, z, r);
    }
    // Streets are longer than rooms: walk a little faster in town.
    this.player.speed = 2.6;
    if (from) {
      const door = this.town.places[from].door;
      this.player.place(door.x, door.z + 0.5, 0);
    } else this.player.place(TOWN_SPAWN.x, TOWN_SPAWN.z, TOWN_SPAWN.heading);
    let restored = 0;
    const progress = {} as Record<PlaceId, number>;
    for (const place of ROOM_PLACES) {
      const p = placeProgress(this.save, place);
      this.town.setPlaceLevel(place, 0.08 + 0.92 * p);
      progress[place] = p;
      if (!isFreeRoomPlace(place)) restored += p;
    }
    for (const id of SPOT_IDS) this.town.setSpotRestored(id, spotRestored(this.save, id));
    this.town.setLife({ progress, festivalOpen: festivalOpen(this.save), festivalDone: this.save.gym.steps.includes("festival") });
    this.setTownMap(false);
    this.hud.showMap(true);
    this.updateTownFollow(true);
    this.startStrollers();
    this.syncShops();
    for (const activity of TOWN_ACTIVITY_MODULES) activity.enterTown(this);
    this.petFollow.enterTown(from);
    this.petFollow.assertInstances();
    if (newlyComplete && from) {
      const owner = this.cast[HOSTS[from]];
      owner.faceTo(this.player.position.x, this.player.position.z);
      owner.emote("wave", 1.5);
    }
    this.engine.setLensShift(0);
    this.hud.setPlace("Magic Town", "まほうの まち", 0, 0);
    const next = this.nextPlace();
    this.hud.setObjective(next ? next.en : null, next?.ja ?? "");
    this.hud.showPen(this.stepDone("pen"));
    this.refreshPlaceLabels();
    this.marker = next?.place ? this.town.places[next.place].label.clone().add(new THREE.Vector3(0, 0.9, 0)) : null;
    music.setLevel(Math.min(1, 0.1 + 0.2 * restored));
    music.start();
  }

  /** The town's place labels from the save (on arrival, and when a place opens while the child is in town). */
  private refreshPlaceLabels() {
    // A repeated arrival without leaving (debug, harness) must not leave orphaned labels behind.
    for (const l of this.labels.values()) l.remove();
    this.labels.clear();
    for (const id of Object.keys(this.town.places) as PlaceId[]) {
      if (id === "books" && !isOpen(id, this.save)) continue;
      const p = this.town.places[id];
      const el = placeLabel(this.ui);
      if (isOpen(id, this.save)) {
        const u = this.unitsOf(id);
        el.innerHTML = `${p.name}<span class="ja">${p.ja}</span><span class="prog">★ ${u.done} / ${u.total}</span>`;
        if (u.done < u.total) el.classList.add("todo");
      } else {
        el.classList.add("locked");
        const why = !isBuilt(id) ? "Coming soon" : lockedWhy(id, this.save).en;
        el.innerHTML = `${p.name}<span class="ja">${p.ja}</span><span class="prog">🔒 ${why}</span>`;
      }
      this.labels.set(id, el);
    }
  }

  /**
   * The toy store's and graphics shop's displays and everything made there that shows elsewhere
   * (Ken's shirt, the player's own shirt): from the save. Level scripts call this after saving a design.
   */
  syncShops() {
    if (this.area === "toys") syncToyDisplays(this.toys, this.save);
    if (this.area === "graphics") syncGraphicsDisplays(this.graphics, this.save);
    if (this.area === "school") syncClassroomDecor(this.school, this.save);
    if (this.area === "town") syncTownDecor(this.town, this.save, this.cast.penny);
    dressCast(this.save, this.cast);
    dressPlayer(this.save, this.player);
    this.wardrobe.sync(this.save);
  }

  /** Restoration units of a level room (HUD stars and town labels). */
  unitsOf(place: PlaceId): { done: number; total: number } {
    if (place === "store") return { done: SLOT_KEYS.filter((k) => this.save.store.slots[k]).length, total: SLOT_KEYS.length };
    if (place === "school") return schoolUnits(this.save);
    if (place === "zoo") return zooUnits(this.save);
    if (place === "toys") return toyUnits(this.save);
    if (place === "graphics") return graphicsUnits(this.save);
    // The counter includes the alphabet book; restoration itself is placeProgress("books").
    if (place === "books") return bookstoreUnits(this.save);
    if (place === "pets") return { done: petsDrawn(this.save.postgame.pets).length, total: PET_IDS.length };
    return place === "market" ? marketUnits(this.save) : gymUnits(this.save);
  }

  /** Once earned, the magic pen is always in the player's hand (also after a reload). */
  ensurePen() {
    if (!this.stepDone("pen") || this.player.hand.children.length) return;
    this.holdItem(this.player, "magicPen", buildMagicPen(), 0.75);
  }

  /**
   * The town's objective. The shop first (mandatory), then any place in any
   * order (no single target), then the sports festival at the gym (the ending), then the
   * optional shops it opens.
   */
  nextPlace(): { place: PlaceId | null; en: string; ja: string } | null {
    if (!middleOpen(this.save)) return { place: "store", en: "Go to the Stationery Store!", ja: "ぶんぼうぐやに いこう！" };
    if (mainStoryDone(this.save)) {
      const shops = newShops(this.save);
      if (!shops.length) return null;
      return { place: shops.length === 1 ? shops[0].id : null, en: `Visit the ${listEn(shops.map((s) => s.en))}!`, ja: `${shops.map((s) => s.ja).join("と ")}に いってみよう！` };
    }
    if (festivalOpen(this.save)) return { place: "gym", en: "Go to the Gym for the sports festival!", ja: "たいいくかんで うんどうかい！" };
    return { place: null, en: "Choose a place to help!", ja: "どこを たすける？ えらぼう！" };
  }

  waitPlace(): Promise<PlaceId> {
    // Standalone room previews skip the town loop and have no Home handler.
    this.townLoopStarted = true;
    return new Promise((resolve) => (this.placeWait = { resolve }));
  }

  roomLevel(place: PlaceId = this.place): number {
    if (place === "pets") return 1;
    return 0.1 + 0.9 * placeProgress(this.save, place);
  }

  private setRoomLevel(level: number, snap: boolean) {
    if (snap) worldUniforms.uRestore.value = level;
    const p = this.place === "pets" ? 1 : placeProgress(this.save, this.place);
    this.room.setLevel(p);
    music.setLevel(p);
  }

  updateRoomHud() {
    if (this.place === "store") {
      const done = SLOT_KEYS.filter((k) => this.save.store.slots[k]).length;
      this.hud.setPlace("Penny's Stationery", "ぶんぼうぐや", done, SLOT_KEYS.length);
    } else if (this.place === "school") {
      const u = schoolUnits(this.save);
      this.hud.setPlace("Ms. Mori's Classroom", "もり先生の きょうしつ", u.done, u.total);
    } else if (this.place === "zoo") {
      const u = zooUnits(this.save);
      this.hud.setPlace("Mr. Oka's Zoo", "おかさんの どうぶつえん", u.done, u.total);
    } else if (this.place === "market") {
      const u = marketUnits(this.save);
      this.hud.setPlace("Green's Supermarket", "グリーンさんの スーパー", u.done, u.total);
    } else if (this.place === "toys") {
      const u = toyUnits(this.save);
      this.hud.setPlace("Tomo's Toy Store", "トモさんの おもちゃや", u.done, u.total);
    } else if (this.place === "graphics") {
      const u = graphicsUnits(this.save);
      this.hud.setPlace("Graphics Shop", "グラフィックショップ", u.done, u.total);
    } else if (this.place === "books") {
      // The room's colour still follows restoration (placeProgress).
      const u = bookstoreUnits(this.save);
      this.hud.setPlace("Bookstore", "ほんや", u.done, u.total);
    } else if (this.place === "pets") {
      const u = this.unitsOf("pets");
      this.hud.setPlace("Pet Shop", "ペットショップ", u.done, u.total);
    } else {
      const u = gymUnits(this.save);
      this.hud.setPlace("The Gym", "たいいくかん", u.done, u.total);
    }
  }

  /** Restoration went up: colour spreads from `from`, the room's decor and music follow. */
  progressed(from: THREE.Vector3, before: number) {
    const after = placeProgress(this.save, this.place);
    void this.colourWave(from, 0.1 + 0.9 * before, 0.1 + 0.9 * after);
    this.room.setLevel(after);
    music.setLevel(after);
    this.updateRoomHud();
    audio.fanfare();
  }

  /** Rebuild saved items in their slots (no animation). */
  private rebuildSlots() {
    const saves = this.slotSaves();
    for (const id of this.slotKeys()) {
      const slot = this.room.slots[id];
      for (const m of slot.items) this.room.scene.remove(m.root);
      slot.items = [];
      slot.ghosts.forEach((g) => (g.visible = true));
      const entry = saves[id];
      if (!entry) {
        // Drawings of an activity the child left unfinished are not part of the next try.
        delete this.slotArt[id];
        continue;
      }
      const saved = this.place === "zoo" ? expandSlotSave(entry, slot.anchors.length, COPY_TINTS[slot.word]) : entry;
      const arts = saved.arts?.length ? saved.arts : [this.legacyArt(slot.word, saved.drawing)];
      const src = saved.src ?? saved.tints.map(() => 0);
      this.slotArt[id] = { arts, src: src.slice() };
      saved.tints.forEach((tint, i) => {
        const a = slot.anchors[i];
        if (!a) return;
        const m = this.makeItem(slot.word, i, arts[src[i] ?? 0] ?? arts[0], tint);
        this.placeItem(slot, i, m);
        this.room.scene.add(m.root);
        slot.items.push(m);
        slot.ghosts[i].visible = false;
      });
    }
    if (this.room === this.schoolArea) this.school.rebuildWriting(this.save.school.glyphs, this.drawingMode);
  }

  /** Artwork for saves made before drawings were kept (their lines, in magic ink). */
  private legacyArt(word: WordId, drawing?: number[][][]): Art {
    const d = drawing?.length
      ? { strokes: drawing.map((st) => ({ color: INK.hex, points: st.map(([x, y]) => [x, y] as [number, number]) })) }
      : exampleFor(word) ?? { strokes: [{ color: INK.hex, points: [[0, 0], [10, 10]] as [number, number][] }] };
    return artFromDrawing(d, 9);
  }

  /** A display object: the child's living drawing, or (models mode) the premade model. */
  makeItem(word: WordId, index: number, art: Art | null, tint: string | null, glow = false): Made {
    if (this.drawingMode && art) {
      const cfg = DISPLAY[word];
      let displayArt = art;
      if (cfg.upright) {
        displayArt = uprightDisplayArt.get(art) ?? uprightArt(art);
        uprightDisplayArt.set(art,displayArt);
      }
      return buildLiving(displayArt, cfg.fit, { glow, label: word, hinge: cfg.hinge });
    }
    return WORD_KINDS[word].build(tint ? new THREE.Color(tint) : null, index);
  }

  /** Put an item at a display place (drawings stand facing the room). */
  private placeItem(slot: Slot, i: number, m: Made) {
    const a = slot.anchors[i];
    if ((m as Living).art) {
      // Copies step forward so overlapping pictures never z-fight; each hoop has its own
      // backboard and must stay exactly where its bracket meets the board.
      m.root.position.copy(a.p).add(new THREE.Vector3(0, 0, slot.word === "hoop" ? 0 : i * 0.012));
      m.root.rotation.set(DISPLAY[slot.word].tilt, 0, a.r.z);
      m.root.scale.setScalar(1);
    } else {
      m.root.position.copy(a.p);
      m.root.rotation.copy(a.r);
      m.root.scale.setScalar(a.s ?? 1);
    }
  }

  // ------------------------------------------------------------ displays are stock (2026-11-29)
  /**
   * Take one copy off a display: the copy there is hidden and an identical one (same drawing,
   * tint and pose) stands in its place for the caller to move, so the display visibly holds
   * one fewer. Copies go front first (anchor order). Null when the display is empty.
   */
  takeFromSlot(slot: Slot, picked?: number): { index: number; item: Made } | null {
    const index = picked !== undefined && this.visibleCopy(slot, picked) ? picked
      : slot.items.findIndex((m) => m?.root.visible && m.root.parent);
    if (index < 0) return null;
    const src = slot.items[index];
    const rec = this.slotArt[slot.id];
    const art = rec?.arts[rec.src[index] ?? 0] ?? this.artFor(slot.word);
    const item = this.makeItem(slot.word, index, art, src.tint ? "#" + src.tint.getHexString() : null);
    src.root.updateMatrixWorld();
    src.root.matrixWorld.decompose(item.root.position, item.root.quaternion, item.root.scale);
    this.room.scene.add(item.root);
    this.prop(item.root);
    src.root.visible = false;
    this.log(`took:${slot.id}:${index}`);
    return { index, item };
  }

  /** How many copies a display shows right now. */
  slotStock(slot: Slot): number {
    return slot.items.filter((m) => m && m.root.visible && m.root.parent).length;
  }

  /** Show a taken copy again (it was put back). */
  returnToSlot(slot: Slot, index: number) {
    const m = slot.items[index];
    if (m) m.root.visible = true;
  }

  /** Refill every taken copy, one pop at a time (the shopkeeper restocks between customers). */
  async restockSlot(slot: Slot, stagger = 0.12, sound = true) {
    const hidden = slot.items.map((m, i) => [m, i] as const).filter(([m]) => m && !m.root.visible);
    let k = 0;
    for (const [m] of hidden) {
      await wait(k++ ? stagger : 0);
      const scale = m.root.scale.clone();
      m.root.visible = true;
      if (sound) audio.pop(1.4 + k * 0.05);
      this.effects.twinkle(m.root.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.06, 0)), 0.12);
      void animate(0.25, (t) => m.root.scale.copy(scale).multiplyScalar(Math.max(0.01, ease.out(t))));
    }
    if (hidden.length) this.log(`restocked:${slot.id}:${hidden.length}`);
  }

  /** The first artwork drawn for a word (for gifts), if any. */
  artFor(word: WordId): Art | null {
    const id = WORD_SLOT[word];
    return (id && this.slotArt[id]?.arts[0]) || null;
  }

  // ------------------------------------------------------------ camera
  private followingRoom: RoomArea | null = null;
  private readonly followPosition = new THREE.Vector3();
  private readonly followLook = new THREE.Vector3();

  /** Read-only camera ownership for the zoo acceptance harness. */
  get zooCameraMode(): "follow" | "scripted" | null {
    return this.area === "zoo" ? (this.followingRoom === this.zoo ? "follow" : "scripted") : null;
  }

  /** Release a zoo beat's fixed view back to the existing bounded, eased camera. */
  resumeZooFollow() {
    if (this.area !== "zoo" || this.leavingRoom) return;
    this.engine.setLensShift(0);
    this.startFollow();
    this.updateFollow(this.zoo);
  }

  private startFollow() {
    if (this.inLevelRoom && this.room.follow) this.followingRoom = this.room;
  }

  private updateFollow(room: RoomArea) {
    const follow = room.follow;
    if (!follow) return;
    const { x, y, z } = this.player.position;
    const lookX = THREE.MathUtils.clamp(x, follow.look.minX, follow.look.maxX);
    const lookZ = THREE.MathUtils.clamp(z - follow.lookAhead, follow.look.minZ, follow.look.maxZ);
    this.engine.focus(
      this.followPosition.set(lookX, y + follow.up, lookZ + follow.lookAhead + follow.back),
      this.followLook.set(lookX, y + follow.lookUp, lookZ)
    );
  }

  focus(view: View, snap = false) {
    this.followingRoom = null;
    this.engine.focus(view.pos, view.look, snap);
  }

  /**
   * Conversation framing: over the player's shoulder towards the other
   * person's face (monster-island's three-quarter shot). Candidate positions
   * are tried in order of preference; the first with a clear line of sight to
   * both faces (no walls or furniture in between) wins.
   */
  talkView(a: Character, b: Character): View {
    if (this.inLevelRoom && (a.root.parent !== this.room.scene || b.root.parent !== this.room.scene)) return this.room.views.overview;
    const pa = a.position;
    const pb = b.position;
    const dir = new THREE.Vector3().subVectors(pb, pa).setY(0);
    if (dir.lengthSq() < 1e-4) dir.set(1, 0, 0);
    dir.normalize();
    const side = new THREE.Vector3(dir.z, 0, -dir.x);
    // Prefer the side towards the open (cut-away) front of the diorama.
    const firstSide = side.z >= 0 ? 1 : -1;
    const look = pb.clone().lerp(pa, 0.35).setY(1.05);
    const heads = [pa.clone().setY(1.1), pb.clone().setY(1.15)];
    const ray = this.engine.raycaster;
    const clear = (from: THREE.Vector3) =>
      heads.every((hd) => {
        const to = hd.clone().sub(from);
        const len = to.length();
        ray.set(from, to.normalize());
        ray.far = len;
        const hit = ray.intersectObjects(this.room.solids, false)[0];
        ray.far = Infinity;
        return !hit || hit.distance > len - 0.3;
      });
    const room = this.room.bounds;
    for (const back of [1.3, 1.9, 0.6]) {
      for (const off of [2.4, 1.7, 3.0]) {
        for (const s of [firstSide, -firstSide]) {
          for (const hgt of [2.2, 2.9]) {
            const c = pa.clone().addScaledVector(dir, -back).addScaledVector(side, s * off);
            c.y = hgt;
            c.x = Math.max(room.minX + 0.25, Math.min(room.maxX - 0.25, c.x));
            c.z = Math.max(room.minZ + 0.25, Math.min(room.maxZ + 3.05, c.z));
            if (clear(c)) return { pos: c, look };
          }
        }
      }
    }
    return { pos: this.room.views.overview.pos.clone(), look };
  }

  setMarker(p: THREE.Vector3 | null) {
    this.marker = p ? p.clone() : null;
  }

  // ------------------------------------------------------------ talking
  charOf(who: Speaker): Character | null {
    if (who === "player") return this.player;
    if (who === "pen" || who === "narrator") return null;
    return this.cast[who];
  }

  async say(who: Speaker, en: string, ja?: string, signal?: AbortSignal) {
    const c = this.charOf(who);
    if (c && c !== this.player) {
      this.lastSpeaker = c;
      this.lastSpeakerAt = performance.now();
    }
    this.checkVisit();
    this.engine.setLensShift(0.11);
    const link = this.visitSignal(signal);
    await this.dialogue.say(who, en, this.save.settings.japanese ? ja : undefined, link.signal).finally(link.release);
    this.checkVisit();
  }

  /** The caller's own signal (if any) together with the visit's. */
  private visitSignal(signal?: AbortSignal): { signal?: AbortSignal; release(): void } {
    if (signal && this.visit) return followSignals(signal, this.visit.signal);
    return { signal: signal ?? this.visit?.signal, release: () => {} };
  }

  async ask(spec: AskSpec): Promise<PhraseId> {
    const asker = spec.question ? this.charOf(spec.question.who) : null;
    if (asker && asker !== this.player) {
      this.lastSpeaker = asker;
      this.lastSpeakerAt = performance.now();
    }
    this.dialogue.hide();
    this.engine.setLensShift(0.12);
    // Options are never read aloud on their own: each card has a 🔊 button for that (2026-11-29).
    const link = this.visitSignal(spec.signal);
    const id = await this.asker.ask({ ...spec, signal: link.signal, model: spec.model ?? false }).finally(link.release);
    this.log("said:" + id);
    return id;
  }

  /** "Do you have a ...?" answered truthfully: wrong answers get a gentle second chance. */
  async yesNo(who: NpcId, question: string, truth: boolean, wrong: { en: string; ja: string }, ja?: string): Promise<void> {
    await this.say(who, question, ja);
    let tries = 0;
    for (;;) {
      const id = await this.ask({
        kind: "choice",
        options: tries >= 2 ? [truth ? "yesIDo" : "noIDont"] : ["yesIDo", "noIDont"],
        question: { who, en: question },
        help: "もっているかな？ よく みて こたえよう！"
      });
      const saidYes = id === "yesIDo";
      if (saidYes === truth) {
        this.player.emote(saidYes ? "nod" : "shake", 0.8);
        return;
      }
      tries++;
      this.cast[who].emote("think", 1.6);
      await this.say(who, wrong.en, wrong.ja);
    }
  }

  // ------------------------------------------------------------ waiting for the child
  objective(en: string | null, ja = "", at: THREE.Vector3 | null = null) {
    this.hud.setObjective(en, ja);
    this.setMarker(at);
  }

  spotOf(id: string): Spot {
    return this.room.slots[id] ?? this.room.spots[id];
  }

  /**
   * Wait until the child clicks one of these slots or spots. The player sets off towards it,
   * but the caller does not wait for the walk (2026-11-29: every click here opens a drawing or
   * writing panel, which now opens at once); `settleArrivals` puts whoever is still on the way
   * neatly at their place when the panel closes. `walk: "wait"` keeps the old full walk.
   */
  async waitSlot<T extends string>(ids: T[], view: View = this.room.views.overview, opts: { walk?: "wait" | "background" } = {}): Promise<T> {
    this.dialogue.hide();
    this.engine.setLensShift(0);
    this.focus(view);
    // A zoo choice is free walking; the chooser's overview must not retain camera ownership.
    this.resumeZooFollow();
    const id = (await this.waitClick({ ids })) as T;
    this.setMarker(null);
    const slot = this.room.slots[id];
    const spot = this.spotOf(id);
    const face = slot ? slot.anchors[0].p : this.room.spots[id].face;
    const walk = this.walkThen(this.player, spot.stand.x, spot.stand.z, face);
    if (opts.walk === "wait") await walk;
    return id;
  }

  private waitClick(wait: { ids: string[]; pick?: boolean; idle?: boolean }): Promise<string> {
    const visit = this.visit;
    return new Promise((resolve, reject) => {
      if (visit?.leaving) return reject(visit.signal.reason);
      const leave = () => {
        if (this.slotWait === mine) this.slotWait = null;
        reject(visit!.signal.reason);
      };
      const mine = this.slotWait = { ...wait, resolve: (id: string) => {
        visit?.signal.removeEventListener("abort", leave);
        resolve(id);
      } };
      visit?.signal.addEventListener("abort", leave, { once: true });
    });
  }

  /** Where people are walking to while a panel is open: placed there when it closes. */
  private arrivals = new Map<Character, { x: number; z: number; face: { x: number; z: number } }>();

  /**
   * Walk somewhere, then face `face`; if a panel closes first, `settleArrivals` places the
   * walker there at once instead (the walk was only on show while the child drew).
   */
  walkThen(c: Character, x: number, z: number, face: { x: number; z: number }): Promise<void> {
    const target = { x, z, face };
    this.arrivals.set(c, target);
    return c.go(x, z).then((done) => {
      if (this.arrivals.get(c) !== target) return;
      this.arrivals.delete(c);
      if (done) c.faceTo(face.x, face.z);
    });
  }

  /** Everyone still walking to a `walkThen` target is placed there, facing it. */
  settleArrivals() {
    for (const [c, t] of this.arrivals) {
      this.arrivals.delete(c);
      if (c.root.parent !== this.room.scene) continue;
      const far = Math.hypot(c.position.x - t.x, c.position.z - t.z) > 0.05;
      if (far) {
        c.stop();
        c.place(t.x, t.z, Math.atan2(t.face.x - t.x, t.face.z - t.z));
      } else c.faceTo(t.face.x, t.face.z);
    }
  }

  /**
   * Wait for a click on one of these slots without walking there or moving the camera: the
   * child clicks a display again and again (counting food into a basket) while a speaking
   * prompt stays open. Resolves "" when `cancelPick()` ends the wait.
   */
  pickSlot(ids: string[], opts: { idle?: boolean } = {}): Promise<string> {
    this.pickedIndex = undefined;
    // A shop waiting for the next order in free roam: nothing is half done.
    if (!this.scripting) this.unsaved.clear();
    return this.waitClick({ ids, pick: true, idle: opts.idle });
  }

  get lastPickIndex(): number | undefined { return this.pickedIndex; }

  get entranceState() { return this.entrance ? { ...this.entrance } : null; }

  pickOpacity(character: Character): number { return this.obstruction.opacity(character); }

  async flyPickedItem(slot: Slot, duration: number, update: (progress: number) => void) {
    this.pickFlight = slot;
    try {
      await animate(duration, update);
    } finally {
      this.pickFlight = null;
    }
  }

  private visibleCopy(slot: Slot, index: number): boolean {
    const root = slot.items[index]?.root;
    return !!root?.visible && !!root.parent;
  }

  private nearestPickedCopy(slot: Slot, x: number, y: number, from?: number): number | undefined {
    const bounds = new THREE.Box3();
    const center = new THREE.Vector3();
    let nearest: number | undefined;
    let best = Infinity;
    let hitIndex: number | undefined;
    let closestHit = Infinity;
    for (let index = 0; index < slot.items.length; index++) {
      if (!this.visibleCopy(slot, index)) continue;
      const root = slot.items[index].root;
      let distance: number;
      if (from !== undefined) {
        distance = slot.anchors[index].p.distanceToSquared(slot.anchors[from].p);
      } else {
        const hit = this.engine.pick(x, y, [root]);
        if (hit && hit.distance < closestHit) {
          closestHit = hit.distance;
          hitIndex = index;
        }
        const screen = this.engine.toScreen(bounds.setFromObject(root).getCenter(center));
        distance = screen ? (screen.x - x) ** 2 + (screen.y - y) ** 2 : Infinity;
      }
      if (distance < best) {
        best = distance;
        nearest = index;
      }
    }
    return hitIndex ?? nearest;
  }

  cancelPick() {
    const w = this.slotWait;
    this.slotWait = null;
    w?.resolve("");
  }

  /** Test hook: click a slot or spot. */
  clickSlot(id: string, index?: number): boolean {
    const slot = this.slotWait?.pick ? this.room.slots[id] : undefined;
    if (slot && index !== undefined && slot.anchors[index] && !this.visibleCopy(slot, index)) {
      index = this.nearestPickedCopy(slot, 0, 0, index);
    }
    return this.resolveSlotPick(id, slot ? index : undefined);
  }

  private resolveSlotPick(id: string, index?: number): boolean {
    if (!this.slotWait?.ids.includes(id)) return false;
    const w = this.slotWait;
    this.slotWait = null;
    this.pickedIndex = index;
    w.resolve(id);
    return true;
  }

  clickPlace(id: PlaceId): boolean {
    if (!this.placeWait || this.townActivity || !isBuilt(id) || !isOpen(id, this.save)) return false;
    const w = this.placeWait;
    this.placeWait = null;
    w.resolve(id);
    return true;
  }

  get waitingFor(): string {
    if (this.slotWait) return "slot:" + this.slotWait.ids.join(",");
    if (this.placeWait) return "place";
    if (this.asker.open) return "ask";
    if (this.draw.isOpen) return "draw";
    return "";
  }

  // ------------------------------------------------------------ drawing
  private guess(d: Drawing) {
    if (this.writingTarget) return this.guessGlyph(d, this.writingTarget);
    const r = this.recognizer;
    const word = this.drawingWord;
    if (!r) return null;
    const rec = r.recognize(strokesOf(d));
    const g = liveGuess(rec, word);
    if (!g) return null;
    if (g.isTarget && word) return { text: wordWithArticle(word), isTarget: true };
    return { text: withArticle(g.label), isTarget: false };
  }

  private drawingWord: TargetId | null = null;

  /**
   * Draw anything (2026-12-02: toy and product designs, decorations): no recognition, no help
   * ladder; every finished drawing is accepted. `base` (a recognised picture) stays on the paper.
   * Resolves null if the child closes the panel (the caller decides what that means).
   */
  async drawFree(near: Spot, free: FreeDrawing, opts: { color?: string; paper?: PaperSpec; celebrate?: boolean } = {}): Promise<DrawOutcome | null> {
    this.checkVisit();
    this.drawingWord = null;
    this.focus(near.view);
    this.dialogue.hide();
    this.engine.setLensShift(0);
    this.draw.open({ word: "", wordWithArticle: "", ja: "", help: 0, example: null, color: opts.color, touchpadPen: this.save.settings.touchpadPen, free, paper: opts.paper });
    this.engine.renderEvery = 2;
    const ev = await this.draw.next();
    this.engine.renderEvery = 1;
    if (ev.kind === "cancel") {
      this.draw.hide();
      return null;
    }
    this.unsaved.add("drawing");
    this.log("verdict:free:accept");
    if (opts.celebrate !== false) await this.draw.celebrate("Great");
    this.settleArrivals();
    await this.draw.leave();
    return { drawing: ev.drawing, rect: ev.rect, crayon: dominantCrayon(ev.drawing), how: "nomodel" };
  }

  /** The full drawing loop for one target: help ladder, surprises, unclear tries. */
  async drawFor(target: TargetId | GuidedDrawingTarget, near: Spot, opts: DrawOptions & { allowCancel: true }): Promise<DrawOutcome | null>;
  async drawFor(target: TargetId | GuidedDrawingTarget, near: Spot, opts?: DrawOptions & { allowCancel?: undefined }): Promise<DrawOutcome>;
  async drawFor(target: TargetId | GuidedDrawingTarget, near: Spot, opts: DrawOptions = {}): Promise<DrawOutcome | null> {
    const guided = typeof target === "string" ? null : target;
    const w = typeof target === "string" ? WORDS[target] : target;
    const name = typeof target === "string" ? wordWithArticle(target) : target.name;
    const example = typeof target === "string" ? exampleFor(target) : target.example;
    const model = this.recognizer;
    const recognize = typeof target === "string"
      ? model && ((strokes: ReturnType<typeof strokesOf>) => judge(model.recognize(strokes), target, { strict: opts.strict }))
      : target.judge;
    const attempts = new AttemptTracker({ extraHelp: this.save.settings.help === "extra", strict: !!opts.strict });
    attempts.useHint(opts.help ?? 0);
    this.drawingWord = typeof target === "string" ? target : null;
    this.focus(near.view);
    const openPanel = () => {
      this.checkVisit();
      this.dialogue.hide();
      this.engine.setLensShift(0);
      this.draw.open({
        word: w.en,
        wordWithArticle: name,
        ja: w.ja,
        help: attempts.helpLevel,
        onHint: (level) => { attempts.useHint(level); this.draw.setAssist(attempts.assistUnlocked); },
        example,
        reference: guided?.reference,
        promptJa: guided?.promptJa,
        starColor: opts.starColor,
        color: opts.color,
        colorWord: opts.colorWord ?? null,
        touchpadPen: this.save.settings.touchpadPen,
        firstTime: opts.firstTime && attempts.misses === 0,
        paper: opts.paper
      });
      this.draw.setAssist(attempts.assistUnlocked);
      this.engine.renderEvery = 2;
      this.objective(goal, goalJa);
    };
    const goal = opts.colorWord ? `Draw a ${opts.colorWord.en} ${w.en}!` : `Draw ${name}!`;
    const goalJa = guided?.promptJa ?? (opts.colorWord ? `${opts.colorWord.ja}の ${w.ja}を かこう！` : `${w.ja}を かこう！`);
    openPanel();
    for (;;) {
      const ev = await this.draw.next();
      if (ev.kind === "cancel") {
        this.draw.hide();
        this.engine.renderEvery = 1;
        if (opts.allowCancel) {
          this.drawingWord = null;
          this.objective(null);
          this.checkVisit();
          return null;
        }
        this.objective(goal, goalJa, near.marker);
        await this.waitSlot([near.id]);
        this.setMarker(null);
        openPanel();
        continue;
      }
      const strokes = strokesOf(ev.drawing);
      const assisted = ev.kind === "assist" && attempts.assistUnlocked;
      const verdict: Verdict = assisted
        ? { kind: "accept", how: "model", score: 0 }
        : recognize ? recognize(strokes)
        : hasMinimumInk(strokes, POLICY) ? { kind: "accept", how: "model", score: 0 }
        : { kind: "unclear", reason: "tooLittle", best: null, countsAsMiss: false };
      const { genuine } = attempts.submit(strokes, verdict.kind === "surprise" || (verdict.kind === "unclear" && verdict.countsAsMiss));
      this.log(`verdict:${guided ? w.en : target}:${assisted ? "assist" : verdict.kind}${verdict.kind === "surprise" ? ":" + verdict.label : ""}`);
      if (verdict.kind === "accept") {
        this.unsaved.add("drawing");
        await this.draw.celebrate(opts.celebrateAs ? opts.celebrateAs(ev.drawing) ?? "Great" : w.en, assisted);
        this.settleArrivals();
        await this.draw.leave();
        this.engine.renderEvery = 1;
        this.drawingWord = null;
        this.objective(null);
        if (assisted) this.hud.say("The magic pen helped you!", "まほうのペンが てつだってくれたよ！");
        else if (!recognize) this.hud.say("The magic pen can't check pictures right now. Great drawing!", "いまは まほうのペンが えを みられないよ。じょうずに かけたね！");
        return { drawing: ev.drawing, rect: ev.rect, crayon: dominantCrayon(ev.drawing), how: assisted ? "assist" : recognize ? verdict.how : "nomodel" };
      }
      if (!genuine) {
        this.draw.nudge("Try changing your picture, or use Hint!", "えを なおしてみよう！ヒントも つかえるよ！");
        continue;
      }
      this.draw.setHelp(attempts.helpLevel);
      this.draw.setAssist(attempts.assistUnlocked);
      if (verdict.kind === "surprise") {
        if (opts.strict || typeof target !== "string") {
          this.draw.feedback(`That looks like ${withArticle(verdict.label)}! Let's draw ${name}.`, `${w.ja}を かいてみよう！`);
          continue;
        }
        this.settleArrivals();
        await this.draw.leave();
        this.engine.renderEvery = 1;
        await this.surprise(verdict.label, ev.drawing, ev.rect, near, target as WordId);
        openPanel();
        continue;
      }
      if (verdict.reason === "tooLittle") this.draw.feedback("Draw it bigger!", "もっと おおきく かいてね！");
      else if (verdict.reason === "shape") this.draw.feedback(`Hmm… ${withArticle(verdict.best ?? "shape")}? Add more lines!`, "もうすこし かきたしてみよう！");
      else this.draw.feedback(`Hmm… I can't tell. Look at the hint!`, "うーん、わからないなあ。ヒントを みてね！");
    }
  }

  /** The wrong thing appears and plays, people react, then it goes puff. */
  private async surprise(label: string, drawing: Drawing, rect: DOMRect, near: Spot, word: WordId) {
    const B = this.room.bounds;
    const scene = this.room.scene;
    const nav = this.room.nav;
    // The front part of the room (towards the camera), clear of the walls.
    const front = B.minZ + 0.7 * (B.maxZ - B.minZ);
    const spot = new THREE.Vector3(Math.max(B.minX + 1.25, Math.min(B.maxX - 0.65, near.stand.x + 0.9)), 0, Math.max(front, Math.min(B.maxZ - 0.8, near.stand.z + 0.5)));
    if (nav.collides(spot.x, spot.z, 0.3)) {
      const [fx, fz] = nav.nearestFree(spot.x, spot.z);
      spot.set(fx, 0, fz);
    }
    // Frame the spot where it appears, with room to play around it.
    this.focus({ pos: new THREE.Vector3(spot.x + 0.6, 2.6, Math.min(spot.z + 3.8, B.maxZ + 3.25)), look: new THREE.Vector3(spot.x, 0.55, spot.z - 0.2) });
    const roam = { minX: Math.max(B.minX + 1.05, spot.x - 1.6), maxX: Math.min(B.maxX - 0.5, spot.x + 1.6), minZ: Math.max(front - 0.25, spot.z - 0.6), maxZ: Math.min(B.maxZ - 0.3, spot.z + 1.3) };
    let made: Made;
    let play: Promise<void>;
    if (this.drawingMode) {
      // Their own drawing comes to life and behaves like what it is.
      const b = behaviourOf(label);
      const m = buildLiving(artFromDrawing(drawing), fitFor(b), { shadow: true, glow: true, label });
      const yaw = Math.atan2(this.engine.goalPos.x - spot.x, this.engine.goalPos.z - spot.z);
      await bringToLife(this.engine, scene, this.effects, m, screenBox(drawing, rect), spot, new THREE.Euler(0, yaw, 0));
      made = m;
      audio.animal(label);
      play = playLiving(m, b, { effects: this.effects, roam, camera: this.engine.camPos });
    } else {
      const crayon = dominantCrayon(drawing);
      const thing = buildSurprise(label, crayon ? new THREE.Color(crayon.hex) : null, drawing);
      await flySketch(this.engine, scene, this.effects, drawing, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, size: rect.height * 0.8 }, spot.clone().setY(0.4), 0.5);
      await materialize(scene, this.effects, thing.made, spot, Math.atan2(this.engine.camPos.x - spot.x, this.engine.camPos.z - spot.z));
      made = thing.made;
      audio.animal(label);
      play = thing.play({ effects: this.effects, roam, camera: this.engine.camPos });
    }
    this.hud.say(`${capital(withArticle(label))}!`, "", 2400);
    this.host.emote("laugh", 2.2);
    this.player.emote("surprised", 1.4);
    await Promise.all([play, this.dialogue.announce(this.hostId, `${capital(withArticle(label))}! Ha ha! But it's not ${wordWithArticle(word)}.`, this.save.settings.japanese ? `わあ、おもしろい！ でも ${WORDS[word].ja}じゃないね。` : undefined)]);
    await poof(scene, this.effects, made);
    this.dialogue.hide();
  }

  // ------------------------------------------------------------ writing (Level 2)
  private writingTarget: string | null = null;

  private guessGlyph(d: Drawing, target: string) {
    const r = this.glyphs;
    if (!r) return null;
    const parts = splitGlyphs(strokesOf(d), target.length);
    if (!parts) return null;
    const chars = [...target];
    const ok = parts.every((p, i) => {
      const rec = r.recognize(p);
      return rec.ink >= GLYPH_POLICY.minInk * 0.8 && glyphScore(rec, chars[i]) >= 0.4;
    });
    return ok ? { text: `"${target}"`, isTarget: true } : null;
  }

  /**
   * Write a character (or two side by side, "12") at a spot: the same help
   * ladder as drawing (example, then a stencil to trace, then voluntary help).
   */
  async writeGlyph(target: string, near: Spot, opts: { firstTime?: boolean; cancellable: true }): Promise<WriteOutcome | null>;
  async writeGlyph(target: string, near: Spot, opts?: { firstTime?: boolean }): Promise<WriteOutcome>;
  async writeGlyph(target: string, near: Spot, opts: { firstTime?: boolean; cancellable?: boolean } = {}): Promise<WriteOutcome | null> {
    const chars = [...target];
    const attempts = new AttemptTracker({ extraHelp: this.save.settings.help === "extra", strict: false });
    const name = glyphName(target);
    const goal = `Write ${name}!`;
    const goalJa = `${glyphNameJa(target)}を かこう！`;
    this.writingTarget = target;
    this.focus(near.view);
    const openPanel = () => {
      this.checkVisit();
      this.dialogue.hide();
      this.engine.setLensShift(0);
      this.draw.open({
        word: target,
        wordWithArticle: name,
        ja: target,
        help: attempts.helpLevel,
        onHint: (level) => { attempts.useHint(level); this.draw.setAssist(attempts.assistUnlocked); },
        example: glyphExample(target),
        touchpadPen: this.save.settings.touchpadPen,
        firstTime: opts.firstTime && attempts.misses === 0,
        writing: { title: `Write ${name}!`, ja: goalJa, say: `Write ${name}!` }
      });
      this.draw.setAssist(attempts.assistUnlocked);
      this.engine.renderEvery = 2;
      this.objective(goal, goalJa);
    };
    openPanel();
    for (;;) {
      const ev = await this.draw.next();
      if (ev.kind === "cancel") {
        this.draw.hide();
        this.engine.renderEvery = 1;
        if (opts.cancellable) {
          this.writingTarget = null;
          this.objective(null);
          return null;
        }
        this.objective(goal, goalJa, near.marker);
        await this.waitSlot([near.id]);
        this.setMarker(null);
        openPanel();
        continue;
      }
      const strokes = strokesOf(ev.drawing);
      const parts = splitGlyphs(strokes, chars.length);
      const toDrawing = (ps: typeof strokes): Drawing => ({ strokes: ev.drawing.strokes.filter((s) => ps.includes(s.points)) });
      const assisted = ev.kind === "assist" && attempts.assistUnlocked;
      let fixChar: string | null = null;
      let verdict: GlyphVerdict;
      if (assisted) verdict = { kind: "accept", how: "model", score: 0 };
      else if (!this.glyphs) verdict = hasMinimumInk(strokes, GLYPH_POLICY)
        ? { kind: "accept", how: "model", score: 0 }
        : { kind: "unclear", reason: "tooLittle", countsAsMiss: false };
      else if (!parts) verdict = { kind: "unclear", reason: "unsure", countsAsMiss: true };
      else {
        const vs = parts.map((p, i) => judgeGlyph((this.glyphs as Recognizer).recognize(p), chars[i]));
        verdict = vs.find((v) => v.kind !== "accept") ?? vs[0];
        if (vs.some((v) => v.kind === "accept") && vs.some((v) => v.kind !== "accept")) fixChar = chars[vs.findIndex((v) => v.kind !== "accept")];
      }
      const { genuine } = attempts.submit(strokes, verdict.kind === "other" || (verdict.kind === "unclear" && verdict.countsAsMiss));
      this.log(`write:${target}:${assisted ? "assist" : verdict.kind}${verdict.kind === "other" ? ":" + verdict.label : ""}`);
      if (verdict.kind === "accept") {
        this.unsaved.add("drawing");
        await this.draw.celebrate(target, assisted);
        this.settleArrivals();
        await this.draw.leave();
        this.engine.renderEvery = 1;
        this.writingTarget = null;
        this.objective(null);
        if (assisted) this.hud.say("The magic pen helped you!", "まほうのペンが てつだってくれたよ！");
        else if (!this.glyphs) this.hud.say("The magic pen can't check pictures right now. Great drawing!", "いまは まほうのペンが えを みられないよ。じょうずに かけたね！");
        const drawings = parts && parts.length === chars.length ? parts.map(toDrawing) : [ev.drawing];
        return { drawings, rect: ev.rect, how: assisted ? "assist" : this.glyphs ? verdict.how : "nomodel" };
      }
      if (!genuine) {
        this.draw.nudge("Try changing your letter, or use Hint!", "もじを なおしてみよう！ヒントも つかえるよ！");
        continue;
      }
      this.draw.setHelp(attempts.helpLevel);
      this.draw.setAssist(attempts.assistUnlocked);
      if (fixChar) {
        this.draw.feedback(`Check the "${fixChar}"!`, `「${fixChar}」を なおしてみよう！`);
        continue;
      }
      if (verdict.kind === "other") {
        this.draw.feedback(`That looks like "${verdict.label}"! Write "${target}".`, `それは「${verdict.label}」みたい。「${target}」を かいてね！`);
        continue;
      }
      if (verdict.reason === "tooLittle") this.draw.feedback("Write it bigger!", "もっと おおきく かいてね！");
      else if (!parts) this.draw.feedback(`Write ${chars.join(" and ")}, side by side!`, `${chars.join(" と ")}を ならべて かいてね！`);
      else if (verdict.reason === "scribble") this.draw.feedback(`Hmm… a scribble? Look at the hint!`, "うーん、ぐるぐる？ ヒントを みてね！");
      else this.draw.feedback(`Hmm… I can't read it. Look at the hint!`, "うーん、よめないなあ。ヒントを みてね！");
    }
  }

  // ------------------------------------------------------------ restoring
  /**
   * Turn an accepted drawing into the slot's first object (flight, unfold,
   * entrance), then let the magic fill the other places. Saves the slot.
   */
  async restore(id: string, out: DrawOutcome, opts: { anchor?: number; fill?: boolean; tints?: (string | null)[]; save?: boolean } = {}): Promise<Made> {
    const slot = this.room.slots[id];
    const kind = WORD_KINDS[slot.word];
    const index = opts.anchor ?? 0;
    const a = slot.anchors[index];
    // Models mode: a crayon drawn in magic ink is an ink-coloured crayon; other things keep natural colours.
    const tint = kind.tintable && out.crayon ? out.crayon.hex : slot.word === "crayon" ? INK.hex : null;
    const art = artFromDrawing(out.drawing);
    const rec = (this.slotArt[id] ??= { arts: [], src: [] });
    rec.arts.push(art);
    rec.src[index] = rec.arts.length - 1;
    slot.ghosts[index].visible = false;
    this.focus(slot.view);
    const m = this.makeItem(slot.word, index, art, tint, true);
    if (this.drawingMode) {
      // The drawing itself lifts off the page and flies to its place.
      this.placeItem(slot, index, m);
      const at = m.root.position.clone();
      const rot = m.root.rotation.clone();
      await bringToLife(this.engine, this.room.scene, this.effects, m as Living, screenBox(out.drawing, out.rect), at, rot);
      await ENTRANCES[DISPLAY[slot.word].entrance](m as Living);
    } else {
      m.root.scale.setScalar(a.s ?? 1);
      const r = out.rect;
      await flySketch(this.engine, this.room.scene, this.effects, out.drawing, { x: r.left + r.width / 2, y: r.top + r.height / 2, size: r.height * 0.8 }, a.p.clone().add(new THREE.Vector3(0, m.height * 0.6, 0)), Math.max(0.35, m.height * 1.2));
      await materialize(this.room.scene, this.effects, m, a.p, a.r);
      await kind.intro(m, { effects: this.effects });
    }
    slot.items[index] = m;
    this.log("restored:" + id + ":" + index);
    if (opts.fill !== false) await this.fillSlot(id, index, opts.tints);
    if (opts.save !== false) this.saveSlot(id, out.drawing);
    return m;
  }

  /** The magic copies the drawing(s) into the rest of the display. */
  async fillSlot(id: string, from: number, tints?: (string | null)[]) {
    const slot = this.room.slots[id];
    const base = slot.anchors[from].p.clone();
    const rec = (this.slotArt[id] ??= { arts: [], src: [] });
    const jobs: Promise<void>[] = [];
    let k = 0;
    for (let i = 0; i < slot.anchors.length; i++) {
      if (slot.items[i]) continue;
      const tint = tints?.[i] ?? COPY_TINTS[slot.word]?.[k % (COPY_TINTS[slot.word]?.length ?? 1)] ?? null;
      // Copies are the child's own drawings again (taking turns if there are several).
      const srcIndex = rec.arts.length ? k % rec.arts.length : 0;
      rec.src[i] = srcIndex;
      const m = this.makeItem(slot.word, i, rec.arts[srcIndex] ?? null, tint);
      slot.ghosts[i].visible = false;
      slot.items[i] = m;
      this.placeItem(slot, i, m);
      const at = m.root.position.clone();
      const rot = m.root.rotation.clone();
      const scale = m.root.scale.x;
      jobs.push(wait(0.18 * k).then(() => copyFrom(this.room.scene, this.effects, base, m, at, rot)).then(() => void m.root.scale.setScalar(scale)));
      k++;
    }
    await Promise.all(jobs);
  }

  saveSlot(id: string, drawing: Drawing | null) {
    const slot = this.room.slots[id];
    const tints = slot.items.map((m) => (m?.tint ? "#" + m.tint.getHexString() : null));
    const simplified = drawing ? simplifyLikeQuickDraw(strokesOf(drawing)).map((s) => s.map(([x, y]) => [x, y])) : undefined;
    const rec = this.slotArt[id];
    const before = placeProgress(this.save, this.place);
    (this.slotSaves() as Record<string, SlotSave>)[id] = { tints, drawing: simplified, arts: rec?.arts.slice(), src: rec ? slot.items.map((_, i) => rec.src[i] ?? 0) : undefined };
    this.persist();
    this.unsaved.delete("drawing");
    this.progressed(slot.anchors[0].p, before);
  }

  /** Keep a written character (the child's handwriting) and show it in the classroom. */
  saveGlyph(key: GlyphKey, art: Art, from: THREE.Vector3) {
    const before = placeProgress(this.save, "school");
    this.save.school.glyphs[key] = art;
    this.persist();
    this.unsaved.delete("drawing");
    if (placeProgress(this.save, "school") > before) this.progressed(from, before);
    else this.updateRoomHud();
  }

  /** Colour spreads from a restored object across the room. */
  async colourWave(from: THREE.Vector3, level0: number, level1: number) {
    const u = worldUniforms;
    u.uRestore.value = level0;
    u.uWave.value.set(from.x, from.y, from.z, 0.01);
    u.uWaveBoost.value = level1 - level0;
    const { minX, maxX, minZ, maxZ } = this.room.bounds;
    const radius = 1 + Math.hypot(Math.max(Math.abs(from.x - minX), Math.abs(from.x - maxX)), Math.max(Math.abs(from.z - minZ), Math.abs(from.z - maxZ)), from.y);
    await animate(1.8, (k) => (u.uWave.value.w = THREE.MathUtils.lerp(0.01, radius, ease.out(k))));
    u.uRestore.value = level1;
    u.uWaveBoost.value = 0;
    u.uWave.value.w = -1;
  }

  // ------------------------------------------------------------ people
  /** Let a character walk in this room (collisions and routes on its floor). */
  inRoom(c: Character) {
    const room = this.room;
    if (c.root.parent !== room.scene) room.scene.add(c.root);
    c.collide = (px, pz, r) => room.nav.collides(px, pz, r);
    c.router = (ax, az, bx, bz) => room.nav.route(ax, az, bx, bz);
  }

  /** The current scene's stage (strollers keep off it until `until`). */
  private stage: { room: RoomArea; path: StagePoint[]; until: number } | null = null;

  /**
   * Clear the stage for a scene (2026-11-29): everyone not taking part (`cast`) who stands within
   * STAGE_R of `path` (the speaker's walk, then the player's place) steps aside to the nearest
   * free place, and strollers keep off it for a while. The host and seated people stay put.
   */
  clearStage(cast: Character[], path: StagePoint[]) {
    if (this.area === "town" || !path.length) return;
    const room = this.room;
    this.stage = { room, path, until: performance.now() + STAGE_MS };
    const others = (Object.entries(this.cast) as [NpcId, Character][]).filter(
      ([id, c]) => !cast.includes(c) && c !== this.player && c.root.parent === room.scene && id !== this.hostId
    );
    const people = [this.player, ...Object.values(this.cast)].filter((c) => c.root.parent === room.scene);
    const claimed: StagePoint[] = [];
    for (const [id, c] of others) {
      if (c.seated || !inStage(c.position, path)) continue;
      const free = (p: StagePoint) =>
        !room.nav.collides(p.x, p.z, c.radius) &&
        people.every((o) => o === c || Math.hypot(o.position.x - p.x, o.position.z - p.z) > c.radius + o.radius + 0.1) &&
        claimed.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > 0.7) &&
        this.canStepAside(c, p);
      const to = pickAside(c.position, path, free);
      if (!to) continue;
      claimed.push(to);
      const strolling = this.ambient.has(id);
      if (strolling) this.ambientBusy.add(id);
      this.log(`aside:${id}`);
      const last = path[path.length - 1];
      void c.go(to.x, to.z).then(async () => {
        c.faceTo(last.x, last.z);
        if (!strolling) return;
        await wait(2 + Math.random() * 2);
        this.ambientBusy.delete(id);
      });
    }
  }

  private canStepAside(c: Character, to: StagePoint): boolean {
    const nav = this.room.nav;
    let { x, z } = c.position;
    for (const [px, pz] of nav.route(x, z, to.x, to.z)) {
      if (!nav.clearLine(x, z, px, pz, c.radius)) return false;
      x = px;
      z = pz;
    }
    return Math.hypot(x - to.x, z - to.z) < 0.2;
  }

  /** Whether a stroller should keep off this place (it is on the current stage). */
  private onStage(x: number, z: number): boolean {
    return this.stage?.room === this.room && performance.now() < this.stage.until && inStage({ x, z }, this.stage.path, STAGE_R + 0.3);
  }

  async npcEnter(id: NpcId, x: number, z: number, opts: { keepDoor?: boolean; frame?: boolean; walkView?: View; clearStage?: false } = {}) {
    this.checkVisit();
    this.markUnsaved();
    const c = this.cast[id];
    const room = this.room;
    const door = room.door;
    const inside = doorInside(door);
    const outside = doorOutside(door);
    this.ambient.delete(id);
    const me = this.player?.position;
    if (me && opts.clearStage !== false) {
      const route = room.nav.route(inside.x, inside.z, x, z).map(([px, pz]) => ({ x: px, z: pz }));
      this.clearStage([c], [inside, ...route, { x, z }, { x: me.x, z: me.z }]);
    }
    // A suspended route can resume when walkTo resolves its pending waypoint.
    c.stop();
    this.inRoom(c);
    c.place(outside.x, outside.z, doorHeading(door));
    // The doorway is outside the walkable room: no collision until they are inside.
    c.collide = null;
    c.router = null;
    // A compact walk through the narrow doorway: arms close to the body, no gestures.
    c.tuckArms = true;
    const follows = opts.frame !== false && !opts.walkView;
    this.entrance = { id, phase: opts.frame === false ? "custom" : "door" };
    if (opts.frame !== false) this.focus(room.views.door);
    await this.openDoor(room);
    const followView = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
    const track = () => {
      if (!follows || this.entrance?.phase !== "follow") return;
      const p = c.position;
      followView.pos.set(Math.min(p.x - 0.65, door.x - 0.85), 2.65, p.z + 3.35);
      followView.look.set(p.x, 0.85 * (c.look.scale ?? 1), p.z);
      this.engine.focus(followView.pos, followView.look);
    };
    try {
      this.checkVisit();
      const crossed = await this.entranceWalk(c, inside.x, inside.z, c.walkTo(inside.x, inside.z), (elapsed) => {
        if (follows && elapsed >= 0.35 && this.entrance) this.entrance.phase = "follow";
        track();
      });
      this.checkVisit();
      this.inRoom(c);
      c.tuckArms = false;
      if (!opts.keepDoor) this.closeDoorSoon(room);
      if (opts.walkView) this.focus(opts.walkView);
      if (this.entrance) this.entrance.phase = follows ? "follow" : "custom";
      if (opts.clearStage === false) {
        if (!crossed) this.log(`enter:fallback:${id}`);
        await stageWalk(this, c, { x, z }, [], track);
        track();
        return;
      }
      const [tx, tz] = room.nav.nearestFree(x, z);
      const arrived = crossed && await this.entranceWalk(c, tx, tz, c.go(tx, tz), track, 0.65);
      this.checkVisit();
      if (!arrived) {
        this.log(`enter:fallback:${id}`);
        const free = this.entranceLanding(room, c, x, z);
        if (free && !await this.entranceWalk(c, free.x, free.z, c.go(free.x, free.z), track)) {
          c.place(free.x, free.z, c.root.rotation.y);
        }
      }
      track();
    } finally {
      c.tuckArms = false;
      this.entrance = null;
    }
  }

  /** Open the door (no-op and no sound if it is already open) and cancel any pending close. */
  private async openDoor(room: RoomArea) {
    this.doorClose++;
    if ((this.doorOpen.get(room) ?? 0) >= 0.99) return;
    audio.door();
    await this.swingDoor(room, 1, 0.4);
  }

  /**
   * Close the door once the last person is through: a following entrance within the delay
   * cancels it, so a group never has the door shut between them.
   */
  private closeDoorSoon(room: RoomArea, delay = 0.7) {
    const token = ++this.doorClose;
    void wait(delay).then(() => {
      if (token === this.doorClose) void this.swingDoor(room, 0, 0.5);
    });
  }

  private async swingDoor(room: RoomArea, to: number, seconds: number) {
    const from = this.doorOpen.get(room) ?? 0;
    const token = ++this.doorSwing;
    await animate(seconds, (k) => {
      if (token !== this.doorSwing) return;
      const open = from + (to - from) * ease.inOut(k);
      this.doorOpen.set(room, open);
      room.setDoor(open);
    });
  }

  private async entranceWalk(c: Character, x: number, z: number, walk: Promise<boolean | void>, track: (elapsed: number) => void, occupiedTolerance = 0.1) {
    const distance = () => Math.hypot(c.position.x - x, c.position.z - z);
    const deadline = distance() / c.speed + 3;
    const last = c.position.clone();
    let stalled = 0;
    let elapsed = 0;
    const watchdog = animate(deadline, (_, dt) => {
      elapsed += dt;
      track(elapsed);
      stalled += dt;
      if (last.distanceToSquared(c.position) >= 0.04 ** 2) {
        stalled = 0;
        last.copy(c.position);
      }
      if (stalled >= 2.5) watchdog.cancel();
    });
    const finished = await Promise.race([walk.then((ok) => ok !== false), watchdog.then(() => false)]);
    watchdog.cancel();
    if (!finished) c.stop();
    const remaining = distance();
    return finished && (remaining <= 0.1 || (remaining <= occupiedTolerance && this.characters.some((other) =>
      other !== c && other.root.parent === c.root.parent &&
      Math.hypot(other.position.x - x, other.position.z - z) < c.radius + other.radius + 0.12)));
  }

  private entranceLanding(room: RoomArea, c: Character, x: number, z: number): StagePoint | null {
    const nav = room.nav;
    const free = (px: number, pz: number) => !nav.collides(px, pz, Math.max(c.radius, nav.agentRadius)) &&
      this.characters.every((other) => other === c || other.root.parent !== room.scene ||
        Math.hypot(other.position.x - px, other.position.z - pz) >= c.radius + other.radius + 0.08);
    if (free(x, z)) return { x, z };
    let best = Infinity;
    let landing: StagePoint | null = null;
    const { minX, maxX, minZ, maxZ } = nav.bounds;
    for (let px = minX + nav.cell / 2; px < maxX; px += nav.cell) {
      for (let pz = minZ + nav.cell / 2; pz < maxZ; pz += nav.cell) {
        const distance = (px - x) ** 2 + (pz - z) ** 2;
        if (distance >= best || !free(px, pz)) continue;
        best = distance;
        landing = { x: px, z: pz };
      }
    }
    return landing;
  }

  async npcLeave(id: NpcId) {
    const c = this.cast[id];
    const room = this.room;
    this.ambient.delete(id);
    c.stop();
    const inside = doorInside(room.door);
    if (!this.leavingRoom) await c.go(inside.x, inside.z);
    // The child is leaving too (this also runs in a level script's clean-up): no walk to wait for.
    if (this.leavingRoom) {
      c.root.removeFromParent();
      return;
    }
    await this.openDoor(room);
    c.collide = null;
    c.router = null;
    c.tuckArms = true;
    const outside = doorOutside(room.door);
    await c.walkTo(outside.x, outside.z);
    c.tuckArms = false;
    room.scene.remove(c.root);
    this.closeDoorSoon(room, 0.2);
  }

  /** Fly an object (a new copy of a word kind) into a character's hand. */
  async giveTo(c: Character, word: WordId, fromPos: THREE.Vector3, tint: string | null = null): Promise<Made> {
    const m = this.makeItem(word, 1, this.artFor(word), tint);
    m.root.position.copy(fromPos);
    this.room.scene.add(m.root);
    const to = new THREE.Vector3();
    audio.whoosh(0.4);
    const start = fromPos.clone();
    await animate(0.6, (k) => {
      c.hand.getWorldPosition(to);
      m.root.position.lerpVectors(start, to, ease.inOut(k));
      m.root.position.y += arc(k) * 0.5;
      m.root.rotation.y = k * Math.PI * 2;
      if (Math.random() < 0.5) this.effects.twinkle(m.root.position, 0.1);
    });
    this.room.scene.remove(m.root);
    this.holdItem(c, word, m);
    audio.pop(1.5);
    return m;
  }

  /** Put an object in a character's hand with its own grip (one shared rule for every item). */
  holdItem(c: Character, word: WordId | "magicPen", m: Made, size = 0.8) {
    const living = (m as Living).art ? (m as Living) : null;
    const g = GRIPS[word] ?? { grip: 0.3 };
    c.hold(m.root, {
      length: living ? living.h : m.height,
      grip: g.grip,
      flip: g.flip,
      // A flat drawing turns its face a little outwards so both people (and the camera) can see it.
      turn: living ? 0.7 : 0,
      scale: size / (c.look.scale ?? 1)
    });
  }

  /** Empty both hands (held items, a carried basket): people do not carry things between places. */
  dropFromHand(c: Character) {
    c.emptyHand();
    c.carry(null);
  }

  async givePen() {
    const pen = buildMagicPen();
    const from = new THREE.Vector3(PENNY_SPOT.x, 1.6, PENNY_SPOT.z + 0.4);
    pen.root.position.copy(from);
    this.store.scene.add(pen.root);
    audio.magic();
    this.effects.burst(from, 40);
    await animate(1.2, (k) => {
      pen.inner.rotation.y = k * Math.PI * 4;
      pen.root.position.y = from.y + Math.sin(k * Math.PI) * 0.4;
      if (Math.random() < 0.7) this.effects.twinkle(pen.root.position, 0.2);
    });
    const to = new THREE.Vector3();
    const start = pen.root.position.clone();
    await animate(0.7, (k) => {
      this.player.hand.getWorldPosition(to);
      pen.root.position.lerpVectors(start, to, ease.inOut(k));
      pen.root.position.y += arc(k) * 0.4;
    });
    this.store.scene.remove(pen.root);
    this.holdItem(this.player, "magicPen", pen, 0.75);
    this.player.emote("cheer", 1.6);
    audio.sparkle(7);
    this.hud.showPen(true);
  }

  // ------------------------------------------------------------ optional conversations (2026-11-29)
  // Anyone strolling in town (Taro keeps his guide talk) and everyone in a restored place, host
  // included, can be clicked. Content and choice: `afterTalk.ts`.
  private afterTalk: AfterTalkSession | null = null;
  private readonly talkCounts = new Map<string, number>();
  private nearbyTalker: NpcId | null = null;
  private readonly talkBubblePoint = new THREE.Vector3();

  /** Read-only semantic state for browser coverage via __ms.game. */
  get afterTalkState() {
    return {
      phase: this.afterTalk?.phase ?? "idle",
      npc: this.afterTalk?.id ?? null,
      nearby: this.nearbyTalker,
      available: this.canAfterTalk ? this.afterTalkers() : [],
      earned: this.save.rewards?.earned.slice() ?? [],
      worn: this.save.rewards?.worn.slice() ?? []
    };
  }

  private get canAfterTalk(): boolean {
    if (this.afterTalk || this.scripting || this.cutaway || this.draw.isOpen || this.asker.open ||
      !this.dialogue.el.classList.contains("hidden") || this.fade.style.opacity !== "0") return false;
    if (this.area === "town") return !!this.placeWait && !this.townMap && !this.taroTalk;
    if (this.area === "pets") return !this.leavingRoom;
    if (!this.inLevelRoom || isFreeRoomPlace(this.place) || (this.slotWait && !this.slotWait.idle) || this.pickFlight || this.doorWalk || this.doorExit === "open") return false;
    const steps: readonly Step[] = this.save[this.place].steps;
    for (const step of ROOM_STEPS[this.place]) if (!steps.includes(step)) return false;
    return true;
  }

  private isAfterTalker(id: NpcId): boolean {
    const c = this.cast[id];
    if (!c.root.visible) return false;
    if (this.area === "town") return id !== "taro" && this.strollers.has(id) && c.root.parent === this.town.scene && !!TOWN_TALK[id];
    if (c.root.parent !== this.room.scene) return false;
    return id === this.hostId || this.ambient.has(id) || (this.place === "school" && CLASSMATES.includes(id) && c.seated);
  }

  private afterTalkers(): NpcId[] {
    if (this.area === "town") return [...this.strollers].filter((id) => this.isAfterTalker(id));
    return [...new Set([...(this.place === "school" ? CLASSMATES : this.ambient.keys()), this.hostId])].filter((id) => this.isAfterTalker(id));
  }

  private updateAmbientTalkBubble() {
    this.nearbyTalker = null;
    if (this.canAfterTalk && !this.player.moving) {
      let nearest = 1.8;
      for (const id of this.afterTalkers()) {
        const c = this.cast[id];
        if (c.moving) continue;
        const distance = this.player.position.distanceTo(c.position);
        if (distance > nearest) continue;
        nearest = distance;
        this.nearbyTalker = id;
      }
    }
    const id = this.nearbyTalker;
    if (!id) return this.hud.setTalkBubble(null);
    const c = this.cast[id];
    const point = this.talkBubblePoint.copy(c.position).setY((c.seated ? 1.3 : 1.65) * (c.look.scale ?? 1));
    this.hud.setTalkBubble(this.engine.toScreen(point), CAST[id].name);
  }

  /**
   * Walk up to someone (Taro's guide talk and every other conversation). Prefers the player's side;
   * nearby angles handle a wall, furniture or a street prop. Gives up after a few tries or ~12 s and
   * the talk starts from wherever the player got to, so a click never ends in endless walking.
   */
  private async walkUpTo(c: Character, signal: AbortSignal) {
    if (this.player.position.distanceTo(c.position) <= 1.6) return;
    const town = this.area === "town";
    const nav = town ? this.town.nav : this.room.nav;
    const scene = town ? this.town.scene : this.room.scene;
    const direction = Math.atan2(this.player.position.x - c.position.x, this.player.position.z - c.position.z);
    const others = this.characters.filter((other) => other !== c && other !== this.player && other.root.parent === scene);
    const deadline = performance.now() + 12000;
    let tries = 0;
    for (const radius of [1.15, 1.5, 0.85]) {
      for (const angle of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2, 2.5, -2.5, Math.PI]) {
        const x = c.position.x + Math.sin(direction + angle) * radius;
        const z = c.position.z + Math.cos(direction + angle) * radius;
        if (nav.collides(x, z, this.player.radius) ||
          others.some((other) => Math.hypot(other.position.x - x, other.position.z - z) < other.radius + this.player.radius)) continue;
        const left = deadline - performance.now();
        if (left <= 0 || ++tries > 6) return;
        let timer = 0;
        const walk = this.player.go(x, z);
        const timedOut = await Promise.race([walk.then(() => false), new Promise<boolean>((resolve) => { timer = window.setTimeout(() => resolve(true), left); })]);
        window.clearTimeout(timer);
        if (timedOut) {
          this.player.stop();
          return;
        }
        if (signal.aborted || this.player.position.distanceTo(c.position) <= 1.6) return;
      }
    }
  }

  /** A click on someone is answered at once: they turn to the player and wave, then wait. */
  private acknowledgeTalk(c: Character) {
    audio.click();
    if (c.seated) return;
    c.faceTo(this.player.position.x, this.player.position.z);
    c.emote("wave", 0.9);
  }

  /** True while the player walks up to Taro for his guide talk. */
  private taroApproaching = false;
  private approachPoint = new THREE.Vector3();

  /** The "…" bubble over whoever the player is walking up to; they keep facing the player. */
  private updateApproachBubble() {
    const c = this.afterTalk?.phase === "approaching" ? this.cast[this.afterTalk.id]
      : this.taroTalk && this.taroApproaching ? this.cast.taro : null;
    if (!c || !this.area || !c.root.visible || c.root.parent !== (this.area === "town" ? this.town.scene : this.room.scene)) {
      return this.hud.setApproachBubble(null);
    }
    if (!c.seated) c.faceTo(this.player.position.x, this.player.position.z);
    const point = this.approachPoint.copy(c.position).setY((c.seated ? 1.3 : 1.65) * (c.look.scale ?? 1));
    this.hud.setApproachBubble(this.engine.toScreen(point));
  }

  private async talkToAmbient(id: NpcId) {
    if (!this.canAfterTalk || !this.isAfterTalker(id)) return;
    if (this.area === "pets" && id === "neko") { this.petShopActivity.talk(); return; }
    const c = this.cast[id];
    const town = this.area === "town";
    if (isFreeRoomPlace(this.place) && !town) return;
    const where = isFreeRoomPlace(this.place) || town ? "town" : this.place;
    const talk: AfterTalkSession = {
      id, controller: new AbortController(), phase: "approaching",
      seatedHeading: c.seated ? c.heading : null, resumeFollow: !town && this.followingRoom === this.room,
      host: !town && !this.hostAway && id === this.hostId
    };
    this.afterTalk = talk;
    this.scripting = true;
    this.keys.clear();
    this.player.drive.set(0, 0);
    this.player.stop();
    c.holdPosition = true;
    c.stop();
    this.hud.setTalkBubble(null);
    this.wardrobe.close();
    this.wardrobe.button.disabled = true;
    // An owner resting on a town bench gets up to talk (never turns round on the seat).
    if (town && c.benchSeat !== null) {
      c.standUp();
      releaseSeat(id);
      talk.seatedHeading = null;
    }
    const { signal } = talk.controller;
    const key = `${where}:${id}`;
    const count = this.talkCounts.get(key) ?? 0;
    const rewards = this.save.rewards ?? { earned: [], worn: [] };
    const plan = pickTalk(where, id, count, rewards.earned, rewards.worn,
      ROOM_PLACES.filter((p): p is RoomPlace => !isFreeRoomPlace(p) && placeProgress(this.save, p) >= 1));
    this.acknowledgeTalk(c);
    try {
      await this.walkUpTo(c, signal);
      if (signal.aborted) return;
      this.talkCounts.set(key, count + 1);
      this.player.faceTo(c.position.x, c.position.z);
      c.faceTo(this.player.position.x, this.player.position.z);
      // In town the follow camera keeps both in view; in a room, frame the two of them.
      if (!town) {
        const view = this.talkView(this.player, c);
        view.pos.lerp(view.look, -0.2);
        this.focus(view, true);
      }
      talk.phase = "line";
      for (const line of plan.lines) {
        await this.say(id, line.en, line.ja, signal);
        if (signal.aborted) return;
      }
      const q = plan.question;
      if (q) {
        await this.say(id, q.line.en, q.line.ja, signal);
        if (signal.aborted) return;
        talk.phase = "answer";
        // Wrong or misheard answers: one gentle speech retry, then the cards (a reward is never lost).
        const answer = await this.ask({
          kind: q.options.length === 1 ? "command" : "choice", options: q.options, distractors: q.distractors,
          question: { who: id, ...q.line }, help: q.help, briefRetry: true, signal,
          hint: { en: "Good try! Let's say it together…", ja: "いいね！ いっしょに いってみよう…", say: PHRASES[q.options[0]].en }
        });
        if (signal.aborted) return;
        const reply = q.reply?.[answer] ?? q.reply?.default;
        if (reply) await this.say(id, reply.en, reply.ja, signal);
        if (signal.aborted) return;
      }
      if (plan.reward && unlockReward(this.save, plan.reward)) {
        await this.say(id, "Great! Here's a **present**!", "すごい！ プレゼントだよ！", signal);
        if (signal.aborted) return;
        this.persist();
        this.wardrobe.sync(this.save);
        talk.phase = "reward";
        this.effects.burst(this.player.position.clone().setY(1.2), 24, { life: 0.9, speed: 1.4 });
        audio.sparkle(6);
        this.player.emote("cheer", 1.2);
        this.wardrobe.showReward(plan.reward);
        this.log(`reward:${plan.reward}`);
        await wait(2.2);
      } else if (q) {
        talk.phase = "thanks";
        c.emote("wave", 1);
      }
    } catch (error) {
      if (!signal.aborted) throw error;
    } finally {
      if (this.afterTalk === talk) this.finishAfterTalk(true);
    }
  }

  /** End a conversation: the person goes back to what they were doing (also when cancelled). */
  private finishAfterTalk(resume = false) {
    const talk = this.afterTalk;
    this.nearbyTalker = null;
    if (!talk) return;
    this.afterTalk = null;
    talk.controller.abort();
    const c = this.cast[talk.id];
    c.holdPosition = this.area === "town" && ROOM_PLACES.some((p) => HOSTS[p] === talk.id);
    if (talk.seatedHeading !== null) {
      c.faceHeading(talk.seatedHeading);
      c.setBase("sit");
    } else c.setBase("idle");
    this.player.stop();
    this.lastSpeaker = null;
    this.dialogue.hide();
    tts.cancel();
    this.engine.setLensShift(0);
    this.wardrobe.showReward(null);
    this.wardrobe.button.disabled = false;
    this.scripting = false;
    if (!resume) return;
    if (this.area === "town") return; // the stroll loop picks the walk up again
    if (talk.host) c.faceHeading(this.room.hostSpot.facing);
    this.focus(this.room.views.overview);
    if (this.area === "zoo") this.resumeZooFollow();
    else if (talk.resumeFollow) this.startFollow();
    if (this.ambient.delete(talk.id)) this.startAmbient(talk.id);
  }

  // ------------------------------------------------------------ ambient shoppers
  startAmbient(id: NpcId) {
    if (this.hostAway && id === this.hostId) return;
    if (this.ambient.has(id)) return;
    const token = Symbol();
    this.ambient.set(id, token);
    void this.ambientLoop(id, token);
  }

  stopAmbient(id: NpcId) {
    this.ambient.delete(id);
  }

  private async ambientLoop(id: NpcId, token: symbol) {
    const c = this.cast[id];
    const room = this.room;
    const place = this.place;
    const spots = room.ambientSpots;
    let n = Math.floor(Math.random() * spots.length);
    const active = () => this.ambient.get(id) === token && this.area === place;
    while (active()) {
      if (this.ambientBusy.has(id) || this.afterTalk?.id === id) {
        await wait(0.5);
        continue;
      }
      n = (n + 1 + Math.floor(Math.random() * 3)) % spots.length;
      // Keep clear of the player and of anyone taking part in a scene.
      const busy = [this.player, ...Object.entries(this.cast).filter(([k, c]) => !this.ambient.has(k as NpcId) && c.root.parent === room.scene).map(([, c]) => c)];
      const near = (x: number, z: number) => this.onStage(x, z) || busy.some((c) => Math.hypot(c.position.x - x, c.position.z - z) < 2.0);
      for (let tries = 0; tries < spots.length && near(spots[n][0], spots[n][1]); tries++) n = (n + 1) % spots.length;
      if (near(spots[n][0], spots[n][1])) {
        await wait(1.2);
        continue;
      }
      const [x, z, slot] = spots[n];
      const ok = await c.go(x + (Math.random() - 0.5) * 0.4, z + (Math.random() - 0.5) * 0.3);
      // Stepping aside for a scene interrupts the walk without ending the stroll.
      if (!active()) return;
      if (this.afterTalk?.id === id || (!ok && this.ambientBusy.has(id))) continue;
      if (!ok) return;
      if (slot) {
        const f = room.slots[slot] ? room.slots[slot].anchors[0].p : room.spots[slot].face;
        c.faceTo(f.x, f.z);
        c.emote(!room.slots[slot] || this.slotDone(slot) ? "point" : "think", 1.4);
      } else if (place === "store" && z < 1 && !this.hostAway) {
        c.faceTo(PENNY_SPOT.x, PENNY_SPOT.z);
        c.emote("give", 1.0);
        audio.coin();
        this.cast.penny.emote("nod", 0.8);
      } else if (place === "school" && !this.hostAway) {
        c.faceTo(room.hostSpot.x, room.hostSpot.z);
        c.emote(Math.random() < 0.5 ? "wave" : "laugh", 1.0);
      }
      await wait(room.follow && slot ? 4 + Math.random() * 4 : 1.6 + Math.random() * 2.2);
    }
  }

  /**
   * Debug / future invention phase: any drawing comes to life on the shop floor
   * as itself, behaving like whatever it was recognised as. Stays in the world.
   */
  async debugSpawn(d: Drawing, at: { x: number; z: number }, seconds = 6): Promise<{ label: string; behaviour: string; w: number; h: number }> {
    const label = this.recognizer?.recognize(strokesOf(d)).ranked[0].label ?? "drawing";
    const b = behaviourOf(label);
    const m = buildLiving(artFromDrawing(d), fitFor(b), { shadow: true, glow: true, label });
    const spot = new THREE.Vector3(at.x, 0, at.z);
    const yaw = Math.atan2(this.engine.goalPos.x - spot.x, this.engine.goalPos.z - spot.z);
    const box = { x: window.innerWidth / 2 - 120, y: window.innerHeight / 2 - 120, w: 240, h: 240 };
    await bringToLife(this.engine, this.room.scene, this.effects, m, box, spot, new THREE.Euler(0, yaw, 0));
    const roam = { minX: spot.x - 1.6, maxX: spot.x + 1.6, minZ: Math.max(0.6, spot.z - 0.8), maxZ: Math.min(this.room.bounds.maxZ - 0.3, spot.z + 1.0) };
    void playLiving(m, b, { effects: this.effects, roam, camera: this.engine.camPos, seconds });
    return { label, behaviour: b, w: m.w, h: m.h };
  }

  /** Debug: every slot of the current room restored with natural colours, people about. */
  async debugFill() {
    const saves = this.slotSaves() as Record<string, SlotSave>;
    for (const id of this.slotKeys()) {
      const slot = this.room.slots[id];
      const ex = exampleFor(slot.word);
      const arts = ex ? [artFromDrawing(ex)] : [];
      saves[id] = { tints: slot.anchors.map(() => null), arts, src: slot.anchors.map(() => 0) };
    }
    if (this.place === "school") {
      for (const [key, ch] of Object.entries(GLYPH_CHARS)) {
        const ex = glyphExample(ch);
        if (ex) (this.save.school.glyphs as Record<string, Art>)[key] = artFromDrawing(ex);
      }
      if (!this.save.school.steps.includes("bell")) this.save.school.steps.push("bell");
    }
    this.rebuildSlots();
    this.setRoomLevel(this.roomLevel(), true);
    this.updateRoomHud();
    this.hud.showPen(true);
    for (const id of ["ken", "yui", "taro"] as NpcId[]) {
      const c = this.cast[id];
      this.inRoom(c);
      c.place(-1 + Math.random() * 3, 1.5 + Math.random(), Math.PI);
      this.startAmbient(id);
    }
  }

  // ------------------------------------------------------------ e2e helpers
  npcFraming(id: NpcId) {
    const c = this.cast[id];
    const { x, z } = c.position;
    const { bounds } = this.gym;
    const playerHeading = Math.atan2(this.player.position.x - x, this.player.position.z - z);
    const camera = this.engine.camera;
    camera.updateMatrixWorld();
    c.root.updateWorldMatrix(true, true);
    const { min, max } = new THREE.Box3().setFromObject(c.model);
    const corner = new THREE.Vector3();
    const inFrame = [min.x, max.x].every((x) =>
      [min.y, max.y].every((y) =>
        [min.z, max.z].every((z) => {
          corner.set(x, y, z).project(camera);
          return Math.max(Math.abs(corner.x), Math.abs(corner.y), Math.abs(corner.z)) <= 1;
        })
      )
    );
    return {
      inGymScene: c.root.parent === this.gym.scene,
      inRoomBounds: x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ,
      visible: c.root.visible && c.model.visible,
      inFrame,
      moving: c.moving,
      facingPlayer: Math.cos(c.heading - playerHeading) > 0.9,
      x,
      z
    };
  }

  stats() {
    return this.engine.stats();
  }
}

/** The drawing's own box on screen (canvas rect + its ink bounds). */
export function screenBox(d: Drawing, rect: DOMRect) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const st of d.strokes)
    for (const [x, y] of st.points) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  if (minX === Infinity) return { x: rect.left, y: rect.top, w: rect.width, h: rect.height };
  return { x: rect.left + minX, y: rect.top + minY, w: Math.max(10, maxX - minX), h: Math.max(10, maxY - minY) };
}

export function capital(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Why a built place is still closed: the shop comes first; the new shops open after the festival. */
export function lockedWhy(id: PlaceId, _save?: SaveData): { en: string; ja: string } {
  if (id === "toys" || id === "graphics" || id === "books" || id === "pets") return { en: "After the sports festival", ja: "うんどうかいの あとで ひらくよ！" };
  return id === "store" ? { en: "Not yet", ja: "まだ だよ" } : { en: "Help the shop first", ja: "まず ぶんぼうぐやを たすけよう！" };
}

export type { CastId };
