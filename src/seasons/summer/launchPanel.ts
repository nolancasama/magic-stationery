import { audio } from "../../audio/audio.ts";
import { renderArt } from "../../draw/art.ts";
import type { Game } from "../../game/game.ts";
import { h } from "../../ui/dom.ts";
import type { LaunchPanelOptions, LaunchPanelResult } from "./api.ts";
import { launchReadiness } from "./launchPanelState.ts";
import "./launchPanel.css";

const COUNTDOWN = [
  { label: "3", ja: "さん", voice: "Three" },
  { label: "2", ja: "に", voice: "Two" },
  { label: "1", ja: "いち", voice: "One" },
  { label: "Go!", ja: "いくよ！" }
] as const;
const BEAT_MS = 800;
const REFILL_STEPS = Array.from({ length: 101 }, (_, i) => i + "%");

function kana(label: string) {
  return h("span", { lang: "ja" }, label);
}

export async function openLaunchPanel(g: Game, options: LaunchPanelOptions): Promise<LaunchPanelResult> {
  if (!options.designs.length) return { launches: 0 };
  return new Promise((resolve, reject) => {
    const cards = options.designs.map((art, i) => {
      const { canvas } = renderArt(art, 144);
      canvas.setAttribute("aria-hidden", "true");
      return h("button", {
        type: "button", class: "summer-launch-card", "data-test": "launch-card-" + i, "aria-pressed": String(i === 0)
      }, canvas, "Firework " + (i + 1), kana("はなび " + (i + 1)));
    });
    const exit = h("button", { type: "button", class: "summer-launch-exit", "data-test": "launch-exit" },
      "Exit", kana("おわる"));
    const launch = h("button", {
      type: "button", class: "summer-launch-button", "data-test": "launch-button", autofocus: true
    }, "LAUNCH", kana("はっしゃ"));
    const countdownBeats = COUNTDOWN.map(({ label, ja }) =>
      h("div", { class: "summer-launch-beat", hidden: true }, label, kana(ja)));
    const panel = h("dialog", {
      class: "summer-launch-panel", "data-test": "launch-panel", "aria-labelledby": "summer-launch-title"
    },
    h("header", {}, h("h2", { id: "summer-launch-title" }, "Fireworks", kana("はなび")), exit),
    h("div", { class: "summer-launch-console" }, h("div", { class: "summer-launch-cards" }, ...cards), launch),
    h("div", { class: "summer-launch-countdown", role: "status" }, ...countdownBeats));

    const listeners = new AbortController();
    const { signal } = listeners;
    const maxLive = options.maxLive ?? 4;
    const cooldownMs = Math.max(0, options.cooldown ?? 1) * 1000;
    let launches = 0;
    let selected = 0;
    let readyAt = 0;
    let pressedUntil = 0;
    let firstCountdown = options.countdown;
    let countdownStep = -1;
    let countdownElapsed = 0;
    let firstLaunchQueued = false;
    let phase: "countdown" | ReturnType<typeof launchReadiness> | undefined;
    let progress = -1;
    let pressed = false;
    let frame = 0;
    let lastFrame = 0;
    let closed = false;

    function dispose() {
      closed = true;
      cancelAnimationFrame(frame);
      listeners.abort();
      if (panel.open) panel.close();
      panel.remove();
    }

    function finish() {
      if (closed) return;
      dispose();
      resolve({ launches });
    }

    function fail(error: unknown) {
      dispose();
      reject(error);
    }

    function showBeat(step: number) {
      if (countdownStep === step) return;
      if (countdownStep >= 0) countdownBeats[countdownStep].hidden = true;
      countdownStep = step;
      const beat = COUNTDOWN[step];
      panel.dataset.countdown = beat?.label ?? "";
      if (!beat) return;
      countdownBeats[step].hidden = false;
      if ("voice" in beat) options.speak?.(beat.voice, beat.ja);
    }

    function fire(now: number) {
      firstLaunchQueued = false;
      readyAt = now + cooldownMs;
      pressedUntil = now + 130;
      launches++;
      panel.dataset.launches = String(launches);
      options.launch(selected);
      audio.click();
    }

    function render(now: number) {
      const ready = launchReadiness(now, readyAt, options.live(), maxLive);
      const nextPhase = countdownStep >= 0 ? "countdown" : ready;
      if (phase !== nextPhase) {
        phase = nextPhase;
        panel.dataset.phase = nextPhase;
        launch.setAttribute("aria-disabled", nextPhase === "ready" ? "false" : "true");
      }
      const refill = ready === "cooldown" && cooldownMs > 0
        ? Math.max(0, Math.floor(100 * (1 - (readyAt - now) / cooldownMs))) : 100;
      if (progress !== refill) {
        progress = refill;
        launch.style.setProperty("--launch-refill", REFILL_STEPS[refill]);
      }
      const isPressed = now < pressedUntil;
      if (isPressed !== pressed) {
        pressed = isPressed;
        launch.toggleAttribute("data-pressed", pressed);
      }
    }

    function requestLaunch() {
      if (closed || document.hidden || countdownStep >= 0 || firstLaunchQueued) return;
      const now = performance.now();
      try {
        if (launchReadiness(now, readyAt, options.live(), maxLive) !== "ready") return;
        if (firstCountdown) {
          firstCountdown = false;
          countdownElapsed = 0;
          lastFrame = now;
          showBeat(0);
        } else fire(now);
        render(now);
      } catch (error) {
        fail(error);
      }
    }

    function animate(now: number) {
      frame = 0;
      if (closed || document.hidden) return;
      try {
        if (countdownStep >= 0) {
          countdownElapsed += Math.max(0, Math.min(now - lastFrame, 100));
          const step = Math.floor(countdownElapsed / BEAT_MS);
          if (step < COUNTDOWN.length) showBeat(step);
          else {
            showBeat(-1);
            firstLaunchQueued = true;
          }
        }
        lastFrame = now;
        if (firstLaunchQueued && launchReadiness(now, readyAt, options.live(), maxLive) === "ready") fire(now);
        render(now);
        frame = requestAnimationFrame(animate);
      } catch (error) {
        fail(error);
      }
    }

    cards.forEach((card, index) => card.addEventListener("click", (event) => {
      cards[selected].setAttribute("aria-pressed", "false");
      selected = index;
      panel.dataset.selected = String(selected);
      card.setAttribute("aria-pressed", "true");
      if (event.detail > 0) launch.focus();
    }, { signal }));
    exit.addEventListener("click", finish, { signal });
    launch.addEventListener("click", requestLaunch, { signal });
    panel.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Escape") {
        event.preventDefault();
        finish();
        return;
      }
      if (event.code !== "Space" && event.key !== " " && event.key !== "Enter") return;
      // Tab can focus the design and exit buttons for their own keyboard activation.
      if (event.target instanceof HTMLButtonElement && event.target !== launch) return;
      event.preventDefault();
      if (!event.repeat) requestLaunch();
    }, { signal });
    panel.addEventListener("cancel", (event) => {
      event.preventDefault();
      finish();
    }, { signal });
    panel.addEventListener("close", finish, { signal });
    document.addEventListener("visibilitychange", () => {
      cancelAnimationFrame(frame);
      frame = 0;
      panel.toggleAttribute("data-paused", document.hidden);
      if (document.hidden) return;
      lastFrame = performance.now();
      frame = requestAnimationFrame(animate);
    }, { signal });

    panel.dataset.selected = "0";
    panel.dataset.launches = "0";
    panel.dataset.countdown = "";
    panel.toggleAttribute("data-paused", document.hidden);
    try {
      render(performance.now());
      g.ui.append(panel);
      panel.showModal();
      if (!document.hidden) frame = requestAnimationFrame(animate);
    } catch (error) {
      fail(error);
    }
  });
}
