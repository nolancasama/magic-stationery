/**
 * Every saved Seasons story id, kept dependency-free so the save module (and the browser tests that
 * import it in Node) never load the story implementations. `ids.test.ts` keeps it in step with STORIES.
 */
export const HOUSE_STORY_IDS = ["house-lot-1", "house-lot-2", "house-lot-3", "house-lot-4"] as const;
export const SEASONS_STORY_IDS = ["spring", "summer", "autumn", "winter", "wind-wish", "winter-ski", ...HOUSE_STORY_IDS] as const;
