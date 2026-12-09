/** Run the ordinary locked acceptance spec with its evidence screenshots enabled. */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const run = spawnSync("npm run e2e -- tests/e2e/seasons.spec.ts", {
  cwd: fileURLToPath(new URL("../", import.meta.url)),
  env: { ...process.env, MS_SHOTS: process.env.MS_SHOTS || ".ai/fs-shots", PW_WORKERS: "1" },
  shell: true,
  stdio: "inherit"
});
if (run.error) throw run.error;
process.exitCode = run.status ?? 1;
