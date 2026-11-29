// Live action frames for p4-shots: capture immediately after rendering so the
// contact/beep and release frames cannot be missed by an asynchronous screenshot.
import fs from "node:fs";

export async function actionShots(page, base, out) {
  async function start(area, steps) {
    await page.goto(`${base}?e2e=1&scene=${area}&fill=1`);
    await page.waitForFunction((area) => {
      const g = window.__ms?.game;
      return g?.area === area && Object.values(g.room.slots).every((s) => s.items.some(Boolean));
    }, area);
    const save = await page.evaluate(({ area, steps }) => {
      const s = structuredClone(window.__ms.game.save);
      s.started = true;
      s.store.steps = ["pen", "pencils", "shelf", "ken", "crayons", "books", "taro"];
      s[area].steps = steps;
      s.settings = { ...s.settings, mic: false, music: false, sfx: true };
      return s;
    }, { area, steps });
    await page.evaluate((s) => localStorage.setItem("ms.save.v1", JSON.stringify(s)), save);
    await page.goto(`${base}?e2e=1&speed=2`);
    await page.click("[data-test=continue]");
    await page.waitForFunction(() => window.__ms?.state().waiting === "place");
    await page.evaluate(() => {
      const g = window.__ms.game;
      window.actionFrames = {};
      const renderer = g.engine.renderer;
      const render = renderer.render.bind(renderer);
      renderer.render = (...args) => {
        render(...args);
        const save = (name, closeAt) => {
          if (window.actionFrames[name]) return;
          window.actionFrames[name] = renderer.domElement.toDataURL("image/png");
          // Also inspect contact at a useful scale, using this exact animation
          // frame. A temporary camera leaves the gameplay framing untouched.
          const camera = g.engine.camera.clone();
          camera.clearViewOffset();
          camera.position.set(closeAt.x + 1.5, closeAt.y + 1.1, closeAt.z + 2);
          camera.lookAt(closeAt.x, closeAt.y, closeAt.z);
          render(args[0], camera);
          window.actionFrames[`${name}-close`] = renderer.domElement.toDataURL("image/png");
          render(...args);
        };
        const green = g.cast.green.root.userData;
        const key = green.registerKey;
        if (green.registerPhase === "press") save("checkout-mid-key-press", key);
        if (green.registerBeeps > 0 && green.registerPhase === "press") save("checkout-beep", key);
        const ball = g.town.scene.getObjectByName("pitch-ball");
        const ken = g.cast.ken.position;
        const at = { x: ken.x, y: 1, z: ken.z };
        if (ball?.userData.pitchPhase === "held" && !g.dialogue.el.classList.contains("hidden")) save("ken-holding-before-pitch", at);
        if (ball?.userData.pitchPhase === "release") save("ken-release", at);
      };
    });
    if (!await page.evaluate((area) => window.__ms.clickPlace(area), area)) throw new Error(`Cannot enter ${area}`);
  }

  async function drive(names, answers) {
    const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
    const deadline = Date.now() + 180000;
    let picked = 0;
    while (Date.now() < deadline) {
      const status = await page.evaluate(() => ({ state: window.__ms.state(), frames: Object.keys(window.actionFrames) }));
      if (names.every((name) => status.frames.includes(name))) {
        const frames = await page.evaluate(() => window.actionFrames);
        for (const [name, frame] of Object.entries(frames)) fs.writeFileSync(`${out}/${name}.png`, Buffer.from(frame.split(",")[1], "base64"));
        console.log("action frames:", names.join(", "));
        return;
      }
      const s = status.state;
      if (s.waiting === "ask") {
        const answer = answers.shift();
        if (!answer || !await page.evaluate((text) => window.__ms.say(text), answer)) throw new Error(`Action answer refused: ${answer}`);
      } else if (s.waiting.startsWith("slot:")) {
        if (picked < 3 && await page.evaluate(() => window.__ms.clickSlot("apples"))) picked++;
        else await page.waitForFunction((waiting) => window.__ms.game.waitingFor !== waiting, s.waiting);
      } else if (await next.isVisible()) {
        await next.click();
      } else {
        await page.waitForFunction(({ waiting, count }) => {
          const w = window.__ms.game.waitingFor;
          const next = document.querySelector(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
          return w !== waiting || !!next?.getClientRects().length || Object.keys(window.actionFrames).length !== count;
        }, { waiting: s.waiting, count: status.frames.length });
      }
    }
    throw new Error(`Missing live action frames: ${names.join(", ")}`);
  }

  await start("market", ["greet", "oranges", "vegetables", "fridge", "shopping"]);
  await drive(["checkout-mid-key-press", "checkout-beep"], ["What do you want?", "How many?", "Here you are."]);
  await start("gym", ["coach", "soccer", "basketball", "tennis"]);
  await drive(["ken-holding-before-pitch", "ken-release"], ["What sport do you like?"]);
}
