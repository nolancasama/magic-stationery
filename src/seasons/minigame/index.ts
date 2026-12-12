import { audio } from "../../audio/audio.ts";
import { h } from "../../ui/dom.ts";
import type { EatingGameResult, EatingItem, RunEatingGame } from "./api.ts";
import { drawHead, FALLBACK_FOOD, FALLBACK_THINGS, headPicture, itemPicture } from "./pictures.ts";
import {
  clampY, flightX, HEAD_SPEED, HEIGHT, ITEM_SIZE, MOUTH_X, planRound, roundSeconds, STEP, touchesMouth, WIDTH,
  type Flight
} from "./round.ts";
import "./eating.css";

export type { EatingGameOptions, EatingGameResult, EatingItem, FoodSources, RunEatingGame } from "./api.ts";

const INSTRUCTIONS = [
  ["Eat the food!", "たべものを たべよう！"],
  ["Don't eat the toys!", "おもちゃは たべないで！"]
] as const;
const KEY_BITS: Readonly<Record<string, number>> = { ArrowUp: 1, KeyW: 2, ArrowDown: 4, KeyS: 8 };
const HEARTS = ["♡ ♡ ♡", "♥ ♡ ♡", "♥ ♥ ♡", "♥ ♥ ♥"];

function bilingual(en: string, ja: string) {
  return [en, h("span", { lang: "ja" }, ja)] as const;
}

function button(test: string, en: string, ja: string) {
  return h("button", { type: "button", "data-test": test }, ...bilingual(en, ja));
}

function stat(en: string, ja: string, value: Text, test: string) {
  return h("div", { class: "hanami-eating-stat" }, h("div", {}, ...bilingual(en, ja)),
    h("strong", { "data-test": test }, value));
}

export const runEatingGame: RunEatingGame = (host, opts) => new Promise((resolve) => {
  const food = opts.items.filter((item) => item.edible);
  const things = opts.items.filter((item) => !item.edible);
  const foodPool = food.length ? food : FALLBACK_FOOD;
  const thingPool = things.length ? things : FALLBACK_THINGS;
  const pictures = new Map<EatingItem, HTMLCanvasElement>();
  for (const item of [...foodPool, ...thingPool]) {
    if (!pictures.has(item)) pictures.set(item, itemPicture(item));
  }
  const head = headPicture(opts.player);
  const seconds = roundSeconds(opts.seconds);
  const canvas = h("canvas", { width: WIDTH, height: HEIGHT, "aria-hidden": "true" });
  const g = canvas.getContext("2d")!;
  const scoreText = document.createTextNode("0");
  const timeText = document.createTextNode(String(Math.ceil(seconds)));
  const heartsText = document.createTextNode(HEARTS[3]);
  const comboText = document.createTextNode("0");
  const heartsStat = stat("Hearts", "ライフ", heartsText, "eating-hearts");
  const stop = button("eating-stop", "Stop", "やめる");
  const title = h("h2", { role: "status" });
  const message = h("div", { class: "hanami-eating-card" }, title);
  const stage = h("div", { class: "hanami-eating-stage", tabindex: "-1" }, canvas, message);
  const dialog = h("dialog", { class: "hanami-eating", "aria-label": "Hanami picnic game", "data-test": "eating-game" },
    h("header", { class: "hanami-eating-hud" }, stat("Score", "スコア", scoreText, "eating-score"),
      stat("Time left", "のこりじかん", timeText, "eating-time"), heartsStat,
      stat("Combo", "コンボ", comboText, "eating-combo"), stop),
    stage,
    h("footer", {}, ...bilingual("↑ ↓ or W / S · Touch and drag", "↑ ↓ キー、W / S キー、または ゆびで うごかそう")));
  const replay = button("eating-replay", "Play again", "もういちど");
  const next = button("eating-continue", "Continue", "つぎへ");
  const newBest = h("p", { class: "hanami-eating-record" }, ...bilingual("New best!", "しんきろく！"));
  const resultScore = document.createTextNode("");
  const resultFood = document.createTextNode("");
  const resultMistakes = document.createTextNode("");
  const resultBest = document.createTextNode("");
  const resultStats = h("div", { class: "hanami-eating-results" },
    stat("Score", "スコア", resultScore, "eating-result-score"),
    stat("Foods eaten", "たべた かず", resultFood, "eating-result-food"),
    stat("Mistakes", "まちがい", resultMistakes, "eating-result-mistakes"),
    stat("Best", "さいこう", resultBest, "eating-result-best"));
  const actions = h("div", { class: "hanami-eating-actions" }, replay, next);
  const listeners = new AbortController();
  const { signal } = listeners;
  let phase: "instructions" | "playing" | "ending" | "results" | "closed" = "instructions";
  let flights: Flight[] = [];
  let first = 0;
  let entered = 0;
  let time = 0;
  let shownSeconds = Math.ceil(seconds);
  let score = 0;
  let combo = 0;
  let hearts = 3;
  let eaten = 0;
  let mistakes = 0;
  let best = opts.best;
  let previousBest = best;
  let reaction = 0;
  let ending = 0;
  let headY = HEIGHT / 2;
  let keys = 0;
  let pointer: number | null = null;
  let frame = 0;
  let lastFrame = 0;
  let accumulator = 0;
  let instruction = 0;
  let instructionUntil = 0;
  let speaking = false;
  let pending = "";
  let pendingUntil = 0;
  let pendingReaction = false;
  let nextLabel = 0;
  let nextReaction = 0;

  function setPhase(value: typeof phase) {
    phase = value;
    dialog.dataset.phase = value;
  }

  // The controller can sample a fresh snapshot without altering the simulation.
  Object.defineProperty(dialog, "eatingState", { value: () => ({
    phase, roundSeconds: seconds, timeLeft: Math.max(0, seconds - time), headY, mouthX: MOUTH_X,
    width: WIDTH, height: HEIGHT, score, combo, hearts, eaten, mistakes, best,
    instruction: phase === "instructions" ? INSTRUCTIONS[instruction][0] : null,
    items: flights.slice(first, entered).filter((flight) => !flight.eaten).map((flight) => ({
      x: flightX(flight, time), y: flight.y, label: flight.item.label, edible: flight.item.edible
    }))
  }) });

  // The supplied speaker owns its current line. Only this one pending slot can follow it.
  async function say(line: string) {
    if (!opts.speak) return;
    speaking = true;
    try {
      await opts.speak(line);
    } catch {
      // Speech failure still leaves the bilingual instructions and game available.
    } finally {
      speaking = false;
    }
  }

  function offer(line: string, isReaction: boolean) {
    if (!opts.speak || (!isReaction && pendingReaction && pendingUntil >= time)) return;
    pending = line;
    pendingUntil = time + (isReaction ? 1.1 : 0.8);
    pendingReaction = isReaction;
  }

  function speakPending() {
    if (!pending || speaking) return;
    if (pendingUntil >= time && (phase === "playing" || pendingReaction)) void say(pending);
    pending = "";
    pendingReaction = false;
  }

  function speakInstruction(now: number) {
    const [en, ja] = INSTRUCTIONS[instruction];
    title.replaceChildren(...bilingual(en, ja));
    instructionUntil = now + 1450;
    void say(en);
  }

  function updateScoreboard() {
    scoreText.data = String(score);
    comboText.data = String(combo);
    heartsText.data = HEARTS[hearts];
    heartsStat.setAttribute("aria-label", `${hearts} of 3 hearts`);
  }

  function render() {
    g.clearRect(0, 0, WIDTH, HEIGHT);
    for (let i = first; i < entered; i++) {
      const flight = flights[i];
      if (!flight.eaten) g.drawImage(pictures.get(flight.item)!, flightX(flight, time) - ITEM_SIZE / 2, flight.y - ITEM_SIZE / 2);
    }
    drawHead(g, head, MOUTH_X, headY, time + ending, reaction);
  }

  function startRound() {
    flights = planRound(foodPool, thingPool, seconds);
    first = entered = 0;
    time = accumulator = score = combo = eaten = mistakes = reaction = ending = 0;
    nextLabel = nextReaction = 0;
    pending = "";
    pendingReaction = false;
    previousBest = best;
    hearts = 3;
    headY = HEIGHT / 2;
    shownSeconds = Math.ceil(seconds);
    timeText.data = String(shownSeconds);
    updateScoreboard();
    keys = 0;
    if (pointer !== null && dialog.hasPointerCapture(pointer)) dialog.releasePointerCapture(pointer);
    pointer = null;
    message.hidden = true;
    stop.hidden = false;
    setPhase("playing");
    stage.focus();
    lastFrame = performance.now();
  }

  function showResults() {
    pending = "";
    pendingReaction = false;
    setPhase("results");
    stop.hidden = true;
    title.replaceChildren(...bilingual("Picnic results", "ピクニックの けっか"));
    resultScore.data = String(score);
    resultFood.data = String(eaten);
    resultMistakes.data = String(mistakes);
    resultBest.data = String(best);
    newBest.hidden = score <= previousBest;
    message.replaceChildren(title, newBest, resultStats, actions);
    message.hidden = false;
    next.focus();
  }

  function bite(flight: Flight) {
    flight.eaten = true;
    if (flight.item.edible) {
      eaten++;
      combo++;
      score += 10 + Math.min(combo - 1, 5) * 2;
      best = Math.max(best, score);
      reaction = 0.45;
      audio.pop(0.85);
      if (eaten % 3 === 1 && time >= nextReaction) {
        offer(eaten % 2 === 1 ? "Yummy!" : "Delicious!", true);
        nextReaction = time + 4;
      }
    } else {
      mistakes++;
      combo = 0;
      hearts--;
      reaction = -0.7;
      audio.bounce(1.35);
      if (time >= nextReaction) {
        offer("That's not food!", true);
        nextReaction = time + 4;
      }
      if (hearts === 0) {
        setPhase("ending");
        stop.hidden = true;
      }
    }
    updateScoreboard();
  }

  function step() {
    if (phase === "ending") {
      ending += STEP;
      reaction = Math.min(0, reaction + STEP);
      if (ending >= 0.7) showResults();
      return;
    }
    time = Math.min(seconds, time + STEP);
    if (pointer === null) {
      const direction = Number((keys & 12) !== 0) - Number((keys & 3) !== 0);
      headY = clampY(headY + direction * HEAD_SPEED * STEP);
    }
    reaction = reaction > 0 ? Math.max(0, reaction - STEP) : Math.min(0, reaction + STEP);
    while (entered < flights.length && flights[entered].enters <= time) {
      if (time >= nextLabel) {
        offer(flights[entered].item.label, false);
        nextLabel = time + 3;
      }
      entered++;
    }
    while (first < entered && flights[first].leaves <= time) first++;
    for (let i = first; i < entered; i++) {
      const flight = flights[i];
      if (!flight.eaten && touchesMouth(flightX(flight, time), flight.y, headY)) bite(flight);
    }
    const left = Math.ceil(seconds - time);
    if (left !== shownSeconds) {
      shownSeconds = left;
      timeText.data = String(left);
    }
    if (time >= seconds && hearts > 0) showResults();
  }

  function animate(now: number) {
    if (phase === "instructions") {
      if (!speaking && now >= instructionUntil) {
        if (instruction === 0) {
          instruction++;
          speakInstruction(now);
        } else startRound();
      }
    } else {
      accumulator += Math.max(0, Math.min(0.1, (now - lastFrame) / 1000));
      lastFrame = now;
      while (accumulator >= STEP && (phase === "playing" || phase === "ending")) {
        accumulator -= STEP;
        step();
      }
      speakPending();
    }
    render();
    if (phase !== "results" && phase !== "closed") frame = requestAnimationFrame(animate);
  }

  function finish(finished: boolean) {
    if (phase === "closed") return;
    const result: EatingGameResult = { score, eaten, mistakes, best, finished };
    setPhase("closed");
    pending = "";
    cancelAnimationFrame(frame);
    listeners.abort();
    if (dialog.open) dialog.close();
    dialog.remove();
    resolve(result);
  }

  function drag(event: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / WIDTH, rect.height / HEIGHT);
    if (scale > 0) headY = clampY((event.clientY - rect.top - (rect.height - HEIGHT * scale) / 2) / scale);
  }

  dialog.addEventListener("keydown", (event) => {
    event.stopPropagation();
    const bit = KEY_BITS[event.code];
    if (phase !== "playing" || !bit || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    keys |= bit;
  }, { signal });
  dialog.addEventListener("keyup", (event) => { keys &= ~(KEY_BITS[event.code] ?? 0); }, { signal });
  window.addEventListener("blur", () => { keys = 0; }, { signal });
  dialog.addEventListener("pointerdown", (event) => {
    if (phase !== "playing" || pointer !== null || event.button !== 0 || (event.target as Element).closest("button")) return;
    event.preventDefault();
    pointer = event.pointerId;
    dialog.setPointerCapture(pointer);
    drag(event);
  }, { signal });
  dialog.addEventListener("pointermove", (event) => {
    if (phase === "playing" && event.pointerId === pointer) drag(event);
  }, { signal });
  dialog.addEventListener("lostpointercapture", (event) => { if (event.pointerId === pointer) pointer = null; }, { signal });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    if (phase !== "ending") finish(phase === "results");
  }, { signal });
  dialog.addEventListener("close", () => finish(phase === "results" || phase === "ending"), { signal });
  stop.addEventListener("click", () => finish(false), { signal });
  next.addEventListener("click", () => finish(true), { signal });
  replay.addEventListener("click", () => {
    startRound();
    frame = requestAnimationFrame(animate);
  }, { signal });

  setPhase("instructions");
  updateScoreboard();
  host.append(dialog);
  dialog.showModal();
  stage.focus();
  speakInstruction(performance.now());
  render();
  frame = requestAnimationFrame(animate);
});
