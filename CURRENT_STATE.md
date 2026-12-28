# Current State

## Four Seasons winter: ski resort, snow festival, year finale — 2026-12-28 (winter → main)
User plan, 15 sections (DESIGN_DECISIONS "Plan review: Four Seasons winter" + integration notes). Codex via the router:
slope runs, snow crafts, lodge, resort scenery, the story; Claude: layout, town/lodge integration, fixes, e2e.
Still debug-only (`?debug=1` + seasons toggle), save `ms.seasons.v1` (adds `snowmen`).
- **Handover:** the autumn finale (or Ren later) offers winter (`offerWinter`); Yes plays an autumn→winter lapse
  to 1 December (bare trees, snow on roofs, residents in the child's autumn scarves); Not yet → calendar.
- **District** west of town (`seasons/winter/layout.ts`, x -64…-26): the mountain (moved to x -50), a chairlift
  climbing west to a top station on a modelled shoulder, lodge, rental hut, signs, sled hill, snow field.
  `town.winter` = `WinterScenery` (`winter/world.ts`).
- **Story** `stories/winter/` stages arrival → mountain → snow → resort → ski → sled → lodge → festival → finale →
  complete. Kai (winter visitor) and Yuki (lodge keeper) are new; Emi/Ren/Haru are borrowed. The old January
  skier (`winter-ski`) is a stub; a finished one folds into the new story (`legacyWinterStart`).
- **Runs** (`winter/slope/`): cutaway ski (lift ride, easy/normal/hard, gates, bumps, falls forgiven) and sled race
  (vs Emi and Ren), keys or on-screen Left/Right. **Lodge** (`winter/lodge/`): its own interior scene, open all
  year (tap the lodge or Yuki), five foods ordered with "What do you want? / I want soup." and eaten.
- **Festival:** a drawn snow sculpture, a snowman rolled/stacked/decorated (up to 6 kept, autumn scarf offered),
  eight lanterns tapped; candlelit evening with kamakura and residents' snow figures. **Year finale:** memory album
  tour, winter → spring, Cal's thanks, "What season do you like?", "Four Seasons Complete!".
- Debug: 12 winter checkpoints; hooks `debugEnterLodge`, `debugSlopeRun(kind, level)`, `debugWinterEvening(t)`.
- Verified (MacBook, ANGLE Metal Apple A18 Pro, 1 worker): typecheck; unit 1739; `winter.spec.ts` 7/7 (3.9 min);
  district evidence `.ai/winter/d4` (34–63 draw calls, ~300k tris; high view 125 calls / 345k tris); e2e frames
  `.ai/winter-e2e-shots` judged by Claude. Tier 1 (1 worker, 57 min): 123/127; fixed and passing alone: two
  seasons save round-trips (winter "start" kept on load), the Town View mountain check (now in the winter view);
  townLife "restored owners go out" passes alone (original town, untouched).
- Limits / next: play the ski run and the lodge on a real 4 GB Chromebook; the lodge door is under the porch roof
  (the whole lodge is the tap target); snowman rolling by tap-to-walk only (keys work too); the spring finale's
  thank-you lists creations by name even if one was skipped in a legacy save.

## Four Seasons autumn: Waterfall Valley, painted waterfall, harvest, scarves, first snow — 2026-12-28 (main)
User plan, 9 sections (DESIGN_DECISIONS "Plan review: Four Seasons autumn"). Claude directly (user: no Codex).
Still debug-only (`?debug=1` + seasons toggle), save `ms.seasons.v1`.
- **Handover:** the summer finale ends with Ren's offer (`offerAutumn`, `stories/autumn/scenes.ts`): Yes plays a
  short summer→autumn lapse to 1 October; Not yet → "Tap the calendar to go to autumn."
- **Story** `stories/autumn/` (`index.ts` flows, `life.ts` cast/crops/stall/scarves, `scenes.ts` cinematics,
  `progress.ts` stages arrival → trail → waterfall → harvest → clothes → finale → complete).
- **Waterfall Valley** (`seasons/autumn/valley*.ts`): its own compact 3D scene, built on entry and disposed on exit,
  reached only by the trail on the lake's north shore (`trail.ts`, open in autumn only), returning there. Dry cliff
  → the child paints water on the cliff in landscape mode (`drawWaterfall.ts`); the 3D falls keep the strokes'
  positions and widths (`waterfall.ts`); a restoration cinematic fills pool and creek; it persists (saved geography)
  and the town's creek mouth runs afterwards.
- **Harvest** (`seasons/autumn/harvest.ts`): apples, sweet potatoes, pumpkins on Haru's farm, drawn by the child,
  ordered with "What do you want? / I want apples. / How many? / Three, please. / Here you are. / Thank you.";
  picked by tapping. Chestnuts are valley scenery.
- **Clothes stall** (`seasons/autumn/clothes.ts`): Emi's yatai; scarf = colour + drawn pattern; everyone wears it
  from the finale on. **Finale** in the valley: gust, panorama, first snow, "Winter is coming!", then free play.
- Debug: 10 autumn checkpoints (`autumn-arrival` … `autumn-free`) in the panel.
- Verified (MacBook, ANGLE Metal Apple A18 Pro, 1 worker): typecheck; unit 1702; `autumn.spec.ts` 4/4 (2.7 min).
  Tier 1 (1 worker, 55.6 min): 117/120. autumn "Ren's invitation…" missed a few-pixel Ren from the bus stop
  (talkTo now re-aims; autumn taps get the reachable approach; spec then 8/8 with --repeat-each 2); seasons "teacher
  settings… Town View" mountain framing passes alone; petShop "released pets…" is the known intermittent. Evidence judged by Claude: `.ai/autumn-e2e6` (welcome, painted Y → two falls, restoration, harvest,
  finale snow, scarves), `.ai/autumn-shots2` (valley views dry/wet, ~350–360k tris, 14–29 calls).
- Limits / next: play the valley on a real 4 GB Chromebook (it has the most triangles in Four Seasons; thin the far
  slope trees first if it is slow); the town's dry creek bed reads as a grey ribbon before restoration.

## Drawn backs, outline eggs, always-🔊, faster sports, World Restored in the place card — 2026-12-22 (main)
User plan, 5 sections (DESIGN_DECISIONS "Plan review: drawn-object backs, outline eggs, always-🔊…"). Claude directly.
- **Pen/pencil/crayon/bat backs** show the drawing (`manufacturedVolume.ts`, `revolved`); flat solids keep row colours.
- **Nearly closed outlines** fill: `outlineBridges` (`draw/fill.ts`) joins free stroke ends across small gaps in the
  automatic-fill mask only (2D sprite and 3D volume both solid); U/C/smile/line stay open; rings keep their hole.
- **🔊** beside any say-card whose text holds the whole target sentence (`showsWholeSentence`, `speech/support.ts`).
- **Sports:** baseball 1200 ms, badminton 1700 ms base sweep; growth and ceilings unchanged.
- **World Restored** is a row in the upper-left place card; objective back at top 14 px; pen badge 130 px under it.
- Verified (MacBook, ANGLE Metal Apple A18 Pro): typecheck; unit 1691; Tier 1 (2 workers, 29 min) 113/116, and the
  3 failures (bike "Hana's town ride", petShop "released pets…", seasons "non-debug load… bus visit" precondition)
  pass alone. Evidence: `.ai/hud-world` (`scripts/hud-world-shots.mjs`, 1366/1024/800), `.ai/pen-back` (volume-shots).
- Limits / next: judge the outline-fill thresholds on real children's eggs (a "6"-shaped loop that ends on its own
  line is not joined; two parallel strokes are joined); food/plush/fish backs use the converter's interior colour;
  at ≤1024 px a long objective can reach under the place card (pre-existing); play the faster meter on a Chromebook.

## Timing meter, bonus-shop Pet Shop, white fill, school front, big pandas, World Restored, pet recall — 2026-12-20 (dv3 → main)
User plan, 12 sections (DESIGN_DECISIONS "Plan review: timing meter, bonus-shop Pet Shop…" and the 2026-12-20 entries before it).
Claude: school label + clock, review, fixes. Codex via the router: sports, progress, white fill, crosshair, pets, pandas.
- **Timing meter** (`ui/timingMeter.ts`, `TIMING_CONFIG`): badminton + baseball, one sweep per ball with contact at
  the midpoint, widening perfect zone, forced success after repeated misses, anti-spam, interruptible by leaving.
- **Pet Shop** unlocks with the Toy Store and Graphics Shop after the festival (`petShopOpen = postGameOpen`); the
  festival lines and objective list all three ("…the Toy Store, Graphics Shop and Pet Shop…", `listEn`).
- **White auto-fill** (`draw/autoFillColour.ts`) for naturally white categories drawn in a dark neutral ink (chroma rule).
- **School:** label centred on the entrance (`labelOnDoor`, screen x from the projected entrance; measured dx 0 at
  6 spots × 3 sizes); tower hands read `schoolClockTime(save)` like the classroom (hidden → 8:00 → 8:30).
- **Pandas 2×** (`PANDA_FIT`, model s 3.0); garden props moved to the edges, two lanes, walk bob removed.
- **Alphabet Book** counts in the Book Store n / 4.
- **World Restored** bar (`game/progress.ts`, 60 units incl. town spots, Four Seasons excluded), top centre, hidden in
  activities; toasts sit below the objective so they never collide with it.
- **Pet recall** (`game/petFollow.ts`): "Come here!" follow (town ↔ shop), find star, return at the cage, one
  context cage action + pencil redraw.
- **Crosshair:** drawPanel refits on paper resize / pointer-down. The user's offset was **not reproduced** on desktop.
- Verified (GTX 1080, 1 worker): typecheck; unit 1678; Tier 1 111/114 (leaving + petShop: stale text, fixed and
  rerun green; bike "Hana's town ride": known intermittent, passes alone). Evidence judged by Claude:
  `.ai/dv3-shots2` (bar, toast, Pet Shop locked/open), `.ai/school-front-v3`, `.ai/panda-fix`, `.ai/dv3-gym2`
  (meter), `.ai/pet-trace` (dog following on the street and into the shop), white-fill shots.
- Intermittents that also fail on the previous main b67f1c8 (measured 2026-12-20, ×3 each): petShop "released
  pets… interact in town" (`catStalksBird plays`, 2/3 on main), town "middle choices…" (the Taro click lands on
  Ms. Penny standing in front of him), afterTalk "Penny stays…" (Ken talk). Not caused by dv3; worth fixing.
- Limits / next: reproduce the crosshair offset on a real Chromebook (mouse, touchpad, touch); the milk carton's 3D
  gable renders in ink colour; at 1024 and narrower the school label grazes the bottom of the clock face from the
  gate/door spots; play the meter by touch on a Chromebook and judge forgiveness with real children.

## Hoop clear of the backboard, soccer ball on the schoolyard — 2026-12-19 (dv2 → main)
User plan (DESIGN_DECISIONS "Plan review: hoop clear of the backboard, soccer ball on the schoolyard").
- Hoop: `RINGS.z` = board front + `HOOP_BOARD_BEHIND_ROOT` (0.30); each hoop (drawn 3D, models mode) has a steel
  bracket sized from its measured rim (`addHoopBracket`, `rimBackZ`/`rimTube`); hoop display copies no longer
  step forward 1.2 cm (`placeItem`). Flat fallback picture keeps its old spot.
- Soccer: `groundTopAt(x, z)` (townLayout) — the cutaway's pass, shot and bounce rest on the schoolyard (0.04)
  and goal mat (0.076) instead of y 0.
- Verified (GTX 1080): unit 1,644; `hoop.test.ts`; gym.spec now samples the ball's lowest vertex every cutaway
  frame (fails on the old code: −7.6 cm; passes now). `scripts/contact-shots.mjs` measures both hoops (rim 5 cm
  clear, bracket on the board) and four ball drawings; before/after frames in `.ai/contact/{before,final}`.
  Tier 1 (1 worker, 55.5 min): 109/110; the bike "Hana's town ride" intermittent passed alone. Pushed live
  (main fast-forwarded to dv2; the 2D-to-3D drawings below were already live).
- Noticed, not changed: the baseball home plate sits at y 0.02, under the 0.04 schoolyard.

## 2D-to-3D drawings: school, sport, furniture, plants — 2026-12-19 (branch dv2)
User plan (DESIGN_DECISIONS "Plan review: 2D-to-3D for school, sport, furniture and plant drawings" + three
implementation subsections). Drawing mode only; every object starts from the child's saved art, flat art is the fallback.
- `objects/manufacturedVolume.ts` (via `drawnVolume.ts`): pencil/pen/crayon/bat lathes, beveled eraser, thin ruler,
  notebook with page edge, milk carton with gable top, rounded schoolbag (display, packing, Taro's back). Cap-sliver repair
  (`splitSlivers`) keeps straight-edged caps free of zero-area triangles.
- `objects/structuredVolume.ts`: chair/desk frames (slab seat/top, thin backrest, four legs, rails), racket (open
  frame + tube handle, strings omitted), hoop (horizontal rim seated on the gym ring via `rimY`, open tapered net).
- `objects/plantVolume.ts`: flower beds and sakura grove as one shared instanced volume per drawing/season (caps 900 /
  2,500 triangles); seasonal dissolve, sway, snow and see-through kept; billboards remain the fallback.
- Verified: typecheck, 1,637 unit tests; `scripts/volume-shots.mjs` (hardware GTX 1080) front/side/rear/elevated,
  display and held frames for all 13 objects judged by Claude; spring/winter grove and flower beds judged against a
  baseline (winter bare trunks are unchanged seasonal art, not a regression). Tier 1 (GTX 1080): 107/110 first run; market and Pet Shop failures were timing flakes (pass on rerun, also on the e9791aa baseline); Toy Store spec updated to e9791aa's 3D top/kendama/plush and now passes.
- Next: on a Chromebook, open the store, school and gym with drawn objects and the spring grove and watch frame rate
  (first reconstruction is CPU work on load: ~5–25 ms per drawing on desktop). Racket strings are not modelled.

## Summer expansion: larger lake, swimming, interactive matsuri — 2026-12-16 (main, branch fs11)
User plan (13 sections; DESIGN_DECISIONS "Plan review: summer expansion — larger lake, swimming and an interactive
matsuri"). Claude: geography, lake zone and landscape tool, terrain/vegetation, grounds and station props, lighting,
cameras, Town View, frozen API. Codex via the router (outcomes recorded, all accepted): goldfish game + launch panel
overlays (fs11-game), player swimming + swim/eat poses (fs11-swim), story/food/progression/checkpoints/specs (fs11-story).

**Acceptance checklist** (Not implemented / Implemented, not verified / Functionally verified / Visually verified).
Evidence under `.ai/` (local scratch).

| # | Requirement | Status | Functional | Visual | Saves / limits |
|---|---|---|---|---|---|
| 1 | Town east to x 59; lake zone x 20.5–43 (~2× drawable area); grounds east of the lake | Visually verified | layout unit tests (zones, summer Town View at 3 aspects) | `fs11-sc9/scenery-*`, `townview-summer` | Town View in August uses `TOWN_VIEW_SUMMER` |
| 2 | Larger lake drawing (wide brush, aspect-aware view, old lake seeded for enlarging) | Functionally verified | lake unit tests (old 29-col lake decodes; seed+add keeps >95% and grows >1.3×); seasons.spec August chain paints in landscape mode | `fs11-land/landscape-*` | lake params self-describing: old saves unchanged, new lakes 45 cols |
| 3 | Player swimming (walk in, smooth sinking, drawn ring, shore exit, one hint) | Functionally verified | seasons.spec "swim into and out of the lake with keys and click" | `scenery-player-swimming` | — |
| 4 | Matsuri grounds: lane, 3 stalls, goldfish tank, launch deck, gate, two lantern rows (stall-side poles between counters), benches, paths | Visually verified | festivalPlan unit tests (spots clear of counters, poles clear of fronts, facing) | `fs11-sc9/scenery-night-grounds-high.png` | — |
| 5 | Goldfish scooping with a drawn goldfish (mouse/touch, paper durability, best) | Functionally verified | summer.spec draws the goldfish with the pointer, plays, Done; goldfishSim unit tests | `fs11-e2e/summer-goldfish-*` (overlay judged) | `summer-goldfish` creation; `goldfishBest` in story data |
| 6 | Food ordering, carrying, three bites (English lines) | Functionally verified | summer.spec order → "Thank you." → 3 Eat presses | `fs11-e2e/summer-food-*` | nothing new stored |
| 7 | Player launch station (countdown first time, cooldown, ≤4 live bursts) | Visually verified | summer.spec launches one firework | `fs11-e2e3/summer-launch-burst.png` | `manualLaunches`, `launchIntro` |
| 8 | Open free play; Ren offers the finale (Yes / Not yet) | Functionally verified | summer.spec Not yet then Yes; seasons.spec August chain + mid-matsuri reload | `fs11-fin/finale-*` (real finale, speed 1) | stages unchanged |
| 9 | After the story: Day/Night button; Ren's one-time lake-enlarge offer for small lakes | Functionally verified (Day/Night) / Implemented (enlarge) | summer.spec day→night→day | `summer-free-night` | the enlarge offer has no browser test |
| 10 | 13 new debug checkpoints | Functionally verified | `checkpoint-check.mjs`: 43/48; restore byte-for-byte | `.ai/fs11-cp/` | see limits |

- **Verified** (MacBook, ANGLE Metal Apple A18 Pro): typecheck; unit 1566; summer.spec 5/5; seasons.spec summer
  tests 5/5 (August chain, mid-matsuri reload, swim, bus after summer, spring→summer paths). Busiest frame (finale
  with bursts over the grounds) 127 calls / 317k tris; night grounds 97 calls / 300k.
  Tier 1 (2 workers, 25.5 min): 105/107. The bike "Hana's town ride" failure is the known intermittent; it
  passes alone. "teacher settings ... Town View" fails on the mountain-peak framing check (spring, unchanged
  Town View), and fails identically on main e56e8d8 on this MacBook (2/2), so it predates this pass.
- **Limits:** checkpoint-check counts a stage with no star/objective as FAIL, so `summer-complete`, `summer-free`
  and `spring-complete` "fail" by design; `spring-haru-crossing` and `spring-gathering` fail identically on main
  e56e8d8 (pre-existing, not caused by this pass). Chromebook frame cost unmeasured (the fine ground grid now
  reaches x 61, ~+25k tris). Lake-enlarge offer and touch play of the goldfish game have no browser test.
- **Follow-up (same day, user report "I didn't control the fireworks"):** the starred path skipped every new
  activity. Now Ren sends the child to Taka when the festival opens (star on Taka, objective "Launch your fireworks
  with Taka!"). Ren offers the finale only after one manual launch. After that, stars mark Sora's goldfish tank and
  the first food stall until each is tried. Story data: `goldfishPlayed`, `foodOrdered`; engine: `Story.extraMarkers`.
  summer.spec + seasons.spec 20/21 (the failure is the pre-existing Town View mountain check).
- **Next steps:** autumn stories; fix the two spring checkpoints and teach checkpoint-check that complete stages
  are allowed to be quiet.

## Auto bridge placement, Emi-only sakura quest, spacious picnic — 2026-12-15 sixth pass (main)
User plan (6 sections; DESIGN_DECISIONS "Plan review: automatic bridge placement ... (sixth pass)"). Codex did the
bridge (branch stab-bridge) and the picnic (stab-picnic) via the router (outcomes recorded); Claude did the Emi-only quest.

| # | Requirement | Status | Functional | Visual | Saves |
|---|---|---|---|---|---|
| 1 | Bridge: auto-selected valid crossing, snapping, geometric deck check, river-level feasibility | Visually verified | river/deck unit tests; seasons.spec first visit, bridge-stage save, spring chain 3/3 | `../ms-picnic/.ai/stab/bridge-sheet.png` (opens with Build enabled; a tap snapped and turned 15°; built span) | old v2/v3 bridges keep their exact site (`legacySiteAt`); new ones save `arc: true` (+ `angle`) |
| 2 | Emi alone leads the sakura quest | Functionally verified | life unit tests; seasons.spec second house + spring chain 2/2 | per-line frames `.ai/stab/emi-shots` | Ren no longer restored to the river |
| 3–5 | 3.75 × 3.19 m 6×6 blanket, spaced seats/dishes, ≥1.5 m from the bank, adapted set-up and cameras | Visually verified | picnic/grove unit tests; 400-river sweep, 0 failures | `../ms-petshop/.ai/stab/pic-sheet1.png`, `fin-sheet.png` | layout recomputed on load, nothing stored |

- **Limits:** the e2e bridge helper and `spring-shots` draw the deck with `siteAt(s)` without the chosen angle (fine
  on the default river, where the angle is 0). Chromebook frame cost of the larger cloth is not measured.

## Spring stabilization, debug checkpoints, bus shapes, 3D water front — 2026-12-15 fifth pass (main)
User plan (13 sections; DESIGN_DECISIONS "Plan review: spring stabilization, outstanding fixes and debug checkpoints
(fifth pass)"). Codex built checkpoints and the water front via the router (outcomes recorded); Claude the rest.

**Acceptance checklist** (status: Not implemented / Implemented, not verified / Functionally verified / Visually
verified / Failed verification). Evidence under `.ai/stab/` unless noted.

| # | Requirement | Root cause | Status | Functional | Visual | Saves | Limits / evidence |
|---|---|---|---|---|---|---|---|
| 1 | Debug checkpoints (35, sandbox, restore/keep) | — | Functionally verified | 35/35 load with no page error and land on their stage, activity, star or objective; restore byte-for-byte (`checkpoint-check.mjs`, `.ai/stab/checkpoints/`) | frames saved, not judged one by one | real save backed up; untouched unless "Keep" + confirm | rain/sunshine/celebration/river cinematic start from the nearest earlier boundary (labelled) |
| 2 | Untilted overview cameras | yaw (camera/target x differ), no roll | Visually verified | Town View framing test (3 sizes), Pet Shop unit/spec | before/after `../ms-petshop/.ai/cam-*-sheet.png` | n/a | cinematic obliques unchanged |
| 3 | No "Talk to Haru!" while drawing | `setBusy` hid markers only | Functionally verified | unit + Tier 1 | not separately framed | n/a | |
| 4 | Haru: no teleport / second crossing | test leaves him on farm bank; `haruCrosses` re-placed him | Visually verified (farm-bank path) | `spring-shots preset=crossing` checks pass | `.ai/stab/crossing-sheet.png` (before farm framing) | n/a | community-bank path is the old code |
| 5 | Progression after second house | recovery needed resident off screen | Implemented, functionally verified (objective) | checkpoint "Riverside gathering" shows "Meet Emi and Ren by the river!" | — | n/a | the placed-in-view fallback (5 failures) never triggered in a run |
| 6 | Progression after strawberries | **not reproduced** | Implemented (hardening), not reproduced | handover 1/3/5 on v2 and v3 bridges: Emi star + "Talk to Emi!" in ~1 s | handover frames | old saves resume (pin placement + "Find Emi!") | need the affected save to confirm the original cause |
| 7 | Bus shape toolkit | flags not passed | Visually verified | bus.spec 4/4 incl. shapes-only bus | `test-results` frame judged | saved buses unchanged | drawn wheels refused with a wheels advisory (user decision) |
| 8 | "Let's make a house!" | — | Functionally verified | houses unit, seasons.spec house tests | — | phrase ids not saved | "build" still recognised |
| 9 | 3D rushing water front | flat ribbon at WATER_Y | Visually verified | water/waterFront unit tests | `../ms-picnic/.ai/water-close2.png` (real cinematic, GTX 1080) | n/a | base flares slightly at the walls; Chromebook cost unmeasured |
| 10–11 | Audit / full spring playthrough | — | Functionally verified (scripted) | seasons.spec real-UI spring chain in Tier 1 | — | — | no human playthrough |

- **Verified** (PC, GTX 1080 ANGLE D3D11): typecheck; unit 156 files / 1502; Tier 1 96/101 (31.4 min, 2 workers, CPU 77%); on a 1-worker rerun 4/5 passed (seasons non-debug load, afterTalk far click, Pet Shop town pets, town middle choices); bike "Hana's town ride" failed again, then passed on the pre-pass commit, 2/2 on main in a worktree and 3/3 in the main checkout (intermittent). bus.spec 4/4 incl. the drawn-wheels advisory.
- **Drawn bus wheels (user decision 2026-12-15):** not allowed. The paper says "Wheels are ready! Don't draw wheels.・タイヤは もう あるよ"; ink in a guide wheel below the body is refused with "The wheels are ready! Erase the wheels you drew." (`drewBusWheels`).
- **Next steps:** if a player still hits §6, export that save (debug panel) to reproduce;
  then autumn stories.

## Re-entry freeze fix; spring picnic, river gather, arched bridge, grove, shape tools — 2026-12-15 fourth pass (main)
Three user plans (DESIGN_DECISIONS "Plan review" fourth pass, "shared shape toolkit", "Four Seasons Town re-entry
freeze"). Codex built gather, door leaf and shape tools via the router before its usage limit; Claude finished the
rest directly.
- **Re-entry freeze (visible to Four Seasons players):** root cause confirmed in the browser: Town View survived
  leaving town, so the next bus arrival kept `viewingTown` true and `canWalk` false (every other lock clear).
  `setTownView` in `seasons.ts`; reset in `disposeTown()` and at each arrival; bus-exit walk bounded
  (`EXIT_WALK_LIMIT`). Regression `seasons.spec` "bus round trips after spring" (3 tests: failed before, 3/3 after).
- **Picnic:** set-up cinematic (`picnicSetup.ts`, checkpoint `picnicLaid`, ~14 s), child seated through the game,
  "Picnic Complete!" beat, everyone seated into the rain. Evidence `../ms-picnic/.ai/shots-picnic/` (judged).
- **Also merged:** bridge arch (`deckArchRise`), grove occupancy, door-leaf detours, gather retries, shared shape tools
  (houses + bridge).
- **Verified** (PC, GTX 1080 ANGLE D3D11): typecheck; unit 153 files / 1484; Tier 1 97/100 (30.3 min, 2 workers, CPU 76%); afterTalk Penny and Pet Shop town life passed alone (known load intermittents); the river/bridge test had never passed since the shape merge (it waited for `data-gesture-count`, the code writes `data-gestures`, and its rectangle locator also matched the hidden house palette): fixed in the test, passes alone.
- **Not verified:** Chromebook frame cost of the picnic set-up; laughter/fanfare by ear; the exit-walk recovery path
  has never been triggered in a run (the walk always arrived); month change before leaving used the debug hook
  (calendar travel itself is covered by the teacher-settings test).
- **Next steps:** autumn stories.

## Pet Shop storefront wall and z-fighting; spring paths, river cinematic, bridge default — 2026-12-15 third pass (main)
User plan (7 sections; DESIGN_DECISIONS "Plan review: Pet Shop geometry and storefront wall, spring paths, river
cinematic and bridge (third pass)"). Claude built §4–5 and corrected §1–2; Codex built §1–2, §3, §6 via the router
(worktrees `../ms-petshop` ps3, `../ms-fs10-river` paths, `../ms-fs10-bridge` bridge4; outcomes recorded).
- **Pet Shop (visible to everyone):** storefront on the right wall (window, centred door at z 0.6, window) from the
  shared display definition; room 1.2 m deeper; counter along the west wall, Mrs. Neko facing east; no coplanar cage
  faces (`petShopGeometry.test.ts`). Evidence: `../ms-petshop/.ai/petshop-interior3/` (all room views, gates
  closed/open, storefront straight on), `../ms-petshop/.ai/neko3/` (panic levels: 5.4 m / 8.9 m moved at 2 / 4).
  Script `scripts/petshop-interior-shots.mjs <dir>`.
- **Four Seasons (debug-only):** paths are derived (`spring/pathNetwork.ts` `planPaths`; state `spring.paths`,
  `spring.pathFade`): none at arrival except the farm lanes. River fill has `riverFillPhase`; shot 1 holds through the
  carve until the front reaches `rushLens`. Arrival faces north. `MAX_WATER` follows `WIDTH_V2.max`;
  `initialCrossing`/`fallbackCrossing` in deck.ts; Build starts disabled. Evidence: `.ai/cine-shots/` (both river
  shots from the real "Make the river!" press, `sheet-cine.png`), `.ai/seasons-shots/seasons-paths-*.png` (fresh,
  river+bridge, two houses from above; `MS_SHOTS` on seasons.spec).
- **Verified** (PC, GTX 1080 ANGLE D3D11): typecheck; unit 150 files / 1462 (merged main); petShop.spec 5/5;
  seasons.spec 12/12 (11.8 min, 1 worker) incl. the new cinematic regression, which failed on the old rule (0 carve
  frames in the rush shot) before passing; frames judged. Pushed live before Tier 1 finished (user request). Tier 1 93/97 (27.3 min, 2 workers, CPU 77%): bike "Ken strolls again", market Penny fallback and Pet Shop release step 0.53 > 0.5 m passed on a 1-worker rerun; Pet Shop catStalksBird failed once more solo, then passed 3/3 (the known town-life intermittent).
- **Not verified:** Chromebook cost of path fades (≤8 bounded repaints per change); the 10 mm "nearby layer" audit was
  dropped as below depth resolution (3 mm kept); house build order is not saved, so a reload plans house branches in
  lot order.
- **Next steps:** autumn stories.

## Pet Shop interior, Mrs. Neko's panic and one cat — 2026-12-15 (main)
User plan (12 sections; DESIGN_DECISIONS "Plan review: Pet Shop interior, Mrs. Neko's behaviour and one cat" + its
implementation subsection). Codex built slices A–C through the router; Claude reviewed and accepted. Visible to everyone.
- **Access:** the shop opens from a fresh game (`petShopOpen` true); drawing/releasing pets waits for the festival
  (`petActivitiesOpen`). The building is grey until then. The missing-cat quest, `town/cat.ts`, Neko's street
  station and star are gone; a legacy cat drawing becomes the Pet Shop cat (`sanitizePostgame`).
- **Building:** shared storefront displays (`src/world/petShopDisplays.ts`) outside and in; cat cage beside the snake;
  counter by the door (`petShopLayout`).
- **Mrs. Neko:** always inside behind the counter. Panic = released pets (0–4), `src/game/nekoPanic.ts` (pure),
  `petShopNeko.ts` (presentation), `nekoWalk.ts` (safe targets); debug `__ms.state().petShop.neko {level, action}`.
- **Evidence (local):** `../ms-petshop-c/.ai/ps2-b-shots/` (building before/after), `../ms-petshop/.ai/neko-shots2/`
  (levels 0/1/2/4 every 5 s + pre-festival greeting, `report.json` with distance moved). Scripts:
  `scripts/petshop-building-shots.mjs before|after`, `scripts/petshop-neko-shots.mjs <dir>` (fails if level 2 or 4
  moves < 1.5 m).
- **Verified** (PC, GTX 1080 ANGLE D3D11): typecheck; unit 146 files / 1435 (merged main); Tier 1 92/97 at 2 workers
  (CPU 75%). Of the 5 failures, two were tests still expecting the removed cat spot and an outdoor Neko (fixed). One
  was the roof-point regression (reverted). Two were load (afterTalk, bike Ken). All 5 passed solo afterwards.
- **Not verified:** Chromebook frame cost of Neko's walks (one sprite, no per-frame allocation, interior only); level 3
  frames (covered by the state machine's unit tests); the barks by ear.
- **Next steps:** autumn stories.

## Spring cinematic, arrival and environment second pass — 2026-12-15 (main)
User plan (6 sections; DESIGN_DECISIONS "Plan review: spring cinematic, arrival and environmental refinements (second
pass)"). Claude built it directly. Four Seasons is still debug-only.
- **River fill:** `riverShots()` has `rushAt` (low camera ~9 m upstream of the two) and `upstream`; shot 1 holds until
  the front reaches the camera, the cut finds the same front ~1.2 s short of Haru and the child (facing upstream,
  Haru pointing), they turn and cheer as it passes. `riverFillKeys` (water.ts) times the fill from distances (7.3 s
  for the default river, was 8.6 s).
- **Corridor:** `RUN_OUT` in river.ts extends only the guide/clip past the view's top and right edges; the fit's
  stations (saved rivers) are unchanged and run-out paint is ignored by the fit.
- **Arrival:** `SpringBusDirector.cleared` (seasons.ts); residents wait on the pavement, cross once the bus has
  passed, the riverside cut comes after the bus has gone and they walk the last 5.2 m (`RIVER_APPROACH`).
- **Grove:** benches removed (mesh, nav, spots, finale bench activity, bench strolls → water's edge / under trees).
- **Dialogue:** "Let's have a picnic!" only by the sakura (Ren).
- **Evidence (local `.ai/shots-1215b/`):** `landscape/` (corridor, rush and admire frames every 0.25 s at speed 1,
  `report-river-fill.json`), `crossing/` (arrival every 0.35 s, `report-crossing.json`), `old-crossing/` (the same
  harness on the old code: noBusClip false, 165 frames, 0.73 m), contact sheets `sheet-*.png`. Script:
  `spring-shots.mjs` takes `speed=` (default 3); `preset=crossing` checks noBusClip / busGoneAtRiver / playerKept.
- **Verified** (PC, GTX 1080 ANGLE D3D11): typecheck; unit 144 files / 1411; frames judged (0 page errors);
  crossing checks all true on the new code.
- **Not verified:** Chromebook frame cost (unchanged systems; the grove now has one draw call fewer); the rush sound
  by ear.

## Pet Shop visibility and spring refinements — 2026-12-15 (main)
User plan (17 sections; DESIGN_DECISIONS "Plan review: Pet Shop visibility and spring refinements"). Claude built it
directly (user: no router). Four Seasons is still debug-only; the Pet Shop change is visible to everyone.
- **Pet Shop (superseded by the Pet Shop interior section at the top):** the building stands from the start in place of the bakery and Mrs. Neko's house, grey until the cat
  quest (played on its roof) restores it; then Neko walks in and it opens at once. `petShopOpen` = access only;
  `townNav` is one map for all saves; a locked click shows `lockedWhy`. `src/world/areas/town.ts`, `townLayout.ts`,
  `src/game/game.ts` (`openPetShop`), `src/game/town/cat.ts`.
- **River creation:** source on the valley floor (`RIVER_SOURCE_Z`), rushing front (`riverFrontCurve`, turbulent shader,
  spray), the cut to the watchers while the water is still coming, cheer on arrival, `audio.waterRush` (bounded).
- **Bridge railings:** `spring/rails.ts` (rail lines from the ink; collision = `support.railBlocks`), drawn in `deck.ts`.
- **Story/town:** bus arrival without moving the child + 2.6 s set-off walk; riverside cut avoids sakura crowns
  (`riversideView(seats, groveTrees)`); top-hinged windows, car/bicycle, "Completed!" banner; door swing sector blocks
  only the child (second-house obstruction); "Change my house" only at home; season quiz; spring chat; quick
  "Thank you."; hand-to-mouth food; one larger blanket; seated rain, no umbrellas; smooth sun pulse; grove benches (removed again in the second pass above).
- **Evidence (local `.ai/shots-1215/`: landscape2, crossing, finale, complete; `.ai/pg-shots/petshop/` incl.
  `00-row-mid-game`):** river rush/admire/settled/source, railings (built + crossing), arrival cut, rain picnic, benches,
  vehicles, Pet Shop mid-game/closed/open/roof cat — all judged, 0 page errors.
- **Verified** (PC, GTX 1080 ANGLE D3D11): typecheck; unit 144 files / 1407; Tier 1 95/98 (27.0 min, 2 workers, CPU
  69%); the three (gym Ken 0.2517 > 0.25, petShop town-life interaction, seasons regular-bus "exchange") are the known
  load intermittents and passed 3/3 on a 1-worker rerun. Second-house door fix: unit test shown failing on the old rule.
- **Not verified:** Chromebook frame cost of the river shader/spray and rails; the water sound by ear; the window
  swing, banner and food handover were not judged in frames (functional e2e only); the sun pulse in motion.
- **Next steps:** autumn stories.

## Post-game Pet Shop — 2026-12-14 (branch `petshop`)
User plan "Post-Game Pet Shop" (DESIGN_DECISIONS "Plan review: post-game Pet Shop" + slice bullets). Claude froze the save
model and unlock rule, reviewed, corrected and did acceptance; Codex built slices A (shop/town), B (interior), C (town
pets, one correction round) and the spec through the router (worktree `../ms-petshop-c` for C; all outcomes recorded).
- **Unlock (superseded 2026-12-15 by the Pet Shop interior section at the top; no cat quest, roof cat or outdoor Neko now):** the Pet Shop building stands from the start, grey until the cat
  quest restores it; access after the festival AND once Mrs. Neko's cat is found (`petShopOpen`), at once (Neko walks in).
  Her roof cat sits on the east half of the shop roof. Not part of town restoration; the label (shown once open) and
  room HUD count pets drawn (0 / 4).
- **Inside:** dog pen, cat condo, bird cage, snake terrarium with hinged doors. Neko: "What animal do you like?" →
  "I like dogs." → "Can you draw a dog?" → "Yes, I can." → strict drawing (cancellable); tapping an empty enclosure skips
  the question. The drawing lives in its enclosure, saved at once. Near it, "Open cage / ケージをあける" (Space, click,
  tap): the door opens, the pet walks out, crosses the floor and leaves by the room door (`released` saved there, or on
  leaving mid-walk). "Draw again?" replaces art; one pet per kind. `src/game/petShopActivity.ts`, `petShopWalk.ts`.
- **Town:** released pets step out of the street door (`pendingExits`) and live near the shop end of town as upright
  cards of the child's art (`src/game/town/pets.ts`, `petLife.ts`, `src/world/town/petCard.ts`): the snake slithers in
  the gardens, the bird flies between poles/trees/ridges, the dog wanders and follows the player, the cat uses the west
  half of the shop roof and two nearby roofs. An encounter director (every 40–80 s) stages dog-chases-cat (cat to a
  roof, "Woof!"), cat-stalks-bird, snake-startles-resident and resident-pets-dog with normal motion; clicking a pet
  shows its sound. Four Seasons town has no pets.
- **Evidence (local `.ai/pg-shots/`):** `petshop/` (row closed/open, roof cat, door, interior) and `petshop-life/`
  (enclosures empty/alive, prompt, walk-out, step-out, town life, interactions, bark, click). Scripts
  `scripts/petshop-shots.mjs`, `scripts/petshop-life-shots.mjs`.
- **Verified** (PC, GTX 1080 ANGLE D3D11): typecheck; unit 1388; `petShop.spec` 5/5 (its town-life test shown
  failing with one interaction unlogged); frames judged with 0 page errors; Tier 1 94/98 (27.8 min, 2 workers). The four:
  afterTalk waiting bubble, bike "Ken strolls again" and petShop town-life passed on a 1-worker rerun; the missing-cat
  test expected Neko's street talk after the cat, which the Pet Shop now replaces, so it checks the shop instead (3/3).
- **Not verified:** Chromebook frame cost with four pet cards; real (finger) drawings of dog/bird/snake by children —
  recognition is strict and only the hand-made hints are tested.

## Arrival, river creation, bridge refinements and plot relocation — 2026-12-14 (branch `fs10`)
Two user plans (DESIGN_DECISIONS "Plan review: arrival, river creation and bridge refinements (fs10)" and
"Plan review: residential plot relocation"). Four Seasons is still debug-only. Claude did the bridge progression fix,
the river cinematic, dialogue cleanup, sign and lot placement, merges and acceptance; Codex built three slices
through the router (worktrees `../ms-fs10-{river,bridge,cal}`, all reviewed, accepted and merged; outcomes recorded).
- **"Let's try crossing the bridge again" (fixed, cause in DESIGN_DECISIONS):** after the child's verified crossing,
  Haru walked the route backwards and then crossed again to his field, with a 0.15 m check per waypoint that returned
  early; the stage stuck at `bridge` and a tap entered the old retry branch. Now `haruCrossing` (stories/spring/index.ts)
  is one idempotent scene: a cut, one forward crossing with bounded `stepWithin` steps, the field, a fade if a walk
  fails, then the resident arrival under the same lock. The retry line is gone. A save at `bridge` with a verified
  (or v1/v2) bridge resumes it by itself when the town is free (`updateBridgeStage`); e2e regression added.
- **River cinematic:** `world.riverShots()` from the real `RiverShape`: low upstream shot as the frothy front comes
  down the new trench (fill 3.4 s), then a cut behind Haru and the child on the community bank ("A river!",
  "Thank you!", "Oh no!", "My farm is over there.", the bridge request). The bridge drawing follows in the same
  activity (no second tap); `bridgeAsked` keeps old saves hearing the request once.
- **Landscape drawing:** one corridor polygon (`riverCorridor()` in river.ts, variable width) is the guide, the
  canvas clip, the stored runs, the fit's dabs and the saved art. The instruction strip fades after 4 s or at the
  first stroke; 🔊 sits in the tool bar; tips and the mode tag stay off the land. Dialogue is hidden before drawing.
- **Bridge:** ~1.9 m walking guide (frame still 3.4 m for save compatibility), walking on all route-connected ink,
  vertical ink-coloured walls from the ink outline, curbs only on drawn edge runs, one arch for all of them.
- **Cal removed:** the calendar pill (top left) is the month-travel button; no arrival lesson. Bus stop sign 1 m right.
- **Plots:** `LOTS_V2` moved 4–4.6 m west (saved houses follow their lot index); the grove has open meadow around it.
- **Evidence (local `.ai/`):** `fs10-before/`, `fs10-after/` (town, grove, postcard, bus stop; 1- and 3-floor houses),
  `fs10-land/` (corridor, clipped paint, rush and admire shots, bridge guide and walls), `fs10-fall/`, `fs10-spec/`.
- **Verified** (PC, GTX 1080 ANGLE D3D11): typecheck; unit 1333; frames judged as above with 0 page errors;
  Tier 1 91/93 (28.0 min, 2 workers, CPU 88%). The two were seasons.spec timing races under load (the regular bus
  already "gone" when polled; `__ms` read during a reload); both passed on a 1-worker rerun (2/2, 5.9 min).
- **Not verified:** Chromebook frame cost of the walls and the rush shot; painting and bridge drawing by finger.

## Spring arrival cinematic, second-house freeze, bus redesign/overhang, continuous picnic — 2026-12-13 (branch `fs9-arrival`)
Three user plans in one pass (DESIGN_DECISIONS "Plan review: spring arrival cinematic and post-housing progression fix",
"Bus redesign lifecycle and rear overhang", "Continuous spring picnic with the player"). Claude diagnosed the freeze and
built the arrival/gather directly (camera composition); Codex built the bus slice, the arrival tests and the picnic slice
through the router (worktrees `../ms-bus3`, `../ms-picnic`); Claude reviewed, merged and did acceptance. Four Seasons is still debug-only.
- **Second-house freeze (fixed):** the child standing on the plot when the house rose was shut in or held its door; the move-in
  waited for them, unbounded, under the input lock. Now `standClearOf` (`buildSite.ts`) walks the child off first; move-in
  (`MOVE_IN_LIMIT`) and house exits are bounded; the gather is one cut to the riverside (`gatherAtRiver`), and
  `keepPlayerInReach` fixes an unreachable child during that cut. e2e regression: "building the second house with the player on its plot…".
- **Arrival:** wide bus drive-in → cut to the doorway (child steps aside, Emi and Ren step off, hold) → cut to the riverside
  from the north with the bus leaving behind them → lines → cut to the plots (signs up). Helpers in `stories/spring/direct.ts`
  (bounded `walkWithin`/`goWithin`, `directedArrival` places people only at cuts). About 29 s at speed 1.
- **Bus:** redesigning while the travel bus is parked no longer locks input (it waited for a `gone` phase that never came);
  one bus is swapped in place, cancel/failure keep the old one. The rear axle is set inward, giving body behind the rear wheel; art unchanged.
- **Picnic:** the drawn food flows straight into the picnic and eating game (one run guard, old `picnic`/`minigame` saves resume);
  the player has a fourth blanket seat and joins the reactions, rain umbrellas and finale. A failed walk to the seat is placed at the cut.
- **Evidence (local `.ai/`):** `arr2/` (arrival film), `gather1/` (freeze scenario film), `views1/` (camera candidates),
  `../ms-bus3/.ai/bus-preview-compare.png` (before/after overhang), `../ms-picnic/.ai/picnic-finale/` (player at the picnic/finale).
- **Verified** (PC, GTX 1080 ANGLE D3D11): typecheck; unit 1309 (arrival+bus merge); seasons + bus + postgameTown specs 17/17
  (12.6 min, 1 worker); bus/postgameTown 6/6 on the bus branch; frames judged for all three. Final tree (all three merged): unit 1320; Tier 1 89/92 (25.4 min, 2 workers); the 3 failures were 2× ENOSPC (C: was 98% full) and the known town.spec Taro intermittent, and all 3 passed on a 1-worker rerun.
- **Not verified:** Chromebook frame cost of the new shots; the riverside/plots framing with a v3 (landscape-drawn) river and bridge
  (frames used the v1 fixtures); a live redesign of a parked travel bus in the browser (covered by unit reproduction and bus specs).
- **Next steps:** autumn stories; check the arrival framing with real landscape-drawn rivers.

## Status
Levels 1-5 built directly by Claude; the 2026-11-24 fix pass went through the worker router (Codex implemented,
Claude reviewed and did acceptance). Plan reviews and specs: `SPEC.md` §1 (Level 1), §6 (Level 2), §7 (Level 3),
§8 (Level 4), §9 (Level 5). All five places are built. See `DESIGN_DECISIONS.md` for the 2026-12-09 plan reviews.

**Live (`main`, 2026-12-15 Pet Shop visible from the start + spring refinements (river rush, bridge railings; spring debug-only), 2026-12-14 post-game Pet Shop and fs10, 2026-12-13 spring arrival cinematic + second-house freeze fix + bus redesign/overhang + continuous picnic (debug-only except the bus), 2026-12-13 Four Seasons summer: lake, matsuri, fireworks (debug-only), 2026-12-13 resident arrival fix + eating game + seasonal time-lapse (fs8, debug-only), 2026-12-13 Four Seasons Town refinements (bridge v3, finale, debug-only), 2026-12-13 spring refinements, landscape creation and the move to summer (debug-only), 2026-12-12 Four Seasons spring redesign (debug-only), 2026-12-11 My Alphabet Book + debug-only Four Seasons houses/seasons, 2026-12-10 Four Seasons redesign + solid town bus, on top of the 2026-12-09 release):** https://nolancasama.github.io/magic-stationery/.
Public repo, GitHub Pages via Actions. Working clones: ~/Projects/ESL-Games/magic-stationery (PC),
~/Projects/magic-stationery (MacBook).

## Four Seasons summer: lake, matsuri, fireworks 2026-12-13 (DESIGN_DECISIONS "Plan review: Four Seasons summer — lake, matsuri, fireworks" + its implementation/acceptance subsections)
Still debug-only; `ms.save.v1` read-only. Branch `fs7`: Claude built the world (frozen `summer/api.ts`), Codex built the story chain and the yukata designer through the router; Claude reviewed, integrated and did acceptance.
- **Story** (`stories/summer/`, stages arrival → lake → swim → festival → yukata → food → stalls → fireworks → evening → matsuri → finale → complete): Ren asks for a lake; the child paints it in landscape mode (`summer/landscapeLake.ts`, fitted by `lake.ts`, saved as `geography.lake` RLE); swimming with a drawn ring; Haru's festival; yukata designer (`yukataDesigner.ts`, worn via `yukataWear.ts`); "What food do you like?" sets stall 1 (recognised drawing), stall 2 is any drawn food, stall 3 reuses spring food; 1–3 free firework drawings; evening blend (`gen/timeOfDay.ts presetFor`), matsuri free play with stall shopping; finale (crowd placed behind a fade, close faces → crowd and sky → pull-back panorama, ~14 launches) then "Autumn stories are coming soon!". Daytime residents wear Graphic Shop shirts from the original save.
- **World** (`summer/world.ts`): carved lake with shallows, ripples, reeds and stones, firework reflections (`water.ts`); stalls with signs and food (`festival.ts`), lanterns with halos, ground light pools and warm frames at night; drawn fireworks (`fireworks.ts`, one Points draw per burst, spray, synthesised sound); bridge deck arch (`spring/deck.ts`); walkable bounds extended to x 36 and the east hill flattened.
- **Evidence:** `scripts/summer-shots.mjs <dir> preset=scenery|landscape|finale` (finale plays the real story from the matsuri stage at speed 1). Frames judged in `.ai/fs7-shots/`, `.ai/fs7-finale/` (local).
- **Draw calls (A18 Pro):** lake views 24–47, night festival follow 72, matsuri with every resident 111, finale panorama ~108, sky shots ~30.
- **Verified** (MacBook, Apple A18 Pro ANGLE Metal): typecheck; unit tests 1197; yukata.spec 1/1; seasons.spec summer chain + mid-matsuri reload 2/2 (real lake painting and real designer); Tier 1 (2 workers, 20.9 min) 87/91. The 4 failures:
  - afterTalk "far away" and bike "Hana's town ride": known load intermittents.
  - seasons "teacher settings": passed alone.
  - seasons spring chain: farmer's request tap missed about 1 run in 2, because the farmer walks between the star read and the tap. The spec helper now confirms the talk started and taps again.
  - After that fix: seasons.spec 10/10 (9.6 min, 1 worker).
  - After merging origin/main's fs7/fs8 spring pass (bridge v3, new finale, live food guesses; the guesses were ported into the shared `stories/foodDrawing.ts`, and the arch was added to v3 decks and the fall start height): typecheck; unit 1282; seasons.spec + yukata.spec 11/11 (10.3 min); `spring-shots preset=bridgefall` 0 errors, with frames judged (gap, fall, float, repair top view matches the ink).
- **Not verified:** Chromebook frame cost (matsuri 111 calls; the lake shader; firework bursts); painting a lake with a finger; real children's firework drawings (only fixtures); the lake fill animation was only seen in posed frames.

## Resident arrival fix, eating game, sky and seasonal time-lapse 2026-12-13 (DESIGN_DECISIONS "Plan review: resident arrival fix, eating game, sky and the seasonal time-lapse (fs8)") — live on main
Claude built this directly (the user said no router). Branch `fs8`.
- **Arrival:** Emi and Ren arrive once. `residentArrival` in `stories/spring/index.ts` is idempotent and locked
  for its whole run, with the checkpoints `arrivalBus`, `arrivalAdmired` and `residentsArrived`. Tests: `arrival.test.ts`.
- **Eating game:** `minigame/round.ts` `EatingRound`.
  - The pace runs from 1× to 3×: food speeds it up, toys slow it down and reset the combo. The spawn interval goes from 1.2 s down to 0.36 s.
  - Spawns use lanes and keep fair gaps.
  - Each toy gets its own reaction (`pictures.ts` `mistakeMood`), and there are combo and speed effects.
- **Sky:** the player's sun pulses. Clouds drift with shader wrap. `weather.setDayClock` runs the sun on an arc, with the moon and fast clouds.
- **Baskets:** `spring/basket.ts` `wickerBasket` makes a closed, bevelled lathe. The farm and carried baskets have real floors.
- **Time-lapse** (`stories/spring/finale.ts`):
  - 20 s covering three days and nights (`LAPSE_CLOCK`, `BlendedTimeOfDay`).
  - Residents move in stop-motion and are indoors at night.
  - The sakura turn green, then the card reads "August · Summer / 8月 · 夏". Tests: `lapse.test.ts`.
- **Evidence:** `spring-shots.mjs` presets `crossing` (`dups=tap`), `baskets` and `finale` (lapse beats). Frames are in `.ai/fs8-shots/` (local).
- **Verified** (PC, GTX 1080 ANGLE D3D11):
  - typecheck; unit tests 125 files / 1253;
  - seasons spec 8/8 (9.1 min, 1 worker);
  - crossing: all four checks pass in both duplicate modes, and after a reload;
  - eating game: pace 1 → 2.52 with slowdowns, up to 7 items at once, replay resets;
  - frames judged for the baskets (farm and carried, from above, the side and below) and the finale/lapse (sunset, moon, sunrise, greening, August card), with 0 page errors.
- **Not done / not verified:**
  - Chromebook frame cost of the lapse;
  - there is no summer ambient sound system;
  - strawberry crops switch at the season change rather than fading;
  - Haru (spring-only) is not in the August town.

## Four Seasons Town visual, physical and gameplay refinements 2026-12-13 (DESIGN_DECISIONS "Plan review: Four Seasons Town visual, physical and gameplay refinements") — live on main
Four Seasons is still debug-only, and there is no summer storyline. This is the user's 40-section plan, accepted with changes. Codex built the food, physical, town, bridge, finale and fixup slices through the router. Claude did the grove avenue, the panorama framing, the bridgefall evidence, the riverbank recovery fix, the merges and acceptance.
- **Town:**
  - the bus stop has its own blue-disc sign;
  - the bus drives in from the right, and the player steps out through its door;
  - the right-hand verge is planted;
  - lots 0 and 3 are moved, so the houses no longer block the hanami lawn;
  - the river's source is hidden in a valley notch;
  - the sakura grove has three main trees around an open picnic lawn, with an avenue north along both banks. Trees keep a minimum spacing and clear only the real bridge crossing (`grovePlan(shape, crossings)`).
- **Bridge v3** (`spring/support.ts`, `deck.ts`, `world.ts`):
  - What you draw is what you get: the deck is the ink only, and support comes from the strokes (cells of 1/16 m).
  - The player test-crosses a new bridge. Through a gap they fall, float downstream ("Oh no!" / "There are gaps!" / "We need more planks!"), recover, and repair the bridge with the old strokes kept and a red fall ring.
  - A verified bridge sends Haru over its route.
  - Save: `{v:3, s, verified}`. v1 and v2 bridges count as verified.
- **Physical fixes:**
  - doors swing clear of characters (`doorClearance.ts`);
  - Haru's basket has a solid base;
  - the blanket and house floor no longer z-fight;
  - characters sit at the right height on the ground (`sitAt(..., "ground")`).
- **Dialogue:**
  - every question is now said aloud before its prompt, including the new "Do you like cherry blossoms?" → "Me too!";
  - Emi gives live food guesses as the child draws (`foodGuess`).
- **Finale:**
  - the sun is the final creation, and after it Ren only says "Thank you!";
  - 3 s close picnic, then an 8 s continuous pull back to a sky-and-sun panorama (`FINALE_PANORAMA`, sun at `FINALE_SUN`), a pulsing sun with a halo, the rain clearing over 6 s, and a 6 s hold before the summer offer.
- **Acceptance fixes:**
  - the verified route's joins must be clear lines, so the house-lot-1 marker appears after a v3 bridge;
  - a resident who is snapped off screen while stuck now still walks on to their riverbank spot.
- **Evidence:** `scripts/spring-shots.mjs <dir> preset=bridgefall` films the gap, the fall, the float, the recovery and the repair canvas. Frames are in `.ai/fs7-*` (local).
- **Verified** (PC, GTX 1080 ANGLE D3D11):
  - typecheck; unit tests 122 files / 1236;
  - frames judged for town, arrival, landscape, bridgefall and finale, all with 0 page errors;
  - seasons spec 8/8 (9.0 min, 1 worker) after two test fixes: the stale "I love spring!" check now looks for the cherry-blossom question, and the star click waits for the camera to settle (a click mid-ease walked the player into the beds);
  - Tier 1: 83/88 with 2 workers (24.2 min); four failures were a full disk (ENOSPC) and one was the bike "Ken strolls again" intermittent. The five specs then passed on a rerun (23/24, then seasons 8/8).
- **Not verified:** Chromebook frame cost of the finale pull and the panorama; drawing a bridge with a finger.

## Spring refinements, landscape creation and the move to summer 2026-12-13 (DESIGN_DECISIONS "Plan review: spring refinements, landscape creation and the move to summer") — live on main
Four Seasons is still debug-only, and `ms.save.v1` is only read. This is the user's 40-section plan, accepted with changes. Codex built the UI, house and story slices through the router. Claude built landscape mode, the visuals and the merges, and is doing acceptance. Commits on `fs6`: 4e4bf2e (UI), a1c04de (landscape), f1ed354 (story), b48fee5 (visuals) plus merges.
- **Shared UI** (shows outside Four Seasons too):
  - toys are handed over with "Here you are!" / 「はい、どうぞ！」 (`handOverToy`);
  - the audio replay guard (`speech/audioGuard.ts`) shows "Please listen!" when the button is spammed;
  - drawing bubbles fade (`ui/drawBubble.ts`).
- **Landscape mode** (`spring/landscape.ts`): river and bridge are drawn on the real land.
  - **River v2** (`river.ts` `fitRiverV2`): 96 stations, with painted widths 1.6–3.8 m.
  - **Bridge v2** (`deck.ts` `BridgeDeck`): the child taps a crossing, which is checked by `checkCrossing`, then draws the deck from above. The deck is the drawing, merged into one mesh.
  - Saves: `geography.river {v:2, offsets, widths}` and `geography.bridge {v:2, s}`. v1 saves still load.
- **Houses:** 1, 2 or 3 floors (`HouseDesign.floors`).
- **Story:**
  - bus passengers get off through the door (`busExit.ts`);
  - compulsory residents are pinned so they stay reachable (fixes Emi);
  - the farmer's rain request is replaced by irrigation;
  - strawberries are handed over by the spoken count, in a basket;
  - food suggestions are open-ended.
- **Finale** (`finale.ts`) plays on its own after the picnic game: close picnic and orbit, rain, the child's sun wish, the player's answer, sun, pull-back, a clean panorama with the HUD hidden (`body.ms-scenic`), then "Do you want to go to summer?". Yes starts a 12 s calendar time-lapse to August, with stop-motion residents, sakura dissolving to green and sun arcs; then "Summer stories are coming soon!". Not yet stays in spring. Old stages migrate: hanami-rain → picnic, closing → finale.
- **Camera see-through** (`gen/seeThrough.ts`): one shared set of dither discs for houses, foliage, stems and sakura. The grove has a picnic clearing.
- **Evidence:** `scripts/spring-shots.mjs <dir> preset=landscape|finale` (plus the earlier presets). Frames are in `.ai/fs6-shots/` (local).
- **Verified so far** (MacBook, Apple A18 Pro ANGLE Metal):
  - typecheck; unit tests (1168 after the merge; seasons 250).
  - landscape run: 0 page errors; frames judged (painted river, preview, built river, chosen crossing, drawn deck, built bridge).
  - finale run (32.9 s, 0 errors): frames judged for the close-up, rain with umbrellas, the sun question, sun and picnic, the panorama with the summer offer, the calendar June→July (sakura green, residents stepping) and August. Accepted. The house windows open during the lapse; this is the existing warm-day behaviour in `lots.ts`.
- **Fixed in acceptance:** a tapped request now always reaches the talk. The approach recovers, then snaps as a last resort; before this, Emi was unreachable in about 1 run in 3. The landscape audio button uses the shared replay guard.
- **Seasons spec:** reads the request star's screen position on every poll. With `MS_SHOTS`, it saves one frame per spoken line.
- **Replay-guard test** (fixes.spec): it could never pass, because e2e mutes the voice. It now unmutes through `__ms.ttsMuted`. Shown passing on good code and failing with the guard bypassed.
- **Verified** (MacBook, Apple A18 Pro ANGLE Metal):
  - seasons spec 8/8 (7.8 min, 1 worker); the spring chain 4/4 after the approach fix.
  - Tier 1: 86/88 (20.7 min, 2 workers). The two failures:
    - the replay test, fixed as above, then 4/4;
    - town.spec "middle choices", a known intermittent, which passed alone.
  - fixes.spec "walking up to the exit" failed once on a rerun, then passed 2/2.
- **Frames judged** (`.ai/fs6-spec-shots/`, local): Emi and Ren by the river, the landscape bridge, irrigation channels and strawberries, the picnic and basket.
- **Not visually checked:** 1/2/3-floor houses (unit-tested only) and the bus passengers getting off (covered by the functional spec, no frame judged).
- **Known look:** the spec's one-colour sakura fixture renders as flat brown cards with pink outlines. A real child's coloured drawing renders as pink blossoms (finale frames).
- **Not verified:** Chromebook frame cost of the see-through and the time-lapse; a finger on a touchscreen in landscape mode; real children's river and bridge drawings.

## Four Seasons spring redesign 2026-12-12 (DESIGN_DECISIONS "Plan review: Four Seasons spring redesign")
Still debug-only (`?debug=1` + Seasons toggle; own save `ms.seasons.v1`, the original save is only read).
Branch `fs5`; Claude did the visual architecture, Codex the story and minigame slices (via the router).
- **Geography** (`layout.ts`): countryside land x −26…26, z −24…10.3; road and bus stop on the south edge;
  organic lots `LOTS_V2` (rotated, wall capsules); farm east of the river; hanami meadow; reserves (lake,
  clothing store, valley, mountain). Grid districts and the canal are gone (`gen/districts.ts`, `gen/river.ts`).
- **Spring world** `src/seasons/spring/` behind the frozen `api.ts` (`world.ts` = `SpringScenery`):
  - river drawn on an overhead map (`riverPanel.ts`), fitted to a spine plus offsets (`river.ts`), carved into
    the ground, water ribbon (`water.ts`), nav capsules with a bridge opening (`world/nav.ts`);
  - bridge from the child's side-view drawing (`bridge.ts`); sakura grove with screen-space see-through
    (`grove.ts`); farm (`farm.ts`); picnic (`picnic.ts`); paths and free ground (`land.ts`).
- **Story** `stories/spring/` (Codex): arrival → river → bridge → arrivals → houses → sakura → strawberries →
  hungry → hanami-rain → picnic → minigame → closing → complete. Haru is the farmer; Emi and Ren commission
  lots 1–2; lots 3–4 open after Cal's closing. Sequential year: summer is "coming soon" after the closing.
  Old saves migrate to arrival.
- **Minigame** `minigame/` (Codex): the hanami eating game. Food labels in `food.ts`; original-town imports are
  read-only.
- **Cameras:** bus-stop panorama with hysteresis (`PANORAMA_VIEW` / `PANORAMA_ZONE`), Town View high oblique,
  spring views (river, bridge, grove, postcard, farm).
- **Evidence:** `scripts/spring-shots.mjs <dir> preset=arrival|complete|minigame [months=] [weathers=]`
  (env `PROBE=view:x,y` names objects under a point, `BREAKDOWN=view` lists meshes per group). `preset=minigame`
  plays a keyboard round and a touch round. Frames are in `.ai/spring-shots/` (local).
- **Verified** (MacBook, Apple A18 Pro ANGLE Metal): typecheck; unit 1132/1132; seasons spec 8/8 (1 worker, 7.6 min);
  Tier 1 84/86 (2 workers, 21.7 min), and the two failures (bike.spec Hana's loop, town.spec Taro talk) pass
  alone 11/11; frames judged (arrival,
  complete × months 4/7/10/1 × sun/rain, postcard, Town View); minigame on real input (keys move the head ±180 px,
  touch tracks the finger exactly, Continue → closing, best saved).
- **Known:** draw calls are 118 at the bus-stop panorama and Town View with every resident in view (characters
  are about 60, Cal 21); Chromebook cost is unmeasured. Winter sakura reads as stumps (generated twigs
  deferred). `stories/hanami/` (unregistered) and the old grid constants in `layout.ts` (`PARK`, `HIGH_ROAD`,
  `RIVER`, `BRIDGES`, …) remain unused by spring.

## My Alphabet Book 2026-12-11 (DESIGN_DECISIONS "Plan review: My Alphabet Book") — live on main
Worktree `../ms-abc-book`, branch `abc-book` (commit 05d09b6, main merged in). Codex started it, the user paused
it, Claude finished it while Codex was at its usage limit. Merged into main and pushed 2026-12-11.
- **What:** the Bookstore chooser gains "My Alphabet Book" (n/26) → volume chooser A–G, H–N, O–T, U–Z (any order,
  "3/7" progress) + golden A–Z book after all four. Per letter: card with name + sound replays, three words with the
  letter highlighted and a speaker each → say the word (existing ask; mic-off tap path) → draw it → page saved at
  once, pops in, read aloud → Next / Stop. Finished volumes: celebration, upper display ledge, Reading Time;
  shelf menu Read again / Browse (letter name, sound, word, sentence buttons) / Change a page.
- **Code:** `src/game/alphabet/` (`letters.ts` data + `WordPictureBook` types, `progress.ts` save/derived progress,
  `phonics.ts` lazy clip loader, `alphabetBook.ts` flow + `alphabetDebug`). Shared changes: `readAloud` / `browseBook`
  extracted in `bookstoreStory.ts` (story behaviour unchanged); `GuidedDrawingTarget` in `Game.drawFor`;
  `DrawSpec.reference` / `promptJa`; `judgeWord` in `recognition/policy.ts`; 78 `abc:<word>` phrases in
  `speech/phrases.ts`; `alphabetBookSlots` + upper ledge in `world/areas/bookstore.ts`; save
  `postgame.bookstore.alphabet` (old saves get defaults).
- **Letter sounds:** Open Letter Sounds clips (CC0, purplecomputerorg/openlettersounds), padded and converted by
  `scripts/phonics-audio.mjs <folder>` into `public/audio/phonics/*.m4a`. User listened and accepted (2026-12-11).
- **Verified** (MacBook, Apple A18 Pro ANGLE Metal, 1 worker): typecheck; unit 1082 incl. 9 alphabet tests (all
  targets exist in the real sketch/glyph models); `alphabetBook.spec` 2/2 (1.6 min); screenshots judged
  (`.ai/abc-shots/`, local): card, draw prompt, finished page, Reading Time, browse buttons, chooser, golden book.
  Tier 1 84/86 (37.1 min); the two were known intermittents (market `enter:fallback:penny`, town Taro) and
  passed alone (market + town 6/6).
- **Not verified:** real children's
  drawings for the free words; real microphone for the word phrases; Chromebook cost of the page textures.
- **Known look:** one word page per spread, so the right-hand page is blank in Reading Time and browsing.

## Bike blocked by NPCs fix 2026-12-10 (DESIGN_DECISIONS "Plan review: bicycle test ride blocked by NPCs")
User plan, accepted with changes; Claude directly. A child stopped in the lane by the activity held the test ride
for ever. Now the lane and the camera's side of the road are cleared onto the north pavement before Hana gets on.
While riding (test and town), people on the next 3.5 m step aside. Blocking follows the route, and every
recovery is bounded (4 s walk, 2 walks, 7 s backstop). People cannot step into the bike's footprint. Strollers and
owners wait via `Game.bikeYield` (honoured by `strollPaused`) and are released afterwards. Physics, camera and
feedback unchanged. Helpers: `src/game/bike/clearance.ts` (unit tested). Debug: `bikeDebug.recovery(g)`,
`overlap(g)`, `state().front`.
- Tests: two new bike.spec tests. (1) Ken mid-lane, Yui at the start, the player at the far end, Taro walking
  across, then Ride Again with Ken put in front of the wheel midway, then Finish, with yields released and Ken
  strolling again. (2) Town loop past the idle player, a standing Penny and Ken, then a second ride left mid-block
  by entering the Bookstore. Every frame checks nobody is inside the bike. Both shown to fail on known-bad code
  (deadlock; bike ignoring people: 155 overlap frames).
- Merged with the 2026-12-10 solid-bus main and verified 2026-12-11 (MacBook, Apple A18 Pro ANGLE Metal, one
  worker): typecheck; unit 1026/1026; bike + bus + townLife 14/14; Tier 1 78/81 (32.9 min). The three: seasons
  camera (then passed), town Taro talk (Known Issues; then passed), townLife tappable stars (test race: read the
  star list before the next frame; now polls, townLife 10/10 with --repeat-each=2). On the rerun seasons' non-debug
  bus visit once saw the bus already "gone" (timing race at speed 3; passed in Tier 1).
- Not verified: Chromebook frame cost, real classroom crowding.

## Four Seasons look pass 2026-12-11 (DESIGN_DECISIONS "Plan review: Four Seasons aesthetic and environmental redesign")
Still debug-only. Branch `fs4` (worktree `../ms-fs4`; slices `../ms-fs4-{ground,seasonal,weather,districts}`), merged into `main`.
- **Ground** `gen/ground.ts` (vertex-colour terrain + outer hills), `gen/decor.ts`, `gen/contactShadows.ts`.
- **Season look** `gen/season.ts` (palette + lighting), `gen/seasonDecor.ts`, seasonal sakura avenue (`tree.ts`).
- **Weather/time** `gen/sky.ts`, `gen/puddles.ts`, `gen/ambient.ts`, `gen/timeOfDay.ts`; `SnowCover` accumulates,
  holds in winter, melts elsewhere, saved per season. Time of day is set only by `debugSetTimeOfDay` (no panel control yet).
- **Districts** (park, farm, festival perimeter) and the canal were replaced by the 2026-12-12 spring countryside.
- **Verified** (MacBook, A18 Pro, 1 worker): typecheck; unit 1073/1073; `seasons-views` 166 shots judged against
  `../ms-fs4-shots/.ai/fs4-before` (local); draw calls flat (follow 67–94); seasons spec 8/8 (4.2 min).
- **Deferred:** yard kit, time-of-day panel control, birds/insects, frozen canal.

## Four Seasons construction + seasonal persistence 2026-12-11 (DESIGN_DECISIONS "Plan review: Four Seasons construction, seasonal persistence, environment")
Still debug-only. Branch `fs3` (worktrees `../ms-fs3-{world,houses,tracks}`), merged into `main`.
- **Houses:** `lots.ts`, `stories/houses.ts`, `gen/houseFit.ts`; four lots, sale signs, staged drawing flow, resident.
- **Seasons/calendar:** per-season save data (`seasonal`, `monthly`, `teacher`); Cal month phrases; debug teacher
  settings (allowed seasons, starting month). **Town View** button. **Snow tracks** (`gen/tracks.ts`, 900 records).
- **View harness:** `scripts/seasons-views.mjs <outDir>` renders the viewpoint matrix with draw calls (see AGENTS.md).
- **Verified** (MacBook, Apple A18 Pro ANGLE Metal, 1 worker): typecheck; unit tests; Tier 1 84/84 (35.6 min);
  frames judged (`.ai/fs3-shots/`, local): sale lots, resident at door, footprints, winter Town View.
- **Not verified:** Chromebook frame cost; real children's house drawings; real microphone for month phrases.

## Four Seasons redesign 2026-12-10 (DESIGN_DECISIONS "Plan review: Four Seasons Town redesign")
User plan (35 sections), accepted as the roadmap; this pass = Phases 1–2, spring A (hanami), winter A–B (mountain,
snow) and the bus fixes. Four Codex slices via the router in worktrees `../ms-fs2{,-bus,-hanami,-winter}` (branches
`fs2*`, merged into `fs2`, then `main`); merge, visual review and fixes by Claude. The hanami slice first came back
partial on the standard tier and was redone on Sol.
- **Town:** no outlines, signs, lots, grey materials or Sunny. Follow camera = original town `FOLLOW`; wide shots only
  through `SeasonsExpansion.cinematic`. Calendar open from the start (Cal is a guest speaker).
- **Story engine** `src/seasons/stories/` (`types.ts` API, `engine.ts`, registry `index.ts`, ids `ids.ts`, kept
  dependency-free because the browser spec loads `save.ts` in Node). Residents = `Character`s with guest speakers
  (`Speaker` `guest:<id>`, `registerGuestSpeaker` in `ui/dialogue.ts`), request stars, per-story saved stage/data,
  permanent drawings in `save.creations`. Stories: `wind-wish` (Nori, wind), `hanami` (Mika/Aki/Yui), `winter-ski` (Kai).
- **Weather:** residents request it; drawn once and reused (`requestWeather`); HUD chooser with spoken requests
  ("I want a sunny day." etc.); new `wind` kind (free drawing + `acceptWindDrawing`); scripted `setWeather` for beats.
- **Hanami:** one tree drawing -> 8-tree instanced avenue; rain, umbrellas, shelter; sun; four foods (sandwich,
  strawberry, juice = cup/mug, rice ball = closed round/triangle rule); picnic; afterwards picnics on dry spring days.
  Avenue trees between the camera and people dissolve (dithered per-instance fade, one draw call).
- **Winter:** one mountain from the drawing (`gen/mountain.ts` `buildMountain`: closed solid, size floors by uniform
  scale, ink fallback, geometry check) at z -35 (38 x 18 m), rising in a cinematic, seasonal vertex colours and 64
  instanced conifers; snow wish -> gradual cover on town and mountain; Kai waits with skis (resort deferred).
- **Bus (both towns; the only change visible without `?debug=1`):** `game/town/busBody.ts` footprint + swept check.
  The body is solid for the player (`collide`) and every town character (`Character.obstacleCollide`). Strollers route
  round a standing bus and retry a blocked route up to 3 times. The bus holds while its swept body would touch anyone.
  Only the character crossing the doorway passes, while stopped with the door fully open. Seasons: ~5 s after the
  original visit the bus drives back in (`purpose: "travel"`), opens, then shows the star; `takeTravelBus` hands it over.
- **Verified** (NolanPC, GTX 1080 ANGLE D3D11, one worker): typecheck; unit 1022/1022; bus + postgameTown + townLife +
  english + seasons 18/19, then seasons 5/5 after a test-race fix (mountain rise now caught mid-way); Tier 1 78/79
  (34.7 min; the one, toyStore, hit ENOSPC on a disk briefly full, then passed alone). Rendered frames judged (`.ai/fs2-shots/`, local): travel bus parked, door open, before the
  star; follow-camera scale; avenue; rain line (first run: camera inside a tree -> fade added; speckle -> fade to 0;
  umbrellas raised); picnic; mountain skyline (dark base band -> foot normals fixed); snowfall; Kai with skis.
- **Not verified:** Chromebook frame cost (default Seasons view 54–64 draw calls); real touchscreen; real children's
  drawings for wind / rice ball (rules unit-tested only); real microphone for the new phrases.
- **Deferred (in order):** flower park, butterflies, kite with wind, Discovery Book (sourced facts), farm, clothing
  store, ski resort + playable skiing/sledding, snowman, winter food, December, magical weather, imports, volumetric
  backpacks, forgiving house fitting, wider town life. Summer/autumn have scenery only.

## Two plans 2026-12-09 (DESIGN_DECISIONS "Plan review: Four Seasons Town" and "Plan review: English learning improvements + bicycle designer UI")
Worktrees `../ms-{bike-ui,en-learn,fs-gen,fs-town}` (branches merged into `main`). Bike UI, English and the
Four Seasons generators/slice 1 by Codex via the router. Codex hit its usage limit during the Four Seasons integration,
and Claude finished it at the user's request.
- **Bike designer:** toolbar above the canvas (STEP x/3, bilingual instruction, Help/Cancel left, Back + Next/Test Ride
  right), secondary sidebar, tools under the canvas. No gameplay change.
- **English:** tap rescue is now sentence building (`ui/sentenceBuilder.ts`, `speech/build.ts`), with optional typing.
  Built or typed answers get corrective explanations, closed by tapping the highlighted word; speech misses never
  get one. Learn / Practice / Remember support is saved per phrase (`english` in `ms.save.v1`, old saves are
  empty), from `speech/support.ts`. Microphone setting and anti-spam untouched.
- **Four Seasons Town (debug only):** reachable only with `?debug=1` plus the debug panel's Seasons toggle
  (`ms.debug.seasons`). Lazy chunk `src/seasons/`, separate save `ms.seasons.v1`, never touches `ms.save.v1`.
  Redesigned 2026-12-10: see "Four Seasons redesign 2026-12-10" above.
- **Merge fix:** English practice recording skipped Seasons' own prompts (`SeasonsExpansion.asking` guard in
  `Game.recordPractice`). Before it, the Seasons spec caught `wantFourSeasonsTown` / `itsDecember` counts leaking
  into `ms.save.v1`.
- Verified on merged main (MacBook, Apple A18 Pro ANGLE Metal, one worker): typecheck; 891 unit tests; Tier 1 69/71
  (28.9 min). The two: seasons isolation (fixed above, then seasons.spec 3/3, english.spec 3/3) and townLife sparkles
  (known race). On rerun, townLife's owner bench test also timed out once; 4/4 on repeat, 6 of 7 overall, so it's
  intermittent (no owner code changed). Visuals judged: bike toolbar at four viewports; English builder, correction,
  typing, Remember goal, hint (`.ai/en-shots2/`, local); Seasons house/door, weather, panorama.
- After merging the PC's five commits (mic presses, Finish spam, stars, bus front): typecheck; 950 unit tests;
  Tier 1 75/77 (32.4 min). The two were afterTalk Taro bubble and market `enter:fallback:penny` (both Known Issues);
  market + afterTalk 5/5 on rerun. Removed `misses` from `testArt.test.ts` (retry acceptance is gone).

## Drawing Finish-spam fix 2026-12-09 (DESIGN_DECISIONS "Plan review: drawing Finish spam")
Object drawing, whole-drawing letter/number tasks and Graphics Shop order pictures now count meaningful
geometry changes against the last genuine submission. Unchanged Finish presses quietly point to Hint;
recognition no longer accepts because a retry counter was reached. An explicit bilingual "Finish with Help"
button unlocks after genuine effort (including the extra-help path), preserves the child's drawing and logs
`assist`. Strict outline checks and free drawing stay unchanged. Missing models require the existing ink/size
minimum before immediate acceptance. No save-schema change. Implemented by Codex via the router (Sol);
reviewed, verified and pushed by Claude.
- Help unlocks after 3 genuine misses, or 2 with the stencil, or 1 under extra help. The stencil turns on
  by itself at the second genuine miss, so in practice the button appears after 2 genuine attempts.
- Detector (`src/recognition/attempts.ts`): 28 x 28 union-bbox grid, Manhattan dilation, change >= max(6, 10%
  of previous cells); dots/short strokes, colour, width and jitter ignored. Runs only on Finish.
- The help button icon is ✏️: the first choice, 🪄, rendered as an empty box on Windows Chromium and may on
  older Chromebooks.
- Verified by Claude (NolanPC, GTX 1080 ANGLE D3D11, one worker): typecheck; unit 848/848; full Tier 1
  70/70 (32.8 min); the two school.spec assist tests again after the icon change (2/2). The panel at
  1366 x 768 was judged from the tests' screenshots (desk and "12"): help above Finish, no overlap.
- Not verified: real touchscreen/touchpad on a Chromebook; how often children's genuine corrections fall below
  the change threshold in class (watch `?debug=1` for repeated "Try changing your picture" on visibly new
  drawings).

## Mic-spam fix 2026-12-08 (DESIGN_DECISIONS "Plan review: microphone spam exploit")
User plan, accepted with changes; Claude directly. Silence already never counted; filler/noise transcripts
("uh", "hmm", "a") did. `isCredibleSpeech` (`speech/match.ts`) now gates the miss counter in `AskPrompt.endSession`
(`ui/ask.ts`), so every `g.ask` prompt (levels, orders, postgame, after-talks) is covered. Non-credible presses take the
silence path with 「マイクに向かって英語を話してみよう！」. No change to matching, thresholds, fallbacks or saves.
Unit: `ask.test.ts` "mic presses without speaking…" (20 empty presses = 0 misses; three genuine misses still unlock;
short answers count; filler before an answer; network error then a normal press) failed 3/10 on the old `ask.ts`.
Verified (NolanPC, GTX 1080 ANGLE D3D11, one worker): typecheck; unit 833/833; Tier 1 66/67 (31.6 min; market.spec
`enter:fallback:penny`, Known Issues), then market.spec alone 1/1. Pushed before Tier 1 ended (user's request).

## Tappable stars 2026-12-08 (DESIGN_DECISIONS "Plan review: tappable floating stars")
User plan, accepted with changes; Claude directly (user: no Codex). No save-schema change.
- `TownSparkles.pick` / `hitStar` (`game/town/sparkles.ts`): a 56 px screen-space square around each visible
  star, projected at tap time; checked first in `Game.clickTown`; pointer cursor on hover. A tap runs the
  existing `runTownActivity(spot, undefined, true)`: pulse, bilingual toast when a walk is needed, the tapped
  star stays shown while walking (`townApproach`), "can't get there" toast if the walk ends out of reach.
  Test hook `Game.townStarState` (`approach`, `starts`).
- Found in testing and fixed: the faded-out dialogue panel caught taps over the bottom-centre strip of every
  screen (`#ui > *` outranked `.dialogue.hidden`); `styles.css` now has `#ui > .hidden { pointer-events: none }`.
- Verified (NolanPC, GTX 1080 via ANGLE D3D11, one worker): typecheck; unit 804 (Bookstore shelf-plane test timed
  out once under another session's load, passed alone); Tier 1 64/67 (31.1 min): postgame.spec x2 compared
  `townSpotState` exactly (new fields moved to `townStarState`), town.spec Taro click (known intermittent); then
  postgame + townLife + town 13/13. New star tests failed against the dialogue dead zone before its fix.
- Not verified: real touchscreen and Chromebook; the pulse was not judged visually (functional tests only).

## Fix pass 2026-12-08: bus front, three Bookstore stories in one visit (DESIGN_DECISIONS "Plan review: bus front clipping…")
User plan, accepted with changes; Claude directly (user: no Codex). No save-schema change.
- Bus front cause: the door was cut 2.5 cm behind the nose (`checkBus` searched from the nose), removing the
  child's front outline and windscreen. Now `DOOR_FRONT_PILLAR` 0.3 m of body ahead of the door over its height,
  door preferred at the paper guide's place, front wheel behind the door when possible; `savedBusFit` keeps the
  old placement for saved buses that fail the new rule; detached details near the body are bridged on
  (`busSilhouette` = `silhouette(art, { attach: 0.05 })`); `busBodyShapes` exported for the geometry test.
  Stop camera re-aimed (whole bus in frame, the corner house no longer hides the rear).
- Bookstore: after a new book's Reading Time, "Make another book!" (chooser) / "Back to the room"; stopping a story
  part-way returns to the chooser. `bookDebug.state().shelfBoxes` (visible-mesh bounds) and phase `"next"`.
- Tests: `src/world/town/busFront.test.ts` (8 shapes: ink in silhouette, front pillar, triangulated front cap
  area/coverage/winding/nose; shown failing on the old door rule); bookstore.spec new uninterrupted three-story
  test (back out + resume, restore once, shelf without overlap, browse, Back to the room, walk, leave, reload).
- Verified (NolanPC, GTX 1080 via ANGLE D3D11, one worker): typecheck; 800 unit tests; Tier 1 61/65 (31.6 min). The
  four: postgame.spec Bookstore walk (expected: stopping now returns to the chooser; test updated, passes),
  postgameTown bus (its milk-carton "bus" is 1.65 m long, now rightly refused; test draws a bus, passes),
  afterTalk Taro bubble (known intermittent, passed on rerun), afterTalk "Penny stays…" (fails the same way on
  the unchanged eddd1b9: pre-existing, Known Issues). Full tier not repeated after the two test edits.
- Evidence (local): `.ai/z-shots/bus-before/` and `bus-after/` (`scripts/bus-front-shots.mjs`, with `report.json`),
  `.ai/z-shots/book/` (next menu, chooser, three books on the shelf).

## Fix pass 2026-12-07 (DESIGN_DECISIONS "Plan review: one-click start, one-drawing bus, Bookstore 0/3…")
User plan, accepted with changes. Bus by Codex via the router (worktree `../ms-y-bus`, branch `y-bus`, merged);
start, Bookstore counter, bike text, acceptance and the town-label fix by Claude. No save-schema change.
- Start: New Game sets a one-time `sessionStorage` flag (`AUTO_START_KEY`) and reloads straight into the new game
  (`Game.resetProgress(true)`, `takeAutoStart` in main.ts); Continue shows for any `started` save; double clicks
  are ignored. Teacher settings' reset still reloads to the title. New `tests/e2e/title.spec.ts`.
- Bookstore: `postgame.bookstoreStories` (finished stories / 3) on the room HUD, the town label (`Game.unitsOf`)
  and the map's Secrets list (`Discovery.count`); `placeProgress("books")` is still restoration.
- Bike: stage 2/3 text ("Draw only the frame…") and an example frame drawing in the stage 2 header.
- Verified (MacBook, Apple A18 Pro ANGLE Metal, one worker): typecheck; 789 unit tests; Tier 1 61/64 (27.8 min).
  The three are intermittent and also seen on the pre-change commit f5313fd or explained (Known Issues):
  townLife sparkles (1 in 2 there too), town.spec Taro click (1 in 6 there), afterTalk Taro bubble (test race).
  bookstore.spec 3/3 after the town-label fix. Rendered views judged in `.ai/y-shots/` (local): bus preview card,
  struts without a platform, Mr. Sato exiting, attachment feedback, bike stage 2 header, and earlier fixes
  (`scripts/regress-shots.mjs`: zoo entrance, slide/grass, ground edges, Toy Store window and plush stand, map):
  no z-fighting, paired frames of static views identical.
- "Walk!" speech: no file under `src/speech/` or `src/ui/ask.ts` changed.

### One-drawing bus (2026-12-07)

- Draw one bus body. `checkBus` places the axles where the silhouette reaches the wheels and fits a front kerb-side door at least 1.5 m high and 0.82 m wide. New buses use short struts just inboard of the tyres, merged with the axles and lights in `bus-hardware`.
- Finish opens a 2D preview with “Drive it!” and “Change it”. “Drive it!” saves the design and starts a visit from the road entry. At a restored stop, “Make a New Bus” starts blank and “Change My Bus” loads the saved drawing. Redesigned buses arrive for an ordinary pick-up or drop-off once the previous visit has ended.
- Saved chassis art keeps its original fit and rendering until a redesign is accepted. Legacy failing bodies without chassis art keep the platform and their optional improvement prompt.

## Town life, zoo, bicycle, bus chassis, Toy Store and Bookstore expansion (2026-12-06; DESIGN_DECISIONS "Plan review: town life…" + its implementation subsections)
User plan (Parts A–I), accepted with changes. Save fields frozen first by Claude (`postgame.bus.chassis`,
`CreatedToyDesign.species`). Wave 1 by Codex via the router in worktrees `../ms-x-{zoo,bus,book,toys}` (all
merged, worktrees removed). Wave 2 (Hana's thanks, seating, owner routines, sparkles) by Claude directly after
Codex usage ran out (back 2026-12-07 02:40).
- Zoo/town: follow camera restored after every zoo beat (`Game.resumeZooFollow`); gate leaves removed; one shared
  entrance builder `world/zooEntrance.ts` for the playable zoo and the town miniature; ground layer tiers in
  `townLayout.ts`; Toy Store window toys in a recess behind the glass.
- Bus: this release added a separate chassis drawing and mesh. The 2026-12-07 flow keeps the mesh for buses with saved chassis art.
- Bookstore: three stories (`game/story/registry.ts`; Lost Balloon content unchanged), per-story progress in
  `postgame.bookstore.stories` (legacy saves migrate), chooser, shelf books, restoration once, the bird flies.
- Toy Store: flat plush again (2.5D car kept), one stepped plush stand, race ~16.8 s, plush species
  (`recognition/species.ts`, tap confirmation, "Other" grid of all species).
- Bike: Hana walks round the back wheel and thanks the child in shot before the park fade (`bike.thankSight`).
- Seating: `world/town/seats.ts` anchors, `Character.sitAt/standUp`; Mr. Sato sits on the bus-stop anchor and
  stands to board.
- Owner routines: `game/town/ownerLife.ts` + `Game.ownerLife/runOuting` (stroll, chat, bench, shrine bow; max two
  away; a click interrupts; debug `ownerLifeState()` with a transition `log`, `Character.walkEnd`).
- Sparkles: `game/town/sparkles.ts` over unfinished postgame activities (next flowerbed only).
- "Walk!" speech: no file under `src/speech/`, `src/ui/ask.ts`, `src/game/toys/plush.ts` or `activities.ts` changed.
- New e2e `tests/e2e/townLife.spec.ts`; `bike.spec`, `postgameTown.spec`, `bookstore.spec`, `toyStore.spec`, `bus.spec`
  extended. MS_SHOTS now also captures `hana-thanks`, `owner-bench/-shrine`, `owners-chat`, `sparkle-bike`,
  `book-chooser-*`, `book-shelf-two`, `species-confirm`, `species-other-grid`.
- Verified (NolanPC, GTX 1080 via ANGLE D3D11, one worker): typecheck; build; 791 unit tests; Tier 1 59/60 (28.6 min); the one, afterTalk's Toy Store/Graphics owner check, expected the owner exactly at the shop while out on an outing (test now turns outings off and waits for them home), then afterTalk 4/4; townLife 3/3, bookstore + toyStore 4/4 with shots. Full tier not repeated after that test-only edit.
  Rendered views judged in `.ai/w2-shots/` (local): zoo entrance without leaves and matching signs, follow camera,
  bus chassis guide, flat plush stand, 2.5D cars, species confirm + grid at 1366x768, three-story chooser,
  shelf books, Hana thanks, owners chatting / at the shrine, bench sitter, sparkles.
- Not verified: Chromebook FPS (sparkles add up to ~10 sprites; owner routes are computed per leg only), real
  touchscreen and microphone.
## Engineering pass (2026-12-05; DESIGN_DECISIONS "Plan review: bicycle ergonomics, zoo entrance, postgame discovery…")
User plan, accepted with changes. Bike, zoo, discovery/flowers and bus by Codex via the router (worktrees `../ms-r-*`;
all four stopped at browser acceptance: Codex's sandbox cannot open a preview port, then Codex usage ran out ~09:00,
back ~13:48). Acceptance, harness fixes and the 2.5D toys by Claude (user's choice). No save-schema change.
- Bike: region headers with per-layer Undo/Clear, Seat/Handlebars labels, seat/bar placement regions (clamped while
  dragging, guides, problems for saved designs), `game/bike/riderFit.ts` two-segment fixed-length limbs, lean <= 38°.
- Zoo: `GATE_GAP` 4.2 units centred x 9.45, town gate 3.56 (miniature x scale 0.848); the player walks through the
  gate on entry and gate exit; the restored zoo keeps an idle `pickSlot([])` for that (as the Graphics Shop does).
- Discovery: `game/discovery.ts` (states derived from the save), map markers + "Secrets ひみつ" list, festival hint once.
- Flowers: `FLOWER_BOOK_CAPACITY` 24, numeric indices kept, `saveFlowerBook` commits only after storage succeeds,
  `removeFlowerDesign` for unused designs.
- Bus: `game/town/busFit.ts` `checkBus` (door >= 1.5 x 0.7 m inside the drawing, sill, axles, short supports), real
  door hole lined with an interior, guides, redraw with lines kept and the problem circled; legacy buses keep a
  clipped old fit and get an optional "Let's make your bus even better!" at the stop. New `tests/e2e/bus.spec.ts`.
- Toys: `toys/toy3d.ts` 2.5D shelf car (extruded body, real wheels) and plush (bevelled), layered-card fallback.
- Verified (MacBook, Apple A18 Pro ANGLE Metal, one worker): typecheck; 744 unit tests; Tier 1 on the merged four
  slices 53/55 (afterTalk: test predicate fixed for the zoo's idle wait, then 4/4; town Taro: also fails on the
  pre-merge baseline, 1 in 15, see Known Issues; merged main 15/15 on repeat); after the toys merge toyStore.spec
  1/1 in its worktree. Each slice's mapped specs pass. Rendered views judged: `.ai/r-shots/{bike,zoo,disc,bus,toys}/`.
- Not verified: real touchscreen (bike handles, labels), Chromebook FPS (bus door hole, 2.5D toys add ~16 draw calls
  to the Toy Store), the Tier 1 run was not repeated after the toys merge.

## Fix pass (2026-12-05; DESIGN_DECISIONS "Fix pass: exit lock, flowers, bicycle…"; pushed to main 2026-12-05)
By Claude; the bicycle eraser by Codex via the router (reviewed). No save-schema change.
- `main.ts` `announceRestored` (names from `town.places`, `try/finally`); `flowers.ts` beds built at full size.
- Bike: `game/bike/testView.ts` (north lane, street camera), `game/bike/erase.ts` + designer eraser.
- Bus: `draw/silhouette.ts`, `world/town/bus.ts` (body cut from the drawing; game adds wheels, door, lights).
- Zoo: front gate (`Door.outsideZ`, `doorInside / doorOutside / doorHeading` in `areas/room.ts`); one perimeter in `zooMini.ts`.
- Bookstore: shelf geometry; after Reading Time the last line closes, the counter reads 1 / 1 and leaving no longer
  says work is unsaved (`Game.markDrawingSaved`). These three were found by the new exit test.
- Verified (NolanPC, GTX 1080 via ANGLE D3D11): typecheck, build, 709 unit tests; Tier 1 with 2 workers 50/52 (14.3 min).
  The two: `town.spec` Space test (stood 10 cm from the arrival spot; test adjusted, then 3/3) and market.spec
  `enter:fallback:penny` (Known Issues; the unmodified code fails the same way). Full tier not repeated after that
  test-only edit. Rendered views judged with `scripts/fixpass-shots.mjs`.
- Not verified: real touchscreen (eraser tested with browser touch events only), Chromebook FPS.

## Post-game shops and early exits (2026-12-04; DESIGN_DECISIONS "Plan review: Post-Game Shops…")
Exit mechanism, unlocks, poles and pinwheel by Claude; the Toy Store picture removal by Codex via the router.
- Order of the game: store -> classroom / zoo / supermarket / gym in any order -> festival (ending) -> Toy Store and
  Graphics Shop (optional). `save.ts` `mainStoryDone`, `postGameOpen`, `newShops`; `main.ts` announcement; `screens.ts` `unlockCard`.
- Leaving: `visit.ts` + `Game.runVisit / requestLeave / hold / endVisit / markUnsaved / prop`. Writing level code: wait
  with the `Game` helpers (they throw `LeftRoom` after the child leaves), never swallow that error, put tidy-up in
  `finally`, wrap scenes that must finish in `g.hold`, and register loose objects with `g.prop`.
- Limits: a broken-off conversation or match starts again on return (its saved drawing is kept). The shops' sign
  editor, menus and minigames cover the Home button and have their own Stop / Cancel.
- Tests: `tests/e2e/leaving.spec.ts` plus unit tests (`visit`, `progression`, `townGuide`, `townLayout`).
- Verified (NolanPC, GTX 1080 via ANGLE D3D11): typecheck, build, 618 unit tests; Tier 1 with 2 workers 39/40, the one
  failure was gym.spec not pressing the new unlock card; after that test fix gym.spec passed alone (the full tier was
  not repeated). Rendered views looked at: `.ai/pg-shots/`, `.ai/pg-tier1/` (local only).

## Postgame pass (2026-12-04; DESIGN_DECISIONS "Plan review: postgame town restoration, Bookstore, bicycle" + "Postgame implementation decisions")
Three user plans (town restoration + zoo, Bookstore storybook, physics bicycle). Wave 1 by Codex via the router in
worktrees (`../ms-pg-town`, `ms-pg-toys`, `ms-pg-bike`, `ms-pg-book`; storybook SUCCESS, the other three stopped
when Codex usage ran out and were finished by Claude). Wave 2 by Claude directly (user: "do remainder yourself").
- Save: `game/postgame.ts` (`SaveData.postgame`: flowers, bus, cat, bike, bookstore) + `spotRestored`; recognition
  targets cat/rabbit/balloon/tree/bird/animal (`TargetId`, `judge(..., { strict })`; balloon via aliases).
- Town: per-spot `RestoreUniforms` (`TownArea.setSpotRestored/restoreSpot/spotUniforms`), `townSpots.ts` prompts,
  `game/town/` modules (flowers, bus + `busCycle.ts`, cat, bike, `traffic.ts`), `Game.townView`,
  `Game.addExtra/removeExtra`, `Character.reachTarget/reachHand`; cast Ms. Shiori, Mrs. Neko, Mr. Sato, Hana.
- Bookstore: place `books` (house at x 1.3), `areas/bookstore.ts`, `levels/bookstoreStory.ts`, `game/story/*`
  (story data, `compose.ts`, `bookTextures.ts`, `browse.ts`), `objects/storyBook.ts`, `ui/storyPageEditor.ts`.
- Bike: `game/bike/*` (contour, physics, validate, townRoute, rider), `ui/bikeDesigner.ts`, `objects/drawnBike.ts`.
- Toys: spinning-top dial (`toys/spinInput.ts`), plush = `drawFor("animal", strict)`; classroom poster beside the door.
- Zoo: `world/town/zooMini.ts` miniature; playable gate in the front fence near the right corner (since the fix pass), town gate at x -5.8.
- Evidence (judged by Claude): `.ai/pg-shots/{town,toys,bike,book,acts,bikeplay,bookstore,zoo}/` (MacBook, Apple
  A18 Pro ANGLE Metal, one worker). Debug surface: `window.__ms.postgame.{flowers,bus,cat,bike,book}`.
- Not verified: real touchscreen (dial, page editor pinch, bike designer — mouse/synthetic only), Chromebook FPS,
  real microphone for the new phrases.

## Store refinement pass (2026-12-03; DESIGN_DECISIONS "Plan review: Toy Store, Graphics Shop and Store Interaction Refinement")
Three Codex slices via the router in worktrees (`shops2-toys`, `shops2-gfx`, `shops2-nav`), reviewed, test-fixed
and merged by Claude; pinwheel + Tomo/Iro town lines by Claude directly.
- Space: `doorExit.ts` `canUseDoorShortcut` / `movingTowardDoor`, `Game.updateTownDoorPrompt` / `useDoorShortcut`
  (nearest open door within 1.2 m, kept to 1.6 m; stationary or moving within 60° of the door; no key repeat);
  HUD `setTownDoorPrompt` ("Space — Enter") and "Space — Leave" inside the door bubble.
- Toy Store: orders ask product then colour (all five kinds); mandatory body drawing per kind ("Design your
  kite / car / spinning top / kendama ball!", "Draw your stuffed animal!"); (the optional picture was removed on 2026-12-04); `CreatedToyDesign`
  (`creation: "body"`, `art`, `color`, `decoration?`) in `save.ts` — older designs keep their render paths;
  Stop/Cancel with "Stop this order?" at every step; kendama handle is fixed wood.
- Graphics: one-screen sign editor (`ui/signDesigner.ts`): canvas first, example chips, typed text layer with
  Small/Medium/Large/Fill Sign + move + remove, Write Letters; `SignDesign.textSize`; `Character.carryPoster`
  (both hands, upright); `ClassroomArea.setPoster` via `shopDecor.syncClassroomDecor` (commission = `designs.poster[0]`).
- Evidence: `.ai/s2-shots/` in each worktree (toys / gfx / nav); scripts `shops-shots.mjs`, `gfx2-shots.mjs`.
- Verification (MacBook, Apple A18 Pro ANGLE Metal, one worker): typecheck clean; 610/610 unit; Tier 1 on the
  merged tree 32/35 (19.0 min) — the three were two Taro stroll-timing flakes (then 6/6 with --repeat-each=3) and
  the new Space test; after test-only fixes town.spec 5/5 apart from one more Taro flake, afterTalk 4/4. Full
  Tier 1 not re-run after those test-only edits. Screenshots judged: kite/top/kendama design canvases, kite flying,
  car racing with the child's body, top spinning, kendama ball in the Big Cup, plush, shelves, sign editor with
  Fill Sign, finished sign outside, Ms. Mori receiving/walking with the poster, classroom poster, Tomo and Iro
  talking in town, Space prompts, rooftop pinwheel (street, angled, map).
- Space test simplified: it starts with one finished toy in the save (a whole order is played in toyStore.spec).
- Not verified: Chromebook performance; Ms. Mori turning with the poster (shot blocked by the T-shirt stand; unit
  clearance test covers it); the pinwheel in motion (geometry is no longer coplanar).

**Models:**
- Sketch model (`public/models/sketch-model.bin`, 138 Quick, Draw! classes): int8 top-1 79.9%, top-3 93.2%.
- Glyph model (`public/models/glyph-model.bin`, 0-9 / a-z / A-Z / scribble): top-1 80.9%, top-3 96.4% on
  unseen writers; Level 2 characters accepted first try 93-100%.

## Toy Store / Graphics Shop / speech overhaul (2026-12-02/03, Claude directly; DESIGN_DECISIONS 2026-12-02)
User plan (14 parts) reviewed and implemented by Claude without the router (user: "no router do yourself").
Plan decisions: accepted most; toy creation = recognised picture, then a free "make your toy" drawing with a faint
guide whose own shape becomes the toy (kendama: second drawing decorates the handle; plush unchanged); spinning top
keeps the soccer-ball picture but the customer clearly asks for a *spinning top*; plush panda (the "panda directions"
activity) accepts any of Jump/Walk/Turn/Stop; rejected "Do you want a…?" / quantity questions for toy orders.
**What changed:**
- Orders: `game/orderTalk.ts` (structured details product/colour/picture, `exchanges()` asks only what is missing,
  `talkOrder` runner) + data in `game/shopOrders.ts` (TOY_TALKS, GFX_TALKS) + `orderTalk.test.ts`. New phrases
  `whatPictureDoYouWant`, `whatAnimalDoYouWant`; wider plush command variants.
- Toys: `Design.body?: Art` (save.ts, sanitised; old saves keep the classic look); `toyArt.ts` `bodyShape` (closed
  regions of the child's lines, hull fallback), body-mode kite/car/top/kendama sprites, `drawToyGuide`, `BASE_BOX`;
  `levels/toyStore.ts` `shapeToy` step, free mode makes the whole toy; plush `playPlush(askCommand(signal))`.
- Draw panel: `FreeDrawing.guide` / `fitBase`, `DrawSpec.paper` (product colour paper + "any pen colour" tag);
  `drawFor`/`drawFree` pass `paper` (toys and all graphics products, incl. Free Design).
- Owner talk: `pickSlot(ids, { idle: true })` lets after-talk run while a restored shop waits (toy store uses it).
- Graphics: `g.progressed()` after the sign and each order (root cause of the grey shop until re-entry);
  `shopFloor` idle loop: clicking any display opens its menu (`productLoop`), Free Design button kept,
  T-shirt menu gets "Wear it".
- Speech (`ui/ask.ts`): ready cue on real audiostart (`audio.listenCue`), fallback says "Listening… say it!" (not
  "Speak now!"), "Getting ready… wait!", nudge at 2.5 s without speech ("Say it again — I'm listening!"), silent
  session ends at 6.5 s (was 9 s cap), attempt `context`/`outcome`, `summarizeSpeechAttempts` (median/p95) in the
  `?debug=1` panel and `__ms.speechSummary()`; `tts.msSinceSpeech()`.
- Geometry: pinwheels, rug (1 cm above the floorboards), tote opening, printer tray; noticeboard by the bus-stop
  bench, facing the follow camera (south) so the child's poster shows.
- Found in the rendered check (2026-12-03) and fixed: kendama handle drawing was too small to see (`handleRows`:
  thicker handle, min line width, pattern repeats); the drawing panel's side tools overflowed its right edge
  (grid `minmax(0, 1fr)`); shorter "Now draw your ..." titles.
- Evidence: `scripts/shops-shots.mjs` (now with child-shaped toys and `close-` geometry shots).
- Verification (exact, 2026-12-03, GTX 1080 ANGLE D3D11, one worker): typecheck clean; 581/581 unit. Full Tier 1
  28/31 (17.9 min); the three: fixes.spec expected the old "Getting ready..." text (updated), town.spec aimed at
  where a strolling Taro had been (test now re-aims), market.spec `enter:fallback:penny` (Known Issues). Then
  fixes + town 19/19 and market + town x3 12/12. Full Tier 1 not re-run after those test-only edits.
- Committed and pushed to `main` 2026-12-03 (user confirmed); Pages deploys via Actions.
Not measurable here: real-microphone/Chromebook latency (fake recogniser only).

## Toy Store and Graphics Shop (2026-12-02; branch `shops`, see DESIGN_DECISIONS 2026-12-02)
- Two optional places on an extended shop row (west: toy store, bakery, toy meadow; east: graphics
  shop in place of the last house). Foundation by Claude: `townLayout.ts` (BOUNDS -26.6..19.6, KITE,
  TOY_MEADOW, NOTICEBOARD, GYM_BANNER, TOWN_BALLOON, GRAPHICS_SIGN), `town.ts` exteriors + `setGraphicsSign`
  / `setShopDecor`, `areas/toyStore.ts`, `areas/graphics.ts`, `toys/toyArt.ts` (2D toys from the child's
  art), `objects/products.ts` (printed T-shirt/poster/banner/balloon/tote), `graphics/signArt.ts`,
  `Character.setShirt` (chest print) + toy crown / artist beret, `game/shopDecor.ts`
  (`Game.syncShops`), `DrawPanel` free mode + `Game.drawFree`, save sections `toys` / `graphics`.
- Levels by Codex (router), reviewed and merged by Claude: `levels/toyStore.ts` + `game/toys/*`
  (kite cutaway, car, top, kendama, plush; `ui/playStage.ts`), `levels/graphics.ts` + `ui/signDesigner.ts`
  + `graphics/designStudio.ts`/`designs.ts` (sign, five printed orders, Free Design, wardrobe T-shirts).
- Owners Mr. Tomo / Ms. Iro use the standard owner rules; neither shop gates the festival.
- Evidence scripts: `scripts/shops-shots.mjs`; e2e `toyStore.spec.ts`, `graphics.spec.ts` (MS_SHOTS dirs).
- Not verified: real Chromebook performance and touchpad play of the five toy activities; real microphone for
  the plush commands (fake recogniser only); real handwriting of all 52 letters (unit-tested with examples only).

## What Exists
- `src/recognition/` — preprocessing, int8 CNN, `Recognizer`, `vocab.ts`, `shapeRules.ts` (long-thin: ruler,
  bamboo), `policy.ts`, `glyphs.ts`, `examples.ts` (+ `examples.json`).
- `src/speech/` — `match.ts` (times by value, `couldGrow`), `recognition.ts` (continuous sessions), `phrases.ts`.
- `src/ui/ask.ts` (speech prompt: settle after "eight…", continuation session, tip with listen button),
  `src/ui/drawPanel.ts` (writing mode, pen widths; input only while a script awaits `next()`).
- `src/world/characters.ts` — gaze, grips, `sit`; key steering glides round corners (`roundCorner`), route
  walks end rather than walk on the spot (`ROUTE_SLIDE_MIN`).
- `src/world/areas/` — `room.ts` (`RoomArea`), `store.ts`, `classroom.ts`, `zoo.ts`, `market.ts`, `gym.ts`,
  `town.ts`.
- `src/game/` — `game.ts` (one controller for every room; `inLevelRoom` drives per-frame updates and gaze;
  `ROOM_PLACES`, `unitsOf`, `lockedWhy`; `pickSlot`/`cancelPick` for counting), `levels/store.ts`, `school.ts`,
  `zoo.ts`, `market.ts`, `gym.ts`, `levels/index.ts` (shop first, then any order; the gym's festival waits for `festivalOpen`),
  `save.ts` (`ms.save.v1`: `store`, `school`, `zoo`, `market`, `gym`), `cast.ts` (+ Mr. Green, Coach Kato).
- Level 4 pieces: `objects/market.ts` (apple, orange, tomato, carrot, egg, milk, basket), vocab words + `round`
  / `oval` shape rules, hand-made hints in `examples.ts`, phrases (what do you want / how many / here you are /
  I want … / one … five, please), `Character.carry()` (basket in the left hand).
- Level 5 pieces: `objects/gym.ts` (soccer ball, basketball, hoop, racket, bat, play balls, goal), vocab words,
  hand-made hints (hoop traced: criss-cross net), phrases (yes, let's / what sport / I like soccer … / let's
  play), ball flights in `levels/gym.ts` (`flight`, `bounceOut`, `makeBall`).
- Scripts: `cast-shots.mjs`, `view-shots.mjs`, `montage.mjs`, `school-shots.mjs`, `pass-shots.mjs` (town with
  the zoo open, students seated, classroom door, Class 4-1 sign).
- Fix-pass pieces: `levels/counting.ts` (count-then-speak state), market `serve` spots + `GREEN_AISLE`,
  `countView` in `levels/market.ts`, `game/doorExit.ts` (door bubble hysteresis), `doorInsideX` in `room.ts`,
  arm clamp + people separation in `characters.ts`, speech timings/status in `ui/ask.ts`, `isSpeechPrefix` in
  `speech/match.ts`. Debug: `MS_SHOTS=<dir>` makes market.spec / the door test in fixes.spec save screenshots.
- Zoo rebuild (2026-11-28): `world/areas/zooLayout.ts` is the single source of every zoo position, camera,
  anchor, climbing node/edge, rope (`ropePoint`), pool and POI (+ `zooLayout.test.ts`); `areas/zoo.ts` builds
  the scene from it; `levels/zooLife.ts` (+ pure `zooLifePlans.ts`) owns all animal motion and the script's
  beats (`zooIntro`, `feedMonkeys`, `feedPandas`, `startZooLife`, also started by `?scene=zoo&fill=1`);
  `RoomArea.follow` + follow camera in `game.ts`; `expandSlotSave` in `save.ts` (old zoo saves fill the new
  anchors with the child's own art); `NavMap` ovals + heap A*. Anchors: 2 elephants, 4 monkeys, 4 bananas,
  2 pandas, 6 bamboo, 5 penguins.
- Town redesign (2026-11-28, e295bd2, live): `world/areas/townLayout.ts` is the single source of the town
  (34 x 23 m neighbourhood, no fountain: shop row on the main street, lane, park, zoo forecourt, schoolyard
  with school + gym, zoo behind its fence) + `townLayout.test.ts`; `town.ts` builds it (district colour
  levels, flowers, lamps, balloons, sports-day flags/banner via `setLife`); town follow camera, 🗺️ map with
  quick travel, townsfolk strollers, town walk speed 2.6 in `game.ts`; `save.ts` `middleOpen` /
  `festivalOpen`; gym `festivalLater`; `scripts/town-shots.mjs` (stages start/middle/festival/done).
- Debug version: `?debug=1` panel (`ui/debugPanel.ts`, `game/debug.ts`, `debugUnlock` in `save.ts`): unlock
  everything, stage presets, finish/reset/go per place, speed, live stats. Checked in a browser.
- Tests: 207 unit (24 files); e2e `fixes.spec.ts` (speech, WASD, pens, gaze, 2 door-exit), `store.spec.ts` (2),
  `school.spec.ts`, `zoo.spec.ts`, `market.spec.ts`, `gym.spec.ts` (visits the market first: Taro regression).
- Testing infrastructure: `tests/support/` contains the reusable machine-wide lock, server identity check,
  renderer probe and kit self-tests. Browser scripts build inside the lock and default to hardware
  Chromium, one worker, port 4181 (worktrees 4281). Tier scripts and the test map are in `AGENTS.md`.

## Testing workflow (2026-11-28)
- Established Tier 1 baseline: 13/13 pass on SwiftShader (509 s) and GPU (361 s, one worker); GPU two
  workers took 201 s with +37% CPU work. These are prior desktop benchmarks, not measurements from
  the infrastructure migration. Two workers qualify when the machine is idle; one remains the default.
- Use `npm run e2e` for functional tests, `e2e:visual` for visual evidence, `e2e:perf` for performance,
  `e2e:full` for all tiers including soak, and `e2e:compat` for explicit SwiftShader compatibility.
  `npm run test:kit` checks the reusable kit without a browser. Run types with `npm run typecheck` and
  unit tests with `npm test`. Every browser run logs the renderer and records `.tmp/test-runs.jsonl`.
- The pen-width screenshot stays in the functional spec because it also checks controls, stored widths
  and undo. No dedicated visual, perf or soak specs currently exist. Draw-call budgets stay functional.
- Pilot checks: `npm run test:kit` passed 7/7 after correcting a harness teardown-order issue;
  `npm run typecheck` passed; `npm test` passed 112/112. Build passed inside both browser commands.
- Wrong-server demonstration: a deliberately different node:http server on 4181 was confirmed before
  `npm run e2e -- --grep="pen widths"`; setup failed immediately with `WRONG_SERVER` (exit 1,
  2.65 s, one worker). That server was stopped. Its run record is in `.tmp/test-runs.jsonl`.
- **Accepted:** `npm run e2e` run outside the worker sandbox, through the lock: 13/13 passed in
  366.8 s, one worker, avg machine CPU 45.2%, renderer
  `ANGLE (NVIDIA, NVIDIA GeForce GTX 1080 (0x00001B80) Direct3D11 vs_5_0 ps_5_0, D3D11)`
  (record in `.tmp/test-runs.jsonl`). Same 13/13 as the SwiftShader baseline. That run predates the
  zoo rebuild, town redesign, market.spec and gym.spec (merged afterwards); those run under the new
  setup on their next routine run.
- Watch item: an earlier run inside a worker sandbox stalled on the final Zoo test and was
  interrupted. It did not recur in the accepted run. If the Zoo test hangs again, rerun only
  `tests/e2e/zoo.spec.ts` before suspecting the migration.
- Codex's sandbox may write the lock folder (`writable_roots` in `~/.codex/config.toml`), so Codex
  runs queue like everyone else.
- Review fix: an error while queued (e.g. Windows EBUSY on a lock file) now retries instead of
  running unlocked. Only an unusable lock folder runs unlocked.

## Label / approach / book pass (2026-11-29; label + approach by Claude, book by Codex via the router, reviewed by Claude)
- Town labels: per-place anchors (`labelAt`, `hotHeight` in `town.ts`), `Game.placeLabels` slides a label
  below the HUD instead of hiding it; school label over the left wing; SCHOOL sign 2.95 x 0.55 m.
- Approach: `Game.walkUpTo` (shared by Taro and every after-talk; ≤ 6 spots / ~12 s), `acknowledgeTalk`
  (click sound, turn + wave), "…" bubble `hud.setApproachBubble` driven by `updateApproachBubble` each frame.
- Book: `objects/bookOpen.ts` (pure `bookOpenPose`, `applyBookOpenPose`, `playBookOpen`, `addBookPages`) used
  by drawing mode (`living.ts`: full drawing as a spine-hinged cover, hidden back/spine/4 sheets) and models
  mode (`stationery.ts` + `registry.ts`). 2.4 s: open 115°, 4 staggered sheets, sheets back, cover shut, settle.
- Evidence scripts: `scripts/label-shots.mjs` (school label at 3 sizes, map, approach bubble),
  `scripts/book-shots.mjs` (both modes posed through the sequence; front / 3q / side / store camera).
- Also: Taro wins over the building behind him on click; town labels hide while a dialogue is open.
- Verification (exact): typecheck clean; 323/323 unit (35 files, incl. `bookOpen.test.ts`); Tier 1 `npm run e2e`
  26/26 (11.3 min, one worker, GTX 1080 ANGLE D3D11) incl. the new afterTalk approach test (it first failed
  on two real bugs: the bubble's `display:flex` beat `[hidden]`, and Taro clicks entering the shop behind
  him; passes after the fixes). Screenshots judged (GPU): school label at spawn (school off screen, hidden),
  yard / gate / door at 1366x768, 1024x640, 800x560, map; "…" bubble over Ken; book both modes at rest
  (drawing unchanged), open, fanning, closing, front / 3q / side / store camera; no page errors.
- Not tested: real Chromebook; the book entrance in a live playthrough (posed via script; store.spec
  plays the real entrance functionally).

## Corrective pass (2026-11-29, Claude directly; see DESIGN_DECISIONS "Corrective pass")
- New Game: `main.ts` calls `Game.resetProgress()` for a played save (fresh save, settings kept, reload).
- Scissors: `objects/scissors.ts` `cutScissorArt` (crossings + least-torn cut, diagonal-sector arms,
  `SnipRange` closed/open per drawing), `MODEL_SNIP` for models mode; tests cover wide open, almost closed,
  diagonal, horizontal, uneven, big handles.
- Speech: `recognition.ts` waits for the previous native recogniser (`closing`), retries a failed start;
  `ask.ts` restarts an instantly-ended empty session once (`autoRetried`).
- Store handoffs say "Here you are."; schoolbag flat again (`cast.ts` `syncTaroBag(..., flat)`,
  `FLAT_BAG_ON_BACK`, `isShell`; `levels/store.ts` `flyIntoTop` vs `dropIntoBag`).
- Window/onlooker: `TownArea.setWindowBroken` + `setOnlooker`, synced in `Game.enterTown`.
- Conversations: `afterTalk.ts` (`REWARDS` with slots, `PLACE_REWARD`, `pickTalk`, `TOWN_TALK`, reactions,
  `OLD_REWARD_IDS`), session in `game.ts` (`talkToAmbient`, town + rooms + hosts), new phrases `iLikePE`,
  `yesICan`, `noICant`; accessories `pencilHat`, `starBadge`, `animalEars`, green `apronColor`.
- Evidence: `scripts/p3-shots.mjs`; e2e `afterTalk.spec.ts` (town talk, host reward once, wardrobe, reload,
  New Game reset); gym.spec checks the onlooker never shows in a cutaway.
- Verification (MacBook, Apple A18 Pro ANGLE Metal, one worker): typecheck clean, 314/314 unit (one-press
  test fails with the fix removed). Tier 1 24/25 (10.1 min); the failure was afterTalk.spec clicking a
  stroller before the follow camera settled (harness), fixed; afterTalk.spec then 2/2. Screenshots judged:
  scissors drawings closed/open (diagonal and uneven close blades and handles together), models scissors,
  flat bags on hooks, outfits (pencil hat, star, green apron, animal ears), window + onlooker. No page errors.
- Not verified: real Chrome recognizer (fake only), Chromebook FPS, wide-open / big-handle scissors drawings
  only in unit tests (out of the screenshot frame), Taro's flat bag on his back (shot caught his front).

## Polish pass 2 + 3D schoolbag / scissors (2026-11-29; slices by Codex via the router, finished by Claude)
- Plans from the user (15-item follow-up + schoolbag/scissors); decisions in DESIGN_DECISIONS 2026-11-29
  "Follow-up polish pass 2". Codex did slices A-F in worktrees (`../ms-p2-*`, branches `polish2-*`); Codex
  usage ran out mid round 2, Claude finished D/E/F (test fixes, flap angle) and merged.
- Entrances: `npcEnter` door → follow walker → stall re-route / logged `enter:fallback:<id>`; staging clears the
  whole route (`stageWalk`, `stage:fallback:<id>` in `game/staging.ts`). Town hotspots open buildings via quick
  travel. Picks take the clicked copy (`takeFromSlot(slot, index?)`, `clickSlot(id, index)`); blockers fade
  (`game/obstruction.ts`). Speech timings in `window.__speechTimings`; complete "…, please" skips the 200 ms hold.
- Grounding: `Character.place` clears a leftover `sit`; feet planted from the lower shoe. `scratch` pose.
  Broken window persists (derived from gym `baseball`), onlooker in front of it. Goal freestanding, backboard
  layers separated, racket clips.
- Any-order restoration: `levels/placeOrder.ts` (`placeNext`, `choosePlace`) used by zoo, gym (4 sports),
  market (4 displays), school (desks / clock+time / letters). Store stays linear.
- After-talks: `game/afterTalk.ts` (exchanges per place, `PLACE_REWARD`), talk session in `game.ts`
  (`afterTalkState`), `ui/wardrobe.ts` (👕), optional save field `rewards { earned, worn }`,
  `Character.setAccessories` (badge, panda ears, hachimaki; yellowHat/apron reused).
- Schoolbag (3D drawn bag since reverted, see Corrective pass): `objects/drawnBag.ts` (`buildSchoolbag` with hinged flap, open 140°),
  `cast.ts` `syncTaroBag` (rebuilt from the saved art whenever Taro is added to a scene). Scissors:
  `objects/scissors.ts` (pivot finder, diagonal-quadrant arms, `snip`, 12° max), models-mode arms + fixed screw.
- Evidence: `scripts/p2-shots.mjs` (run inside the test lock). New e2e `tests/e2e/afterTalk.spec.ts`.
- Verification (this MacBook, Apple A18 Pro ANGLE Metal, one worker): typecheck clean, 297/297 unit.
  Tier 1 on the merged tree 23/24 (10.1 min); the failure, town.spec Taro click (Taro behind the store),
  passed 3/3 alone. Round 1 alone had caught a real `enter:fallback:penny` in market.spec; fixed by slice D.
  afterTalk.spec 1/1. Screenshots judged: hoop, racket clips, freestanding goal, broken window + onlooker,
  store bags (3D, flap open), scissors open/closed in both modes (12 deg snip; faint pivot sliver only
  mid-snip), Taro wearing the drawn bag, player wearing hat/apron/badge. No page errors.
- Not verified: real microphone latency (fake recogniser only), Chromebook FPS, packing scene and
  entrance follow-camera judged only through e2e, not screenshots.

## Polish pass (2026-11-29, implemented by Claude directly; commit c91642f, deployed 2026-11-29)
- Plan from the user (21 items); decisions in DESIGN_DECISIONS 2026-11-29. Live; pre-push: typecheck clean, 250/250 unit, build OK.
- Shared: `Game.takeFromSlot` / `returnToSlot` / `restockSlot` / `slotStock` (displays are stock: market
  counting, store pack for Taro, gym equipment; zoo bananas regrow after 9-16 s); `waitSlot` no longer waits
  for the walk (`walkThen` + `settleArrivals` place walkers when the draw/write panel closes);
  `game/staging.ts` + `Game.clearStage` (NPCs step aside for a scene); `game/cutaway.ts` (+ `Game.cutaway`
  flag in the frame loop) for outdoor beats; `Character.seated`; `audio.glass()`.
- Speech: options never auto-read (`Game.ask` model:false), 🔊 replaces rather than queues, remedial reading
  only for a single sentence and never locks the mic; "Get ready…" until audiostart (fallback 1.2 s).
- Zoo: `levels/zooOrder.ts` (habitats in any order, chooser with cycling ★); elephants 1.34x, pandas 1.25x;
  exhibit-sign posts behind the boards. Town: banner centred over SCHOOL; bus pole below the disc; goal has a
  line net (solid block removed); breakable school window (`SCHOOL_WINDOW`, `TownArea.setWindowBroken`);
  `townLayout.CUTAWAY` staging. HUD: objective Japanese under English (wraps).
- Gym: badminton (racket model, `buildShuttlecock`, net for the rally, `iLikeBadminton`, new racket hint);
  player + Taro rally; soccer/baseball as outdoor cutaways (player scores; player bats, Ken pitches, window
  breaks, nobody comments); no indoor goal (vaulting box + mats); hoop wall brackets; badminton board centred
  under the festival sign; bat bucket centred between board and rack with a wrapping BATS band. Save ids kept.
- Evidence script: `scripts/polish-shots.mjs` (run inside the test lock; serves 4181).

## Verification (exact — 2026-11-29 polish pass, working tree)
- `npm run typecheck` clean; `npm test` 250/250 (new: zooOrder, staging, cutaway staging in townLayout,
  speech start x4 incl. a known-bad check of the mic-press test, badminton matching, hint drawings vs the real
  sketch model incl. a negative case).
- Tier 1 `npm run e2e`: 21/22 passed (11.1 min, one worker, GTX 1080 ANGLE D3D11); the failure was zoo.spec
  asserting play order on `save.steps`, which the save sorts canonically. Fixed to read the `step:` events;
  then zoo.spec + gym.spec 2/2 (178 s, GPU) after also moving the breakable window to the lower row.
- Screenshots judged (GPU): gym layout/board/bucket/hoops/vault, badminton rally (board shows 1 of 3), soccer
  cutaway (ball in the net), baseball cutaway (broken window clear), crates after handoffs (tomatoes 1 of 5),
  zoo animal sizes and signs, banner centred, objective pill two lines. No page errors.
- Not tested: real microphone / Chrome recognition (fake recogniser only); real Chromebook performance.

## Town polish + Taro guide (2026-11-28, committed and deployed 2026-11-29, reviewed and accepted by Claude)
- Taro walks the town from the start; click him (player walks up) or the "Talk to Taro" bubble when near.
  Lines from `game/townGuide.ts` (+ `townGuide.test.ts`): start → store, middle → tap choices of up to three
  open places + "Bye!" (re-points the objective only), festival → gym, done → "We did it!". Conversation
  state in `game.ts` (`taroTalk`, `holdPosition` on `Character` keeps him put while others walk round).
- Scenery placements moved into `townLayout.ts` with clearance checks in `townLayout.test.ts`; benches face
  their paths, bus bench in a paved recess, bikes parallel to the shop fronts (DESIGN_DECISIONS 2026-11-28).
- Gym fix: in `levels/gym.ts` `visit()` the player now walks to the meeting spot *before* the visitor enters
  (the route from the ball cart pushed Ken aside). Why gym.spec passed before this is unexplained.
- New e2e `tests/e2e/town.spec.ts` (2 tests). Talk-bubble button padding added in `styles.css`.

## Verification (exact — 2026-11-28, town polish + Taro; 2026-11-29 pre-deploy: build OK, 223 unit tests pass)
- Full Tier 1 `npm run e2e`: 22/22 passed, 10.7 min, one worker, GTX 1080 ANGLE D3D11 (before the bubble
  padding); after the padding, `town.spec.ts` 2/2 passed (41 s, GPU).
- Taro screenshots judged (1366x768): start (bubble near him, click from a distance → walk up → "Hi! Let's
  go to the stationery store!" / "You need a magic pen!"), middle ("Where do you want to go?" + Classroom /
  Zoo / Supermarket / Bye!), no prompt right after a talk, no page errors.

## Verification (exact — 2026-11-28, town redesign + debug, commit e295bd2, deployed)
- tsc clean; 203 unit tests pass (incl. `townLayout.test.ts`, `progression.test.ts`); build OK.
- Full e2e 19/20 on the first build; the failure was fixes.spec WASD in the store (left-arrow glide 0.3 m
  short) and it passed 3/3 alone on the final build (load flake, not town code). Full suite not re-run on the
  final build (changes since: map framing, people block keys in town).
- Town screenshots judged (`scripts/town-shots.mjs`: start / middle / festival / done, follow camera at
  street, shops, market, zoo, yard, gym, and the map). Old-format saves (no town data) load; labels/stars,
  strollers, flowers, balloons, flags follow progress. In town: W moves 2.0 m north, → moves east; all five
  labels visible on the map; map click on the zoo enters it in ~1.4 s; no page errors.
- Draw calls (map view): start 24, middle 48, festival/done 74.

## Verification (exact — 2026-11-28, zoo rebuild, commit 3756b6b)
- tsc clean; 192 unit tests pass; build OK; full e2e 20/20 pass (12.9 min) on the final build.
- Screenshots judged (`?scene=zoo`, erased and `fill=1`): overview, gate, plaza, each habitat, follow camera.
- Motion sampled 40 s at speed 2: elephants never closer than 2.25 m, never in water/obstacles/outside roam,
  up to 15 m walked; penguins never below the surface outside the pool; pandas no collisions; monkeys
  99.6% of samples on the climbing structures (the rest are jump arcs). Penguin crowding on land after the
  rest-reservation fix: 15/392 sampled frames with a pair < 0.3 m (walk-pasts), was 141/395.
- Old-format completed zoo save (3 monkeys/bananas/bamboo/penguins): every anchor filled with the saved art,
  no ghosts, steps kept, stored save untouched.
- Draw calls (`fill=1`): zoo overview 118 (erased 74), exhibit views 42-72.

## Verification (exact — 2026-11-24, fix pass, commit 941bf4f)
- tsc clean; 155 unit tests pass; build OK.
- e2e, all passing on the final tree: fixes.spec (14 incl. door exits) + market.spec (twice more, stable);
  store (speaking + tap mode), school, zoo; gym.spec (1).
- Harness trust: gym.spec failed with the `npcEnter` `c.stop()` fix removed and passed with it. market.spec
  asserts "Here you are." is refused while counting at 0 (the old flow would pass that check wrongly → fail).
- Screenshots judged: cast holding/giving poses (arms clear of torsos, all six), soccer cart (no dividers),
  Mr. Green staged at the egg fridge facing the player, counting counter, door bubble, town signs (in passing).
- Draw calls (`fill=1`): store 132, supermarket 122, gym 83.
- Speech latency (scripted fake recogniser only): app delay after a clean match 750 → 500 ms; "eight" alone
  3.78 → 3.53 s; wrong final 1.83 → 1.33 s. Real Chrome engine latency unmeasured.

## Known Issues
- Tier 1 with 2 workers (2026-12-12): bike.spec "Hana finishes the loop" and town.spec "middle choices… quick
  travel" (Taro's talk never reached "talking") each failed once and passed alone. Load-related; neither touches
  changed code.
- Mic spam: a classmate's clear English caught by the mic is still a credible transcript and can count as a miss
  (no level meter by decision, 2026-12-08). Unmeasured on a real Chromebook in a classroom.
- afterTalk.spec "Penny stays through the store finale…" fails at the `ken` talk (npc null after 5 s) on 2026-12-08, also on the unchanged eddd1b9; not investigated.
- afterTalk.spec "a click on someone far away": the Taro half fails about 1 in 3 on the MacBook. The strolling Taro
  has walked within talking range, so the talk opens without the waiting bubble the test polls for (the click
  works; the dialogue is up). Test race, not a game fault; fix by re-measuring the distance just before the click.
- townLife.spec sparkles: "no stars while an activity runs" failed about 1 in 2 on the MacBook (also on f5313fd).
  The check now waits for arrival (the tapped star stays while walking, 2026-12-08); watch whether it still flakes.
- townLife.spec owner bench ("Penny sits on the bench") occasionally times out before an outing starts (1 in 7 on
  merged main 2026-12-09).
- town.spec "Taro is available before the store": the player sometimes stands 6 m from Taro (limit 4.5) before the
  click; seen in the 2026-12-05 Tier 1 and 1 in 15 on the pre-merge baseline. A walking Taro, not a regression.
- Bike test ride: the ergonomics close-up crops the rider's head (posed evidence camera only; bike.spec checks framing).
- Town: real Chromebook performance unmeasured; only Taro talks (other townsfolk just stroll); the bus stop
  sign pole still reads as leaning in the follow view (perspective, seen in the Taro start shot).
- Counting camera: the crate and counter are in view but the customer's body hides their basket, so items are
  not seen landing. Fix idea: the customer holds the basket out toward the crate during counting (pose work).
- Concurrent browser suites previously caused CPU starvation and timeouts. All browser runs now go
  through the machine-wide lock; never bypass it or stop another holder. See `AGENTS.md` for test routing.
- The pen's speech bubble covers the canvas's top-left corner (hides line starts there; drawing still works).
- Thin lines read small from the overview camera; drawn desks look spindly.
- Real Chromebook touchpad, microphone and Chrome recognition untested (fake recogniser only).
- market.spec: one `enter:fallback:penny` (Penny's entrance walk missed her spot) in a full Tier 1 run on
  2026-11-30 and again on 2026-12-03; 3 later solo runs passed each time. The recovery lands her on a free spot,
  so play continues. Measured 2026-12-05 alone: 1 failure in 8 runs on commit 13ff063, 1 in 3 on the fix pass.
  Cause not diagnosed (probably a stroller in her path).
- Checkout: the key press reads only faintly from the existing checkout camera (hand at the raised keypad).
- Zoo: penguins can briefly overlap while walking past each other (resting places are reserved).
- Zoo: performance on a real Chromebook unmeasured (SwiftShader only); the scene is ~118 draw calls.
- Deferred: Level 2 timetable; zoo giraffes/fish/ducks; a pool viewing window; birds.

## Codex / Delegated Work
- Summer 2026-12-13: Codex slices "summer story chain" (chain 43e078f7…) and "yukata designer" (chain 5057dd14…) reviewed, accepted (outcomes recorded) and merged into `fs7`. Claude changed the finale gather and the camera after acceptance. Nothing in flight. Worktrees `../ms-fs7-story`, `../ms-fs7-yukata` can be removed.
- Four Seasons refinements 2026-12-13 (`fs7`): all six Codex slices were reviewed, merged and accepted (outcomes recorded). The fixup slice stopped at Codex's usage limit (until about 16:16 local), and Claude finished it. Nothing is in flight. The worktrees `../ms-fs7-{bridge,food,fix,town,finale,fixup}` and `../ms-fs7` can be removed (each has its own `npm ci`, no junctions).
- Spring refinements 2026-12-13: the Codex slices UI, house and story were reviewed, accepted (outcomes recorded) and merged. The approach fix was done by Claude after Codex hit its usage limit during the read-only diagnosis (the limit resets around 01:47). Nothing in flight. Worktrees `../ms-fs6-{ui,house,story}` can be removed (their `node_modules` are APFS clones).
- Spring redesign 2026-12-12: Codex slices "spring story chain" (chain 026e6ff7…) and "eating minigame" were
  reviewed, merged into `fs5` and accepted after browser acceptance. Worktrees `../ms-fs5-story`, `../ms-fs5-game`
  can be removed. Nothing in flight.
- Expansion 2026-12-06: wave-1 Codex slices x-zoo, x-bus, x-book, x-toys reviewed, accepted and merged (worktrees removed);
  wave 2 by Claude. Nothing in flight. Codex usage limit until 2026-12-07 02:40.
- Engineering pass 2026-12-05: four Codex slices (`r-bike`, `r-zoo`, `r-disc`, `r-bus`) reviewed, accepted and merged;
  toys by Claude. Nothing in flight. Worktrees `../ms-r-*` can be removed (their `node_modules` are APFS clones).
  Codex usage: limit hit ~09:00 2026-12-05, Codex said back ~13:48 (not recorded in the router).
- Postgame 2026-12-04: four wave-1 Codex slices merged (worktrees `../ms-pg-*` can be removed; their
  `node_modules` are APFS clones, not links). Codex usage window: reset ~23:10 on 2026-12-04. Nothing in flight.
- Zoo rebuild 2026-11-28: world slice (Codex, SUCCESS) and life slice (Codex; its run stalled when Codex usage
  ran out, output was complete and passing) both reviewed and accepted by Claude; Claude added the penguin
  rest reservation, panda-garden planting and the plaza camera.
- Town polish 2026-11-28: scenery, Taro guide and the gym fix were routed (`.ai/order-*.json`), all
  reviewed and accepted by Claude.
- Corrective pass 2026-11-29 (pushed 2026-11-30): speech startup (Codex, SUCCESS), owner transitions and
  visuals (Codex; both runs stopped when Codex usage ran out, output reviewed and finished by Claude),
  doorway crossings (Claude). Speech and visual slices ran in worktrees, now merged and removed.
- Store refinement 2026-12-03: three Codex slices (toys SUCCESS; graphics and Space/owners unvalidated because
  Codex's sandbox could not write `node_modules` through the worktree symlink), all reviewed, tested and merged
  by Claude. Nothing in flight. Worktrees `../ms-toys`, `../ms-gfx`, `../ms-nav` can be removed (their
  `node_modules` link into this clone, nothing links into them).

## Next Steps
- (2026-12-13) Summer on a Chromebook: paint the lake with a finger, watch the matsuri with every resident (111 draw calls on the A18 Pro) and the fireworks finale for frame rate; draw real fireworks. Follow-ups: batch resident meshes if the matsuri is slow; autumn stories.
- (2026-12-13 fs7) On a Chromebook:
  - draw a bridge with a finger, leaving a gap on purpose, then repair it;
  - watch the finale pull-back and the panorama for frame rate;
  - check the bus driving in from the right.
- The local main clone (`magic-stationery`) is behind origin and has a stale bike WIP that origin supersedes. Pull it before working there.
- (2026-12-13) Judge frames of 1/2/3-floor houses and of the bus passengers getting off. Then, on a Chromebook: paint a river and draw a bridge with a finger, watch the finale and the time-lapse for frame rate, and check the 3-floor house.
- (2026-12-12) Four Seasons spring on a Chromebook: watch the bus-stop panorama with every resident (118 draw calls on
  the A18 Pro); draw a river and a bridge with a finger; play the picnic game by touch. Follow-ups: winter sakura
  twigs, batching character meshes if the panorama is slow, summer stories.
- (2026-12-11) Alphabet Book on a Chromebook: make one volume with a finger and the microphone; check the letter sound
  plays on the first tap.
- (2026-12-11) Four Seasons follow-ups (debug-only): residential yard kit, time-of-day debug-panel control, birds and
  insects, frozen canal in winter.
- (2026-12-09) On a Chromebook: on an unrecognised drawing, press Finish 10 times (no help button, calm bubble).
  Then genuinely change the drawing twice (help button appears), and use "Finish with Help". Repeat with
  a two-character number and with a finger on the touchscreen.
- (2026-12-08) On a Chromebook in a noisy classroom: press the mic 10 times without speaking (cards must not
  appear; read the outcomes in `?debug=1`), whisper a short answer, say a wrong answer three times (cards appear).
- (2026-12-07) On a Chromebook touchscreen: draw a bus body, revise it from the preview, and watch the bus drive in.
- (2026-12-06) On a Chromebook: watch the town with owners out and sparkles for frame rate; choose each Bookstore
  story; confirm a plush species by tapping.
- (2026-12-05) On a Chromebook: draw a bus that fails and fix it; drag the bike seat/bars with a finger; watch the Toy
  Store shelves and the bus door for frame rate.
- (2026-12-04) On a real Chromebook touchscreen: spin the top with a finger, pinch a picture in the page editor,
  draw a bicycle; watch Reading Time and a town bike ride for frame rate.
- (2026-12-04) On a real Chromebook with a microphone: leave a level during a spoken question and come back.
- (2026-12-03) On a real Chromebook with a microphone: make one toy of each kind,
  stop an order midway, enter and leave shops with Space, make a sign with Fill Sign; read the speech summary
  in `?debug=1`. Watch whether Space feels reliable when the child walks up to a door and stops.
- (2026-11-30) Corrective pass committed and pushed to main (Pages deploy via Actions): speech one-press startup + in-memory
  diagnostics (`?debug=1`, `window.__ms.speechAttempts()`), owners inside until the first exit then at
  `OWNER_STATIONS` in town with outdoor rewards, register key presses, pencil hat fit, shared door casings,
  Ken's ball in hand, open hoop nets, Yui "Yay!", doorway tuck/door timing. Tier 1: 27/28 then market.spec
  3/3 (one intermittent `enter:fallback:penny` in the full run). Evidence: `.ai/p4-shots/`. On a Chromebook, read the speech attempt log after a first-press failure.
- (2026-11-29) Label / approach / book pass is live. Polish pass live since c91642f. Play the gym cutaways and the zoo chooser once on a
  real Chromebook (with the microphone: first-try rate and the "Get ready…" → "Listening…" timing).
0. (Done 2026-11-28: town redesign + `?debug=1` committed e295bd2 and deployed; live site checked: town, map, debug panel, no page errors.)
1. (Done 2026-11-28: zoo rebuild committed 3756b6b and deployed. `.ai/` is local delegation scratch — never commit.)
1a. (Done 2026-11-29: town polish + Taro committed and pushed to main; Pages deploy via Actions.)
2. On a real Chromebook: speak the short phrases ("Here you are.", "Do you have a pencil?", "Eight thirty.",
   "I like apples.") fluently and slowly; judge latency and the status line; turn mic off and finish a level.
3. Counting camera / basket pose (Known Issues 1).
4. Then SPEC TODOs in the user's priority order: drawing-recognition reliability, preserving/animating the
   child's drawings, restoration persistence, NPC behaviour polish. No open-ended invention phase.
