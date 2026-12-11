# Plan review: Four Seasons Town aesthetic and environmental redesign (2026-12-11)

User plan (24 sections), reviewed by Claude. Accepted with changes. Debug-only like the rest of Four Seasons.
Builds on the 2026-12-11 construction/persistence pass (houses + signs, Town View, per-season state, snow tracks).

## Budget and evidence (applies to every slice)
- Draw calls in the default Seasons view: baseline 54–64 (2026-12-10). Ceiling after this whole pass: 80. Each slice
  reports its own delta from `scripts/seasons-views.mjs` report.json; a slice may add at most +6 to any viewpoint.
- Static scenery: merge into a few batched meshes per material (vertex colours), instancing for repeats, shared
  small canvas textures (<= 256 px), no new dynamic lights, no shadow maps. Shaders reuse the shared wind/snow
  uniforms (`gen/snowCover.ts`, weather wind).
- Before/after evidence: `scripts/seasons-views.mjs` contact sheets (empty and built presets).

## Player creativity guard (§19) — sharpened
Premade scenery must never pre-empt something the child is meant to draw. So: no generic sakura, no flower-park
beds with flower species, no butterflies, no clothing/food stalls, no generic houses, no crops that look like the
child's future crop drawings (soil beds, rows, irrigation and seedlings only), no decorative mountain. Generic
background trees (non-sakura), grass, wildflower specks in the lawn, bushes, rocks, reeds, benches, lanterns,
streetlights are fine.

## Changes to the plan
- §4 shopping: the clothing store and food vendor do not exist yet (deferred). Dress only the stores that exist
  (vendor stall area, the bus stop, any existing shop fronts) with noren, awnings, planters, benches; no fake
  enterable buildings.
- §4 residential: lots/signs are already built (2026-12-11). Add the yard dressing for built houses (hedge or low
  stone wall, entrance path from the road, mailbox, potted plants, AC unit, laundry pole) as an instanced kit placed
  relative to each house's fitted footprint and door; never on the doorway route.
- §5 river: keep the existing straight playable river and bridges (navigation/collision must not change); make it
  read as a canal with stone-lined banks, reeds, stones, a scrolling flow shader, ripples; curves only outside the
  playable bounds.
- §8/§9 trees: seasonal tree separation of the child's sakura drawing by colour (trunk/branch browns vs blossom
  colours), blossom -> summer leaves -> autumn mixes -> bare winter branches (existing `bareWinterTree` keeps
  working), per-instance colour variation; fallback when colours do not separate: keep the silhouette and recolour
  only the canopy region above the trunk line.
- §13 snow: separate precipitation from ground cover (accumulation rises while snowing, holds in cold winter
  weather, melts gradually in warm weather / other seasons, gameplay-fast); cover only upward faces (normal.y).
- §14 tracks: built 2026-12-11; verify only. Puddle splashes / snow puffs / leaf scatter / breath are optional
  polish, last.
- §16 time of day: four presets (morning, day default, golden hour, night) as lighting + sky + emissive presets,
  set by stories/debug only; no cycle. Night uses emissive windows/streetlights/lanterns, at most 2 real lights.
- §18 ambient life: birds by the river, an insect or two, residents on benches, sheltering in rain (houses
  already), reuse existing behaviours. No butterflies (player creation), no weather clothing (clothing store).
- §24 viewpoints: the harness covers them; the human-facing review uses the contact sheets.

## Slices (router-dispatched, separate worktrees, file ownership)
- A Ground & composition: terrain variation, borders, bushes/rocks, worn paths, roadside shoulders, kerbs,
  drainage channels, outer hills (decor only), contact-shadow decals for everything listed in §7.
- B Districts & river: residential yard kit, shopping dressing, agriculture (raised beds, rows, irrigation,
  shed, Japanese pipe-frame greenhouse), park (curved paths, benches, open lawn), festival square perimeter
  (seasonal decorations hook), river/bridges.
- C Seasonal look: palettes per season (sky, sun colour, ground, foliage), tree transformation, background hills
  seasonal, mountain colours/base band, seasonal ground decor (petals, leaves, clover).
- D Weather & time: sky gradients/clouds layers, rain wetness/puddles with gradual drying, snow persistence model,
  wind coverage (grass, flowers, flags, noren, laundry), time-of-day presets, ambient birds/insects.
- Integration, evidence and Chromebook draw-call check: controller.
