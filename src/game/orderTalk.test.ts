import { describe, expect, it, vi } from "vitest";
import { judgeSpeech, matchesPhrase } from "../speech/match.ts";
import { PHRASES as P } from "../speech/phrases.ts";
import { exchanges, nextDetail, talkOrder, type OrderTalk } from "./orderTalk.ts";
import { GFX_TALKS, TOY_TALKS } from "./shopOrders.ts";

const ALL: [string, OrderTalk][] = [
  ...Object.entries(TOY_TALKS).map(([k, t]) => [`toy:${k}`, t] as [string, OrderTalk]),
  ...Object.entries(GFX_TALKS).map(([k, t]) => [`gfx:${k}`, t] as [string, OrderTalk])
];

/** Every customer line, in order (opening, then each answer). */
function lines(t: OrderTalk) {
  return [t.opening, ...exchanges(t).map((e) => e.answer)];
}

describe("customer order conversations", () => {
  it.each(ALL)("%s: each question reveals a detail not given before", (_name, talk) => {
    const steps = exchanges(talk);
    const asked = steps.map((s) => s.detail);
    expect(new Set(asked).size).toBe(asked.length);
    for (const d of talk.opens) expect(asked).not.toContain(d);
    // Product, colour (when there is one) and picture are all known at the end.
    const known = new Set([...talk.opens, ...asked]);
    expect(nextDetail(talk, known)).toBeNull();
    expect(known.has("picture")).toBe(true);
    expect(known.has("product")).toBe(true);
    if (talk.colour) expect(known.has("colour")).toBe(true);
  });

  it.each(ALL)("%s: no line repeats the whole order or another line", (_name, talk) => {
    const said = lines(talk).map(([en]) => en.replace(/\*\*/g, "").toLowerCase());
    expect(new Set(said).size).toBe(said.length);
    // No single line carries both the product and the picture (the old "a kite with an elephant").
    for (const line of said) expect(line).not.toMatch(/ with an? /);
  });

  it.each(ALL)("%s: every line has Japanese", (_name, talk) => {
    for (const [en, ja] of lines(talk)) {
      expect(en.length).toBeGreaterThan(0);
      expect(ja.length).toBeGreaterThan(0);
    }
  });

  it.each(ALL)("%s: each answer answers its own question", (_name, talk) => {
    for (const step of exchanges(talk)) {
      const answer = step.answer[0].toLowerCase();
      if (step.detail === "colour") expect(answer).toMatch(/red|blue|yellow|orange|green|purple|pink|brown|black/);
      if (step.detail === "picture") expect(answer).toMatch(/please/);
      expect(step.help).toContain(P[step.question].en);
    }
  });

  it("asks only the missing details, in a natural order", () => {
    expect(exchanges(TOY_TALKS.car).map((e) => e.question)).toEqual(["whatDoYouWant", "whatColourDoYouWant", "whatPictureDoYouWant"]);
    expect(exchanges(TOY_TALKS.kite).map((e) => e.question)).toEqual(["whatDoYouWant", "whatPictureDoYouWant"]);
    // The customer named the product: no "What do you want?".
    expect(exchanges(TOY_TALKS.kendama).map((e) => e.question)).toEqual(["whatColourDoYouWant", "whatPictureDoYouWant"]);
    expect(exchanges(TOY_TALKS.plush).map((e) => e.question)).toEqual(["whatAnimalDoYouWant"]);
    expect(exchanges(GFX_TALKS.tshirt).map((e) => e.question)).toEqual(["whatColourDoYouWant", "whatPictureDoYouWant"]);
    expect(exchanges(GFX_TALKS.tote).map((e) => e.question)).toEqual(["whatPictureDoYouWant"]);
  });

  it("the top is clearly a spinning top, with a soccer-ball picture", () => {
    const [product, , picture] = exchanges(TOY_TALKS.top);
    expect(product.answer[0].toLowerCase()).toContain("spinning top");
    expect(picture.answer[0].toLowerCase()).toContain("soccer ball");
  });

  it("plays the conversation through Game.say / Game.ask, mic-free answers included", async () => {
    const said: string[] = [];
    const asked: string[] = [];
    const g = {
      say: vi.fn(async (_who: string, en: string) => { said.push(en); }),
      // A tap answer resolves exactly like speech: the prompt returns the phrase id.
      ask: vi.fn(async (spec: { options: string[] }) => { asked.push(spec.options[0]); return spec.options[0]; })
    };
    await talkOrder(g as never, "ken", TOY_TALKS.car);
    expect(asked).toEqual(["whatDoYouWant", "whatColourDoYouWant", "whatPictureDoYouWant"]);
    expect(said).toEqual(["Hello!", "I want a toy!", "I want a car!", "Red, please!", "An apple, please!"]);
    said.length = asked.length = 0;
    await talkOrder(g as never, "penny", GFX_TALKS.tote);
    expect(asked).toEqual(["yesIDo", "whatPictureDoYouWant"]);
  });
});

describe("order question phrases", () => {
  it("hears the picture and animal questions, also misheard", () => {
    for (const heard of ["What picture do you want?", "what pictures", "what pitcher do you want", "what's picture"]) {
      expect(matchesPhrase(heard, P.whatPictureDoYouWant), heard).toBe(true);
    }
    expect(matchesPhrase("what colour do you want", P.whatPictureDoYouWant)).toBe(false);
    for (const heard of ["What animal do you want?", "what animals", "what enemy do you want"]) {
      expect(matchesPhrase(heard, P.whatAnimalDoYouWant), heard).toBe(true);
    }
  });

  it("keeps the three order questions apart", () => {
    const qs = [P.whatDoYouWant, P.whatColourDoYouWant, P.whatPictureDoYouWant];
    expect(judgeSpeech(["what picture do you want"], [P.whatPictureDoYouWant])).toMatchObject({ kind: "match" });
    expect(judgeSpeech(["what colour do you want"], [P.whatColourDoYouWant])).toMatchObject({ kind: "match" });
    // Offered alone (as in the shops), "What do you want?" never answers the picture question.
    expect(matchesPhrase("what do you want", qs[2])).toBe(false);
  });
});
