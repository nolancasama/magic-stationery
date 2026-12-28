/**
 * The winter story (2026-12-28, DESIGN_DECISIONS "Plan review: Four Seasons winter"); stages in `progress.ts`.
 * Registered now so saves keep its progress; the flows arrive with the winter integration.
 */
import type { Story } from "../types.ts";
import { winterAvailable } from "./progress.ts";

export const winter: Story = {
  id: "winter",
  residents: [],
  available: (ctx) => winterAvailable(ctx.season, ctx.save) && false,
  marker: () => null,
  async run() {}
};
