/**
 * Debug panel (`?debug=1`, toggle with the ` key): jump to any stage of the
 * game, finish or reset any place, unlock everything, go straight into a
 * place, change the game speed, and read live stats. Changes to progress are
 * saved and the page reloads into the town (the title is skipped).
 */
import { completePlace, presetSave, PRESETS, resetPlace, SEASONS_DEBUG_KEY, type PresetId } from "../game/debug.ts";
import type { Game } from "../game/game.ts";
import type { PlaceId } from "../world/areas/town.ts";
import { ROOM_PLACES } from "../game/game.ts";
import { debugUnlock, placeProgress } from "../game/save.ts";
import { animSpeed, setAnimSpeed } from "../world/tween.ts";
import { getSpeechAttempts, summarizeSpeechAttempts } from "./ask.ts";
import { isMonth, MONTHS, monthName, monthsInSeasons, SEASONS, seasonName } from "../seasons/calendar.ts";
import { SUMMER_STAGES } from "../seasons/stories/summer/progress.ts";
import { CHECKPOINTS } from "../seasons/debugCheckpoints.ts";
import { CHECKPOINT_ENTRY_KEY, jumpToCheckpoint, keepCheckpointSave, restoreCheckpointSave, sandboxActive } from "../seasons/debugSandbox.ts";

const UNLOCK_KEY = "ms.debug.unlock";
const NAMES: Record<PlaceId, string> = { store: "Shop", school: "Classroom", zoo: "Zoo", market: "Supermarket", gym: "Gym", toys: "Toy Store", graphics: "Graphics", books: "Bookstore", pets: "Pet Shop" };

/** Read before the game starts, so the first town already shows everything open. */
export function loadDebugUnlock() {
  try {
    debugUnlock.all = window.localStorage.getItem(UNLOCK_KEY) === "1";
  } catch {
    debugUnlock.all = false;
  }
}

export function installDebugPanel(game: Game) {
  if (new URLSearchParams(window.location.search).get("debug") !== "1") return;
  const css = document.createElement("style");
  css.textContent = `
    .dbg { position: fixed; left: 12px; bottom: 12px; z-index: 9999; width: 290px; max-height: 80vh; overflow: auto;
      background: rgba(25, 28, 40, .92); color: #eef; font: 12px/1.35 system-ui, sans-serif; border-radius: 10px; padding: 8px 10px; }
    .dbg.min > :not(.dbg-head) { display: none; }
    .dbg-head { display: flex; justify-content: space-between; align-items: center; font-weight: 700; cursor: pointer; }
    .dbg h4 { margin: 8px 0 4px; font-size: 11px; text-transform: uppercase; letter-spacing: .05em; color: #9ab; }
    .dbg button { font: inherit; margin: 2px 2px 2px 0; padding: 3px 7px; border: 0; border-radius: 6px; background: #3b4260; color: #fff; cursor: pointer; }
    .dbg button:hover { background: #56608a; }
    .dbg button.on { background: #e0a400; color: #222; }
    .dbg .row { display: flex; align-items: center; gap: 4px; }
    .dbg .row span { flex: 1; }
    .dbg pre { margin: 4px 0 0; white-space: pre-wrap; color: #cde; }
  `;
  document.head.append(css);
  const panel = document.createElement("div");
  panel.className = "dbg";
  panel.dataset.test = "debug";
  document.body.append(panel);

  const apply = () => {
    game.save.started = true;
    game.persist();
    const url = new URL(window.location.href);
    url.searchParams.set("debug", "1");
    url.searchParams.set("go", "1");
    window.location.href = url.toString();
  };
  const button = (label: string, onClick: () => void, cls = "") => {
    const b = document.createElement("button");
    b.textContent = label;
    if (cls) b.className = cls;
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      onClick();
    });
    return b;
  };
  const section = (title: string) => {
    const h = document.createElement("h4");
    h.textContent = title;
    panel.append(h);
  };

  const head = document.createElement("div");
  head.className = "dbg-head";
  head.innerHTML = "<span>🛠 Debug</span><span>` to hide</span>";
  head.addEventListener("click", () => panel.classList.toggle("min"));
  panel.append(head);

  section("Unlock");
  panel.append(
    button(debugUnlock.all ? "Unlock everything: ON" : "Unlock everything: off", () => {
      try {
        game.storage?.setItem(UNLOCK_KEY, debugUnlock.all ? "0" : "1");
      } catch {
        /* storage blocked: the flag lasts this page only */
      }
      debugUnlock.all = !debugUnlock.all;
      apply();
    }, debugUnlock.all ? "on" : "")
  );

  section("Four Seasons Town");
  const seasons = game.seasons;
  const seasonsToggle = button("Four Seasons Town (experimental)", () => {
    try { game.storage?.setItem(SEASONS_DEBUG_KEY, seasons ? "0" : "1"); }
    catch { game.hud.say("Debug: Could not save the experiment setting."); return; }
    const url = new URL(window.location.href);
    url.searchParams.set("debug", "1");
    if (game.waitingFor || seasons?.active) url.searchParams.set("go", "1");
    window.location.href = url.toString();
  }, seasons ? "on" : "");
  seasonsToggle.dataset.test = "seasons-toggle";
  seasonsToggle.setAttribute("aria-pressed", String(!!seasons));
  panel.append(seasonsToggle);
  const checkpoint = document.createElement("select");
  checkpoint.dataset.test = "debug-checkpoint";
  checkpoint.setAttribute("aria-label", "Seasonal checkpoint");
  for (const season of ["spring", "summer", "autumn"] as const) {
    const group = document.createElement("optgroup");
    group.label = season === "spring" ? "Spring" : "Summer";
    for (const entry of CHECKPOINTS.filter((entry) => entry.season === season)) group.append(new Option(entry.label, entry.id));
    checkpoint.append(group);
  }
  const sandboxNotice = document.createElement("p");
  sandboxNotice.dataset.test = "debug-checkpoint-status";
  const reportCheckpointError = (action: () => void) => {
    try { action(); }
    catch (error) { game.hud.say(`Debug checkpoint: ${error instanceof Error ? error.message : String(error)}`); }
  };
  const checkpointGo = button("Go", () => reportCheckpointError(() => jumpToCheckpoint(checkpoint.value)));
  checkpointGo.dataset.test = "debug-checkpoint-go";
  const restore = button("Restore my save", () => reportCheckpointError(() => {
    restoreCheckpointSave(window.localStorage);
    window.sessionStorage.removeItem(CHECKPOINT_ENTRY_KEY);
    const url = new URL(window.location.href);
    url.searchParams.delete("scene");
    url.searchParams.delete("go");
    window.location.href = url.toString();
  }));
  restore.dataset.test = "debug-checkpoint-restore";
  const keep = button("Keep this save", () => reportCheckpointError(() => {
    if (keepCheckpointSave(window.localStorage, (message) => window.confirm(message))) refreshSandbox();
  }));
  keep.dataset.test = "debug-checkpoint-keep";
  const refreshSandbox = () => {
    const active = sandboxActive(window.localStorage);
    sandboxNotice.textContent = active ? "SANDBOX SAVE ACTIVE — your original save is backed up." : "Checkpoints use a sandbox save. Your original save will be backed up.";
    sandboxNotice.style.color = active ? "#ffdc72" : "";
    restore.disabled = keep.disabled = !active;
  };
  refreshSandbox();
  panel.append(sandboxNotice, checkpoint, checkpointGo, restore, keep);
  const seasonsInfo = document.createElement("pre");
  if (seasons) {
    const month = document.createElement("select");
    month.dataset.test = "seasons-month";
    for (const value of MONTHS) month.add(new Option(`${value} ${monthName(value)}`, String(value)));
    month.value = String(seasons.month);
    month.setAttribute("aria-label", "Set Four Seasons Town month");
    month.addEventListener("change", () => {
      seasons.debugSetMonth(Number(month.value));
      month.value = String(seasons.month);
    });
    const reset = button("Reset Four Seasons save", () => {
      seasons.debugReset();
      month.value = String(seasons.month);
    });
    reset.dataset.test = "seasons-reset";
    const go = button("Go to Four Seasons Town", () => {
      if (seasons.active) return;
      if (game.scripting || game.draw.isOpen || game.asker.open) {
        game.hud.say("Debug: Finish the current activity before leaving.");
        return;
      }
      if (game.area === "town" && game.seasonsBusReady) void seasons.debugGo();
      else {
        const url = new URL(window.location.href);
        url.searchParams.set("scene", "seasons");
        url.searchParams.set("go", "1");
        window.location.href = url.toString();
      }
    });
    go.dataset.test = "seasons-go";
    // Free play: any weather in any season (snow in summer), for trying the effects.
    const free = button("Free weather", () => {
      seasons.debugFreeWeather(!seasons.freeWeatherOn);
      free.classList.toggle("on", seasons.freeWeatherOn);
    });
    free.dataset.test = "seasons-free-weather";
    const storyId = document.createElement("select");
    storyId.dataset.test = "seasons-story";
    for (const story of seasons.state().stories) storyId.add(new Option(story.id, story.id));
    const storyStage = document.createElement("input");
    storyStage.dataset.test = "seasons-story-stage";
    storyStage.placeholder = "Story stage";
    storyStage.value = "start";
    storyStage.setAttribute("aria-label", "Set Seasons story stage");
    const summerStages = document.createElement("datalist");
    summerStages.id = "seasons-summer-stages";
    summerStages.append(...SUMMER_STAGES.map((stage) => new Option(stage, stage)));
    storyId.addEventListener("change", () => {
      if (storyId.value === "summer") {
        storyStage.setAttribute("list", summerStages.id);
        storyStage.value = "arrival";
      } else {
        storyStage.removeAttribute("list");
        storyStage.value = "start";
      }
    });
    const setStage = button("Set story stage", () => seasons.debugSetStoryStage(storyId.value, storyStage.value));
    setStage.dataset.test = "seasons-set-story-stage";
    // Residents are created on entry; populate the list then if the panel opened in Magic Town.
    storyId.addEventListener("focus", () => {
      for (const story of seasons.state().stories) {
        if (!Array.from(storyId.options).some((option) => option.value === story.id)) storyId.add(new Option(story.id, story.id));
      }
    });
    const restriction = document.createElement("fieldset");
    const legend = document.createElement("legend");
    legend.textContent = "Allowed seasons";
    restriction.append(legend);
    const start = document.createElement("select");
    start.dataset.test = "seasons-starting-month";
    const startLabel = document.createElement("label");
    startLabel.append("Starting month ", start);
    const checkboxes = SEASONS.map((season) => {
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.dataset.test = `seasons-allow-${season}`;
      const label = document.createElement("label");
      label.append(checkbox, seasonName(season), " ");
      restriction.append(label);
      return checkbox;
    });
    restriction.append(document.createElement("br"), startLabel);
    const refreshRestriction = () => {
      const { allowedSeasons, startingMonth } = seasons.calendarSettings;
      checkboxes.forEach((checkbox, index) => {
        checkbox.checked = allowedSeasons.includes(SEASONS[index]);
        checkbox.disabled = checkbox.checked && allowedSeasons.length === 1;
      });
      start.replaceChildren(new Option("Automatic", ""),
        ...monthsInSeasons(allowedSeasons).map((value) => new Option(monthName(value), String(value))));
      start.value = startingMonth === undefined ? "" : String(startingMonth);
    };
    restriction.addEventListener("change", () => {
      const startingMonth = Number(start.value);
      seasons.debugConfigureCalendar({
        allowedSeasons: SEASONS.filter((_, index) => checkboxes[index].checked),
        startingMonth: isMonth(startingMonth) ? startingMonth : undefined
      });
      refreshRestriction();
    });
    refreshRestriction();
    panel.append(month, restriction, reset, go, free, storyId, storyStage, summerStages, setStage, seasonsInfo);
  }

  section("Jump to a stage (replaces the save)");
  for (const [id, label] of Object.entries(PRESETS) as [PresetId, string][]) {
    panel.append(button(label, () => {
      game.save = presetSave(id, game.save.settings);
      apply();
    }));
  }

  section("Places");
  for (const place of ROOM_PLACES) {
    const row = document.createElement("div");
    row.className = "row";
    const name = document.createElement("span");
    name.textContent = `${NAMES[place]} ${Math.round(placeProgress(game.save, place) * 100)}%`;
    row.append(
      name,
      button("Go", () => {
        if (!game.travelTo(place)) game.hud.say("Debug: Go works in the town once a place can be picked (finish the dialogue, or 🏠)", "", 2600);
      }),
      button("Finish", () => {
        completePlace(game.save, place);
        apply();
      }),
      button("Reset", () => {
        resetPlace(game.save, place);
        apply();
      })
    );
    panel.append(row);
  }

  section("Speed");
  const speeds: HTMLButtonElement[] = [];
  for (const s of [1, 2, 4]) {
    const b = button(`${s}×`, () => {
      setAnimSpeed(s);
      speeds.forEach((x) => x.classList.toggle("on", x === b));
    }, animSpeed() === s ? "on" : "");
    speeds.push(b);
    panel.append(b);
  }

  section("Live");
  const info = document.createElement("pre");
  panel.append(info);
  section("Speech attempts (memory only, milliseconds)");
  const speechInfo = document.createElement("pre");
  panel.append(speechInfo);
  window.setInterval(() => {
    if (panel.classList.contains("min")) return;
    const p = game.player.position;
    info.textContent = [
      `area ${(seasons?.active ? seasons.area : game.area) ?? "title"}  waiting ${game.waitingFor || "-"}`,
      `player ${p.x.toFixed(2)}, ${p.z.toFixed(2)}`,
      `fps ${game.engine.fps.toFixed(0)}  draw calls ${game.engine.renderer.info.render.calls}`
    ].join("\n");
    if (seasons) {
      const state = seasons.state();
      seasonsInfo.textContent = `Stage: ${state.stage}\nCamera: ${state.camera}\nDefault view draw calls: ${state.defaultDrawCalls ?? "—"}\n${state.stories.map((story) => `${story.id}: ${story.stage}${story.done ? " (done)" : ""} · ${story.marker ?? "—"}`).join("\n")}`;
    }
    const attempts = getSpeechAttempts();
    speechInfo.textContent = [
      "summary (median / p95 ms from the press)",
      JSON.stringify(summarizeSpeechAttempts(attempts), null, 1),
      "",
      "attempts",
      JSON.stringify(attempts, null, 2)
    ].join("\n");
  }, 400);

  window.addEventListener("keydown", (e) => {
    if (e.key === "`") panel.classList.toggle("min");
  });
}
