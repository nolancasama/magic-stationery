/** The real burst count always gates launches. Times are monotonic milliseconds. */
export function launchReadiness(now: number, readyAt: number, live: number, maxLive: number): "ready" | "cooldown" | "live" {
  if (live >= maxLive) return "live";
  return now < readyAt ? "cooldown" : "ready";
}
