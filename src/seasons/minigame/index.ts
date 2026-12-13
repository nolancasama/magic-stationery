import { audio } from "../../audio/audio.ts";
import { h } from "../../ui/dom.ts";
import type { EatingGameResult, EatingItem, RunEatingGame } from "./api.ts";
import { drawHead, FALLBACK_FOOD, FALLBACK_THINGS, headPicture, itemPicture, mistakeMood, type HeadMood } from "./pictures.ts";
import {
  BALANCE, clampY, EatingRound, HEAD_SPEED, HEIGHT, ITEM_SIZE, MOUTH_X, roundSeconds, STEP, touchesMouth, WIDTH,
  type Flier
} from "./round.ts";
import "./eating.css";

export type { EatingGameOptions, EatingGameResult, EatingItem, FoodSources, RunEatingGame } from "./api.ts";

const INSTRUCTIONS = [
  ["Eat the food!", "たべものを たべよう！"],
  ["Don't eat the toys!", "おもちゃは たべないで！"]
] as const;
const KEY_BITS: Readonly<Record<string, number>> = { ArrowUp: 1, KeyW: 2, ArrowDown: 4, KeyS: 8 };
const HEARTS = ["♡ ♡ ♡", "♥ ♡ ♡", "♥ ♥ ♡", "♥ ♥ ♥"];
const FASTER_AT = [1.5, 2, 2.5, 3] as const;

interface Pop { text: string; x: number; y: number; age: number; life: number; color: string; size: number }
interface Spit { picture: HTMLCanvasElement; x: number; y: number; vx: number; vy: number; spin: number; age: number }

/** Short synthesized reactions; one at a time, never over the English voice for long. */
function mistakeSound(mood: HeadMood) {
  const ctx = audio.ctx;
  if (!ctx) return;
  const t = ctx.currentTime;
  switch (mood) {
    case "chatter":
      for (let i = 0; i < 7; i++) audio.tone(1500 + (i % 2) * 260, 0.035, { type: "square", gain: 0.045, at: t + i * 0.055 });
      break;
    case "beep":
      audio.tone(880, 0.08, { type: "square", gain: 0.05, at: t });
      audio.tone(660, 0.08, { type: "square", gain: 0.05, at: t + 0.12 });
      audio.tone(140, 0.3, { type: "sawtooth", gain: 0.05, glide: 60, at: t + 0.26 });
      break;
    case "surprised":
      audio.tone(420, 0.22, { type: "triangle", gain: 0.12, glide: 1100, at: t });
      break;
    case "spit":
      audio.noise(0.16, { freq: 1800, q: 0.9, gain: 0.16, sweep: 700 });
      audio.tone(300, 0.1, { type: "sine", gain: 0.12, glide: 520, at: t + 0.02 });
      break;
    default:
      audio.bounce(1.35);
  }
}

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
  // The child's own drawings first; simple pictures fill in so there are always a few of each (2026-12-13 fs8).
  const topUp = (own: readonly EatingItem[], fallback: readonly EatingItem[], least: number) => [...own,
    ...fallback.filter((extra) => !own.some((item) => item.label === extra.label)).slice(0, Math.max(0, least - own.length))];
  const foodPool = topUp(food, FALLBACK_FOOD, 4);
  const thingPool = topUp(things, FALLBACK_THINGS, 3);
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
  let round = new EatingRound(foodPool, thingPool);
  let pops: Pop[] = [];
  let spits: Spit[] = [];
  let mood: HeadMood = "dizzy";
  let fasterShown = 0;
  let topPace = 1;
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
    pace: round.pace, targetPace: round.target, topPace, speed: round.speed, spawned: round.spawned,
    instruction: phase === "instructions" ? INSTRUCTIONS[instruction][0] : null,
    items: round.fliers.filter((flier) => !flier.eaten).map((flier) => ({
      x: flier.x, y: flier.y, label: flier.item.label, edible: flier.item.edible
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

  function pop(text: string, x: number, y: number, color: string, size = 30, life = 0.9) {
    pops.push({ text, x, y, age: 0, life, color, size });
    if (pops.length > 8) pops.shift();
  }

  /** Wind streaks behind the field: more and quicker as the pace rises (cheap lines, no images). */
  function drawSpeedLines() {
    const strength = (round.pace - BALANCE.minPace) / (BALANCE.maxPace - BALANCE.minPace);
    if (strength <= 0.08) return;
    g.save();
    g.strokeStyle = `rgba(214, 170, 120, ${0.12 + 0.22 * strength})`;
    g.lineWidth = 3;
    g.lineCap = "round";
    const count = 3 + Math.round(strength * 7);
    for (let i = 0; i < count; i++) {
      const y = 40 + ((i * 97) % (HEIGHT - 80));
      const length = 40 + strength * 90;
      const x = ((time * (380 + i * 37) * round.pace + i * 211) % (WIDTH + 200)) - 100;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + length, y);
      g.stroke();
    }
    g.restore();
  }

  /** The speed gauge, top left: the child sees each bite push it up and each toy pull it down. */
  function drawGauge() {
    const fill = (round.pace - BALANCE.minPace) / (BALANCE.maxPace - BALANCE.minPace);
    g.save();
    g.fillStyle = "rgba(255, 254, 249, 0.92)";
    g.strokeStyle = "#e7d2b2";
    g.lineWidth = 2;
    g.beginPath();
    g.roundRect(16, 14, 238, 44, 12);
    g.fill();
    g.stroke();
    g.fillStyle = "#3e293c";
    g.font = "bold 18px sans-serif";
    g.textBaseline = "middle";
    g.fillText("Speed", 28, 36);
    g.fillStyle = "#f3e6d2";
    g.beginPath();
    g.roundRect(92, 27, 148, 18, 9);
    g.fill();
    const hue = 120 - 120 * fill;
    g.fillStyle = `hsl(${hue}, 70%, 52%)`;
    g.beginPath();
    g.roundRect(92, 27, Math.max(18, 148 * fill), 18, 9);
    g.fill();
    g.restore();
  }

  function render() {
    g.clearRect(0, 0, WIDTH, HEIGHT);
    if (phase === "playing" || phase === "ending") drawSpeedLines();
    for (const flier of round.fliers) {
      if (!flier.eaten) g.drawImage(pictures.get(flier.item)!, flier.x - ITEM_SIZE / 2, flier.y - ITEM_SIZE / 2);
    }
    for (const spit of spits) {
      g.save();
      g.translate(spit.x, spit.y);
      g.rotate(spit.age * spit.spin);
      g.globalAlpha = Math.max(0, 1 - spit.age / 0.75);
      g.drawImage(spit.picture, -ITEM_SIZE / 2, -ITEM_SIZE / 2);
      g.restore();
    }
    drawHead(g, head, MOUTH_X, headY, time + ending, reaction, { combo, mood });
    g.save();
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (const p of pops) {
      const t = p.age / p.life;
      g.globalAlpha = Math.max(0, 1 - t * t);
      g.font = `900 ${Math.round(p.size * (1 + 0.25 * Math.min(1, t * 4)))}px sans-serif`;
      g.lineWidth = 5;
      g.strokeStyle = "#fffaf0";
      const y = p.y - 46 * t;
      g.strokeText(p.text, p.x, y);
      g.fillStyle = p.color;
      g.fillText(p.text, p.x, y);
    }
    g.restore();
    if (phase === "playing" || phase === "ending") drawGauge();
  }

  function startRound() {
    round = new EatingRound(foodPool, thingPool);
    pops = [];
    spits = [];
    fasterShown = 0;
    topPace = 1;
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

  function bite(flier: Flier) {
    flier.eaten = true;
    round.ate(flier.item.edible);
    if (flier.item.edible) {
      eaten++;
      combo++;
      const gained = 10 + Math.min(combo - 1, 5) * 2;
      score += gained;
      best = Math.max(best, score);
      reaction = 0.45;
      // Brighter, quicker crunches as the combo grows.
      audio.pop(0.85 + Math.min(combo, 10) * 0.035);
      pop(`+${gained}`, MOUTH_X - 70, headY - 54, "#d2473d", 30);
      if (combo >= 3 && (combo % 5 === 0 || combo === 3)) pop(`Combo ×${combo}!`, MOUTH_X - 150, headY - 104, "#7a4fc4", 34, 1.2);
      const next = FASTER_AT[fasterShown];
      if (next !== undefined && round.target >= next) {
        fasterShown++;
        pop("Faster!", WIDTH / 2, 92, "#e07a12", 42, 1.1);
      }
      if (eaten % 3 === 1 && time >= nextReaction) {
        offer(eaten % 2 === 1 ? "Yummy!" : "Delicious!", true);
        nextReaction = time + 4;
      }
    } else {
      mistakes++;
      combo = 0;
      hearts--;
      reaction = -0.7;
      mood = mistakeMood(flier.item);
      mistakeSound(mood);
      // The toy comes straight back out (a pencil fastest), and the field slows down.
      const hard = mood === "spit" ? 1.5 : 1;
      spits.push({ picture: pictures.get(flier.item)!, x: MOUTH_X - 20, y: headY, vx: -520 * hard,
        vy: -260 - Math.random() * 120, spin: (Math.random() < 0.5 ? -1 : 1) * 9, age: mood === "spit" ? 0.05 : 0 });
      if (round.pace > BALANCE.minPace + 0.05) pop("Slower", WIDTH / 2, 92, "#3d7fb8", 34, 1);
      fasterShown = FASTER_AT.findIndex((value) => round.target < value);
      if (fasterShown < 0) fasterShown = FASTER_AT.length;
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
    for (const p of pops) p.age += STEP;
    pops = pops.filter((p) => p.age < p.life);
    for (const spit of spits) {
      spit.age += STEP;
      spit.x += spit.vx * STEP;
      spit.y += spit.vy * STEP;
      spit.vy += 1400 * STEP;
    }
    spits = spits.filter((spit) => spit.age < 0.75);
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
    for (const flier of round.step(STEP)) {
      if (time >= nextLabel) {
        offer(flier.item.label, false);
        nextLabel = time + 3;
      }
    }
    topPace = Math.max(topPace, round.pace);
    for (const flier of round.fliers) {
      if (phase !== "playing") break;
      if (!flier.eaten && touchesMouth(flier.x, flier.y, headY)) bite(flier);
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
