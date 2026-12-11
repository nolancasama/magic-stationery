/**
 * Every saved Seasons story id, kept dependency-free so the save module (and the browser tests that
 * import it in Node) never load the story implementations. `ids.test.ts` keeps it in step with STORIES.
 */
export const SEASONS_STORY_IDS = ["wind-wish", "hanami", "winter-ski"] as const;
