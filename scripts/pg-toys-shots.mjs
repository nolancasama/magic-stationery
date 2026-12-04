import { join } from "node:path";

// Capture from the live order and classroom visit in the locked functional run.
export async function captureToyShot(page, name) {
  await page.screenshot({ path: join(".ai/pg-shots/toys", `${name}.png`) });
}

async function ready(page, predicate, description) {
  await page.waitForFunction(predicate, undefined, { timeout: 12_000 }).catch((error) => {
    throw new Error(`HARNESS_PRECONDITION_FAILED - ${description}`, { cause: error });
  });
}

const cameraReady = () => {
  const { engine } = window.__ms.game;
  return engine.camera.position.distanceTo(engine.goalPos) < 0.03;
};

export async function captureClassroomPoster(page) {
  await captureToyShot(page, "classroom-poster-overview");
  await page.evaluate(() => {
    const { school, engine } = window.__ms.game;
    const { x, y, z } = school.scene.getObjectByName("classroom-poster").position;
    engine.focus({ x: x - 3.2, y: y + 0.55, z: z + 2.2 }, { x, y: y + 0.24, z: z + 1.15 }, true);
  });
  try {
    await ready(page, cameraReady, "the classroom poster close-up camera has settled");
    await captureToyShot(page, "classroom-poster-close");
  } finally {
    await page.evaluate(() => {
      const game = window.__ms.game;
      game.focus(game.school.views.overview, true);
    });
  }
}

export async function captureRooftopPinwheel(page) {
  await ready(page, () => {
    const g = window.__ms.game;
    return g.area === "town" && !g.scripting && g.waitingFor === "place";
  }, "the restored Toy Store is open to view from town");
  await ready(page, () => window.__ms.game.town.pinwheelState.speed > 0.2, "the rooftop pinwheel is turning");
  for (const [angle, offset] of [["street", [0, -2.3, 5.6]], ["angled", [-2.35, 1.25, 2.85]]]) {
    await page.evaluate(([dx, dy, dz]) => {
      const g = window.__ms.game;
      g.setTownMap(true);
      const wheel = g.town.pinwheel;
      const axle = wheel.getWorldPosition(wheel.position.clone());
      g.engine.focus({ x: axle.x + dx, y: axle.y + dy, z: axle.z + dz }, axle, true);
    }, offset);
    try {
      await ready(page, cameraReady, `the ${angle} rooftop pinwheel camera has settled`);
      await captureToyShot(page, `rooftop-pinwheel-${angle}`);
    } finally {
      await page.evaluate(() => window.__ms.game.setTownMap(false));
    }
  }
}
