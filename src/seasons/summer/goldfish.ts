import { audio } from "../../audio/audio.ts";
import type { Game } from "../../game/game.ts";
import { h } from "../../ui/dom.ts";
import type { GoldfishOptions, GoldfishResult } from "./api.ts";
import { GoldfishSim, TANK_WIDTH } from "./goldfishSim.ts";
import { GoldfishTank, SCENE_HEIGHT, SCENE_WIDTH } from "./goldfishTank.ts";
import "./goldfish.css";

const PAPER_VALUES = Array.from({ length: 101 }, (_, i) => (i / 100).toFixed(2));
const STEP = 1 / 60;
const CELEBRATION_DELAY = 1;

function kana(text: string) {
  return h("span", { lang: "ja" }, text);
}

export async function playGoldfish(g: Game, { fish, best, count = 8 }: GoldfishOptions): Promise<GoldfishResult | null> {
  return new Promise((resolve, reject) => {
    const canvas = h("canvas", { "data-test": "goldfish-canvas", "aria-label": "Goldfish tank / きんぎょの いけ" });
    const tank = new GoldfishTank(canvas, fish);
    const spriteUrl = tank.fishSprite.toDataURL();
    const caught = h("strong", { "aria-live": "polite" });
    const fishCount = h("span", { class: "goldfish-count", "aria-hidden": true });
    const bestCount = h("strong");
    const paper = h("meter", { min: 0, max: 1, value: 1 });
    const done = h("button", { type: "button", "data-test": "goldfish-done" }, "Done", kana("おわる"));
    const again = h("button", { type: "button", "data-test": "goldfish-again" }, "Again!", kana("もう いっかい！"));
    const resultTitle = h("h2", {}, "You caught…", kana("すくえた きんぎょ"));
    const record = h("p", { class: "goldfish-record" }, "New best!", kana("しんきろく！"));
    const resultCount = h("strong", { class: "goldfish-total" });
    const resultFish = h("div", { class: "goldfish-result-fish", "aria-hidden": true });
    const sparkles = h("div", { class: "goldfish-sparkles", "aria-hidden": true }, "✦", h("span", {}, "✧"), "✦");
    const actions = h("div", { class: "goldfish-actions" }, again);
    const resultCard = h("section", { class: "goldfish-result", "data-test": "goldfish-result", hidden: true },
      sparkles, resultTitle, resultCount, resultFish, record, actions);
    const stage = h("div", { class: "goldfish-stage" }, canvas, resultCard);
    stage.style.setProperty("--goldfish-ratio", String(SCENE_WIDTH / SCENE_HEIGHT));
    const doneSlot = h("div", { class: "goldfish-done-slot" }, done);
    const dialog = h("dialog", { class: "goldfish-overlay", "data-test": "goldfish-overlay", "aria-label": "Goldfish scooping / きんぎょすくい" },
      h("header", { class: "goldfish-hud" },
        h("div", { class: "goldfish-stat" }, caught, kana("きんぎょ"), fishCount),
        h("div", { class: "goldfish-stat" }, bestCount, kana("さいこう きろく")),
        h("label", { class: "goldfish-stat goldfish-paper" }, "Paper", kana("かみ"), paper),
        doneSlot),
      stage,
      h("footer", {}, "Hold to dip. Release to scoop!", kana("おして しずめて、はなして すくおう！")));

    const listeners = new AbortController();
    const { signal } = listeners;
    let sim = new GoldfishSim(count);
    let round = 1;
    let hadEndedRound = false;
    let pointer: number | null = null;
    let hover = false;
    let frame = 0;
    let lastFrame: number | null = null;
    let elapsed = 0;
    let endedAt: number | null = null;
    let shownCaught = -1;
    let shownPaper = -1;
    let shownSubmerged = false;
    let closed = false;
    // Reuse fish images across rounds and during the scoreboard updates.
    const icons = sim.fish.map(() => h("img", { src: spriteUrl, alt: "", hidden: true }));
    fishCount.append(...icons);

    function scoreLabel(value: number) {
      return `${value} goldfish`;
    }

    function syncHud() {
      if (shownCaught !== sim.caught) {
        shownCaught = sim.caught;
        dialog.dataset.caught = String(shownCaught);
        caught.textContent = scoreLabel(shownCaught);
        for (let i = 0; i < icons.length; i++) icons[i].hidden = i >= shownCaught;
      }
      const percent = Math.round(sim.durability * 100);
      if (percent !== shownPaper) {
        shownPaper = percent;
        dialog.dataset.durability = PAPER_VALUES[percent];
        paper.value = percent / 100;
      }
      if (shownSubmerged !== sim.submerged) {
        shownSubmerged = sim.submerged;
        dialog.dataset.submerged = sim.submerged ? "true" : "false";
      }
    }

    function releasePointer() {
      const id = pointer;
      pointer = null;
      if (id !== null && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    }

    function cancelDip() {
      sim.cancel();
      releasePointer();
    }

    function markEnded() {
      if (!sim.ended || endedAt !== null) return;
      hadEndedRound = true;
      endedAt = sim.time;
      dialog.dataset.phase = "ending";
      dialog.dataset.broke = sim.broke ? "true" : "false";
      releasePointer();
      if (sim.broke) audio.snip();
    }

    function showResult() {
      dialog.dataset.phase = "result";
      if (sim.broke) resultTitle.replaceChildren("The paper tore!", kana("かみが やぶれた！"));
      else resultTitle.replaceChildren("All caught!", kana("ぜんぶ すくえた！"));
      resultCount.textContent = scoreLabel(sim.caught);
      resultFish.replaceChildren();
      for (let i = 0; i < sim.caught; i++) resultFish.append(h("img", { src: spriteUrl, alt: "" }));
      record.hidden = sim.caught <= best;
      if (!record.hidden) {
        best = sim.caught;
        bestCount.textContent = `Best: ${best}`;
        audio.sparkle();
      }
      resultCard.hidden = false;
      actions.append(done);
      again.focus();
    }

    function draw() {
      tank.draw(sim, hover || pointer !== null || endedAt !== null);
    }

    function animate(now: number) {
      frame = 0;
      if (closed || document.hidden) return;
      if (lastFrame !== null) elapsed += Math.min(0.08, (now - lastFrame) / 1000);
      lastFrame = now;
      while (elapsed >= STEP) {
        elapsed -= STEP;
        sim.step(STEP);
      }
      markEnded();
      syncHud();
      draw();
      if (endedAt !== null && sim.time - endedAt >= CELEBRATION_DELAY) showResult();
      else frame = requestAnimationFrame(animate);
    }

    function resume() {
      if (!closed && !frame && !document.hidden && resultCard.hidden) {
        lastFrame = null;
        elapsed = 0;
        frame = requestAnimationFrame(animate);
      }
    }

    function startRound() {
      dialog.dataset.phase = "playing";
      dialog.dataset.broke = "false";
      dialog.dataset.round = String(round);
      endedAt = null;
      resultCard.hidden = true;
      doneSlot.append(done);
      hover = false;
      tank.reset();
      syncHud();
      done.focus();
      draw();
      resume();
    }

    function dispose() {
      closed = true;
      releasePointer();
      cancelAnimationFrame(frame);
      resize.disconnect();
      listeners.abort();
      if (dialog.open) dialog.close();
      dialog.remove();
    }

    function finish() {
      if (closed) return;
      const result = sim.result(hadEndedRound);
      dispose();
      resolve(result);
    }

    function track(event: PointerEvent, lower = false) {
      const rect = canvas.getBoundingClientRect();
      const x = (event.clientX - rect.left) * SCENE_WIDTH / rect.width;
      const y = (event.clientY - rect.top) * SCENE_HEIGHT / rect.height;
      hover = x >= 0 && x <= TANK_WIDTH && y >= 0 && y <= SCENE_HEIGHT;
      if (lower && hover) {
        pointer = event.pointerId;
        canvas.setPointerCapture(pointer);
        sim.lower(x, y);
      } else if (!lower && (hover || pointer !== null)) sim.aim(x, y);
    }

    canvas.addEventListener("pointerdown", (event) => {
      if (sim.ended || pointer !== null || event.button !== 0) return;
      event.preventDefault();
      track(event, true);
      syncHud();
    }, { signal });
    canvas.addEventListener("pointermove", (event) => {
      if (!sim.ended && (pointer === event.pointerId || (pointer === null && event.pointerType !== "touch"))) track(event);
    }, { signal });
    canvas.addEventListener("pointerup", (event) => {
      if (pointer !== event.pointerId) return;
      track(event);
      if (sim.lift()) audio.pop();
      releasePointer();
      markEnded();
      syncHud();
    }, { signal });
    canvas.addEventListener("pointerleave", () => { hover = false; }, { signal });
    canvas.addEventListener("pointercancel", (event) => {
      if (pointer === event.pointerId) cancelDip();
    }, { signal });
    canvas.addEventListener("lostpointercapture", (event) => {
      if (pointer === event.pointerId) cancelDip();
    }, { signal });
    canvas.addEventListener("contextmenu", (event) => event.preventDefault(), { signal });
    window.addEventListener("blur", cancelDip, { signal });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        cancelDip();
        cancelAnimationFrame(frame);
        frame = 0;
      } else resume();
    }, { signal });
    dialog.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Escape") {
        event.preventDefault();
        finish();
      }
    }, { signal });
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      finish();
    }, { signal });
    dialog.addEventListener("close", finish, { signal });
    done.addEventListener("click", finish, { signal });
    again.addEventListener("click", () => {
      if (resultCard.hidden) return;
      sim = new GoldfishSim(count);
      round++;
      startRound();
    }, { signal });

    const resize = new ResizeObserver(() => {
      tank.resize();
      draw();
    });
    try {
      g.ui.append(dialog);
      dialog.showModal();
      tank.resize();
      resize.observe(canvas);
      dialog.dataset.submerged = "false";
      bestCount.textContent = `Best: ${best}`;
      startRound();
    } catch (error) {
      dispose();
      reject(error);
    }
  });
}
