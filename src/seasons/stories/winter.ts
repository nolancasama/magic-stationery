import type { Story } from "./types.ts";

/** Retain the old save id. Kai and the mountain now belong to the year-one winter story. */
export const winterSki: Story = {
  id: "winter-ski",
  residents: [],
  available: () => false,
  marker: () => null,
  async run() {}
};
