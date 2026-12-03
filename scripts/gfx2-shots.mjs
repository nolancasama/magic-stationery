// Capture the live Graphics Shop, classroom, and town from the locked acceptance spec.
// Usage: node scripts/gfx2-shots.mjs
import { spawnSync } from "node:child_process";

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const run = spawnSync(npm, ["run", "e2e", "--", "tests/e2e/graphics.spec.ts"], {
  cwd: new URL("../", import.meta.url),
  stdio: "inherit",
  shell: process.platform === "win32"
});
if (run.error) throw run.error;
process.exitCode = run.status ?? 1;
