/**
 * Magic Stationery: Restore the World — entry point.
 * Title -> town -> a place (Level 1 the Stationery Store, Level 2 the School) -> town, with saved progress.
 */
import "./ui/styles.css";
import { bikeDebug } from "./game/town/bike.ts";
import { bookDebug } from "./game/levels/bookstoreStory.ts";
import { alphabetDebug } from "./game/alphabet/alphabetBook.ts";
import { busDebug } from "./game/town/bus.ts";
import { petsState, petsForce } from "./game/town/pets.ts";
import { flowerState } from "./game/town/flowers.ts";
import { discoveries } from "./game/discovery.ts";
import { worldRestoration } from "./game/progress.ts";
import { audio } from "./audio/audio.ts";
import { music } from "./audio/music.ts";
import { Game, ROOM_PLACES, takeAutoStart } from "./game/game.ts";
import { seasonsDebugEnabled } from "./game/debug.ts";
import { LEVELS } from "./game/levels/index.ts";
import { startZooLife } from "./game/levels/zooLife.ts";
import { defaults, festivalOpen, mainStoryDone, listEn, newShops, placeProgress, postGameOpen } from "./game/save.ts";
import { exampleFor } from "./recognition/examples.ts";
import { glyphExample } from "./recognition/glyphs.ts";
import { Recognizer } from "./recognition/recognizer.ts";
import type { TargetId } from "./recognition/vocab.ts";
import { tts } from "./speech/tts.ts";
import { summarizeSpeechAttempts } from "./ui/ask.ts";
import { installDebugPanel, loadDebugUnlock } from "./ui/debugPanel.ts";
import { timingState, forceNextTimingOutcome } from "./ui/timingMeter.ts";
import { titleScreen, unlockCard } from "./ui/screens.ts";
import type { PlaceId } from "./world/areas/town.ts";
import { setAnimSpeed, wait } from "./world/tween.ts";
import type { Drawing } from "./draw/drawing.ts";
import { CHECKPOINTS } from "./seasons/debugCheckpoints.ts";
import { jumpToCheckpoint, takeCheckpointEntry } from "./seasons/debugSandbox.ts";

const params = new URLSearchParams(window.location.search);
const E2E = params.has("e2e");
/** Debug version: `?debug=1` (panel to unlock anything, jump to any stage; ui/debugPanel.ts). */
const DEBUG = params.has("debug");

async function boot() {
  const app = document.getElementById("app") as HTMLElement;
  const scene = params.get("scene");
  if (scene === "book" || scene === "pageEditor") {
    const { showStoryDebug } = await import("./game/story/debug.ts");
    return showStoryDebug(app, scene, params);
  }
  if (scene === "bike") {
    const { openBikeScene } = await import("./game/bike/debugScene.ts");
    openBikeScene(app, params);
    return;
  }
  if (DEBUG) loadDebugUnlock();
  const game = new Game(app);
  if (seasonsDebugEnabled(params, game.storage)) {
    const { SeasonsExpansion } = await import("./seasons/seasons.ts");
    game.seasons = new SeasonsExpansion(game);
  }
  const checkpointEntry = DEBUG && takeCheckpointEntry();
  const seasonsPreview = (scene === "seasons" || checkpointEntry) && game.seasons;
  if (DEBUG) installDebugPanel(game);
  if (E2E) {
    tts.setMuted(true);
    setAnimSpeed(Number(params.get("speed") ?? 3));
  }
  game.engine.start();
  game.enterTown(null);
  game.hud.setVisible(false);
  game.objective(null);

  const modelUrl = `${import.meta.env.BASE_URL}models/sketch-model.bin`;
  const sketchReady = Recognizer.load(modelUrl)
    .then((r) => {
      game.recognizer = r;
      game.log("model:ok");
    })
    .catch((err) => {
      // Without the model every drawing is accepted with the pen's help: the game still completes.
      console.warn("sketch model unavailable", err);
      game.log("model:missing");
    });
  const glyphReady = Recognizer.load(`${import.meta.env.BASE_URL}models/glyph-model.bin`)
    .then((r) => {
      game.glyphs = r;
      game.log("glyphs:ok");
    })
    .catch((err) => {
      console.warn("glyph model unavailable", err);
      game.log("glyphs:missing");
    });
  const modelReady = Promise.all([sketchReady, glyphReady]);

  if (E2E || params.get("debug") === "1") exposeHooks(game);

  // Debug views for screenshot passes: ?scene=store|school|zoo|market|gym[&fill=1][&view=counter]
  if (scene === "store" || scene === "school" || scene === "zoo" || scene === "market" || scene === "gym" || scene === "toys" || scene === "graphics") {
    await modelReady;
    game.enterRoom(scene, true);
    game.hud.setVisible(true);
    if (params.has("fill")) await game.debugFill();
    if (scene === "zoo") startZooLife(game);
    const view = params.get("view");
    if (view) game.focus(game.room.views[view] ?? game.room.views.overview, true);
    return;
  }

  // The debug panel reloads straight into the town (`&go=1`); New Game reloads straight into a new game.
  const autoStart = takeAutoStart();
  const choice = seasonsPreview || (DEBUG && params.has("go")) || autoStart ? "continue" : await titleScreen(game.ui, game.save.started);
  audio.unlock();
  if (autoStart) {
    // Chrome carries the New Game click across this same-origin reload for audio and speech; where a
    // browser does not, the first tap or key press unlocks sound.
    const unlock = () => audio.unlock();
    window.addEventListener("pointerdown", unlock, { once: true, capture: true });
    window.addEventListener("keydown", unlock, { once: true, capture: true });
  }
  if (choice === "start") {
    // The town, cast, displays and wardrobe were already built from the old save: a played save is
    // reset and the page reloads straight into the new game (no second title tap).
    if (game.save.started) return game.resetProgress(true);
    const settings = game.save.settings;
    game.save = defaults();
    game.save.settings = settings;
  }
  if (!seasonsPreview) {
    game.save.started = true;
    game.persist();
  }
  music.start();
  await modelReady;

  game.hud.setVisible(true);
  if (!seasonsPreview && !game.stepDone("pen")) {
    game.scripting = true;
    await game.say("narrator", "Oh no! The town has been **erased**!", "たいへん！ まちが きえてしまった！");
    await game.say("narrator", "Let's go to the **Stationery Store**!", "ぶんぼうぐやに いってみよう！");
    game.dialogue.hide();
    game.scripting = false;
  }

  game.hud.townBtn.addEventListener("click", () => {
    if (game.seasons?.active) void game.seasons.returnToOriginal();
    else void game.requestLeave();
  });

  game.hud.mapBtn.addEventListener("click", () => {
    if (game.area === "town" && !game.scripting) game.setTownMap(!game.townMap);
  });

  if (seasonsPreview) void seasonsPreview.debugGo();

  for (;;) {
    const next = game.nextPlace();
    if (next) game.objective(next.en, next.ja, next.place ? game.town.places[next.place].label.clone().add({ x: 0, y: 0.9, z: 0 }) : null);
    else game.objective(null);
    const picked = await game.waitPlace();
    if (!(ROOM_PLACES as string[]).includes(picked)) continue;
    game.setMarker(null);
    const door = game.town.places[picked].door;
    if (!game.takeQuickTravel()) await game.player.go(door.x, door.z);
    const before = placeProgress(game.save, picked);
    const festivalBefore = mainStoryDone(game.save);
    await game.fadeTo(() => game.enterRoom(picked));
    game.objective(null);
    await game.runVisit(async () => LEVELS[picked].run?.(game));
    await game.fadeTo(() => {
      game.endVisit();
      game.enterTown(picked);
    });
    // Only the visit that restored a place is announced, never a later one.
    const festivalFinished = picked === "gym" && !festivalBefore && mainStoryDone(game.save) && postGameOpen(game.save);
    if (festivalFinished || (picked !== "gym" && before < 1 && placeProgress(game.save, picked) >= 1)) {
      // Whatever happens to the announcement, the town must be playable again afterwards.
      game.scripting = true;
      try {
        await announceRestored(game, picked);
      } catch (err) {
        console.error("announcement failed", err);
      } finally {
        game.dialogue.hide();
        game.engine.setLensShift(0);
        game.scripting = false;
      }
    }
  }
}

/** Back in town after the visit that restored `picked`. */
async function announceRestored(game: Game, picked: PlaceId) {
  if (picked === "store") {
    await game.say("narrator", "Look! The **Stationery Store** is back in colour!", "みて！ ぶんぼうぐやに いろが もどった！");
    await game.say("narrator", "Now you can help **more places**! Where do you want to go?", "ほかの ばしょも たすけられるよ！ どこに いく？");
    await game.say("narrator", "Tip: click the 🗺️ to see the **map**.", "🗺️ で まちの ちずが みられるよ。");
  } else if (picked !== "gym") {
    const { name, ja } = game.town.places[picked];
    await game.say("narrator", `Look! The **${name}** is back in colour!`, `みて！ ${ja}に いろが もどった！`);
    if (mainStoryDone(game.save)) await game.say("narrator", "Thank you! You can visit every place again.", "ありがとう！ どこでも また あそびに いけるよ。");
    else if (festivalOpen(game.save)) await game.say("narrator", "Everyone is ready! Let's go to the **Gym** for the **sports festival**!", "みんな じゅんび できた！ たいいくかんで うんどうかいだ！");
    else await game.say("narrator", "Where next? **Choose** a place!", "つぎは どこ？ えらぼう！");
  } else {
    await game.say("narrator", "Wonderful! You saved **Magic Town**!", "すばらしい！ まほうの まちを すくったね！");
    const shops = newShops(game.save);
    if (shops.length) {
      const names = listEn(shops.map((s) => `**${s.en}**`));
      const namesJa = shops.map((s) => s.ja).join("と ");
      const [two, twoJa] = shops.length === 1 ? ["One more shop needs", "もう ひとつの おみせ"]
        : shops.length === 2 ? ["Two more shops need", "あと ふたつの おみせ"]
        : ["Three more shops need", "あと みっつの おみせ"];
      await game.say("narrator", `But wait! ${two} your help!`, `でも まって！ ${twoJa}が たすけを まっているよ！`);
      await game.say("narrator", `The ${names} ${shops.length === 1 ? "is" : "are"} now **open**!`, `${namesJa}が ひらいたよ！`);
    } else {
      await game.say("narrator", "Thank you for using the **magic pen**! You can visit every place again.", "まほうの ペンを つかってくれて ありがとう！ どこでも また あそびに いけるよ。");
    }
    game.dialogue.hide();
    if (shops.length) game.setTownMap(true);
    await unlockCard(game.ui, shops);
  }
}

/** Test hooks (?e2e=1 or ?debug=1); checkpoint actions require debug=1. */
function exposeHooks(game: Game) {
  const api = {
    game,
    timing: timingState,
    forceTimingOutcome: forceNextTimingOutcome,
    ...(params.get("debug") === "1" ? {
      listCheckpoints: () => CHECKPOINTS.map(({ id, season, label, stage, data, month, weather }) => ({ id, season, label, stage, data, month, weather })),
      jumpToCheckpoint,
      debugEnterLodge: () => game.seasons?.debugEnterLodge(),
      debugSlopeRun: (kind: "ski" | "sled", level: "easy" | "normal" | "hard") => game.seasons?.debugSlopeRun(kind, level),
      debugWinterEvening: (t: number) => game.seasons?.debugWinterEvening(t)
    } : {}),
    speechAttempts: () => game.asker.speechAttempts(),
    /** Tests: e2e starts with the voice muted (no speechSynthesis calls); a replay test turns it on. */
    ttsMuted: (on: boolean) => tts.setMuted(on),
    speechSummary: () => summarizeSpeechAttempts(game.asker.speechAttempts()),
    state: () => ({
      worldRestored: worldRestoration(game.save),
      area: game.seasons?.active ? game.seasons.area : game.area,
      seasons: game.seasons?.state() ?? null,
      waiting: game.waitingFor,
      townGuide: game.townGuideState,
      town: { petShopOpen: game.town.petShopOpen },
      petShop: game.petShopActivity.state(),
      petFollow: game.petFollow.state(),
      steps: game.save.store.steps.slice(),
      slots: Object.keys(game.save.store.slots),
      school: { steps: game.save.school.steps.slice(), slots: Object.keys(game.save.school.slots), glyphs: Object.keys(game.save.school.glyphs) },
      model: game.recognizer ? game.recognizer.labels.length : 0,
      glyphModel: game.glyphs ? game.glyphs.labels.length : 0,
      events: game.events.slice(-30),
      dialogue: !game.dialogue.el.classList.contains("hidden") ? game.dialogue.el.querySelector(".en")?.textContent : null,
      stats: game.stats()
    }),
    /** Feed a transcript to the open speaking prompt. */
    say: (text: string) => game.asker.simulate(text),
    clickSlot: (id: string) => game.clickSlot(id),
    clickPlace: (id: PlaceId = "store") => game.clickPlace(id),
    /** Put the target's example drawing on the canvas (scaled to it) and press Finish. */
    drawExample: (word: TargetId, color?: string) => {
      const ex = exampleFor(word);
      if (!ex) return false;
      api.drawStrokes(ex, color);
      return true;
    },
    /** Write the hand-made example of a character ("d", "12") and press Finish. */
    writeExample: (target: string) => {
      const ex = glyphExample(target);
      if (!ex) return false;
      api.drawStrokes(ex);
      return true;
    },
    drawStrokes: (d: Drawing, color?: string) => {
      const r = game.draw.canvasRect;
      let w = 255;
      let hgt = 255;
      for (const s of d.strokes) for (const [x, y] of s.points) {
        w = Math.max(w, x);
        hgt = Math.max(hgt, y);
      }
      const scale = (Math.min(r.width, r.height) * 0.7) / Math.max(w, hgt);
      const ox = (r.width - w * scale) / 2;
      const oy = (r.height - hgt * scale) / 2;
      game.draw.inject({ strokes: d.strokes.map((s) => ({ color: color ?? s.color, points: s.points.map(([x, y]) => [ox + x * scale, oy + y * scale] as [number, number]) })) });
      game.draw.pressFinish();
    },
    recognize: (d: Drawing) => game.recognizer?.recognize(d.strokes.map((s) => s.points)).ranked.slice(0, 5),
    /** Bring any drawing (0-255 space, scaled like the canvas) to life on the floor. */
    spawn: (d: Drawing, x: number, z: number, seconds = 6) => {
      const scale = 1.6;
      return game.debugSpawn({ strokes: d.strokes.map((s) => ({ color: s.color, points: s.points.map(([px, py]) => [px * scale, py * scale] as [number, number]) })) }, { x, z }, seconds);
    },
    /** Postgame town activities (2026-12-04): flowers grown, the bus visit, the roof cat. */
    /** Animation speed (evidence scripts slow page turns down). */
    setAnimSpeed,
    postgame: { flowers: flowerState, bus: busDebug, pets: petsState, petsForce, bike: bikeDebug, book: bookDebug, alphabet: alphabetDebug,
      discoveries: () => discoveries(game.save) },
    wait
  };
  (window as unknown as { __ms: typeof api }).__ms = api;
}

void boot();
