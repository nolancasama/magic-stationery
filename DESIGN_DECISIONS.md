# Design Decisions

This file records meaningful product, UX, visual, architectural, or behavioral decisions for this project.

For each significant decision, record:

- Date
- What was decided or changed
- Why
- Previous approach, if relevant
- Rejected alternatives, if useful

Only record decisions that may be useful to understand later.

## 2026-12-15 — Debug seasonal checkpoints use sandbox saves and normal reloads

- **What:** the debug panel groups ordered spring and summer checkpoints, including resumable cinematic
  boundaries. A jump backs up both live saves once, builds a sandbox with the selected stage and prerequisites,
  and reloads directly into Four Seasons Town. Restore recovers both originals (including absent saves); Keep
  discards backups only after an explicit replacement warning and confirmation. The panel identifies sandbox mode.
- **Why:** testers can reproduce a story beat with normal navigation, collision, residents and scenery built by
  the normal load path. Shared fixtures in `src/seasons/testArt.ts` also serve the spring evidence script. Relevant
  existing art is reused; future completion is omitted from an earlier checkpoint's sandbox and remains backed up.
  Beats without a saved boundary use the closest earlier resume point and say so in their labels.
- **Rejected:** in-place stage mutation leaves stale world/runtime state; a separate replay engine duplicates
  story logic and risks different behavior or duplicate permanent objects. Neither is needed for checkpoint replay.
- **Scope:** debug only (`?debug=1`); ordinary play and story behavior are unchanged. Autumn and winter can add
  ordered groups to the same table later. Browser acceptance is delegated to the controller for this change.

Git is the source of truth for detailed code-change history.

> If a future developer or AI could reasonably ask, "Why is it designed this way?", record the answer here.

## 2026-12-04 — Plan review: "Post-Game Shops, Flexible Exits and Toy Store Improvements" (Claude as product lead)

Accepted: the whole direction. What was decided, changed or added:

- **The sports festival is the ending; the Toy Store and the Graphics Shop open after it** (`save.ts`
  `mainStoryDone` / `postGameOpen`, the latter also true with the debug unlock). Both are optional. Work an older
  save already has in them is kept and is there when they open. *Rejected:* keeping a shop open early for old saves
  that had started it (two rules for one door). Coach Kato's banner is now "for my gym", since his festival is over.
- **The announcement** ("Wonderful! You saved Magic Town!" / "But wait! Two more shops need your help!" / "… are now
  open!"), the card, Taro's line and the objective name only the shops that still need help. The card lies over the
  town map, so the child sees where the two shops are; nobody is taken there. A place is announced only by the visit
  that restored it.
- **Every place can be left at any time** with Home or with Space at the door, through one mechanism for all seven
  (`visit.ts`: `Game.runVisit` runs the level; after leaving, every shared wait throws `LeftRoom`, so the script
  unwinds and cannot go on behind the town; `Game.endVisit` clears the room inside the fade). *Rejected:* clearing
  `scripting` and walking out (the old script stays alive); a cancel system per level.
- **Short scenes are not cut in half**: the outdoor games, the badminton rally and the finales run in `Game.hold`;
  a wish to leave then shows "Just a moment!" and is carried out when the scene ends.
- **Ask only when something would be lost**: while a visitor is being helped, or a finished drawing is not placed
  yet. Closing the drawing page asks only when there is ink on it.
- **Coming back** goes on from the last saved step. Where a drawing was already saved, the step resumes at the
  hand-over and nothing is drawn twice. A conversation or a game that was broken off starts again from its beginning.
- **No leave question straight after a scene**: an entry walk ends near the door, and with exits open during levels
  the bubble appeared at once. It now waits until the child has moved.
- **The extra picture is gone from the Toy Store** for all kinds: ask, colour, draw the toy, play. Saved toys with a
  `decoration` still show it. *Supersedes* the optional picture of 2026-12-03 below.
- **Two utility poles removed** at the bakery (x -19.9 and -16.4) with lamps, arms and collision; the wires span the gap.
- **The roof pinwheel turns once the Toy Store is fully restored** (about 1.8 rad/s after a 3 s run-up); the pole stays still.

## 2026-12-03 — Plan review: "Toy Store, Graphics Shop and Store Interaction Refinement" (Claude as product lead)

The user asked Claude to accept, reject, modify or add to their 22-part plan. It replaces parts of the 2026-12-02
overhaul (picture-first toys, kendama handle drawing, soccer ball on the top, sign mode chooser). Implemented in
three parallel slices through the worker router (toy store / graphics shop / Space key + owners), reviewed by Claude.
- **Accepted:** Space to enter and leave; leaving any time between activities and a confirmed Stop during one;
  colour + the child's own toy design mandatory and pictures optional; kendama ball only; top without the soccer
  ball; sign editor opening on the canvas with examples below and Fill Sign; poster-specific carrying; the
  commission in Ms. Mori's classroom; the rooftop pinwheel rebuilt as four separate wedges in front of the pole.
- **Corrected:** the plan's code finding for the owners (missing `TOWN_TALK` entries) only removed their small talk,
  because `pickTalk` falls back to "Hello!"; the indoor blocker was the restored shop's display wait, already
  replaced by `pickSlot(..., { idle: true })`. Tomo and Iro got their own town lines, and an e2e test now proves
  both talk in town, give their reward once and keep talking.
- **Modified:** the optional picture is offered for kite, car and top only (the kendama ball and the stuffed
  animal already *are* the child's drawing, so a second picture added nothing). Recognition never rejects an
  optional picture; it only lets the customer name a match ("A panda! I love it!"). Stopping mid-order is offered
  at step boundaries (menus, drawing panels, minigames), not in the middle of a spoken line. The classroom shows
  the commission (`designs.poster[0]`), never the shop's display choice.
- **Not possible here:** "Chromebook-like performance settings" — this machine runs hardware Chromium only;
  real Chromebook performance stays unverified.

## 2026-12-03 — Space to enter / leave

- **What:** In town, Space uses the same building travel as a click. The nearest unlocked door
  gets a bilingual label within 1.2 m and keeps it until the player is more than 1.6 m away
  or another eligible door is nearer. Inside, Space confirms the existing door bubble.
- **Why:** Children can move between town and rooms without switching to the pointer. A stationary
  player can enter, and a moving player must travel within 60° of the direction to the door.
  The distance band keeps the label steady near the edge of its range. One fresh Space press
  acts at a time, and active dialogue, speech, menus and focused controls keep their own keys.
- **Rejected:** Entering automatically on proximity, which would take children into a shop while
  passing its door.

## 2026-11-23 — The plan review (user plan "Magic Stationery — Restore the World")

Claude reviewed the plan as product lead, at the user's request ("accept, reject, modify, or add"),
and implemented it directly without the router (user instruction). The full verdict is in `SPEC.md` §1.
In short:

- **Accepted:** the core loop, five areas and their vocabulary, forgiving recognition with funny wrong
  objects, restoration as visible colour/movement/sound, persistence, a mic-free path, reusable systems,
  staged delivery, the invention phase deferred.
- **Modified:** own recognition pipeline instead of "a Quick, Draw! model" (below); speech-first with taps
  as the rescue plus a teacher mic-off switch (instead of an equal mic-free choice); automatic placement in
  Level 1 (placement is the Supermarket's mechanic); one drawing fills a display (quantities are Level 4's);
  small custom physics instead of an engine.
- **Added:** truthful yes/no (the answer depends on what has been restored), crayon colour as gameplay and
  as the object's colour, "This is for you." (*Let's Try! 2* Unit 5), live guessing while drawing, the
  living doodle fallback, the drawing help ladder, a touchpad pen mode, adaptive music.
- **Built now:** Stage 1 + Stage 2 (core systems and the complete Stationery Store), and the town with all
  five places; four are "Coming soon".

## 2026-11-23 — Sketch recognition: an own small CNN, not a ready-made model

- **What:** a 4-block CNN (32-64-128-128 → FC 256 → 138 classes, ~12 M multiply-adds, int8 weights,
  ~0.6 MB) trained on Quick, Draw! simplified drawings that the original game recognised, run in plain
  TypeScript on the CPU. Training pipeline in `tools/sketch-model/` (download → build-dataset → train →
  pick-examples → eval-policy).
- **Why:**
  - Google publishes the dataset only; there is no Quick, Draw! inference API.
  - Ten of the plan's nouns are not dataset categories (pen, notebook, ruler, desk, bamboo, orange,
    tomato, milk, egg, tennis ball), so the game needs its own aliases and rules around any model anyway.
  - A small class set chosen for the game (all five levels' words + things children draw for fun +
    scribble/shape classes) is more accurate than 345 classes, and the shape classes give "unclear" a
    real meaning.
  - No ML library (TF.js is >1 MB and would compete with Three.js for the Chromebook GPU).
  - The training rasteriser is the game's own `strokes.ts` + `raster.ts` run under Node, so a child's
    drawing is preprocessed exactly like the training data.
- **Rejected:** ml5.js DoodleNet (345 classes, TF.js dependency, no control over preprocessing or classes,
  model hosted on a CDN that school networks may block); a server API (privacy, network).

## 2026-11-23 — Forgiving decision policy

- Weighted aliases per word (`vocab.ts`): e.g. a pencil may look like a crayon or a marker; an eraser like
  a square. A word is accepted if it is top-1, has ≥ 20% weighted probability, or a strong alias is in the
  top three with ≥ 5%.
- A *surprise* (the wrong thing appears and plays) needs ≥ 38% confidence in a non-shape class. Scribbles
  and plain shapes are *unclear*. Very little ink is not a miss at all.
- The third non-accepted attempt is always accepted "with the pen's help". Every child can finish.
- Why: the plan's "avoid repeatedly rejecting ambiguous drawings". A false acceptance costs nothing; a false
  rejection teaches that a child's drawing was wrong (the sibling games' speech lesson applied to drawing).

## 2026-11-23 — Ruler, notebook, schoolbag

- Ruler: geometric rule (principal-axis aspect ratio ≥ ~3), because the dataset has no rulers. Any long thin
  drawing counts.
- Notebook → the dataset's "book"; schoolbag → "backpack", modelled as a Japanese randoseru (red by default).
- Hint pictures for ruler and notebook are hand-drawn strokes in `examples.ts`; the others are real dataset
  drawings the model recognises confidently (`pick-examples.ts`).

## 2026-11-23 — Colour comes from the crayon, not the model

- The model sees shape only. The drawing's dominant crayon colour tints "tintable" objects (crayons, books,
  the schoolbag …), which preserves something of the child's drawing (plan §4). Magic ink (the default)
  keeps natural colours.
- Yui's crayon task asks for colours by name. A crayon in the wrong colour still goes into the box (it is a
  crayon), Yui says which colour it is and asks again; after one wrong colour the wanted crayon gets a ★,
  after two it is preselected, after three the magic makes it the right colour.

## 2026-11-23 — Speech: classroom rules from the sibling games

Ported from monster-island (`speech/recognition.ts`, `tts.ts`, matcher rules):
- One press = one bounded session (7 s); a matching interim result is accepted at once; only the top
  hypothesis judges (others may only rescue a non-match).
- Miss 1 "try again", miss 2 the sentence is read aloud, miss 3 the cards become tappable. Silence never
  counts; after two silent sessions the sentence is modelled once. Permission/hardware errors, no
  recogniser, or the teacher's *Microphone: Off* go to tap mode at once.
- No voluntary mic-free toggle for students (esl-verbs lesson: most students take it). The teacher switch
  satisfies the plan's "complete without a microphone".
- Matching is by key words with accent/recogniser variants; e.g. "have a pen" is often heard as "happen".
- Yes/no answers are judged for truth after matching: "Yes, I do." about a missing ruler gets "Hmm… I can't
  see a ruler." and a second chance; after two wrong answers only the true answer is offered.

## 2026-11-23 — Rendering on Chromebooks

- Diorama camera (front wall cut away) per place: the whole room is visible, so a touchpad never has to
  steer a camera. Characters walk to what you click (grid A* + string pulling).
- Budget: no shadows (blob shadows), no post-processing, merged vertex-coloured parts, one particle draw
  call; pixel ratio ≤ 1.5, dropping to 1 for good after 4 s under 28 fps. Measured: empty shop 78 draw calls,
  fully restored shop with three shoppers 99 (SwiftShader, 1366×768).
- The 3D view renders every second frame while the drawing panel is open (the panel covers it), leaving the
  CPU to the pen and the live guesses.
- "Erased" is a shader patch on every world material: fade to pale grey by the place's restoration level; a
  colour wave spreads from each restored object. Things the child drew are always in full colour.

## 2026-11-23 — Placement, copies, and the shop coming alive

- One drawing fills its display: the drawn object lands first (its own entrance animation), then the magic
  copies hop out of it into the other places in varied colours.
- Restoration (8 displays) drives: the colour level, wall lamps, the window, the flowers on the plant, the
  sign, and the music layers (music box → bass → melody → percussion).
- Helped customers come back as shoppers who browse the displays and pay at the counter.

## 2026-11-23 — Published before the model was ready; training runs are protected

- The user asked to publish to GitHub Pages while the model was retraining. The first live build ships
  **without** a model file rather than with an untrained placeholder: the game's no-model fallback accepts
  every drawing at once, while a near-random model would reject each drawing twice before the help
  ladder accepted it. `model.test.ts` skips when the model is absent so CI can deploy.
- The first training run (79.9% top-1 / 93.2% top-3 int8 on 138 classes) was lost at export: its
  output folder disappeared from the session scratchpad and the weights were only in memory. `train.py`
  now creates its own output folder, checkpoints `best.pt` after every improving epoch, and can export
  from a checkpoint alone (`epochs = 0`); outputs go to the git-ignored `.tmp/model-out` in the project.

## 2026-11-24 — The child's own drawing is the object (user plan "Preserve and Animate the Player's Actual Drawing")

- **What:** recognition now only decides *what* a drawing is and *how it moves*; the thing that appears in the
  world is the child's artwork itself (`draw/art.ts`: strokes, colours, proportions, wobbles, tightly cropped,
  transparent; `objects/living.ts`: a textured plane with a small vertex shader for swim wiggle, wing flap and
  idle sway). The same object flies from the page into the world (`bringToLife`): no swap at the end.
- **Behaviour by category** (`behaviourOf`): swim, fly, hop, jump, walk, waddle, bounce (sphere physics on a
  proxy radius; the picture rolls), drive, rise, grow; anything else wobble-hops. Drawings mirror to face the
  way they move. Display entrances: spin (pencil, ruler), bounce (eraser), snip (scissors), drop (crayon),
  open/close (book: its width folds), flutter (notebook), hop (schoolbag).
- **Saved:** each display stores its artworks and which one each place shows (`arts`, `src` in the slot save,
  validated by `sanitizeArt`); a reload rebuilds the child's drawings. Saves from before this change fall back
  to their saved lines in magic ink.
- **Modifications to the plan:** long thin drawings (pencil, crayon, ruler) are rotated upright to stand in
  their display — a rotation only. Copies that fill a display are copies of the child's drawing (taking turns
  if they drew several). The faint ghost outlines of missing things stay (a hint effect). When Yui's crayon is
  the wrong colour three times, the pen's magic recolours that crayon's strokes (the only edit to artwork).
- **Premade models are kept, not deleted (user instruction):** `?models=1` (`game/config.ts`) switches back to
  the original models, tints and entrances, unchanged.
- **Measured:** fully restored shop in drawing mode 109 draw calls (models mode 99) at 1366×768 SwiftShader.
- **Rejected:** image-to-3D generation (too heavy for Chromebooks); a white sticker border/fill around drawings
  (it changed the child's style; the old "living doodle" did this).

## 2026-11-24 — Filled drawings, colouring in, and mechanics on the child's own objects (user questions)

- **Auto-fill (user preference over transparent):** closed areas the child leaves empty get a soft tint of
  their own main line colour (`fill.ts` `softTint`, 60% towards white); outside the drawing stays
  transparent. Lines are thickened 1.8× in the fill mask so small gaps still close; fills tuck under the
  lines (`growIntoLines`) so no gap shows. Recognition ignores fills (strokes only).
- **Colouring in:** a 🎨 Fill tool (paint bucket) in the draw panel: tap inside a closed shape to fill it
  with the selected crayon. Saved as seed points (`fills`), so it survives crops, upright rotation, saves
  and reloads, and Undo steps strokes and fills in order. Taps outside the drawing are refused ("Tap
  inside a closed shape!") — fills never paint a background. The child's fills win over the auto-fill.
- **Mechanics on player art:** `buildLiving({ hinge: true })` splits the drawing into two halves sharing one
  texture, hinged at the middle. Scissors: the halves swing open and shut (snip); book: the halves fold
  like covers. Fish wiggle, bird flap, ball roll and the rest remain whole-drawing motion + shader
  deformation. No body-part detection.
- Icon: 🎨 rather than 🪣 (U+1FAA3 renders as an empty box on some systems).

## 2026-11-23 — Level 2, the Classroom (built directly by Claude at the user's request)

- **What:** Ms. Mori's classroom. (1) "Good morning!" (2) Draw a desk and a chair; the magic fills four
  places. (3) Write 12, 3, 6 and 9 on the blank clock; the child's handwriting stays on the clock, the magic
  adds the other numbers and the hands. (4) "What time is it?" → "It's eight o'clock." (5) Ms. Mori says the
  ABC and stops at four blank cards; the child writes d, g, m, t. (6) Ken, Yui and Taro arrive ("Good
  morning!"; Taro wears the schoolbag the child drew in the shop), the clock reaches 8:30 ("It's eight
  thirty."), the school chime rings. The School opens once the shop is finished (the pen comes from Level 1).
- **Why:** *Let's Try! 2* Unit 4 (What time is it?) and Unit 6 (lowercase alphabet) with greetings, in a
  place every child knows. Writing is the level's new mechanic, the way drawing objects was Level 1's.
- **Time answers are truthful** (like yes/no in Level 1): the child reads the clock; a wrong time gets a hint
  about the short or long hand and a second chance; after two misses only the right sentence is offered.
- **Deferred:** the timetable from SPEC §5 (school subjects are *Let's Try! 2* Unit 7 territory and would make
  the level long); free placement of desks (still the Supermarket's mechanic).
- **Rejected:** writing all twelve clock numbers (tedious; four teach the clock layout); letters chosen at
  random (d/g/m/t are distinctive in print and cover ascender, descender and x-height shapes).

## 2026-11-23 — A second small CNN for written characters

- **What:** `public/models/glyph-model.bin`, same architecture/format/runtime as the sketch model, 63 labels
  (0-9, a-z, A-Z, scribble). Trained on UJI Pen Characters v2 (real pen strokes, writer-independent split)
  plus EMNIST ByClass thinned to one-pixel skeletons and traced into strokes, all rasterised by the game's
  own pipeline (`tools/sketch-model/build-glyphs.ts`). Policy in `src/recognition/glyphs.ts`: constrained to
  the asked character; the other case and look-alikes count (D for d, l/I for 1, g/q for 9); a confident other
  character is named ("That looks like b!"); the third attempt is accepted with the pen's help.
- **Why:** Quick, Draw! has no letters or digits, and the object model must never be asked to read them
  (SPEC §1). Same runtime means no new dependency and the same Chromebook cost (~0.4 MB, tens of ms).
- **Rejected:** template matching ($P recogniser) — no training, but weaker on children's variation and no
  calibrated "other letter" signal; EMNIST images used directly — scanned thick strokes do not look like a
  touchpad line, so they are thinned and redrawn with the game's pen instead.
- **Hint characters are hand-made** in the print style of Japanese elementary worksheets (single-storey g,
  t with a crossbar), not picked from adult handwriting; the panel shows worksheet lines while writing.
- **"12"** is written as two digits side by side on one page; strokes are grouped by horizontal overlap and
  each digit is judged on its own.

## 2026-11-23 — One controller for every room

- **What:** `world/areas/room.ts` (`RoomArea`: scene, nav, slots, writing spots, door, host spot, views) is
  implemented by the shop and the classroom; `Game` keeps `room`/`place` and all helpers (drawFor, restore,
  npcEnter, surprises, ambient life) work in whichever room is active. The save gains a `school` section
  (steps, slots, glyph art); old saves load unchanged.
- **Why:** levels 3-5 reuse the same helpers; a second copy of the controller per level would drift.
- **Rendering budget:** the clock face and the 26-card alphabet strip are each one canvas texture with the
  child's handwriting painted in (not 26+12 meshes).

## 2026-11-23 — Fix pass (user plan "Bug Fixes, Movement Improvements, Speech Recognition, and Unfinished Work")

Built directly by Claude at the user's request. Verdict on the plan: accepted, with these modifications.

- **Slow "eight … thirty" was a logic bug, not only endpointing.** The prompt accepted any matching interim
  result at once, so "eight" (before the pause) matched "It's eight o'clock." and the truth check then called
  the child wrong. Now: (1) a match that could still grow into another option (`couldGrow`: "eight" when
  8:30 is offered) waits for 3 s of quiet; (2) listening is continuous and all segments are joined; (3) if a
  browser still ends the session after "eight", one continuation session is started and the parts joined;
  (4) times are judged by value (`parseTime`: "8:30", "8 30", "830", "eight-thirty", "ate thirty", 7:15,
  10:45, 12:00), not by key words; (5) a tip with a listen button ("Try saying 'eight thirty' together.")
  appears only after a wrong attempt; taps remain the rescue. Rejected: tuning browser silence thresholds
  (not configurable in Chrome's recogniser).
- **Movement:** WASD + arrows, camera-relative (W = away from the camera), smooth acceleration and stopping,
  sliding along furniture, other people block a key-driven player; allowed exactly when clicking the floor
  is (never while drawing, speaking or in a scripted scene). Click-to-move kept unchanged. The diorama
  cameras are fixed, so no camera follow or clipping issue arises.
- **Gaze:** `Character.lookTarget` turns the head first (up to ±0.8 rad, with pitch) and the body only when
  the person is further round than `bodyTurn` (host 1.15 rad), so small moves never spin anyone; the host
  returns to her working direction after 1.5 s without a conversation. The speaker (or the person just
  spoken to) and the host watch the player; the player looks at whoever is talking.
- **Held items:** one grip rule (`Character.hold` + `GRIPS` per item): across the fist, perpendicular to the
  forearm, gripped a set fraction along the item (pencil 0.32, ruler 0.14, magic pen tip forward). Fixes
  items running up inside the arm. The magic pen is now re-attached after a reload (it was lost).
- **Accessories:** under a hat only a short fringe tucked under the brim is built and spiky hair becomes
  side spikes (no hair through the crown); the yellow hat's brim sits at its crown's rim. Glasses are fitted
  to the head radius: rims clear of the eyes, turned with the face's curve, a bridge, and temple arms that
  bow outside the cheeks to the ears.
- **Shop:** the notebook board faced the back wall (rotation sign); now it faces the customers, with a back
  support and a front ledge carrying the label (the sign no longer passes through the table). Notebook
  drawings lean at the board's slope.
- **Z-fighting at doors:** the door jamb ended exactly at the wall's end (z = 1.0) with coplanar faces; the
  jamb now wraps 2 cm past it (shop and classroom). Fixed at the geometry, no polygon offsets.
- **Class 4-1 sign:** centred over the door opening above the lintel, on both faces of the wall; the bell
  speaker moved beside the door.
- **Pen widths:** thin 5 / medium 9 (the original) / thick 16 / extra 26 canvas px, buttons in the panel's
  empty bottom-right corner showing their own line, the selected one marked. Width is per stroke, kept in the
  saved art (`ArtStroke.w`, only when not the default, so old saves are unchanged) and used by every renderer
  (living object, album, fills). Recognition uses only the points, so it is unaffected.
- **Level 2 finish:** "Sit down, please." — the students sit (new `sit` pose) and stay seated on return.

## 2026-11-23 — Level 3, the Zoo (built directly by Claude; the user chose the next level over more testing first)

- **What:** Mr. Oka's zoo: four enclosures (elephants with a pool, a monkey tree with a feeding stump, a panda
  garden, a penguin pool with ice floes), a visitors' path, a gate. Draw an elephant (they walk and spray
  water), Yui: "Do you like elephants?"; monkeys (hang and swing in the tree) and a banana (they eat it);
  a panda and bamboo (they munch); penguins (waddle and dive into the pool), Ken: "Do you like penguins?";
  the player asks Mr. Oka "What animal do you like?" and answers Taro "I like ___." Opens once the
  classroom is finished.
- **Why:** *Let's Try!* "Do you like …? Yes, I do / No, I don't" and "What animal do you like? I like …".
  "Do you like …?" is the child's preference, so both answers are right (unlike the shop's truthful
  "Do you have …?"), and the asker answers back ("Me too!" / "Oh! I like elephants!").
- **Life:** every restored animal runs its own loop while the player is at the zoo (elephants walk + spray,
  monkeys swing and hop, pandas rock and munch once bamboo exists, penguins waddle and dive), reusing the
  living-drawing behaviours with each pen as the roam area.
- **Bamboo** is not a Quick, Draw! category: the long-thin rule (like the ruler) plus partial credit for
  line / palm tree / tree / grass; hand-made hint with leaves kept tight so the hint itself passes the rule.
- **Deferred from SPEC §5:** giraffes, fish, ducks (four species keep the level a class-period long).

## 2026-11-24 — Verification pass: the zoo stood frozen, table corners held the player

Found by the first complete e2e run of the fix pass and the Zoo (built directly by Claude, continuing the
user's "Claude directly" work).

- **Rooms are "any level room", never a list of names.** `Game.update` updated rooms and characters only
  for `"store" || "school"`, so in the zoo nobody moved: the level script waited forever on the player's
  first walk and the zoo could not be played. Gaze had the same list. Both now use `inLevelRoom`
  (`area` is set and is not the town), so a new level cannot be left out.
- **Key steering glides round corners.** It tried the full step, then each axis alone. Against a table's
  rounded corner the axis steps were blocked or almost zero-length, so a child holding one arrow key
  stuck there. Now an axis slide must carry ≥ 25% of the step; otherwise the step is tried turned by up
  to ~70° either way (smallest turn first, shortened by its cosine). The player glides round convex
  corners and round people met at an angle; walking head-on into a wall or a person still stops (every
  turn is < 90°, so it still points into them).
- **Route walks cannot walk on the spot.** A route "slide" must carry ≥ 5% of the step, else the walk ends
  there. A zero-length slide used to count as a move, so a blocked walk could run forever and hang the
  script awaiting it.
- **Rejected:** circle-against-rectangle push-out (needs obstacle geometry in `Character`, which only has a
  boolean `collide`); the turned-step search gives the same feel with the existing interface.
- **E2E lesson:** Chromium 153+ has a native unprefixed `SpeechRecognition`, which the game prefers, so a
  test's fake recogniser must replace both names. The earlier "hang" was the real recogniser hearing
  silence in a headless browser; the game itself answered "I didn't hear you" correctly.

## 2026-11-24 — Level 4, the Supermarket (built directly by Claude; the user: "no tests for this session just make levels")

- **What:** Mr. Green's supermarket (SPEC §8): a checkout, a dairy fridge, a bread shelf, fruit and vegetable
  stands. Customers (Ken, Yui, Taro, Ms. Penny) come in with baskets; the child asks **"What do you want?"**,
  draws the food if its crate is empty, asks **"How many?"**, clicks the crate once per item (each hops into
  the basket, counted aloud) and says **"Here you are."** Last, the child shops: "I want ___, please." /
  "___, please." … "Thank you."
- **Why:** *Let's Try! 2* Unit 7 (What do you want?) with numbers and colours. The child says both sides: the
  questions as the shop helper, the answers as a customer. Counting into a basket is the level's new mechanic
  (placement and quantities were kept for the Supermarket since Level 1).
- **"Here you are." is the done signal:** the prompt stays open while the child clicks the display
  (`Game.pickSlot`: waits for display clicks without walking or moving the camera; `cancelPick` when they
  speak). Too few → the customer repeats the number; one too many hops straight back; after three short
  tries the magic counts out the rest (every child can finish). The customer's "Three, please." is shown in
  the prompt as well as spoken (grade-4 listeners).
- **Orange or tomato is the crayon's call:** neither is a Quick, Draw! category. Any round drawing counts
  (shape rule `round`, aspect up to ~1.5, plus round-ish labels); the dominant crayon decides. Red and round
  when an orange was asked → "that's a tomato!"; the wanted crayon gets a ★, then is preselected, then the
  magic recolours the drawing (the rule of Yui's crayon task). Egg: `oval` rule (aspect ~1.1-2.0) or a circle.
  Milk: a gable-top carton reads as a house to the model (the hint scores 92% house): aliases house, cup,
  mug, square; its hint shows from the start.
- **Answers are judged by the item or number word alone** ("Apples, please." and "Three, please." are
  correct answers); the questions need both key words (what + want, how + many). Number variants include
  recogniser homophones (to/too, for, tree/free).
- **Hint drawings are hand-made** (the dataset files are no longer on this PC), checked with the game's own
  model: apple 99%, carrot 100%, milk → house 92%; orange, tomato and egg pass their shape rules.
- **People carry baskets:** `Character.carry()` hangs an object from the left hand, kept upright whatever
  the arm does (an exact counter-rotation, Euler order ZYX), the same size for children and adults.
- **Places are lists, not names:** `ROOM_PLACES`, `unitsOf` and `lockedWhy` replace store/school/zoo
  branches in the town labels, colour levels and locked messages.
- **Rejected:** a red "orange" restoring the tomato crate instead (fun, but steps would complete out of
  order); hiding the number (too hard by ear alone at grade 4); a Done button for the basket (speech is the
  done signal); ceiling lamps over the stands (they hung between the camera and the crates).
- **Not run yet (the user's instruction, this session):** no test or playthrough has executed this level;
  only the room was judged from screenshots (erased, restored, the stands, the fridge, the checkout).

## 2026-11-24 — Level 5, the Gym, and the end of the game (built directly by Claude; no tests this session)

- **What:** Coach Kato's school gym on sports-festival day (SPEC §9): a ball cart, a ball rack, two backboards
  whose hoops are a display, a racket wall, a bat bucket, a soccer goal. Ken kicks the child's soccer ball into
  the goal, Yui shoots through the traced hoop, Taro and Coach Kato rally with the child's rackets, Ken hits a
  home run with the child's bat; then everyone from the town comes in and the player opens the festival with
  **"Let's play!"** — the whole town is restored.
- **Why:** *Let's Try! 1* Unit 5 / *Let's Try! 2* Unit 2 — "Let's play ___!" "Yes, let's!", "Do you like ___?",
  "What sport do you like?" "I like ___." The level's mechanic is the child's equipment in use: real arcs,
  bounces and rolls (small targeted flights in the level script rather than the free "bounce" behaviour, so
  a kick reaches the goal and a shot drops through the ring).
- **Hoop by guided construction:** the hoop is traced from a stencil shown from the start (help 2). A ring with
  a criss-cross net reads as a "basket" (99%); the first hint, a square grid net, read as a "calendar" (91%) and
  was replaced.
- **Forgiving words:** soccer ball and basketball accept any round drawing (`round` rule), the bat any long
  thin one (`longThin`), the racket also a lollipop shape. Sports answers are judged by the sport word alone.
- **Finale:** the guests (Ms. Penny, Ms. Mori, Mr. Oka, Mr. Green) enter through one held-open door; balls
  bounce up all over the gym; the town announcement thanks the player and invites them to revisit any place.
- **Rejected:** a volleyball net and a stage (cluttered the diorama; the rally reads without a net); ceiling
  equipment between the camera and the court.
- **Not run yet:** like Level 4, no test or playthrough has executed this level; the room was judged from
  screenshots (erased, restored, hoops, racket wall, goal, ball cart).

## 2026-11-24 — Fix pass: basket loop, speech latency, arms, crowding, doors, Taro, signs (routed; Codex implemented)

- **Basket "My basket is empty" loop — count first, then speak.** Root cause was the design, not a race: the
  "Here you are." prompt opened while the child also had to click the crate N times, so a child who spoke first
  got count 0 → "My basket is empty!" until the magic filled it on the third try. Now counting and speaking are
  two phases: a visible "n / N" counter while clicking, the prompt opens only when the basket is full, so the
  first valid "Here you are." always advances. Idle 8 s → the customer says "Click the apples, please!"; a
  second idle → the magic pen counts the rest. Pure state in `levels/counting.ts`.
  *Rejected:* keeping the simultaneous prompt and auto-filling on speech (removes the counting lesson).
- **Grocer serves from behind/beside the display:** per-slot `serve` positions in the market area data; Mr.
  Green walks the aisle behind the checkout (`GREEN_AISLE`) to reach them.
- **Speech:** measured with the scripted recogniser, the app added ~750 ms after a clean match; now ~500 ms
  (success hold 450 → 200 ms, endpoint 1500 → 1000 ms). Settling after a prefix ("eight…") only when a longer
  valid option exists; a recognised sentence prefix keeps listening (pauses are not misses). Status line:
  Listening… / I hear you… / Great! / Try again!. Session-id guard: one resolution per prompt. Real Chromebook
  engine latency is not measurable here and is likely most of what remains.
- **Arms:** one shared clamp keeps each arm outside the torso using the rig's own shirt/waist/skirt geometry
  and held-prop bounds (no blanket widening; rest poses stay close). Tested for every cast member and pose.
- **People don't overlap:** lightweight O(n²) separation inside `characters.ts` (≤ ~10 people): walkers steer
  round others, late arrivals at a shared spot stop at a free point, standing overlaps ease apart through
  collision-checked steps; the player and seated people are never pushed; personal space ≤ 0.83 m so
  conversations at ~0.85 m are untouched. *Rejected:* a physics engine (Chromebook cost).
- **Leaving by the door:** click the door (walk there if far) or walk up to it → "Do you want to leave?" Yes / No,
  with hysteresis (No keeps it shut until 1.6 m away). Yes uses the 🏠 handler. Only when no level script is
  running (the 🏠 already refuses mid-level), never while drawing or speaking.
- **Taro invisible in the gym:** a route left over from the supermarket resumed when his doorway walk ended and
  stranded him at the outside spawn. `npcEnter`/`npcLeave` now stop any pending movement first (shared fix for
  everyone who moves between rooms); the camera frames the visitor before dialogue.
- **Town signs** derive position from their facade; supermarket facade raised and gym fascia deepened to fit.
- **Soccer cart:** internal dividers removed; wire bars on the long walls only; ball anchors refitted inside.

## 2026-11-28 — The zoo rebuilt as a 24 x 18 m park (plan reviewed by Claude; layout by Claude; scene and animals routed to Codex)

The user's plan: the zoo (9.4 x 6.4 m, four 2.2 m pens in a row, elephants in 2.15 x 2.45 m) felt like display
pens. Accepted with these changes and additions:

- **One layout file is the contract.** `src/world/areas/zooLayout.ts` holds every position, size, camera,
  anchor, climbing node, rope and pool as plain data; the scene (`areas/zoo.ts`) builds exactly those
  structures and the animals (`levels/zooLife.ts`) move on exactly those numbers, so climbing and swimming
  line up by construction. `zooLayout.test.ts` checks reachability, clearances and spacing (it caught a
  watering hole that walled off the back of the elephant habitat; the pond now lies against the west fence
  with a 1.5 m way past it). *Rejected:* scaling the old coordinates; positions spread over three files.
- **Layout:** elephants on the whole west side (7.15 x 12.65 m, about twice any other habitat), a monkey
  island in a moat at the back centre, the panda garden back right, the penguin pool east beside the gate;
  a promenade along the front, a loop of paths round a central garden (four beds, a fountain), a back path
  and a side overlook. Paths are the corridors between habitats and raised beds, so routes follow them
  without a path-cost map; collision stays rectangles plus ovals.
- **The gate stays in the east fence** (near the front), like every room's door. *Rejected:* a front-centre
  entrance (a second door orientation through the shared door/NPC/exit code of every room, and an arch
  between the diorama camera and the zoo).
- **Saves:** saves keep drawings and per-anchor tints, never positions, so saved animals appear in the new
  habitats by themselves. The habitats hold more animals (4 monkeys, 4 bananas, 6 bamboo, 5 penguins); an
  older save is expanded on load (`expandSlotSave`, zoo only) with copies of the child's own drawings. The
  stored save is not rewritten; format and key unchanged.
- **Bigger drawn animals:** elephant drawings 1.9 x 1.5 m (were 1.1 x 0.9), pandas 0.85 m, bamboo 1.5 m; a
  toy-sized elephant in a big habitat looked lost. The drawing itself is never replaced or restyled.
- **No bamboo decor in the panda garden:** the level asks the child to draw bamboo, so their bamboo is the
  grove (six stalks in three clumps). The garden gets low walk-through planting instead.
- **Behaviour:** elephants follow a weighted activity loop on their own nav map (drink and spray at shores,
  mud bath, hay rack, shade, come to the visitors, greet each other) and keep >= 2.1 m apart by reserving
  destinations; monkeys move only along a climbing graph (walk, climb, branch, swing on ropes, hang-walk the
  rope bridge, jump), one per node; pandas wander slowly, rest long, munch at the clumps; penguins waddle,
  use ramps or the dive rock, swim at the surface inside the convex pool (the opaque water hides the rest)
  and reserve resting places so they do not stand on each other. Animals billboard to the camera every
  frame (flat drawings, moving cameras). The script awaits capped "beats" so each line matches what is seen
  ("they're spraying water", "they can swim", feeding, munching).
- **Follow camera only in big rooms:** `RoomArea.follow` (the zoo) makes the camera follow the player while
  they walk freely; any scripted focus takes over. A click that passes through a habitat's click box onto a
  path walks there (big rooms only). Small rooms are unchanged.
- **People:** Mr. Oka walks to each exhibit when the child clicks it and faces the player when he speaks;
  Yui appears on the path beside the elephants instead of walking 20 m from the gate; Ken and Taro come in by
  the gate (it is next to the penguins and the plaza). After the zoo is restored Mr. Oka does keeper rounds;
  visitors linger 4-8 s at exhibits. *Rejected:* a new zookeeper character (a new cast model for little gain).
- **Engine:** nav ovals; A* on a binary heap with a gallop string-pull (gate to far corner well under 5 ms);
  shortcuts keep the full clearance radius. The colour wave reaches the far corners of big rooms. One
  foliage material sways, water shimmers in the shader; no new lights or shadows.
- **Not done:** a viewing window into the pool, birds, a path-cost map, giraffes/fish/ducks (still deferred).

## 2026-11-28 — The town redesigned as a neighbourhood; free middle (plan reviewed and built directly by Claude)
- **No fountain, no hub.** The town is a 34 x 23 m walkable neighbourhood (was 21 x 16 round a fountain plaza):
  a shop row on the main street (houses, Stationery Store, a café-house, Supermarket, houses), a lane north
  past a little park to the zoo forecourt and the school gate, the school and gym behind a schoolyard with a
  running track, the zoo behind its fence at the north-west edge (giraffe over the fence), a small shrine
  where the lane ends. `townLayout.ts` holds every position (as `zooLayout.ts` does for the zoo);
  `townLayout.test.ts` checks reachability, 2 m paths, building gaps, door aprons and an open 10 x 4 m
  festival area. *Rejected:* spreading the old five buildings round an empty centre; a bigger monument.
- **Every building faces south (the camera).** Signs read from every view; no more buildings turned to a
  centre. *Rejected:* keeping rotated buildings (signs seen edge-on from a follow camera).
- **Follow camera + map.** The town camera follows the player (clamped so the world's edge stays out of
  view); the 🗺️ button shows the whole town, and clicking a place on the map goes straight in (quick travel).
  Walking pace in town is 2.6 m/s (rooms 1.7); the farthest walk is under 34 m. *Rejected:* a separate
  teacher shortcut menu (the map does it); one fixed overview camera (everything far away).
- **Progression: mandatory start, free middle, mandatory ending.** The shop first (pen + Taro); then the
  classroom, zoo, supermarket and gym are all open in any order. The gym's equipment steps play any time;
  the sports festival (the game's ending) waits for the classroom, zoo and supermarket (`festivalOpen`);
  before that Coach Kato asks the child to come back. The town objective is "Choose a place to help!"
  (open, unfinished places get a yellow ring on their labels), then "Go to the Gym for the sports
  festival!". *Rejected:* keeping the fixed chain. Saves: only unlock rules changed; old saves open at
  least what they had; nothing positional is saved for the town.
- **The town comes back to life.** Districts have their own colour levels (shops = store + market, campus =
  school + gym, zoo, streets = whole town); flower beds bloom, townsfolk appear in restored districts (Taro on
  the shop row, Ken and Yui in the schoolyard, Mr. Oka at the zoo gate, Mr. Green at his fruit stand, Coach
  Kato in the yard), balloons go up at the zoo gate, sports-day flags and an "SPORTS DAY うんどうかい"
  banner go up when the festival is ready. The game's "matsuri" is the existing sports festival (undōkai).
- **Japanese-street details, kept light:** utility poles with wires and lamps (short, few: they stood in
  front of the shop signs), a crosswalk, vending machines, bicycles, a bus stop, gable-roofed houses, sakura.

## 2026-11-28 — Debug version (`?debug=1`)
- The user wanted to unlock anything for testing. A panel (`ui/debugPanel.ts`, presets in `game/debug.ts`)
  unlocks everything (`debugUnlock.all`, kept in `ms.debug.unlock`, read only with `?debug=1`), jumps to a
  stage, finishes/resets a place, quick-travels, sets speed, shows live stats. Stage changes write the normal
  save and reload with `&go=1` (title skipped). *Rejected:* a separate debug build (one URL flag works on the
  deployed site too); editing state live without reload (every room rebuilds from the save on entry anyway).
## 2026-11-28 — Machine-wide testing workflow pilot

- **What:** browser tests now default to hardware-accelerated Chromium (new headless), with SwiftShader
  reserved for explicit compatibility runs or machines without a usable GPU. The renderer is probed and
  logged on every browser run; the Chromebook-size viewport remains 1366 x 768 at device scale factor 1.
- **Tiers:** functional tests live in `tests/e2e/`, visual evidence in `tests/visual/`, performance tests in
  `tests/perf/`, and long-running checks in `tests/soak/`. The full-regression script runs all tiers.
  Triangle/draw-call budgets stay functional. The pen-width test also stays functional: its screenshot
  accompanies assertions for width selection, stored stroke widths and undo.
- **Isolation:** every browser script acquires a machine-wide FIFO lock before building. The reusable
  Node-built-in-only kit records a holder heartbeat, recovers stale holders/tickets, bounds only a waiter's
  waiting time, and records run duration, machine CPU, worker count, exit code and renderer in
  `.tmp/test-runs.jsonl`. Nested invocations share the held lock. A waiter never terminates another run.
- **Server identity:** port 4181 (4281 in a git worktree; `PREVIEW_PORT` overrides) is checked against the
  current local `dist/index.html` before browser setup. This guards `reuseExistingServer: true` against
  another checkout or an old build. An explicit external `BASE_URL` skips that local identity check.
- **Established desktop benchmark, not rerun for this migration:** Tier 1 passed 13/13 on SwiftShader
  (509 s) and the NVIDIA GTX 1080 (361 s, one worker). GPU two-worker execution took 201 s (-44% wall
  time) with +37% CPU work and identical results, meeting the machine-wide eligibility thresholds.
  One worker remains the default; two are allowed only when the wrapper's machine CPU sample is at
  most 30%, and the worker count is capped at two.
- **Rejected:** retaining SwiftShader as a Chromebook proxy. The same Monster Island start-area scene
  runs at 6.9 FPS on SwiftShader versus 101 FPS on the GTX 1080; a Chromebook iGPU is far faster than
  SwiftShader. Desktop GPU figures still do not establish Chromebook performance. Draw-call and
  triangle budgets remain the renderer-independent guard until the real device is measured.
- **Why:** serialize heavy work across agents, fail quickly on the wrong preview server, and run only
  the tier a change needs. The self-contained `tests/support/` kit is intended to be copied unchanged to
  sibling games; machine-wide policy remains `C:/Users/nolan/.claude/testing/TESTING_WORKFLOW.md`.

## 2026-11-28 — Town polish: scenery clearance and Taro as an optional guide

- **Taro walks the town from the start** (previously only after the store was restored), so his
  "Let's go to the stationery store!" directions can reach a new player. Click him (the player walks up
  first if far) or use the "Talk to Taro" bubble when standing near him. His lines come from
  `game/townGuide.ts`, derived only from `middleOpen` / `festivalOpen` / `placeProgress` / the gym's
  `festival` step, the same stages as `Game.nextPlace()`: start → store; middle → "Where do you want to
  go?" with tap buttons for up to three open, unfinished places plus "Bye!" (a pick only re-points the
  objective pill/marker: a suggestion, never mandatory, no save field); festival → gym; done → "We did it!".
  Tap-only choices: no speech, no wrong answers, so the town never becomes another quiz.
  Rejected: a spoken place-name answer (adds a recognition step to an optional chat).
- **Scenery positions live in `townLayout.ts`** (shrine, torii posts, zoo giraffe and greenery, bus sign,
  bus recess) and `townLayout.test.ts` checks placement from that data alone: trunks vs footprints,
  canopy discs vs buildings (visual clearance, separate from movement clearance), the torii approach and
  a plan-view giraffe sightline, bikes vs houses and the pavement route, bench facing (`benchFacing`) vs
  each bench's path, the bus-sign collider, overlaps between large scenery. Rejected: a general geometry
  solver.
- **Moves:** the tree standing in the shrine and the sakura on the school's west wall went to flanking /
  behind-school spots; zoo greenery thinned around the giraffe. The bus-stop bench moved into a paved
  recess south of the far pavement (the only place `BOUNDS` grows; the rest of the strip is blocked) and
  faces the road; the sign post has its own 0.12 m collider. The three bikes park parallel to the
  shop-row fronts (x -4.35, 2.5, 12.8) and their whole geometry now rotates with the heading, matching
  the collider. All four benches face their path: the store-rear bench had faced away from it, and the
  three others faced their hedges.

## 2026-11-29 — Polish pass: visible stock, free zoo order, draw at once, staging, badminton, outdoor sports

Requested by the user as one combined plan. Claude reviewed the plan and implemented it directly (the user
said "no router"; the router had also found no worker available).

- **Displays are stock.** `Game.takeFromSlot` hides one display copy and hands back an identical stand-in
  (same drawing, tint and pose) to move; `returnToSlot` / `restockSlot` / `slotStock` complete it. The
  supermarket's counting takes real copies off the crate (the root cause of the "duplicates": `hop()` made a
  new copy and never touched the display). Mr. Green restocks a display after the customer pays (quietly,
  off camera) and after the player's own shopping (shown), so later customers and the finished level see
  full displays; saves are unchanged (rooms rebuild full). Reverses the old "the crates never run out
  (magic)" rule. Also: the store's pencil/eraser/notebook for Taro leave their shelves; a zoo banana that is
  eaten stays gone 9-16 s and then grows back (bamboo clumps are living plants and stay); the gym's soccer
  ball, basketball, two rackets and the bat leave the cart/rack/board/bucket while in use and go back after.
  Rejected: moving the display object itself (slot.items and saves would desync).
- **Options are never read aloud on their own.** `Game.ask` passes `model: false` by default (it read every
  option the first time a set was met and *disabled the mic meanwhile*). The 🔊 on each card plays that one
  sentence; a second 🔊 replaces the first (no queue). Remedial reading after misses/silence reads only a
  single target sentence and never locks the mic; a choice list gets "Tap 🔊 to listen" instead.
- **Speech start:** the prompt says "Get ready…" (yellow mic) until the browser reports the microphone
  open (`audiostart`, or any later sign of audio; fallback 1.2 s), then "Listening… Speak now!". Children
  started speaking at "Listening…" before the mic was open and lost their first word. Root causes found for
  first-try failures, app side: (1) the disabled mic during auto-reading, (2) the early "Listening…".
  Real Chrome/Chromebook recognition is still untested (fake recogniser only).
- **Zoo: the four habitats in any order.** After the welcome Mr. Oka asks "Which animals first/next? You
  choose!" and the ★ visits each empty home; a click on any starts it (`zooOrder.ts`, pure + tested).
  Kept: animal before its food inside a habitat, the favourite-animal talk last, a begun habitat (old save)
  is finished first. Rejected: fully free slots (bananas before monkeys makes no story sense).
- **Drawing opens at once.** `waitSlot` no longer waits for the walk: every slot click leads to a drawing or
  writing panel, which opens immediately; `walkThen` records where people are going and `settleArrivals`
  places anyone still walking at their spot, facing the slot, as the panel closes (zoo: Mr. Oka too).
  `waitSlot(..., { walk: "wait" })` keeps the old behaviour if ever needed.
- **Stage clearing** (`game/staging.ts`): when a scene starts (`npcEnter`, the zoo's walk-in visitors), every
  non-participant within 1.1 m of the speaker's walk or the player steps aside to the nearest free nav
  point off it; strollers keep off the stage for 25 s; the host and seated people stay put. Strollers that
  step aside keep strolling (their loop no longer ends when interrupted for this).
- **Bigger elephants and pandas:** drawings 1.34x (elephant fit 2.55 x 2.0 m) and 1.25x (panda 1.06 m);
  models mode scale 2.15 / 1.5. Clearance radii only slightly up (elephant 0.8 → 0.82, pandas unchanged,
  elephant gap 2.1 → 2.3, two shore points and one eating point nudged): the animals are flat drawings that
  face the camera, and larger radii broke the hand-placed habitat points. Rejected: re-laying the habitats.
- **Signs:** zoo exhibit-sign posts stand behind the board (they ran up through its readable face); the bus
  stop pole stops at the disc's lower edge. Store/classroom/market signs are wall-mounted (no posts).
- **Top-centre objective:** Japanese under the English, centred; the pill wraps (also fixes the known
  overflow into the HUD buttons). The sports-day banner is centred over the SCHOOL sign.
- **Gym: badminton, not tennis.** Badminton racket model (small oval head, long shaft), shuttlecock flying
  cork-first in floaty arcs over a low net put up for the rally, phrase `iLikeBadminton` (keys incl.
  badmington/badmitten/batminton; spaced variants are caught by the matcher's word joining), new racket
  hint drawing (accepted by the real model, unit-tested). Save ids unchanged: step "tennis", slot "rackets".
  Badminton is played by the **player and Taro**; baseball by the **player (bat) and Ken (pitch)**; Coach
  Kato still hosts and asks.
- **Soccer and baseball are outdoors** (`game/cutaway.ts`): the gym fades to the town scene (always built),
  places the actors at `townLayout.CUTAWAY` spots with a fixed camera, plays the beat, fades back with
  everyone restored. Soccer: Ken passes, the player scores in the schoolyard goal (its solid grey "net"
  block became a line net). Baseball: Ken pitches, the player hits, the ball smashes the school's lower
  right middle window (separate pane, cracked texture, glass sound, shards); a beat of nothing, then a
  normal "Home run! Yay!". Nobody mentions it. The window is whole again in free roam (cutaway-only state,
  not saved); home plate is cutaway-only. Rejected: a separate outdoor set inside the gym scene (a second
  school model to keep in sync); a persistent broken window (a restoration game should not leave damage).
- **Gym layout:** no indoor soccer goal (a vaulting box and blue mats fill that wall); hoops on steel wall
  brackets (plate, arms, diagonal braces); the badminton board is centred under the SPORTS FESTIVAL sign,
  framed, standing off the wall with a peg rail and a BADMINTON header; the bat bucket is centred between the
  board and the ball rack with a label band that wraps the bucket.

## 2026-11-29 — Follow-up polish pass 2 (user plan, 15 items) and the 3D schoolbag / scissors plan

Plans from the user; reviewed by Claude, implemented by Codex through the worker router in slices, reviewed
and accepted by Claude.

- **Entrances follow the newcomer:** `npcEnter` shows the door briefly, then follows the walker; a stalled
  walk re-routes to the nearest free point, then (logged `enter:fallback:<id>`) places them. Level-specific
  framings (`frame: false` / `walkView`, the gym) are kept. Ambient strollers are never followed.
- **Town buildings open on click** through the map's quick-travel fade; ground clicks still walk.
- **Picks take the clicked copy:** a display click resolves the copy under the pointer (or the nearest
  visible one); `takeFromSlot(slot, index?)` takes it. Characters between the camera and a display being
  picked fade to 0.3 (`game/obstruction.ts`, cloned materials restored exactly afterwards).
- **Speech:** the app already accepted a matching interim at once; the only fixed delay was the 200 ms
  "Great!" hold. A complete "…, please" answer now skips it; "I want apples" without please is still
  accepted at once with the hold. Rejected (worker's first version): waiting for "please" — it made the
  no-please answer wait the 3 s settle, slower for the case being fixed. `window.__speechTimings` marks
  every stage (press → listening → first interim → first match → accepted → resolved).
- **Grounding:** root cause of "sitting in the air" in the gym: `Character.place` kept a `sit` base pose from
  the classroom. `place` now resets it; feet are planted from the lower shoe each frame (walk bob removed).
- **Broken window now persists** (reverses the 2026-11-29 "mended in free roam" decision at the user's
  request): derived from the gym's `baseball` step, no save change; a silent townsperson scratches their head
  in front of it (`scratch` pose). Goal rebuilt freestanding with rear supports; backboard layers separated;
  rackets on clips.
- **Restoration order:** store tutorial stays linear. Gym: four sports in any order after the coach (festival
  last). Market: four displays in any order, the matching customer comes after each (player's shopping
  last). Classroom: desks / clock (+ time question) / letters in any order (8:30 arrival + bell last). One
  shared chooser helper generalised from `zooOrder`. Why: places should feel exploratory; only the tutorial
  and the narrative endings need a fixed order.
- **After-restoration talks + rewards:** ambient NPCs in restored places can be talked to (short themed
  question, gentle retry, tap fallback). One cosmetic per place, one-time, saved (optional `rewards` field):
  store pencil badge, school yellow hat, zoo panda ears, market apron, gym hachimaki; a 👕 wardrobe toggles
  them (head items exclusive). Rejected: currency/shop (overshadows restoration).
- **Schoolbag becomes 3D from the child's drawing:** a light box body, sides, straps, handle and a flap
  hinged at the top back edge; the drawing covers the front (the flap carries its top part so the closed bag
  shows the whole picture); body colour sampled from the drawing's ink. Used on the hooks, in Taro's packing
  (flap really opens), and on Taro's back everywhere after (derived from the save). Rejected: AI
  image-to-3D, a generic randoseru replacing the drawing.
- **Scissors arms:** in drawing mode the drawing is split into *diagonal quadrant pairs* around the stroke
  crossing (top-left + bottom-right, top-right + bottom-left), because a scissor arm is a blade plus the
  handle on the opposite side; the old left/right split tore blade from handle. Small opening angle keeps
  seams invisible; at rest the drawing is reproduced exactly. Models mode: each arm one group around the
  fixed screw. Three snips. Rejected: recognising handle/blade parts (the recogniser cannot), procedural
  arms (lose the child's drawing) unless the quadrant split proves unreadable.

## 2026-11-29 — Corrective pass: New Game, scissors, "Here you are", one-press speech, flat schoolbag, observer, conversations

User plan (supersedes the 3D schoolbag); implemented by Claude directly (user: no router this time).

- **New Game resets by reloading.** Root cause: `Game` (town colours, window, Taro's bag, the player's
  accessories, wardrobe, display art caches) is built from the loaded save *before* the title screen, and
  New Game only replaced `game.save`; the town also read the window state straight from localStorage. Now a
  played save is reset with settings kept (`Game.resetProgress`) and the page reloads into a clean title
  (one extra tap, which browsers need anyway before audio/speech). Rejected: rebuilding the world in place
  (every system would need a reset path; easy to miss one).
- **Scissors, root cause:** the snip only turned the arms *further open* from the drawing and back, so a
  drawing drawn open never closed; the split was screen-aligned quadrants around the densest ink, so
  diagonal drawings put both blades in one arm, and big finger loops pulled the pivot away. Now
  (`objects/scissors.ts`): candidate screws are where strokes cross (+ a coarse grid); the cut (two
  perpendicular lines) is the one along which the fewest strokes would be *torn* between arms; opposite
  sectors are one arm (blade + the handle across the screw); the arms turn toward the long axis until the
  blades meet, open to 14°, and end exactly as drawn. Models mode keeps its rigid arms + fixed screw and
  opens/closes from its closed rest. Rejected: procedural arms (lose the drawing) — kept as a fallback idea.
- **"Here you are."** replaces "This is for you." for Ken, Yui and Taro (`hereYouAre`; `thisIsForYou` kept
  for old tests only).
- **One press is enough.** Root cause: each answer starts a new native recogniser while the previous one is
  still closing (abort is asynchronous in Chrome; answers now resolve faster); Chrome ends the new session at
  once ("aborted", nothing heard) → "I didn't hear you" → second press. New sessions wait for the previous
  native `onend` (≤ 800 ms); a start that throws retries once; a session that ends within 1.5 s with nothing
  heard restarts by itself once. Unit test reproduces the clash (fails without the fix).
- **Schoolbag back to the flat drawing** (drawing mode: display, packing, Taro's back; persistence kept via
  `syncTaroBag` with the game's own builder). Models mode keeps the hinged procedural bag.
- **Window onlooker: free-roam town only** (`TownArea.setOnlooker`, separate from `setWindowBroken`;
  `Game.enterTown` sets both from the save; cutaways hide the onlooker).
- **Conversations everywhere:** hosts and everyone in restored places, and town strollers (not Taro, who
  keeps his guide talk), via one session in `game.ts`; content and choice in `afterTalk.ts` (`pickTalk`).
  Rewards come only from each host's challenge, go to the player, once: store pencil hat (head), school
  gold star badge (accessory), zoo animal ears (head), market shop apron (body, green), gym sports headband
  (head). One item per slot. Ids from the first version are mapped on load. Small talk rotates; every other
  talk comments on what the player wears. People win over building/display hotspots they stand in front of.

## 2026-11-29 — Book opens like a book

- **What:** both modes share a 2.4-second entrance: the front cover opens 115 degrees on the left
  spine, four thin cream pages fan in sequence, the pages return before the cover closes, then the
  book settles with a small bounce. Drawing mode keeps the full drawing, original proportions,
  full UVs and living material as the front cover. Its procedural back/spine and pages are hidden
  at rest, including rebuilt saved displays; each copy owns its pivots. Models mode keeps its
  existing covers and page block and gains four hidden hinged sheets.
- **Why:** recognised objects get procedural mechanics while preserving the child's drawing.
  Rotation and visibility animate existing meshes without rebuilding geometry or textures.
- **Rejected:** halves of the drawing flapping (tears the image and hinges at the centre), and
  scaling the drawing to imitate opening (distorts the child's proportions).
- **Addendum (Claude's review):** a drawn book has no page block, so while it is open its four
  sheets lying flat *are* the white pages (they were hidden until each turned, showing the grey
  back cover). The book lifts 0.1 m while open (scaled by the cover angle) because it stands in
  a display bin and the cover and sheets otherwise swung through the bin's front lip.

## 2026-11-29 — Town labels follow the screen; SCHOOL sign enlarged

- **Root cause:** the school's floating label was anchored at the clock tower's top (6.6 m, building
  centre). Under the town follow camera that point projects above the screen whenever the school is in
  view, and labels were hidden as soon as their anchor was above y = 96 px (the HUD row). It also
  covered the clock tower from the map. The SCHOOL facade sign was only 1.64 x 0.34 m.
- **Now:** labels have per-place anchors (`labelAt`; school: over the left wing's roof, 5.0 m, front
  edge, clear of the tower and the gym's label); the label slides down below the HUD instead of
  hiding, never below a point on the building's wall, and hides only when that wall point is off
  screen. The click hotspot keeps the full building height (`hotHeight`). SCHOOL sign is 2.95 x 0.55 m
  in the clear wall between the canopy and the sports-day banner.
- **Rejected:** raising every label (the problem was the camera, not the height); hiding labels under
  the HUD (that is what made the school's disappear).
- The floating label still reads "Classroom" (the level's name); the building is identified by the
  SCHOOL sign.

## 2026-11-29 — Restored owners move outside after the completion visit

- Owner location is derived from `placeProgress(save, place) >= 1`, including the gym's festival.
  `enterRoom` records `hostAway` for that visit only: an incomplete place keeps its host inside
  through completion, the final dialogue and subsequent exploration. A completed place entered
  again has no indoor host. Town arrivals put every completed place's owner at a fixed, reachable
  station beside their building, clear of the door; the owner waves on the first return after
  completion. Screenshot/debug `?scene=<place>` views explicitly retain the indoor host.
- Outdoor owners use their own place's existing optional challenge and cosmetic reward, guarded
  by completion. Earned rewards, replay conversations, wardrobe and persistence are unchanged.
  Indoor ambient visitors remain, without interacting with an absent host.
- Rejected: a persisted `ownerOutside` flag. Normal boot always enters town; reload never resumes
  inside a room, so that flag duplicates progress and could disagree with it. Old completed saves
  automatically put owners outside, and New Game progress automatically puts them back inside.

## 2026-11-29 — Clicking someone is acknowledged at once

- A click on anyone to talk to (Taro, strollers, people in restored places) plays the click sound;
  the person turns to the player and waves (seated classmates stay seated) and a small "…" speech
  bubble stays over them until the conversation begins; they keep facing the player as they wait.
- Chosen over "Just a moment!" (sounds like the NPC is busy) and "Going to talk…" (the player's
  line, not the NPC's): three bouncing dots are the comic convention for "about to speak" and need
  no reading. No modal during the walk.
- One approach for every conversation (`walkUpTo`, replacing Taro's own copy): at most six
  candidate spots and ~12 s, then the talk starts from wherever the player got to. The bubble is
  derived each frame from the session state (`afterTalk.phase === "approaching"` / Taro's approach
  flag) and the person being in the current scene, so a cancelled talk or a scene change clears it.
- Found by the new e2e test: a click on Taro standing in front of a shop entered the shop (only
  strollers won over building hotspots; Taro relied on a hover hint). Taro now wins over the
  building behind him like everyone else. Town labels hide while a dialogue box is open (a low
  label was drawn over the dialogue).

## 2026-11-29 — Speech startup ownership, bounded recovery, and temporary diagnostics

- **Diagnosis:** the earlier one-press fix was incomplete. `recognition.ts` released its closing
  promise after 800 ms without aborting the native owner; `ask.ts` announced readiness 1200 ms
  after the press even without native `onstart`, and its quick-empty-session retry also retried
  genuine silence after audio opened. Start exceptions and empty endpoints had separate retry
  budgets. `tts.cancel()` released the game's speaking count synchronously, although the native
  audio service may still be settling. These are code-supported races, not a confirmed diagnosis
  of a physical Chromebook's speech engine.
- **Ownership:** reserve native ownership before calling `start()`. Wait for the previous native
  `onend`; if it is missing for 800 ms during closure, abort again, then allow 200 ms for its
  acknowledgement before the bounded escape. Tokens ignore stale callbacks. A queued cancelled
  attempt cannot start. The listening budget begins at native start, excluding closure/TTS waits.
- **Recovery:** one automatic retry per button press, shared with continuation sessions, only for
  `InvalidStateError`, aborted before audio/speech, network/audio-capture before speech, or an
  error-free endpoint before audio/speech. Retry after closure; wait 300 ms for InvalidStateError.
  No-speech after audio is silence, permissions use answer cards, and other browser failures never
  count as wrong English. Existing matcher, slow-answer settling and continuation rules stay intact.
  Preserve the initiating error when cleanup emits another aborted event, and suppress readiness
  immediately on error while waiting for native closure (both races have scripted unit coverage).
- **Readiness/TTS:** “Getting ready...” until `audiostart`, or 450 ms after `onstart` for engines
  omitting audiostart. Never announce readiness based only on elapsed time since the press.
  Skip idle native synth cancellation. After an actual cancellation, allow at least 150 ms and
  poll native speaking/pending (bounded at 1000 ms) before requesting microphone startup.
- **Evidence:** `src/speech/recognition.test.ts` scripts a 900 ms closing owner, InvalidStateError,
  aborted/network/audio-capture recovery, exhausted retries, permission errors and stale events.
  `src/speech/ask.test.ts` verifies readiness, no-speech silence, permission cards, browser failures
  after a rejected transcript and a retry budget shared with continuation. `fixes.spec.ts` scripts
  native TTS remaining busy after NPC Next, then verifies the first mic press accepts a valid final.
- **Chromebook follow-up:** the last 20 presses are kept only in memory, visible in `?debug=1`
  and through the E2E `window.__ms.speechAttempts()` hook. Relative timestamps include press,
  TTS cancellation/settling, start requested/onstart, audio/speech, interim/final, browser errors,
  native end (or explicit closure timeout), acceptance and retry count. Transcripts are debug
  memory only. Gaps distinguish no start, start without audio, audio without speech, speech without
  result, and matcher rejection. The fake cannot establish whether real Chromebook failures are
  delayed native closure, TTS/audio-service contention, service/network errors or missed audio.

## 2026-11-29 — Register contact, fitted pencil hat, shared jambs and open hoop art

- **Register:** the cashier steps behind the keyboard, acknowledges the customer, and uses a
  dedicated right-arm reach/tap with the hand above the casing. Each key contact triggers one
  beep; the customer-facing thanks follows the final tap. The raised, wider keyboard keeps
  contact readable from the existing checkout camera. Payment and restocking are unchanged.
- **Pencil hat:** the crown replaces the upper hair, with a reduced fringe and side/back hair
  below the brim. It remains part of the head mesh, so turns and celebration motions carry it.
- **Indoor door casings:** all four rooms share wall/frame builders. Wall and wainscot end at
  the jamb edges; the header begins above the lintel; uprights meet the lintel. The casing's
  real thickness projects beyond the wall finishes. No depth offsets, leaf or navigation changes.
- **Baseball:** Ken holds the ball at the existing palm attachment through a controlled throw.
  At release it changes parents while preserving its world transform, then flies from its
  measured world position. Broken-window persistence and cutaway/onlooker rules are unchanged.
- **Hoop art:** object identity disables automatic fill for hoops on every build, including
  restoration, duplication and reload. Ring/net openings stay transparent; the child's strokes
  and explicit bucket fills remain. Solid objects retain automatic fill. Texture caches are
  separate for open and filled policies so sharing an artwork cannot leak one policy into another.

## 2026-11-29 — NPC doorway crossings

- Hinged indoor doors (store, market, gym) open to ~86° instead of ~72°: at 72° the leaf passed
  within centimetres of a walking person's outer hand at the threshold. `room.test.ts` now casts a
  hand-wide lane (±0.42 m at hand heights) through every open door (failed for the three hinged
  doors before the change, passes after).
- `Character.tuckArms`: while an NPC crosses the doorway (`npcEnter`, `npcLeave`) the walk swing
  is small, the arms stay against the body and emotes are held; normal walking resumes inside.
- Door timing lives in `Game` (`openDoor` / `closeDoorSoon` / `swingDoor`, openness tracked per
  room): opening an already-open door is silent and instant (a group's next entrance no longer
  snaps the leaf shut and reopens it), and the door closes 0.7 s after the last person is through;
  a following entrance cancels the pending close. `keepDoor` still forces it to stay open.
  Group entrances stay sequential (each awaits the previous arrival), so nobody crowds the threshold.
  *Rejected:* a larger collision radius for everyone (affects all navigation).

## 2026-12-02 — Toy Store and Graphics Shop (two user plans; reviewed by Claude, visual architecture by Claude)

Two optional places on the shop row: the **Toy Store** at the west end, the **Graphics Shop** at the
east end. Both open with the stationery store's tutorial (`middleOpen`) and never gate the sports
festival (`festivalOpen` still checks only store, school, zoo, market).

**Town (Claude).** The street extends west (BOUNDS.minX -17 → -26.6) and east (17 → 19.6).
West to east: TOY STORE (x -22.9) · bakery (scenery, x -18.6) · house x -14.6 (kept) · STATIONERY
STORE. The house at x 15.4 became the GRAPHICS SHOP (x 16.0); the house at 11.6 still separates it
from the supermarket. Trees that stood in the extension moved out (x -19.2/-19.4/19.0 → -28.4/-28.6/
21.8), none removed. The **toy meadow** (fenced lawn behind the toy store, gate in its east fence)
is reached by extending the park path west; the park, playground, zoo and the area behind the
stationery store are untouched. Follow camera look.x -18.2..11.8; the map pulled back (y 44) to
show both ends. Walks between the two end shops reach ~41 m (the core five places stay < 34 m;
map quick travel covers the ends). Town decorations: kite over the meadow, poster on a new
noticeboard between the house and the supermarket, banner on the gym's front wall left of its
door, balloon tied beside the graphics shop, Ken wears his printed T-shirt, Ms. Penny carries her
tote (`game/shopDecor.ts`).

**Owners.** Mr. Tomo (toy store; grandfather, red apron, round glasses) and Ms. Iro (graphics
shop; violet bun, yellow apron). They use the existing owner rules unchanged (inside through the
completion visit, to `OWNER_STATIONS` on the first exit after). Rewards: Toy crown ("Do you like
toys?") and Artist beret ("Do you like drawing?"), head slot, once each via `PLACE_REWARD`.

**Customers are the existing cast**, not new NPCs (they already have voices, entrances and town
lives). Toy orders: kite — Taro, "a kite with an **elephant**"; car — Ken, "a red car with an apple";
top — Yui, "a yellow top with a soccer ball"; kendama — Mr. Green, "a blue kendama with a penguin";
plush — Mr. Oka, "a panda". Graphics orders: T-shirt — Ken, "a blue T-shirt with a panda"; poster —
Ms. Mori, "a poster with an apple"; banner — Coach Kato, "a banner with a soccer ball"; balloon —
Yui, "an orange balloon with a **monkey**"; tote — Ms. Penny, "Do you have a bag with a penguin?".
*Changed from the plans:* the kite asks for an elephant and the balloon for a monkey, so no
order repeats the panda (both plans used it twice).

**2D toys (firm).** `toys/toyArt.ts` draws every toy from the child's real Art: diamond kite with
spars and tail, side-view car with separate spinning wheels and the picture on a door sticker,
spinning top (picture on the disc, turns with it, wobble = tilt), kendama (ken with big/small cups
and spike, separate ball carrying the picture, string drawn between), plush (the drawing with a
felt edge). Shelves show the same pictures on standing cut-outs / wall pieces; displays fill up
(main + three more). No 3D geometry from drawings.

**Play.** Kite flying is outdoors: a cutaway to the meadow (`townLayout.KITE`), the kite a flat
textured plane steered in a vertical plane (2D controls). Car, top, kendama and plush use one
shared 2D play stage (a canvas overlay). Directional control never depends on speech; speech is
used for the short English exchanges with the mic-free tap fallback.

**Graphics products (3D, printed).** `objects/products.ts`: T-shirt on a mannequin uses the
character torso shape and the same curved chest-print patch characters wear (`CHEST_PRINT`,
`Character.setShirt`), poster, waving banner, balloon with a front print cap (never wrapped round
the sphere), tote with a front print. One texture per design, never per frame.

**Sign.** `graphics/signArt.ts` renders a `SignDesign` (typed / per-letter handwriting / freehand,
decorations with their position `decoAt`, colours, layout, two-line wrap before shrinking) for the
designer preview, the board outside and the copy inside. Names are free (≤ 20 chars); the seven
examples are only suggestions.

**Recognition never restricts creativity.** Commissions recognise only the requested picture
(`Game.drawFor`), then decorations are free (`Game.drawFree` with that picture locked on the paper:
Undo/Clear keep it). Free modes never recognise. Shop-name letters are checked one target letter at
a time against the glyph model (A–Z, a–z) with the existing help ladder; never claimed as word
recognition.

**Save.** `toys` and `graphics` sections (optional in old saves, sanitised, `v` stays 1): steps,
designs per kind (`Design {art, color, free?}`, max 4 per kind; the child chooses which to replace
when full), display choice, kendama challenge level, records, sign, the player's shirt. `store()`
now reports a refused save so new artwork can tell the child. New Game resets both.
*Rejected:* generating 3D toys from drawings; new NPC customers; a fixed shop-name list.

### 2026-12-02 — Toy Store / Graphics Shop: implementation decisions (Codex slices, reviewed by Claude)
- **Optional shops can be left between orders.** Unlike the core levels, 🏠 and the shop door work
  while the child is choosing the next display in either shop; during an order they stay blocked.
  An unfinished order saves nothing and simply starts again. *Rejected:* locking the child in until
  all five orders are done (five or six long activities is more than one lesson).
- **Kite:** the kite holds the next ring's altitude while the child corrects left/right (it never
  drifts out of reach), and the cutaway widens the camera a little. The kite's instruction card sits
  below the HUD's pen button.
- **Kendama:** the ken turns so the cup in play opens upward (big cup and small cup held sideways,
  spike upright); the first big-cup catch completes the order, the small cup and spike are optional
  stars (`toys.kendama`).
- **Free modes:** a free toy can be saved after trying its activity (records count on success); a
  printed free design keeps the current display until the child chooses **Show**. Editing or
  replacing a customer's original design asks for confirmation; full shelves always ask which to replace.
- **Clothes:** the player's printed T-shirt and the shop apron share the body slot (one replaces the
  other); hats and badges stay on.
- **Shared phrases:** "What colour do you want?" (heard as "what" + a colour word) and "You're
  welcome!" ("you" + "welcome", so "Welcome to the shop!" is not it) serve both shops.
- **Glyphs:** every A–Z / a–z target has a path to acceptance (case variants with the same shape count
  for each other; the help ladder ends in acceptance after assistance); this is letter-by-letter
  checking only, never whole-word recognition.

### 2026-12-02 — Toy Store / Graphics Shop / speech overhaul (user plan, reviewed and implemented by Claude)
- **Customer conversations are structured orders** (`game/orderTalk.ts`, data in `game/shopOrders.ts`): a
  customer opens with a general request ("I want a toy!") or names the product; the child asks only about
  details still missing (product → colour → picture), and each answer gives exactly that detail. No line
  repeats the order. New phrases "What picture do you want?" and "What animal do you want?" (plush).
  *Rejected:* "Do you want a…?" and quantity questions in these orders (longer, no new information); a free
  AI conversation backend.
- **The child makes the toy, not a sticker.** After the recognised picture, a free "make your toy" drawing
  with a faint guide (car wheels shown where they go). Kite / car / top: the picture is locked and scaled into
  place, the child draws the toy round it, and the toy's body is the shape their lines enclose
  (`toyArt.bodyShape`; an open doodle falls back to the outline round everything, so no drawing is ever lost).
  Kite: sail = that shape, spars/tail/bridle placed from it. Car: body = that shape, two standard wheels set
  under its ends. Top: the whole design fills the disc (thin striped rim). Kendama: the picture covers the
  whole ball; a second drawing decorates the handle (made thicker, lines at least 4 px, and a drawing that
  is not tall repeats down it like a wrapped pattern, because fitted once it was too small to see); cups/spike geometry stays fixed. Plush unchanged. Saved
  as `Design.body`; older saves without it keep the classic look. Recognition still judges only the
  requested picture, never the toy shape. *Rejected:* recognising hand-drawn toy shapes; 3D toys.
- **Spinning top keeps its soccer-ball picture** (a recognisable target that suits a disc), but the
  customer now clearly asks for "a spinning top" before the picture. *Rejected:* dropping the picture.
- **Product colour is the paper.** The drawing panel's paper takes the product's colour with a tag ("Blue
  T-shirt — any pen colour!"); ink colour is free. Applies to toys and every graphics product.
- **Restored optional shops are free roam with idle waits**: `pickSlot(ids, { idle: true })` lets the owner
  and visitors be clicked and talked to while displays wait. Graphics shop: clicking any display opens its
  menu (new / edit / show, T-shirts also "Wear it"); the Free Design button stays as a shortcut.
- **Graphics shop restores colour during the visit**: the sign and each order call `Game.progressed` (they
  never did, so the room stayed grey until re-entry).
- **Plush commands (the "panda directions" report)**: any of Jump / Walk / Turn / Stop is accepted and
  the toy does what was said (it used to demand one fixed word under the instruction "Say three commands");
  single-word recogniser variants widened.
- **Speech prompt**: a soft cue and "Speak now!" only on real `audiostart`; the no-audiostart fallback says
  "Listening… say it!"; "Getting ready… wait!" before that. If nothing is heard 2.5 s after going live
  (speech said at the press is lost before capture), the same session asks "Say it again — I'm listening!"
  instead of running out into "press again"; a session with nothing heard ends at 6.5 s (was the 9 s cap).
  Once speech starts nothing is shortened (slow speakers keep the 3 s word gap). Diagnostics: per-press
  context (press number in the prompt, ms since the game last spoke), outcome, and a median / p95 summary
  (`?debug=1`, `__ms.speechSummary()`); transcripts cut to 40 chars, memory only. *Rejected:* auto-listening
  when a prompt opens (risks hearing the NPC); globally shorter windows.
- **Geometry**: toy store rug = one disc 1 cm above the floorboards + a flat band (the table base shared the old top layer's plane);
  pinwheels = four non-overlapping wedge sails + hub; tote opening = recessed rim walls (old trim box shared
  the body's top face); printer tray 20 cm left, clear of the indicator panel (output point follows);
  noticeboard moved to the verge west of the bus-stop recess (screen-left of the bench), facing south towards the follow camera, so the child sees their poster.
  *Rejected:* facing the pavement (rendered check: only the blank back was ever visible).

## 2026-12-03 — Toy Store creation-first

- Every order opens with a general request and asks for the toy and its colour. The chosen colour is the paper and the toy's base colour. The child draws the body freehand with a faint guide and can finish once the drawing has ink. The rendered toy uses that drawing from creation through first play and replay. This gives the child control of the toy they came to make. *Rejected:* a recognised picture as the first step and a soccer-ball drawing required for the spinning top.
- Kite, car and top can take an optional picture after the body. Customers suggest animals, fruit and sports respectively. The local recogniser can name a matching top guess in the customer's reaction, and any finished decoration is accepted. Free Toy-Making offers the same optional drawing without a customer suggestion. *Rejected:* requiring a category match to finish the order.
- Kendama has one drawing for the whole coloured ball, with the hole visible and fixed wooden hardware. Big Cup completes the order, with Small Cup and Spike available for later mastery. Plush uses the whole drawing for every movement. Existing saves keep the render paths for picture-only toys, earlier shaped bodies and decorated handles. *Rejected:* a second drawing for the kendama handle and converting old designs to the new format.
- Cancel and in-play Stop confirm before discarding work. Keep going resumes the current step. Stopping clears the activity and returns to the idle shop with the order still available. Saving follows a completed first activity. This gives children a safe way to leave and restart. *Rejected:* saving a partial toy when leaving an activity.

## 2026-12-03 — Graphics shop sign, poster

- Open the sign editor on the drawing board. The example chips fill an optional name above the existing ink, and handwriting stays available through **Write Letters**. **Fill Sign** measures the type with margins and chooses a two-line word break when it makes the letters larger. The save keeps the ink, lettering, colours, size and position as editable data, and both shop signs use one composition renderer. Existing saves retain their original rendering. *Rejected:* a mode chooser and shrinking or shifting the drawing to make space for a name.
- Ms. Mori supports the framed poster with both hands behind the frame. Its attachment follows her body heading and holds the poster upright while she walks or turns. The classroom mount reads her commission from the first poster slot on every entry and uses the shop decoration texture cache. Free Design reserves that slot and can still show another poster in the shop and on the town noticeboard. *Rejected:* carrying the poster from the generic left-hand grip and using the display selection for the classroom.
- Confirming **Stop** ends an unfinished commission before it is saved, dismisses the active prompt and clears the sample and any handoff prop. The customer leaves and the display offers the same order again. The order owns its drawing panel, uses the shared recognition policy and gives wrong-picture feedback in place so the child can stop or revise the picture. Cancelling a sign offers a way to reopen it from the shop floor, and stopping Free Design discards the current work. *Rejected:* advancing the order or sending the child to town as part of cancellation.

## 2026-12-04 — Plan review: postgame town restoration, Bookstore, bicycle (three user plans)

Accepted in full unless noted. Shared foundation decided by Claude before delegation:
- **One save section** `postgame` (`src/game/postgame.ts`): flowers (per-bed index into ≤4 reusable designs,
  so a reused flower is never a second bitmap), bus (art, restored, passenger bench/away), cat (art,
  restored), bike (design + separate `restored`, so a redesign never un-restores), bookstore (story id
  `lostBalloon.v1`, one Art per story character, five pages of placements by reference + optional deco,
  finished, restored). Only art and small numbers are saved; textures, contours and physics are derived.
  Every flag is re-derived defensively (restored needs art; finished needs all five pages).
- **Independent colour**: each spot (`bed0..5`, `busStop`, `catHouse`, `bike`, `bookstore`) gets its own
  `RestoreUniforms`, never the district one. Unlocking (`postGameOpen`) never restores anything.
- **Recognition**: new targets cat, rabbit, balloon, tree, bird and the category "animal" (any of the 42
  animal labels, for the stuffed animal). The sketch model has **no balloon class** — balloon accepts
  lollipop / light bulb / circle aliases. *Rejected:* retraining the model for one word. New targets judge
  with `strict`: the old "accept on the third miss" is off; the outline hint (tracing) is the help instead,
  and the traced drawing must still be recognised. A drawing is only ever *checked*; the child's own art is
  always what is shown (never a premade sprite).
- **Bus direction**: the follow camera looks north, so screen-right is +x; the bus travels −x in the south
  (near) lane of the main street, which is the left-hand lane for that heading, with its door on its left
  (south) side facing the bus-stop recess. One shared road reservation (`townTraffic`) keeps the bus and the
  bicycle off the same stretch of road at once. *Rejected:* separate timers hoping they never overlap.
- **Bicycle physics**: a 2D rigid-contour rolling model on the child's actual wheel outlines (hub height =
  lowest point of the rotated contour; distance from contact rolling), fixed timestep, frame pitch from the
  two hub heights. No steering/balance/lean dynamics are claimed. Test ride is a side-on street cutaway so
  the bumps read clearly.
- **Bookstore** replaces the plain house at x 1.3, z 2.7. Owner is a new cast member; Reading Time uses
  four light background children. The book is a real 3D object (covers, spine, sheet stack, two-sided
  sheets with a segmented bend) driven by one page-composition renderer shared by editor, preview, 3D book
  and browsing.
- **Delegation shape**: wave 1 (parallel) = town foundation; toy fixes + classroom poster; bike physics core;
  storybook core. Wave 2 (after the foundation) = flowers/cat/bus; Bookstore level; bike integration; zoo
  redesign + entrance.

## 2026-12-04 — Storybook sheet order and texture lifetime

- Each turned sheet carries the former right-hand page on its front and the new left-hand page on its
  back. The five-page book opens to inside cover and title, then pages 1–2, pages 3–4, and page 5 with
  The End on the inside back cover. An even-length story ends with The End on the left and a blank
  inside back cover facing it. Using both faces keeps prints in reading order and lets the next page
  appear as the sheet lifts. A stack of one-sided page cards was rejected because it cannot do both.
- The book keeps printable textures for the current spread and the faces involved in its turn. It
  disposes textures as those faces move out of view and regenerates them from the shared artwork when
  revisited. Keeping a full-resolution texture for every story page was rejected to limit memory use.
- The editor applies its draft on Next or Back, and Cancel discards it. The level owns page completion
  and persistence so that arranging a page cannot finish a story before all of its drawings exist.

## 2026-12-04 — Postgame implementation decisions (wave 2, Claude directly after Codex usage ran out)

- **Town activities** run through `game/town/*` modules behind the foundation's spot prompts; `Game.townView`
  lets an activity hold its own camera (the follow camera otherwise overrides every frame). Things an
  activity leaves in town answer clicks through `townPickables/townClick` (the roof cat, Mr. Sato).
- **Flowers**: one camera-facing sprite per copy of the child's flower (never mirrored), one cached texture per
  design, swaying by sprite rotation in the shared town update. Up to 4 reusable designs; a new one replaces
  the oldest design no bed uses. *Rejected:* 3D flower meshes; storing a bitmap per bed.
- **Cat** is an upright card of the child's drawing on the south slope of the house at x -14.6, z 2.7 (0.8 m,
  45% down the slope, x -15.4: west of the utility pole; rendered check: visible above the wires from three
  follow positions). Idle moves are whole-card transforms; it never leaves that roof.
- **Bus**: a pure, unit-tested visit cycle (`busCycle.ts`); the child's drawing covers both long sides (the far
  side is the same panel turned round, so neither side is reversed). Mr. Sato (new townsperson) is the one
  passenger; his logical place (bench / away) is saved when the exchange starts/finishes, so leaving town
  mid-visit snaps to a clean state. The bus waits for anyone in the lane ahead (found in the rendered check:
  Taro on the crossing). Returns every 70-150 s while the child is within 12 m of the stop.
- **Seated people keep their seat while talking** (dialogue used to set every speaker to "talk"/"idle").
- **Bicycle**: Hana (new townsperson) is the rider. The test ride is side-on in the south lane using the same
  simulation as the metrics (`sample()`), so the feedback is measured, never assigned. Town route: east in the
  north lane, U-turn, west in the south lane, back into the spot from the east (vending machines block the
  west); the bike therefore parks facing west and Hana turns it round by hand before the next ride. The bike
  is lifted by the surface height plus half the drawn tyre line so the drawn outline touches the road.
- **Bookstore**: one page renderer for editor, preview, Reading Time and browsing (`story/bookTextures.ts`).
  The finished book's shelf actions (Read / Look / Change a Page) are offered by Ms. Shiori when the child
  enters, instead of clicking the small shelf book. *Why:* rooms have no generic "click an object" wait; a menu
  is reliable on touchscreens. Reading Time: four children (created once, registered with the frame loop via
  `Game.addExtra`), Ms. Shiori on the stool with the book on its stand; her left hand (`Character.reachTarget`)
  follows `handTarget` of the turning sheet every frame. Each line is read with TTS and advanced with Next,
  so speech is never required. Restoration happens once, whenever Reading Time first completes. The title
  page reads "My Picture Book" (no name is stored). The town exterior takes its colour on the next return to
  town (no wave outside).
- **Zoo**: the town shows a miniature generated from `zooLayout.ts` through one affine map (x -24..-4.6, behind
  the fence), merged into the zoo district mesh (no extra draw calls, follows zoo restoration); the giraffe and
  loose greenery are gone. **Gates**: the playable gate stays in the east wall (every room's door logic assumes
  an east-wall door) but moves to its front end (z 7.6) — the bottom-right corner on screen; the town gate moves
  to the right end of the zoo fence by the lane (x -5.8). *Rejected:* a gate in the playable zoo's front fence
  (would need a second door model across the shared door code).

## 2026-12-05 — Fix pass: exit lock, flowers, bicycle test view and eraser, drawn bus, shelves, zoo gate (user plan; Claude as lead)

Accepted: the whole plan. No save-schema change. What was decided:

- **The "back in colour" announcement takes the place's name from `town.places`** instead of a list of its own (the list
  had no Bookstore, the script threw and `scripting` stayed on: the child could not move or enter anything). It also
  runs in `try/finally`, so a failed line can never lock the town again. The school is therefore announced by its town
  label, "Classroom". *Rejected:* adding the missing entry (the next building would repeat the fault).
- **Flowers are always built at their full size; growing only scales from there.** They used to be built at scale 0 and
  the growth multiplied that 0, so they appeared only after a reload.
- **The bicycle test ride runs east in the north lane, seen from a low camera standing in the street in front of the
  southern houses** (`game/bike/testView.ts`; distance from the bike's own length and height). It replaces the
  south-lane ride, where the houses stood between the camera and the bike. The view leads by the camera's own lag so
  the bike stays centred; bike and camera stay where the ride ended for the feedback and the "What next?" menu.
  *Rejected:* hiding the houses during the ride.
- **The bicycle eraser cuts the saved stroke geometry** (`game/bike/erase.ts`, exact circle cuts; three sizes), so what
  is rubbed out is also gone from the wheel physics and the frame check. One drag is one Undo step; rear wheel, front
  wheel and frame are separate layers. A wheel with a hole says so at once and its hub stays put until it is closed.
  The existing tolerance stays: a gap under 8 % of the wheel's size still counts as closed (a hand-drawn seam), so a
  tiny nick does not open a wheel. *Rejected:* painting white over the line (the bike would still ride on it).
- **The bus is cut out of the child's drawing** (`draw/silhouette.ts`, `world/town/bus.ts`): the drawn outline is
  extruded 0.95 m, both faces carry the drawing, the sides take the colour of the longest lines. The game adds wheels,
  chassis, lights and the door (its leaves carry the drawing too), always at the same stopping point, so the passenger
  exchange is unchanged. An open sketch becomes a 0.4 m paper cut-out in the sketch's hull. **The far side is the
  physical mirror of the near one** — reversing "neither side is reversed" (2026-12-04, wave 2), because one silhouette
  cannot fit both sides otherwise; writing on a bus reads correctly from the bus stop, the side children see. The
  paper shows finished wheels and "⬅ Front". *Rejected:* the box bus with the picture as a panel (the child's shape
  was lost); a full 3D reconstruction (cost, and unpredictable shapes).
- **The playable zoo's gate is in the front fence near the right corner** (x 10.5, z 8.87), as in town. This reverses
  the 2026-12-04 decision to keep it in the east wall: `Door.outsideZ` now marks a front gate and the shared door code
  asks `doorInside / doorOutside / doorHeading` (`areas/room.ts`) instead of assuming an east wall. Habitats unchanged.
- **The zoo in town has one perimeter**: the miniature owns its low front fence (0.62 m, on the gate line z -9.2) and
  its hedges; the town's separate fence is gone. The east hedge stands beyond the gate's right post (x -3.65), so the
  gateway opens onto the lawn. The town gate is lower, so the penguin pool shows over it.
- **A room never asks "Do you want to leave?" on arrival**, only after the child has stepped away from the spot.
- **Town labels hide while the drawing panel is open.**
- **Bookstore shelves**: boards and back are inset and shallower than the side panels (no shared planes) instead of
  depth offsets; `bookstore.test.ts` looks for coplanar surfaces of different colours.

## 2026-12-05 — Plan review: bicycle ergonomics, zoo entrance, postgame discovery, Flower Book, 2.5D toys, bus engineering (user plan; Claude as lead)

Accepted with changes. Five slices routed through the worker router (bike; zoo gate; discovery + flowers; bus; toys).

- **Bicycle seat and handlebars are constrained while dragging** to a region computed from the hubs, crank, wheel
  radii and the rider's leg/arm lengths (not a fixed pixel line), with a faint guide. A saved design outside it gets an
  "incomplete" problem with the plan's wording; a bike already restored stays restored and rides (the rider clamps).
  *Rejected:* letting the child drop the part anywhere and only complaining at Test (the stretched rider is the bug).
- **Rider limbs keep their length** (at most a few percent of give); reach comes from leaning the torso (capped) and
  bending elbows/knees in a rider-only two-segment limb. The shared `Character` is not changed for other scenes.
- **The saddle guide reserves a bend at full pedal extension** across the whole crank circle, with space above the
  hubs and clear of the tyres' swept radii. The handlebar guide uses Hana's arm reach from torso angles up to 38°
  that clear the front tyre and frame ink. The existing frame-attachment checks still apply to both fittings.
  An imported fitting keeps its saved location until moved. The town rider keeps fixed-length limbs and reaches
  as far as the joints allow when an older bicycle's grips or pedals are out of reach.
- **Labels and Undo/Clear sit in a reserved header strip at the top of each drawing region**, outside the ink area.
- **Zoo gate about 4.2 zoo units wide**, still front-right, recentred so it stays inside the fence; the town gate may be
  nudged so the two read the same. *Rejected:* keeping 1.4 and only widening the arch.
  The clear opening is 4.2 units, centred at x 9.45. The town projection uses the full 20.35-unit footprint between its
  hedges, giving an x scale of 20.35 / 24 ≈ 0.848 and a matching 3.56-unit opening. The projected centre is within 0.02
  units of the existing town doorway. Two leaves swing inward along the sides of the approach. On town visits the
  player walks in from the forecourt, and leaving from the gate walks them back out before the scene fades. Home
  from farther inside the zoo keeps its immediate transition.
- **Discovery states are derived from the save, no new progress fields**: not started / started (art saved, not
  finished) / done. Markers live on the 🗺️ map with a compact list there (the "journal"), not as sparkles in the 3D town.
  The festival hint is one line added to the existing unlock announcement, shown once.
  The journal lists seven activities. A single Flowerbeds marker points to the first unfinished bed and moves as
  beds are planted. The hint follows the transition of the saved festival step and also appears if an older save
  already finished both shops before holding the festival.
- **Flower Book keeps numeric design indices** (no switch to ids, so nothing to migrate); the four-design cap becomes a
  generous cap (24) guarded by the save's own success result; a design can be removed only when no bed uses it (beds
  re-indexed). A failed save says so and never shows success. Never substitute an older flower.
  The book can hold unused designs drawn for later. Planting, adding and removing each save a candidate book before
  updating the live book or world. If a saved drawing is corrupt, beds that referenced it are cleared and beds
  referencing surviving drawings are re-indexed to keep their artwork.
- **Bus door: min 1.5 m clear height (1.7 preferred), 0.7 m wide, sill within a step of the road**, all measured inside
  the drawn silhouette at world scale; it must also clear Mr. Sato's height. The opening is a real hole in the extruded
  profile lined with a dark interior box, so the doorway is open, not a painted rectangle. Validation is a pure function
  run once per drawing; a failure sends the child back to the drawing with their lines kept and the problem marked.
  A saved bus that fails the new rules keeps its old fit, stays restored, and the bus stop offers a redesign.
  *Rejected:* enlarging the door past the body (current behaviour) and replacing bad drawings with a stock bus.
  - **Implementation:** fit against the largest extruded outline, using continuous clear strips to catch notches
    between the corners of a proposed door. The door is centred in the front half and clears Sato's roughly 0.80 m
    width with ears at his 1.36 scale. Compact wheels may sit wholly below the sill. Separate axles join a low beam,
    with short mounts only where the actual outline can connect. Open sketches remain available as legacy cut-outs.
  - **Finish validates before celebration** and leaves failed submissions in the same panel with the original Undo
    history and a circle on the guide layer. The valid bus previews on the road with the traffic reservation held,
    then uses the same mesh for the visit. Old doors are clipped to the available profile. When an old opening is
    too small for Sato, the exchange takes place at the kerb so he never walks through solid bodywork.
- **2.5D toys are for the shop display only**; the 2D minigames are untouched and read the same saved drawing.
  Built by Claude directly (user's choice while Codex was out of usage). `toys/toy3d.ts` traces the picture's alpha
  (the silhouette tracer, now exported), extrudes it and lays the picture on both faces; the car uses `carSprite`'s
  own body canvas so its four wheels are separate cylinders (tyres and hub discs, two draw calls), the plush gets a
  bevel inside its silhouette (never bigger than drawn). The solid stands beside the flat shelf picture, which keeps
  its texture but is hidden (the play stage and tests still read it); a sibling rather than a child, because the
  picture plane is scaled non-uniformly and a turned child would shear. Too intricate to extrude (over 700 outline
  points or no outline): three stacked cards. *Rejected:* replacing the picture planes (more churn in the play stage).

## 2026-12-06 — Plan review: town life, zoo, bicycle, bus chassis, Toy Store, Bookstore stories

User plan (20 items, Parts A–I), reviewed by Claude and accepted with these changes and clarifications:
- **Schema frozen first by Claude** so parallel slices never share a save file: `postgame.bus.chassis?: Art | null`
  (same canvas frame as the body; absent = legacy fit) and `CreatedToyDesign.species?` (plush only, `isSpeciesId`;
  never invented for old designs). The Bookstore's multi-story schema is owned by the Bookstore slice alone.
- **Zoo entrance:** gate leaves go from *both* the playable zoo and the town miniature (the plan named only the
  playable one, but item 4 asks the two to read as the same structure). One shared entrance spec/builder
  (`world/zooEntrance.ts`) scaled for each. Posts, arch, ZOO sign and the 4.2-unit opening stay.
- **Bus chassis:** hubs stay game-chosen (derived from the body by `busFit`), so only the chassis art is saved.
  Added a fourth message the plan implied but did not give: "Keep the door clear!" 「ドアの まえを あけよう！」.
  "Connected to the body" = some chassis ink within a small tolerance of the body silhouette; clearance = lowest
  chassis ink clearly above the ground line under the wheels. Rigid chassis only. Redrawing the body clears the chassis
  (the hubs move) and asks for it again. *Rejected:* auto-completing a missing link (the plan forbids it).
  - **2026-12-06 implementation:** Body Finish retains the existing body check, then opens a separate editable
    chassis layer with the finished body, derived hubs, door and road on a locked guide. Chassis-only redesign
    reopens the saved strokes; a new body starts a blank chassis. Both layers publish together through the bus
    save path so cancelling never drops a previous bus. *Rejected:* independently cropping the chassis (would
    move its mounts), and overwriting the saved body before the chassis succeeds.
  - **Structural tolerances:** rasterised round ink joins across gaps up to 20% of wheel radius, reaches each
    hub within 35% of radius (minimum 8 cm), and the connecting component touches the filled body within 15%
    of radius. Actual ink, including pen width, must clear the road by 25% of radius and avoid the door rectangle.
    These give children room for hand-drawn joins while preserving a visible gap under the bus. *Rejected:*
    endpoint-only connectivity (misses crossings), a single straight beam requirement, and material physics.
  - **Rendering:** merge the child's coloured round stroke strips into one chassis mesh once per design.
    Wheels and axles retain their fitted hubs; the stock beam and supports are omitted only when chassis art
    exists. Saves without it retain the previous rendering and restored state. *Rejected:* a dark platform
    underneath the child's frame, and rebuilding geometry during movement.
- **Seating anchor** is a shared town module used by Mr. Sato and by owners on benches; one sitter per seat.
- **Owner routines:** at most two owners away from their stations at once, each outing short (≈20–40 s), never
  further than the shop row/park/shrine, interrupted by a click (they stop and turn, the normal talk follows); an
  owner whose shop the player is walking up to heads back. Route choice uses the existing nav once per leg, never
  per frame. *Rejected:* recalling owners by teleport.
- **Postgame sparkles** use one shared sprite material and a pool, derived from `discovery.ts` states; only while
  the main story is done and the activity is unfinished.
- **Bookstore:** three stories with per-story art records (the Cat and the Bird's tree/bird never share the Lost
  Balloon's). Restoration happens once, on the first Reading Time of any story. The bird's flight on the last page
  animates the child's own bird texture on the page.
- **Plush species:** confirmation is by tapping (Yes / one of the top guesses / other animals), not speech. Clear
  top species → "A rabbit!"; plausible but uncertain → "I think it's a rabbit. Is that right?"; not an animal by the
  existing strict check → the existing drawing help. The "Walk!" speech path is out of scope and untouched.
- **Race:** target 15–20 s for a good run, obstacles re-spaced with the distance, not just a speed multiplier.
- **Plush display:** flat pictures again (the 2.5D car stays); the 2.5D plush code path is removed, not hidden.

### 2026-12-06 — Zoo camera, shared entrance and town surface implementation

- **Zoo camera ownership returns explicitly after scripted beats.** The entrance's `focus(views.door, true)`
  cleared `followingRoom`; the chooser and restored-zoo overview then kept it cleared until movement restarted it.
  Entry, restoration beats, habitat choices, conversations and completed visits now release their fixed views to
  the existing bounded/eased `RoomArea.follow` camera. Its offsets and bounds stay unchanged; reused vectors avoid
  per-frame camera allocations. `__ms.game.zooCameraMode` exposes read-only ownership for acceptance.
  *Rejected:* a second camera rig, changing the zoo's bounds, or relying on a floor click to release the entrance.
- **One entrance builder owns both structures.** `world/zooEntrance.ts` supplies the posts, caps, arch, tilted
  signboard, lettering, border and palette; the town instance uses a uniform scale matching its projected opening
  and the same south-facing orientation. Supports stay below/behind the sign and its lettering follows the board's
  normal with a small physical clearance. Both leaves and their animation state are removed; `setDoor` remains a
  no-op for the existing NPC door contract, and `gatePassage` describes the player's crossing walk.
  *Rejected:* separate town/playable entrance designs, supports through the sign face, global depth bias, or a
  blocker across the 4.2-unit opening.
- **Town ground is rendered from an enumerated patch list with named elevation tiers.** Overlapping top faces must
  differ by at least 1 cm, checked by `townLayout.test.ts`; aprons and road paint are trimmed where a shared-height
  overlap is redundant. The miniature's paths form a nonoverlapping rectangle union over separate lawn/habitat tiers.
  The slide, sandbox, benches and routes remain in place. *Rejected:* arbitrary per-mesh
  nudges, coincident overlay boxes, or global material/polygon offsets.
- **The Toy Store display occupies a real facade recess.** A sky-blue back panel, interior shelf and toys sit behind
  a separate low-opacity glass pane with depth writing disabled, sharing the shop's restore uniforms. The frame
  leaves the existing door clear. *Rejected:* toys in front of an opaque window panel, high-resolution textures,
  or changes to the indoor product displays.
Bookstore implementation decisions for this plan:
- **Three independent story records:** `bookstore.stories` is keyed by `lostBalloon.v1`, `hungryPanda.v1` and
  `catAndBird.v1`; each owns its artwork and five page arrangements. The legacy single-story record migrates
  into Lost Balloon once. An existing migrated record wins if both forms are present. The Bookstore's shared
  `restored` flag survives migration and is set only after the first successful Reading Time.
- **The Hungry Panda drawing schedule:** panda on page 1, monkey on page 2 (explicitly introduced as the picture
  for the next page), banana on page 3. Monkey first appears on page 3; no page shows art before it is drawn.
- **Choosing and revisiting:** every visit offers all three EN/JA cover cards, with Start / In progress / Finished
  state. Finished cards open Read again / Browse pages / Change an illustration / Rearrange decorations. This
  retains the existing touch-friendly menu approach to selecting the shelf books. Every finished book also
  stands on the physical display shelf, with its own title, hero illustration and cover colour.
- **One book implementation and bounded textures:** editor, covers, reading and browsing use the shared page
  renderer and physical two-sided sheet turns. Closed shelf books allocate covers only; inner page textures
  are generated for the selected spread and disposed as before. The chooser uses small canvas thumbnails.
- **The Cat and the Bird flight:** during the final spoken line, the saved bird ink moves and tilts inside the
  page's picture area for 2.5 seconds, then returns to its saved placement. It repaints the existing page texture
  at roughly 24 updates per second without allocating textures per frame or introducing a stock bird model.
- **Harness state:** `window.__ms.postgame.book.state()` exposes the selected story, activity phase, per-story
  progress summaries, shelf story ids, Reading Time page and bird-flight progress as detached read-only snapshots.
### Toy Store implementation details

- **Plush stand:** the three carpeted treads and their risers/sides form one surface shell. Adjacent
  tiers share edges, with no buried box faces coinciding with another visible face. Wooden feet rest
  on the 0.30 / 0.60 / 0.90 m treads, and the flat pictures start at the feet's tops. Pictures face
  forward with positive scale; the car's extrusion and layered fallback are unchanged.
- **Short race:** 1,800 units at the existing 110 u/s cap, a 55 u/s launch and 110 u/s² acceleration.
  An obstacle retains 45% speed with 140 u/s² recovery for 0.45 s. Seven hazards span 180–1,550 units,
  roughly two seconds apart, and alternate safe lanes; the rival runs at 102 u/s. The existing pure
  `stepRace` drives gameplay and unit simulations of a clean run and exactly one hit (15–20 s each).
- **Species naming follows acceptance:** the strict animal gate and drawing-help ladder remain as
  before. The naming module aggregates all class probabilities, joining bear and teddy-bear, and
  supplies only species present in the sketch model. A clear name needs at least 0.60 probability
  and a 0.25 lead over both the next species and any non-animal class. The shipped calibrated model
  (temperature 0.7) gives its rabbit parity fixture 0.658 versus cat 0.219, duck 0.903 and elephant
  0.899; these conservative cutoffs allow those clear examples without treating the forgiving
  animal-acceptance score as a reliable species name.
- **Uncertain species are the child's choice:** candidates from 0.05 (the existing gate's top-three
  floor) are proposed only for confirmation, with a non-animal-dominance/animal-mass guard. Yes,
  up to three alternatives, and Other use tap menus; Other opens the bilingual supported-species
  grid. Diffuse accepted predictions and no-model mode go straight to that grid without asserting
  a species. No new naming threshold can reject the drawing. The species celebration and customer
  thanks use the selected name; only newly named plush designs save `species`. Legacy designs
  stay unnamed. Jump / Walk / Turn / Stop speech and the 2D plush game are untouched.
- **Acceptance diagnostics:** the last immutable decision is available at
  `__ms.game.toys.scene.userData.plushSpeciesDecision`; `__ms_toys.state().phase` exposes
  `species-confirm`, `species-choose`, and `species-celebration`. Race state remains available
  through `__ms_toys.stage()`. The screenshot script prepares empty/full stand views and car angles;
  browser acceptance and aesthetic review belong to the controller.

### 2026-12-06 — Wave 2 implementation: Hana's thanks, seating, owner routines, sparkles (Claude directly; Codex usage out)

- **Hana thanks the child beside the bike, in shot.** Root cause of the bug: `placeHana` teleported her to the
  park while the camera still framed the test lane. Finish now keeps the test-lane camera, frames the bike plus
  a spot just behind its back wheel, walks her round the back wheel to it, and she faces the camera to say the line
  and cheer. Only then does a fade put her and the bike back in the park and restore the town camera.
  `postgame.bike.thankSight(g)` reports visibility and framing, and `bike.spec` samples it through the whole line.
  *Rejected:* moving the camera to wherever she was teleported (she would thank the child away from the bike).
- **Seat anchors (`world/town/seats.ts`).** Seat top 0.46 m. The backrest front face is 0.17–0.19 m behind the
  seat centre and the seat front edge 0.20–0.21 m ahead. The hips sit forward of the backrest by the scaled hip
  radius (0.2) plus 3 cm, and never past the seat front less 2 cm. `Character.sitAt` eases the waist down to the
  seat top plus 1 cm, and emotes on a bench keep the legs and lift. A seat has one sitter (`reserveSeat`).
  Mr. Sato uses the bus-stop anchor. He walks to a spot 14 cm in front of the seat, turns, then sits. He stands
  up before walking to the bus. Park benches have an `approach` spot, the layout's tested `BENCH_TARGETS`: the
  bench is solid to the nav, so the owner routes there, then steps up to the seat with collision off.
- **Owner routines (`game/town/ownerLife.ts` + `Game.ownerLife`).** A small state machine:
  atStore → walking → sitting | talking | shrine → returning. Every 7–16 s an owner at their shop has a 50% chance
  to go out:
  - a short stroll;
  - a chat with another owner at their shops' midpoint, 4–7 s of alternating talk/nod/laugh beats;
  - a park bench, 6–12 s;
  - a bow at the shrine (new `bow` pose).

  The rules:
  - At most two owners are away at once.
  - An owner heads home when the player comes within 3.5 m of their shop.
  - A click stands a seated owner up and runs the normal talk.
  - `ownerWalkHome` retries with a small nudge and only places them as a last resort.

  Owners check walls at the nav's planning radius less 6 cm. A tall owner (Penny is 1.38×) has a wider body
  radius than the 0.3 m the routes are planned for, and `walkTo` counts a waypoint as reached within 5 cm. So
  the corners the route turns round refused the next step. `Character.walkEnd` and the owner transition log
  (`ownerLifeState().log`) record why a walk or outing ended.
  *Rejected:* per-frame route choice, and teleporting owners home.
- **Postgame sparkles (`game/town/sparkles.ts`).** One shared canvas star texture and one sprite per spot. A spot
  shows only after the main story is done and only while its activity is unfinished, and only the next unplanted
  flowerbed gets one (a single cue, not six). The star is 0.45 opacity at a distance and 0.95 close by, with a
  slow bob. Stars hide during activities and scripted scenes. *Rejected:* a star per flowerbed, and
  pulsing scale (too busy at Chromebook resolution).
- **Plush celebration says the species.** `DrawOptions.celebrateAs` lets a level choose the celebration word.
  The plush passes the clear species, so the line is "Rabbit!" then "It's a rabbit!". An uncertain species
  says "Great!" and leaves naming to the confirmation menu.
## 2026-12-07 — Plan review: one-click start, one-drawing bus, Bookstore 0/3, bicycle frame text

User plan (9 parts), reviewed by Claude and accepted with these changes:
- **Start / New Game:** the reload stays (the town, cast and displays are built from the save behind the title,
  so an in-place rebuild is the riskier path). New Game writes the fresh save, sets a one-time
  `sessionStorage` auto-start flag and reloads; the next boot consumes the flag and skips the title. Audio and
  speech are also unlocked on the first pointer/key event after an auto-start (the reload loses user activation).
  A save counts as existing once `started` is true (the old `store.steps.length > 0` hid Continue for a started
  save with no finished steps, and its "Start!" then reloaded into the title). *Rejected:* rebuilding the world
  without a reload; showing the title only after a choice (loses the live town behind the title).
- **Bus = one drawing.** The chassis stage (12-06) is removed. The body's own silhouette carries the wheels:
  `checkBus` already chooses axle positions where the body's underside comes down to the wheels. The allowed gap
  is tightened so the strut between hub and body stays mostly hidden behind the tyre (body underside at most
  ~0.1 m above the tyre top at the axle). New buses render the body, wheels, a hub axle and short struts behind
  the tyres: no platform. Legacy *failing* buses keep their old platform rendering; saves with 12-06 chassis art
  keep rendering it until the child redesigns (art never deleted); a redesign saves `chassis: null`.
  Messages: "Connect your bus to both wheels!", "Make the bottom longer!", "Make room for the wheels!" (a door fits
  but no wheel pair clears it), "Make more room for the door!", plus the existing height message.
  Restored-bus menu: "Make a New Bus" and "Change My Bus" (opens the saved drawing); "Redesign the Chassis" goes.
  *Rejected:* auto-extending the body down to the wheels; wheels at fixed positions.
- **Preview then drive-in.** After a passing drawing, a preview card in the drawing UI shows the child's drawing
  with the fitted wheels, axle hardware and door (2D, cheap), with "Drive it!" and "Change it" (back to the same
  lines). The bus is never parked at the stop for a preview: on "Drive it!" the panel closes, the stop camera
  shows the bus driving in from the road entry. A redesigned bus replaces the old one while no visit is running
  and drives in on an ordinary visit (pick-up or drop-off); no second restoration.
- **Bookstore counter** shows finished stories out of three (`postgame.bookstore.stories[*].finished`, set when
  the child presses "Finished!", immediately before Reading Time). *Changed from the plan:* the plan counted a
  story after its first completed Reading Time, which needs a new save field and cannot be recovered for old
  saves; `finished` is already saved per story. `placeProgress("books")` still means restoration (first Reading
  Time). The map's Secrets list shows the same count.
- **Bicycle stage 2/3 text** as in the plan, plus a small example drawing (wheels + frame, no seat or bars)
  labelled as an example. No validation change.

**Bus implementation:** Saved chassis art uses the original fit tolerance on load so its hubs and door stay aligned
with the saved strokes. The preview is a canvas in the existing menu dialog. Revising from it restores the exact
paper strokes and fills, while “Change My Bus” fits the saved art into the body guide. If an old visit is still
running when a redesign is accepted, it completes the passenger exchange before the new bus takes over.

## 2026-12-09 — Plan review: Four Seasons Town (debug-only expansion)

User plan (24 sections), reviewed by Claude. Accepted in concept; changed and scoped as follows.
- **Isolation = `?debug=1` gate, merged to `main`.** The debug version is the same GitHub Pages build opened with
  `?debug=1`, and the user asked for the work to be pushed live. Keeping it on an unmerged branch (as the plan
  says) would make it unreachable, so it is developed on branch `fs-town` and merged with this isolation:
  - Everything lives under `src/seasons/` and is reached only through `import()` when `?debug=1` is set **and**
    the debug panel's "Four Seasons Town (experimental)" toggle is on. A normal load never fetches the chunk.
  - Its save is a separate key, `ms.seasons.v1`, read only in that mode. `ms.save.v1` gains no field, so a
    classroom save cannot carry expansion state and direct navigation (`?scene=seasons` etc.) is refused without the
    flag.
  - The standard bus sequence is untouched. The golden star, driver question and boarding run only when the flag is
    on, after the existing restoration sequence has finished.
  *Rejected:* a separate deploy (needs new hosting); an unmerged branch (cannot be played on the live debug URL).
- **Recognition labels (verified in `public/models/sketch-model.bin`, 138 classes):** sun, moon, star, cloud,
  rainbow, lightning, snowflake, snowman, mountain, house, tree, flower, leaf, umbrella, calendar, candle,
  strawberry, watermelon, grapes, apple, pear, blueberry, broccoli, carrot, onion, peas, potato, mushroom, ice cream.
  **Not in the model:** rain, hail, firework, asparagus, Christmas tree, Danjiri, dango, kakigori. Rain is a
  contextual mission (cloud / line / squiggle with drops is accepted inside the rain mission); hail is a circle in
  the hail mission.
- **This delivery = Phase 1 plus a vertical slice of Phases 2–3**, because six phases cannot be reviewed in one change:
  bus access and return, wide camera with ~1/3 sky, desaturated town with outlines, creator signs, Cal the Calendar
  Robot (first encounter, month numeral + calendar, "It's April." / "It's spring."), compact HUD, Sunny the Weather
  Robot with sun, cloud, rain, snowflake, lightning, rainbow drawings, a shared instanced particle engine (rain, snow,
  petals, leaves), snow accumulation, three drawable mountain ridges with seasonal colours, four house lots built
  from a front drawing in parts (walls, roof, door, windows) into extruded 3D with a door that opens, and four seasonal
  tree spots. The first season is complete after: Cal, one weather drawing, one mountain, one house, one tree.
  Completing it unlocks calendar travel. **Deferred to later passes:** agriculture, park, vendors, imports of
  original-town creations, NPC daily routines, the four celebrations, 3D backpacks, hail, day/night beyond lit windows.
- **Doors:** the door's own outline is cut from the wall and extruded. Tall shapes get a side hinge; round or
  wide-low shapes slide/lift. "It's too small!" is shown below a minimum clear width and height measured in metres.
  Full NPC navigation through doors waits for the routines pass; this pass places the nav points on both sides.
- **Season look** uses real material/colour sets per season, saved tree drawings and snow coverage, never a global
  filter (as in the plan).
- **Generator geometry.** House layers share one canvas. The wall outline sets the three-metre scale, centred x,
  ground at y=0 and the front facing +z. A doorway needs a clear 0.8 × 1.5 m rectangle inside the drawn outline,
  with the sill within 0.25 m of the base. Window frames follow their own outlines. The house returns local waypoints
  either side of the door and moves the drawn leaf with a hinge, slide or lift. Snow adds a thin cap to the roof.
- **Seasonal rendering.** The ridge keeps the drawing's highest point and joins three depth layers in one mesh.
  Season changes update vertex colours, including the descending winter snowline. The shared snow-cover shader
  uses world-up normals so upward-facing surfaces whiten first. The particle engine keeps live particles in
  fixed buffers and renders each field in one Points draw with sprite rotation and opacity on the GPU.
- **Generator preview.** The screenshot script bundles the standalone page separately from the game entry. Its
  read-only `seasonsGenPreview` getter reports rendered draw calls, door poses, and live particle counts.

**Slice 1 implementation.** The first trip becomes available after the existing bus visit and restoration dialogue.
The bus waits with the door open. First-time boarding asks for the destination and later trips recall the bus in
one interaction at either stop. Both directions reuse the child's fitted bus mesh in a 7.5-second countryside scene.
Magic Town stays in memory and resumes from its existing save and scenery. Four Seasons Town and the travel
landscape release their scene resources when the player leaves them.

Cal uses the local calendar month on a fresh save. Winter is December–February, spring March–May, summer June–August,
and autumn September–November. This slice completes Cal's mission and points to Sunny's placeholder station.
`completeMission(id)` unlocks calendar travel when the five required missions are done. The debug controls can also
set the month, force the unlock, or open the scene directly. `window.__ms.state().seasons` exposes travel stage,
prompt, targets, save progress and the default-view draw-call count for acceptance.

## 2026-12-09 — Plan review: English learning improvements + bicycle designer UI

User plan (7 parts), reviewed by Claude. Accepted with these changes:
- **Sentence building replaces one-tap sentences** in every tap rescue (mic off, no recogniser, permission/hardware
  error, after genuine misses). Tiles come from the phrase's own `en` text in `speech/phrases.ts` (no second
  sentence list). Final punctuation is not a tile (it is added automatically and never judged). Distractors are
  at most two words taken from the phrase's existing `distractors`. Check is explicit; nothing auto-submits.
  Choice prompts first ask for the meaning (Yes / No, or the keyword chip such as "soccer"), then the sentence for
  that choice; every valid choice is accepted. "Type my answer" is an optional toggle, never the only route. The
  teacher's existing mic-off switch is the alternative response mode (no new setting).
- **Corrective feedback only for built or typed answers.** Speech misses keep the current forgiving flow and never
  get a grammar lesson (a mishearing is not an error). Categories: word order (same words), wrong word (shows the
  scene's word), plural after a number, wrong answer pattern (e.g. "Yes, I can." to "Do you have…?"), wrong time
  (the clock's hands explained, highlighted in the scene where the level provides the clock), and wrong scene fact.
  Preferences are never corrected. **Acknowledgement is an action, not a timer:** the child taps the highlighted
  correct word or tile in the example to close it; answer controls are disabled while it shows; clicks that
  arrive before it appears do not count. The same error again gets a one-line hint and the first tiles placed.
- **Speaking support levels** are saved per phrase in a new optional `english` section of `ms.save.v1` (counts of
  prompts completed with full sentence shown / partial / none). Old saves default to empty. Learn the first time;
  Practice (sentence frame with a blank) after one completion; Remember (goal only, e.g. "Ask for a pen!") after
  two, and only for phrases that have an authored goal and frame. Hints: 1 = starter, 2 = full sentence, 3 = audio
  model, all available at once from a Hint button. A keyword match records "recalled", never "mastered".
  Reuse across places uses existing conversations only (no new dialogues this pass).
- **Bicycle designer:** accepted as written (toolbar above the canvas, Next/Back/Test Ride top right, secondary
  sidebar, no gameplay change).
  The layer Undo/Clear header remains above the drawing surface; its space is reserved on every stage so the
  canvas stays fixed. The frame example moves into the independently scrolling sidebar with preview and feedback.

### English learning implementation

- The builder checks complete written forms and the clear alternatives allowed by each phrase. The speech
  recogniser keeps its existing accent, homophone and keyword rules. Choosing a meaning opens its builder.
  A complete answer for any offered option still returns that phrase ID, so clock and possession scenes
  keep their existing truth checks. The classroom can highlight its clock hands during a correction.
- Practice counts the strongest support the child saw or heard for the completed phrase. Word tiles
  count as partial support. A full model shown during a correction, requested as a hint, or played after
  a speech miss counts as full support. Only a completed prompt updates the save.
- On a repeated correction the builder moves the first model words into place and keeps the remaining
  words available for repair. The counting prompt passes the item's singular and plural forms so the same
  typed answer can be corrected in place.

### Four Seasons Town integration (2026-12-09, finished by Claude after Codex usage ran out)
- **One bright star, in Cal's order:** Cal → Sunny (weather) → a mountain sign → a house lot → a tree spot →
  Cal again once the calendar opens. Other signs and outlines still answer clicks; only the next one glows.
- **Weather:** Sunny offers the six kinds in a menu, then the child draws it (`drawFor` strict for sun, cloud,
  snowflake, lightning, rainbow; rain is a free drawing checked by `acceptRainDrawing`, because the model has no
  rain label). Sunny then asks "How's the weather?" ("It's sunny / cloudy / rainy / snowy / stormy." or
  "I see a rainbow!"). Snow is refused outside winter with a short explanation unless the debug panel's
  "Free weather" is on. *Rejected:* weather chosen by recognising the drawing alone (one drawing can be a sun
  or a balloon; the menu makes the English goal clear first).
- **Winter trees** are free drawings checked by `bareWinterTree` (Quick Draw's "tree" expects leaves); the other
  seasons use `drawFor("tree")` and then a colour check with a one-line seasonal hint before redrawing.
- **Season change:** Cal's month question after the unlock; a new season pans over three views (about 6 s),
  switching palette, ridges, saved trees and the default weather at the highest view. Snow only comes from
  snowfall: it melts when the season changes or the weather stops.
- **Bus hint banner:** raised above the town's place labels by a seasons-only CSS rule (the stylesheet is added
  only when the expansion loads, so the classroom game's toast is untouched). The objective pill stays: the
  hint sits below it and is shown for 3.5 s.
- **Test drawings** (`src/seasons/testArt.ts`) are checked against the real model in `testArt.test.ts`, so the
  browser spec never depends on a drawing the model would refuse.
- **Seasons prompts don't count toward English practice (merge fix, 2026-12-09):** the expansion's asks set
  `SeasonsExpansion.asking`, and `Game.recordPractice` skips them, so `ms.save.v1` stays untouched by the debug
  expansion. *Rejected:* a seasons-owned practice store. It isn't needed while Seasons stays debug-only.
## 2026-12-08 — Plan review: bus front clipping, three Bookstore stories in one visit (user plan; Claude directly, no Codex)

**Bus: cause found by staged repro** (`scripts/bus-front-shots.mjs`: paper, preview card, arriving, stopped from the
game camera, side and front close-ups, with the fitted numbers in `report.json`). The saved art, silhouette,
triangulation, winding, UVs and culling were all correct; the front was cut by the **doorway**. `checkBus` searched
door positions from the nose forwards with only a 2.5 cm margin, so on rectangular, asymmetric and most child-like
fronts the door hole started 5 cm behind the nose: it removed the child's front outline line, the windscreen and
the headlight area in 3D, and the preview card's door frame lay on the same spot. Second, smaller cause: the stop
camera aimed at the door, so the rear ran off the right edge and the corner house hid the rear wheel.
- **Door rule:** body must remain ahead of the doorway over its whole height (`DOOR_FRONT_PILLAR` 0.3 m, tested as
  part of the door's clear strip, so sloping and rounded noses count only where there is body). The door prefers
  the paper guide's place (16% of the body length behind the nose, at most 0.9 m) and the front wheel goes behind
  the door when the wheelbase allows (as on the guide), so a wheel does not cover a headlight at the nose. A body
  that only has room for a door against the nose is now refused while drawing with "Make more room for the door!".
  *Rejected:* shrinking the door; moving the door to the rear; enlarging or boxing the body.
- **Saved buses** (`savedBusFit`): the new rule first; a body accepted under the old rule that fails it keeps the
  old door placement rather than dropping to the legacy platform. Saved chassis art keeps the old rule exactly.
- **Detached details:** a piece drawn within 5% of the drawing's size of the body (a headlight, a bumper) is joined
  to the body by a small bridge in the silhouette (`silhouette(art, { attach })`, bus only), so it is part of the
  solid body, the preview and the lights' placement instead of floating as its own solid. Farther pieces stay
  separate pieces as before. *Rejected:* dropping detached pieces; one convex hull (loses the drawn shape).
- **Stop camera:** aimed at the middle of the stopped bus from the left and above (whole bus, both wheels, bench
  and sign in frame at 1366x768, nothing in front of it).

**Bookstore:** confirmed cause (`return` after Reading Time). After each new book's Reading Time a menu over the
shelf view offers "Make another book!" (back to the chooser) or "Back to the room"; when all three are finished
the first button reads "Look at my books". *Added to the plan:* stopping a story part-way (page editor Cancel, a
cancelled drawing, "Later") now returns to the chooser instead of ending the visit, so the child can switch
stories without leaving; the chooser's own "Back to the room" still closes the activity. Restoration stays tied
to the first Reading Time. *Not done (noted):* after "Back to the room" the chooser opens again only on the next
visit (no in-room "talk to Ms. Shiori" entry); the plan did not ask for one.

## 2026-12-08 — Plan review: tappable floating stars (user plan; Claude directly, no Codex)

Children tapped the postgame stars and nothing happened (only the spot's invisible hotspot below answered).
Accepted with changes. Most of the asked-for flow already existed in `runTownActivity` (walk there with the
town's router, open the activity, `townActivity` ignores further taps, stars hidden while one runs, controls
restored in `finally`); the missing piece was a hit test on the star itself.
- **Hit test:** screen space, not a raycast. At tap time each visible star's position is projected
  (`TownSparkles.pick`), and the target is a square of 56 CSS px (`STAR_HIT_HALF` 28) around it, or the drawn
  star's projected size if larger; with two overlapping targets the nearer centre wins (`hitStar`, unit tested).
  Projected per tap, so it cannot drift from the star as the camera moves; nothing runs per frame and no DOM is
  added. *Rejected:* DOM buttons over the canvas (per-frame layout updates, would block taps around them);
  enlarging the sprite or adding a big invisible raycast mesh (a 3D box grows and shrinks with distance).
- **Priority:** a star is checked first in `clickTown`, ahead of left-behind activity objects, spot hotspots,
  people, Taro, buildings and the ground; only when town interaction is ready and not in the map view. Hover
  shows the pointer cursor over a star. Occlusion is ignored (stars float above their spot).
- **Feedback:** the existing click sound; the tapped star swells and brightens for 0.45 s. *Changed from the plan:*
  while the player walks there, the tapped star stays shown (the others hide) so the child sees where they are
  going; all stars hide once the activity opens. The bilingual activity name (the spot's existing prompt) shows
  as a toast only when a walk is needed (nearby, the activity opens at once and needs no label).
- **Navigation failure:** if the walk ends out of reach, "Hmm, I can't get there. Try again!" / 「そこへ いけないよ。
  もう いちど！」 and normal play resumes (was silent).
- Test hook: `townStarState` (`approach`: the spot being walked to; `starts`: activities started).
- **Found while testing: a tap dead zone at the bottom of every screen.** `#ui > * { pointer-events: auto }` (an
  id selector) outranked `.dialogue.hidden { pointer-events: none }`, so the faded-out dialogue panel (1000 x 132 px,
  bottom centre) caught every tap meant for the scene behind it, here the bus stop's star, and in general any
  ground, object or person in that strip. Fixed in the shell: `#ui > .hidden { pointer-events: none }` (only the
  dialogue and the objective pill fade out by opacity; the other hidden panels use `display: none`).

## 2026-12-08 — Plan review: microphone spam exploit (user plan; Claude directly)

Report: children reached the answer cards by pressing the mic repeatedly without speaking. Finding: true
silence, stops, cancels, no-speech timeouts and speech events without words already never counted (rule since
2026-11-23), and each press already counted at most one miss. The open path was **noise transcripts**: Chrome
writes breath, desk bumps, hesitation and stray sounds as "uh", "hmm", "a", "Oh." and any non-empty transcript
counted as a wrong answer, so three noisy presses unlocked the cards. Accepted with changes:
- **A miss needs a credible spoken attempt** (`isCredibleSpeech` in `speech/match.ts`): at least one number or
  one real word of two letters or more; filler sounds (uh, um, hmm, oh, ah, ha…) and single letters are not an
  attempt. Short real answers ("Hi", "No", "OK", "8") stay credible. Everything else is the silence path: no
  miss, no wrong-answer sound or hint, status 「マイクに向かって英語を話してみよう！」 / "Speak English into the
  mic!" (after two such presses the sentence is still modelled once, as before). Used only for counting;
  acceptance, matching tolerance, the three-miss card threshold, briefRetry, mic-off and permission fallbacks
  are unchanged.
- *Changed from the plan:* "credible speech detected but not recognised" (speechstart with no words) does
  **not** count. In Chrome that event is what noise produces, so counting it would reopen the exploit.
- *Rejected:* a parallel getUserMedia level meter with an adaptive noise floor. A second capture stream next to
  SpeechRecognition is an untested Chromebook risk on the core speaking path (monster-island lesson; the
  aquarium-tycoon meter is unverified on Chromebooks). The recogniser's own activity events (Chrome's
  noise-adapted voice detection) remain the activity signal. Known limit: a classmate's clear English picked up
  by the mic is still a credible transcript and can count; only a real Chromebook in a classroom can say how often.
- Already in place and kept: overlapping sessions are impossible (one session per prompt, a press while
  listening means "I'm done", presses during "Checking…" are ignored, 350 ms double-click guard); browser
  errors other than permission go to "The microphone couldn't connect" with no miss; the next press works.

## Plan review: drawing Finish spam (2026-12-09)

- Removed counter-based auto-acceptance from object and glyph recognition and the unsplit multi-character
  writing path. Recognition remains a pure decision about the target and drawing; thresholds, aliases,
  look-alikes, shape rules and surprise decisions are unchanged.
- A shared task-local `AttemptTracker` counts only meaningful geometry changes at Finish, relative to the last
  genuine submission. Strokes shorter than max(12 canvas px, 6% of the drawing's larger side) are dropped.
  Both signatures are rasterised on a 28 x 28 union-bbox grid with one-cell Manhattan dilation. Added plus
  removed cells must reach max(6, ceil(10% of previous occupancy)). Tuned from 20 x 20 / 15%: that setting
  hid a closed loop and a moved crossbar in a two-character drawing; the finer grid and narrower dilation
  preserve those corrections while the jitter test stays below threshold. This scales with small drawings, ignores recolouring,
  widths, dots, identical redraws and hand jitter, and allows corrections and smaller complete redraws.
  No comparison runs during pointer movement. Unchanged rejected submissions get a quiet bilingual nudge and
  a Hint pulse, without another surprise scene, failure sound, shake or spoken feedback.
- Hint stays voluntary from the start and reports its reached level. Help level is max(extraHelp ? 2 : 0,
  min(2, genuine misses), highest Hint level). Explicit **Finish with Help** unlocks for non-strict tasks at
  three genuine misses, or two with level-two help, or extraHelp plus one genuine miss. Under this formula the
  automatic stencil also reaches level two on the second genuine miss. Hints, waiting and repeated unchanged
  Finish presses alone never unlock assistance. Tracker state survives panel closure within the task loop.
- Assistance keeps the child's actual art, uses the existing celebration and rewards, logs `assist`, and says
  the magic pen helped. It makes no recognition claim. The button is hidden in free drawing and strict tasks;
  strict tasks keep their outline hints. No save-schema changes.
- Missing models keep immediate acceptance once the existing raw ink/size minimum is met, with an explanatory
  bilingual bubble. Spam gives no advantage on this path. Too-small drawings still ask for a bigger mark.
- Rejected: raising `helpAfter` (still rewards spam); per-target change thresholds (brittle and unnecessary);
  image diffs on every pen move (canvas work and memory cost on school Chromebooks).

## 2026-12-10 — Plan review: bicycle test ride blocked by NPCs (user plan; Claude directly)

Accepted with changes. **Cause:** `runTownActivity` stops every stroller where it stands, and `strollPaused`
holds them for the whole activity, so a child crossing the north lane stayed there. `blocked()` then paused the
bike sim every frame and nothing ever moved that person. Hana's walk to the bike had no time limit either.
Separately, people walked through the bike's side: the bike only checked in front of itself, and pedestrians
did not know the moving bike existed.
- **Before the test ride** (`clearTestStrip`, `town/bike.ts`): NPCs walking in are stopped. Everyone in the
  lane, or between it and the camera (z from the north kerb to the south pavement, the run's x span), walks with
  their own `go` onto the north pavement, behind the bike and out of the camera's way. The bike waits for them.
- **While riding (both kinds):** whoever is within 0.75 m of the next 3.5 m of the way is asked to step aside
  a few times a second. Whoever blocks the front wheel for 0.35 s is too. Bounds: a walk aside lasts at most
  4 s, then it ends at its spot if they are still on the way. After two walks in one ride the person is placed
  at once, and a 7 s backstop places whoever still blocks. The player in free play (town rides) is only moved
  when idle, or after 6 s.
- **Blocking follows the route**: people within 0.7 m of the next 1.4 m of the route, the old box on the
  straight test lane. Spots aside are at least 1 m from the sampled remaining route. Found in testing: the old
  straight box swept off the town loop's 0.7 m-radius U-turn onto "clear" spots, so a moved person still
  blocked, thousands of times.
- **Nobody walks into the bike:** during a ride every person's `collide` also refuses a step that brings them
  closer than their radius to the bike's oriented footprint (steps away are allowed). Restored at the ride's end.
- **Schedules:** people aside join `Game.bikeYield`, which `strollPaused` honours. A stroll or outing waits as
  for a conversation, so their loops never end (a plain `go` would cancel a stroller's walk, and
  `stroll` returns on `!ok`). Town rides release each person once the remaining route stays more than 1.6 m
  away. Every ride end (including leaving town) clears all of it. Hana's waiting spot is never chosen as a spot
  aside. Someone put there was wedged between her and the parked bike and could not stroll on.
- No change to bike physics, speed, metrics, feedback, camera, artwork or the thank-you scene. While stopped,
  the smoothed speed eases to 0, so the camera lead does not keep pointing ahead of a waiting bike.
- Cost: one route sample set (9 points) per frame for blocking; the look-ahead and spot search four times a
  second; the bike's mesh bounding boxes once a frame. No per-NPC pathfinding loop.
- Rejected: letting the bike pass through a stationary person after a timeout (visible clipping); freezing
  the whole town during town rides; teleporting NPCs away at the start (breaks scene continuity, used only
  as the bounded fallback).

## 2026-12-10 — Plan review: Four Seasons Town redesign (living town, resident wishes; debug-only)

User plan (35 sections, 7 phases), reviewed by Claude. **Accepted as the roadmap.** The direction replaces outlines
and a compulsory checklist with residents' wishes. This pass delivers Phases 1–2, spring story A (hanami) and winter
stories A–B without the ski resort. Everything else is deferred, in the order listed below. Seasons stays reachable
only with `?debug=1` and the Seasons toggle, with its own save `ms.seasons.v1`. Pushing to `main` changes the original
town only through the bus collision fix.

- **No outlines, signs, desaturation or Sunny.** Mountain, house and tree outlines, creator signs and the
  `unrestored` grey materials are removed. The park, fields, orchard, greenhouse and vendor stalls are ordinary
  coloured scenery. Sunny the Weather Robot and the weather station are removed. Saved creations from the old flow
  (ridges, houses, trees, weather drawings) still load and render, so old saves keep their work. Fountains: none.
- **Camera = the original town's follow camera** (`townLayout.FOLLOW`: up 13.6, back 13.6, look-ahead 2.2), clamped
  to the Seasons bounds. Wide shots only through one `cinematic()` helper. It eases to each view, holds, then eases
  back to the follow camera, and is used for the sakura bloom, sun/rain changes, the mountain rising and snowfall.
  *Rejected:* keeping a zoomed-out default (the characters are too small at 1366×768).
- **Calendar always open.** Cal stays as the month/season teacher and changes the month whenever asked. Spring and
  winter carry stories this pass. Summer and autumn are reachable scenery whose residents say their stories are
  coming. `missions` / `calendarUnlocked` stay in the save for compatibility and are no longer read.
- **Resident stories.** A small engine (`src/seasons/stories/`). Each story declares residents, prerequisites,
  the resident showing a request star, an async `run` per interaction and an optional `update` for after-story life.
  Progress is saved per story (`stage`, `done`, small JSON data). Stories are code, not a DSL. Several can be active.
  Residents are `Character`s with their own names and portraits through a guest-speaker registry in the dialogue
  (`Speaker` gains `guest:<id>`). *Rejected:* the CSS name override used for Cal and Sunny, which can't scale to a cast.
- **Weather by request, drawn once.** A resident asks; if the child has drawn that weather before, the saved
  drawing is reused (with an optional "Draw it again"); otherwise the draw panel opens there. A HUD weather button
  lists the weather already drawn. Choosing one asks the child to say the request ("I want a sunny day." /
  "I want rain." / "I want a windy day." / "I want snow."), through Seasons' own `ask`, so practice never reaches
  `ms.save.v1`. **Wind is new.** The model has no wind label, so like rain it is a free drawing checked by a rule
  (long curving strokes). Wind pushes petals and leaves sideways, sways the drawn trees and the grass, and is the
  hook for kites later. Snow stays winter-only unless debug "Free weather" is on. Stories may set weather for a beat;
  afterwards the child's choice stands.
- **Draw once, reproduce many:** one sakura drawing becomes an avenue of 6–8 billboard trees with seeded size, lean
  and blossom timing. One mountain drawing becomes one large landform.
- **Hanami (spring A):** a family (parent and two children) can't see cherry blossoms. The child draws one tree,
  checked with `drawFor("tree")` plus the spring colour check, and it becomes the avenue, which blooms with falling
  petals. Rain interrupts: umbrellas and shelter, "Oh no! It's rainy. I want a sunny day!", then the sun is drawn or
  reused, puddles dry and the family comes back. Food: sandwich (model label), strawberries (model label), juice
  (cup/mug labels) and rice ball (free drawing checked as a round/triangular closed shape, because the model has no
  onigiri). Then the picnic: blanket, the child's food drawings, sitting and eating, petals and a short cinematic.
  Afterwards the family picnics on spring days that are not rainy. Strawberries come from the farm once the farm
  exists (deferred).
- **Mountain and snow (winter A–B):** a skier ("I want to go skiing, but there is no mountain!") asks for one
  mountain. It is generated from the drawing as one solid, clearly visible landform. It keeps the drawing's
  silhouette, is no lower than a fixed share of the skyline from the town, and sits where scenery cannot hide it.
  The geometry is checked before the story moves on. A silhouette failure falls back to the drawing's main peaks
  (never an outline or an invisible ridge). It rises in a cinematic and is permanent across seasons, with seasonal
  vertex colours and snow from the shared snow cover. Then "There is no snow. I want snow!": snowfall (drawn or
  reused) accumulates visibly on roads, grass, roofs, trees and the mountain. *Deferred:* the ski resort, playable
  skiing and sledding (next winter pass).
- **Bus (both towns).** The original visit finishes untouched. About five seconds after the bus has gone, the same
  bus drives back in from the right through the normal arriving state, stops, opens the door, and only then is the
  Four Seasons star shown. No `park()` teleport. The bus is a solid moving obstacle for the player and NPCs, with bounds
  from the fitted body. It stops when its swept body path would touch a person and resumes when clear, with the traffic
  reservation kept. Only a character boarding or alighting may pass the door, and only while the bus is stopped
  with the door fully open. People blocked by a standing bus route round it or wait, never forever.
- **Deferred, in order:** flower park (§12), butterflies (§14), kite with wind (§15), Discovery Book (§13), with every
  fact checked against a cited source before it ships, farm (§16), clothing store (§17), ski resort with skiing
  and sledding (§20–21), snowman (§22), winter food (§23), December (§24), magical weather (§25), imports (§26),
  volumetric backpacks (§27), forgiving house fitting (§28), wider town life (§29).

### Implementation notes — Phases 1–2 foundation (2026-12-10)

- Removed creator geometry, pads, signs, restoration shaders, Sunny and the station obstacle. Plain distant
  hills and ordinary seasonal scenery remain; legacy saved creations rebuild at their original locations.
- Seasons exploration reuses `FOLLOW` with look coordinates clamped to its own bounds. Conversation views stay;
  the single `cinematic(views, hold)` helper locks input and eases back to follow. Month changes use it.
- Cal uses the guest-speaker registry with a robot portrait. The first lesson remains, and subsequent month
  changes need no unlock. Summer/autumn announce that stories are coming. Legacy mission fields only sanitize.
- `stories/index.ts` is the registration point. Each story owns saved stage/done/data; the engine owns resident
  lifecycle, navigation, requests and permanent sync hooks. Nori's small spring/winter wind wish is the sole demo;
  the full hanami and mountain/snow stories belong to later orders. Debug can set a story stage.
- Resident weather requests draw/reuse art and route speech through the Seasons asking guard. The HUD lists only
  saved, season-allowed weather. Wind adds rule-checked open curves, eased strength, sideways particle drift and
  shared shader sway; generator APIs remain compatible. No normal save fields or bus travel logic changed.
- Validation for this order is typecheck and unit tests only. The Seasons browser spec now describes bus entry,
  follow framing, open calendar, wind drawing/chooser, legacy artwork and reload; it was not run. Draw-call savings
  follow from removing creator/station meshes; runtime draw-call and visual acceptance are not measured here.
- Checks: `npm run typecheck` passed; `npm test` passed all 970 tests across 88 files (25.22 s). No browser run.

### Implementation notes — Winter stories A–B (2026-12-10)

- Kai is a winter-only guest resident near the north edge, with a waiting request star, a cap and a scarf
  coloured from his Look. The existing story engine saves stages; only `creations["winter-mountain"]` stores
  the new art. Completed Kai stands with a shared ski mesh and explains that the ski area is coming soon.
- One closed terrain mesh preserves the drawing's crest and main peaks, with genuine front/back slopes,
  an ink-profile fallback, size floors and finite/bounds/topology checks before progression. It rises over
  2.5 seconds in the shared cinematic. Legacy `buildRidge` saves remain behind the new mountain.
- Seasonal vertex colours and seeded instanced conifers reuse the same geometry all year. Snowfall reaches
  both town and skyline; the shared snow shader now covers streets, pavement and house materials as well as
  terrain/vegetation. Coverage builds over 42 seconds and melts on weather changes; seasons reset coverage.
- Added the ski-in-winter phrase/matcher, geometry/profile/projection tests, weather accumulation tests and
  a January end-to-end browser scenario using existing real-model-checked mountain/snowflake drawings.
  Browser/visual acceptance and Chromebook performance are not measured in this order.
- Validation: `npm run typecheck` passed; `npm test` passed 991 tests across 89 files (23.50 s).
  No Playwright, browser, visual or performance suites were run; no evidence images were produced.
### Implementation notes — Spring A: hanami (2026-12-10)

- Registered Mika, Aki and Yui as spring-only named guest residents. Their saved story moves through blossoms,
  rain, four separate food turns and picnic; the request star follows the waiting family member. Cancellation
  preserves that turn, and saved tree/food drawings offer reuse or redraw. All learner answers use `ctx.ask`;
  existing `hereYouAre` and `likeYes` phrases cover the new interactions without new phrase IDs.
- One strict tree drawing plus the spring colour check creates eight seeded, staggered growing trees with a
  blossom pop. The avenue uses one texture/material and 16 face instances; 48 pooled petals animate nearby.
  Rain sends the umbrella-carrying family to the avenue edge; the existing sunny-weather request draws/reuses
  the sun and clears wetness through the existing transition. Food targets add sandwich, strawberry and juice
  (cup/mug); rice balls use a tested closed round/triangle rule. No model wine-glass label is present.
- Story-owned scenery under `stories/hanami/` supplies the checker blanket, shared food geometry, repeated
  strawberries, shared umbrella resources and full disposal. Completed spring picnics alternate sitting,
  small emotes and short walks; wet weather sends the family to shelter. The saved avenue remains across
  seasons with a cheap foliage tint, while the family and picnic are spring-only. The engine now exposes its
  activity lock and permits story-owned strolling. No hooks or edits in `seasons.ts`, town or weather code.
- Added stage/cancellation/reuse, geometry, resource-ownership and real-model drawing tests, plus a spring
  hanami browser playthrough and reload/isolation assertions. Playwright and visual acceptance were not run.
- Validation: `npm run typecheck` passed; `npm test` passed 996 tests across 91 files (17.53 s). No browser run
  or screenshots; renderer and runtime visual/performance acceptance remain unmeasured.

## Plan review: Four Seasons construction, seasonal persistence, environment (2026-12-11)

Accepted with changes. Four Seasons stays debug-only (`?debug=1` + toggle; save `ms.seasons.v1`). Built: four
house lots with For Sale signs and a drawn-house flow (walls, roof, windows, door, resident at the door), per-season
persistence (`seasonal`, `monthly`, `teacher` in the save), Cal's "I want to go to [month]" practice with teacher
settings for allowed seasons and starting month, a Town View button, and snow footprints and bus tracks. Rejected:
exposing the town to ordinary players before approval. The yard kit for built houses, and real children's
drawings for houses, remain unverified or deferred.

### Implementation notes — world, calendar, camera

- Cal keeps the first calendar lesson. Subsequent conversations use “I want to go to [month]” and a season question
  through the Seasons speaking guard. After a wrong season, Cal explains which months belong to the right
  season and offers that answer for practice. Closed months are omitted from the sentence choices. Cal can
  still recognise a spoken request for one and explain that the season is closed.
- The debug panel saves allowed seasons and an optional starting month in `ms.seasons.v1`. At least one season
  stays open. If a restriction closes the selected starting month, the setting returns to Automatic, which
  uses the suggested month if it is open or the earliest open month otherwise. Reset retains teacher settings.
- The save keeps seasonal weather and visit flags, plus optional JSON data by season and month. Legacy weather
  seeds the saved month's season. Spring, summer and autumn start sunny. Winter starts cloudy until a snowflake
  drawing is available. A season's remembered weather takes precedence over its default; story beats can
  change it. Artwork and story progress remain global, so seasonal residents can resume their saved stages
  and the winter mountain remains visible throughout the year.
- Town View uses a slightly upward oblique camera with the whole playable town in frame. It pauses manual
  walking and leaves weather, residents and HUD interactions active. Conversation, drawing and cinematic
  views are temporary. The selected view is remembered for the current session, including a bus revisit.
  The E2E harness reads the active view, visible story markers and progress, available months and weather
  from `window.__ms.state().seasons`.

### Implementation notes — houses

- The four residential lots use one shared **売地 / Land for Sale** sign texture and material. Each vacant sign
  occupies a small navigation obstacle. Clicking or tapping it starts an optional guest-resident story in any
  month. The speaking prompt uses Seasons' `ask`; confirming writes the four drawings to `ms.seasons.v1` and
  marks that lot's story complete. The new house grows in place while the resident demonstrates the door.
- The fitter closes short gaps, traces irregular walls, and scales the facade to the lot. It seats the roof
  on the wall top, places a character-sized door at the base, and finds room for the drawn windows. Each
  fitted part maps back to its original artwork. The saved design stays art-only and existing houses use the
  same fitter on load. Renovation starts with the saved preview, and the live house is replaced on confirmation.
- The roof keeps the existing snow cover. One instanced garden mesh draws spring flowers, summer shrubs and
  autumn foliage and fallen leaves. The existing window rig opens on sunny spring days and warms its glass
  in winter and precipitation. Residents cross the actual doorway before hiding indoors and spend longer
  outside in summer. The entrance demonstration and daily routine derive from the built lot and weather.
- The Seasons debug state exposes lot occupancy, fitting UI stage, door progress and resident crossing counts.
  The Seasons browser spec captures the build and seasonal views with `MS_SHOTS` during controller acceptance.

### Implementation notes — snow tracks

- Seasons owns one atlas and instanced mesh with a fixed 900-record recycling buffer; nothing is saved or allocated by the ordinary town. Snow cover gates emission and melting, while elapsed time and the weather's eased snowfall intensity fade marks. Month changes, reset and town disposal clear them.
- Movement distance drives alternating character prints; the Seasons bus samples its fitted axle and wheel-side positions every half metre. Water is excluded except at bridges, and ground patch heights keep the marks close to the surface. Emission beyond 30 metres from the player is skipped.
- Future cat, bicycle, ski and sled systems can call `SnowTracks.emit` with their world contact position, movement heading, scale or tyre width, and foot side where applicable. Ski and runner marks use paired strips; no future entity is instantiated here.

## Plan review: Four Seasons aesthetic and environmental redesign (2026-12-11)

User plan (24 sections), reviewed by Claude. Accepted with changes. Debug-only like the rest of Four Seasons.
Builds on the 2026-12-11 construction/persistence pass (houses + signs, Town View, per-season state, snow tracks).

### Budget and evidence (applies to every slice)
- Draw calls in the default Seasons view: baseline 54–64 (2026-12-10). Ceiling after this whole pass: 80. Each slice
  reports its own delta from `scripts/seasons-views.mjs` report.json; a slice may add at most +6 to any viewpoint.
- Static scenery: merge into a few batched meshes per material (vertex colours), instancing for repeats, shared
  small canvas textures (<= 256 px), no new dynamic lights, no shadow maps. Shaders reuse the shared wind/snow
  uniforms (`gen/snowCover.ts`, weather wind).
- Before/after evidence: `scripts/seasons-views.mjs` contact sheets (empty and built presets).

### Player creativity guard (§19) — sharpened
Premade scenery must never pre-empt something the child is meant to draw. So: no generic sakura, no flower-park
beds with flower species, no butterflies, no clothing/food stalls, no generic houses, no crops that look like the
child's future crop drawings (soil beds, rows, irrigation and seedlings only), no decorative mountain. Generic
background trees (non-sakura), grass, wildflower specks in the lawn, bushes, rocks, reeds, benches, lanterns,
streetlights are fine.

### Changes to the plan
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

### Slices (router-dispatched, separate worktrees, file ownership)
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

### Implementation notes — slice B districts and river

- Deferred: the per-house yard kit (path, wall gap, mailbox) was not built in this pass; it needs the fitted
  door positions from `lots.ts` and belongs with the houses work.
- The two existing vendor counters gain trays, lanterns, planters and a bench. The stall's noren panels are fixed
  along the top and sway at the hem using the town wind uniforms. The farm has raised soil rows, season-tinted
  seedlings, irrigation, equipment and a small shed. The pipe-frame greenhouse suggests milky film with
  opaque depth-writing geometry.
- Park paths curve near the lawn edges and leave room for the sakura avenue and open-air activities. The festival
  square has perimeter posts and a notice board. `setFestivalDecor(kind | null)` stores the selected set for future
  stories and defaults to `null`. The selection is readable at `window.__ms.state().seasons.town.festivalDecor`.
- The canal uses stonework, grassy slopes and instanced bank detail beside a lower, darker water plane.
  The shader scrolls its flow and ripple pattern downstream. The two deck rectangles and the river's
  navigation obstacles are defined by the existing layout. The railing detail stays at the deck edges.
- Snow coverage uses the common upward-face shader on solid scenery. Static district geometry shares one
  civic mesh, with separate batches for season tint, wind, the canal surface and instanced details as needed.
  The controller's `seasons-views` matrix measures the per-view draw-call delta against the before-shots.

### Outcome (integration, 2026-12-11)

- Slices A (ground, contact shadows, outer hills), C (season palettes and lighting, distant hills, sakura avenue
  turning through the seasons, seasonal ground decor), D (sky, puddles and wetness, snow that accumulates, holds
  and melts, four time-of-day presets via `debugSetTimeOfDay`) and B (districts, canal) were merged on `fs4`.
  Codex reached its usage limit mid-pass; Claude finished the slices at the user's request.
- Draw calls (`seasons-views`, A18 Pro): default follow view 66–99 before vs 67–94 after on the same frames; other
  views within about ±9 apart from frames where walking residents happened to be in view. The 54–64 baseline in
  the budget predated the houses pass and is superseded.
- Deferred: the residential yard kit; a debug-panel time-of-day control; birds and insects (§18); frozen canal in
  winter; splash/puff/leaf effects.

## Plan review: My Alphabet Book (2026-12-11)

Accepted with changes. A fourth Bookstore entry, "My Alphabet Book", opens a volume chooser (A–G 7, H–N 7,
O–T 6, U–Z 6, any order; progress such as "A–G 3/7" on each cover). Finishing all four unlocks a golden A–Z book.
The three storybooks, their saves, rendering, Reading Time and the Bookstore's story-based restoration and
0/3 counter are unchanged.

- **Word list.** Each word has recognition support or uses the forgiving minimum-ink path: A apple, alligator
  (crocodile), ant · B ball, bear, banana · C cat, car, cake · D dog, duck, donut · E egg, elephant, envelope ·
  F fish, frog, flower · G grapes, guitar, goat · H hat, house, horse · I insect (bee/butterfly), igloo, ink ·
  J juice (cup/mug), jet (airplane), jellyfish · K kangaroo, key, kite · L lion, leaf, lollipop · M monkey, moon, mouse ·
  N nest, nose, nine (digit 9) · O octopus, ostrich, ox · P pig, pen, penguin · Q queen, quilt, quail ·
  R rabbit, rainbow, robot · S sun, snake, sandwich · T tiger, turtle (sea turtle), table · U umbrella, up, underwear ·
  V van (car/bus), violin (guitar), vase · W watermelon, whale, window · X box (square), fox, six (digit 6) ·
  Y yo-yo (circle), yacht (sailboat), yak · Z zebra, zipper, zoo. Words from the plan with no recognition support,
  or that clashed (fox is the X word), were replaced. Q is taught as "qu" /kw/. X pages read "X is in box."
- **Letter sounds are recorded clips, never browser TTS.** They come from Open Letter Sounds
  (https://github.com/purplecomputerorg/openlettersounds, `sounds/en-us/marin`, CC0 1.0, every clip reviewed by a
  person): short vowels, hard C/G, Q /kw/, X /ks/, stops without an added vowel, held continuants.
  `scripts/phonics-audio.mjs <folder>` pads each with 150 ms of silence in front (Safari dropped the start of short
  clips) and converts it to `public/audio/phonics/<letter>.m4a` (244 kB in all, loaded one at a time). The user
  listened in Safari and Chrome and accepted them. Rejected: macOS `say` phoneme mode (ignored on macOS 26) and
  AVSpeechSynthesizer IPA clips (consonants robotic; looping and doubling them sounded worse). A missing clip hides
  the sound button.
- **Flow.** Letter card (name and sound replay at no cost, three illustrated words with the letter highlighted and
  a speaker each) → say the whole word (existing ask, credible-speech gate and mic-off tap path unchanged; never an
  isolated phoneme) → draw it (shared `drawFor` loop with a `GuidedDrawingTarget`; non-strict; free words use the
  minimum-ink rule while the Finish-spam detector and Finish with Help still apply; Hint shows the word's picture
  when there is no example drawing) → the page is saved at once → it pops in and is read aloud → Next / Stop.
  Change a page replaces the old art only when the new drawing is accepted.
- **Save.** `postgame.bookstore.alphabet` `{ pages: { [letter]: { word, art } }, completeCelebrated }`, sanitized on
  load (unknown letters/words and invalid art dropped); old saves get defaults. Volume progress and the unlock are
  derived from the pages, with no stored counters.
- **Books.** One word page per spread (`childPictureBook`), finished volumes and the golden book on the display's
  new upper ledge (`alphabetBookSlots`), Reading Time through the shared `readAloud` (extracted from the story
  Reading Time without behaviour change), browse with letter name / sound / word / sentence buttons.
- **Extensibility.** `WordPictureBook` / `WordPicturePage` in `alphabet/letters.ts`; a later picture book is a data
  file plus registration. Not built.
- Rejected: four separate chooser entries (crowds the story chooser); TTS letter sounds; stored volume counters.

## Plan review: Four Seasons spring redesign — nature, river, bridge, hanami (2026-12-12)

User plan (28 sections, phases A–H), reviewed by Claude. **Accepted as the spring roadmap with the changes below.**
It supersedes the 2026-12-10 spring flow (Mika/Aki/Yui hanami, Nori's spring wind wish) and the 2026-12-11 grid
layout (high road, cross road, festival square, vendor, greenhouse, orchard, straight canal). Debug-only as before
(`?debug=1` + Seasons toggle, save `ms.seasons.v1`). Visual architecture by Claude; story flow and minigame
via the worker router, in separate worktrees with frozen interfaces (`src/seasons/spring/api.ts`).

### Geography (frozen in `layout.ts`)
- x east, z south (camera looks north). Main road and bus stop stay at the south edge (z 3.65–7.45). Walkable
  bounds grow to x −26…26, z −24…3.5 north of the road, plus the pavement strip.
- **River spine** (designer path): enters from the distant north (where the autumn valley/waterfall will feed it),
  runs south down the middle-east, sweeps east in a bend and leaves the east edge north of the road. Farmland is
  the north-east pocket beyond it; the community is west and south. The road never meets the river.
- **Bridge site** on the north–south leg, so the follow camera sees the drawn bridge side-on (the child's drawing
  faces the player). The hanami meadow is the west bank of the same leg, north of the bridge, along its meander.
- Lots (4, organic, varied headings): riverside, west hillside, overlooking the summer lake reserve, foothills.
  Reserves are plain countryside: lake (north-west meadow), valley/waterfall (beyond the north edge, river source),
  winter mountain (moved to the north-west skyline so it never covers the valley), clothing store (south-west,
  by the road). No outlines or markers anywhere.

### Changes to the plan
- **§8 river fitting:** the drawing is projected onto the spine (arc length s, signed offset d). The offsets become a
  smoothed, curvature-limited profile clamped to a corridor, with ends eased into the fixed entry/exit. The child's
  meanders survive; topology can't break (farm always separated, bus stop/lots/road never touched). Saved as
  48 offsets + the art (`save.geography.river`). *Rejected:* free polyline rivers (any drawing could isolate the
  bus stop or need endless validation).
- **§8 water:** one ribbon mesh with a flow shader (scrolling streaks along s, ripples, bank-edge foam, depth tint),
  carved channel in the existing ground heightfield, instanced stones/reeds. Creation cinematic: the channel sinks,
  then water fills downstream from the source (shader front along s).
- **§9 navigation:** `NavMap` gains capsule obstacles (river segments) and openings (bridge deck). No other crossing:
  the river spans the full bounds.
- **§10 bridge:** side-view drawing; the child's art is the bridge's two side faces (alpha-cut texture), with a
  generated plank deck and abutments fitted to the real span. Deck rise follows the drawing's underside
  (flat → arched, capped at 0.45 m); walkers' height follows the deck. Rule check: wide enough, not a dot.
- **§12 houses:** existing four-step designer unchanged; two houses required, lots 3–4 optional. Signs (売地) appear
  only from the arrivals stage.
- **§15/§18 rain:** the farmer's rain request belongs to the strawberry beat ("The strawberries need rain!"): rain
  grows them. It is not a second water request after the river. The hanami rain interruption follows later, once.
- **§16 food:** an explicit edible label map; non-food drawings get specific feedback; unsupported foods offer a
  guided choice (draw one of the listed foods) instead of a loop.
- **§17 imports:** read `ms.save.v1` read-only for food (bakery/market/zoo food) and toys/stationery art.
  Fallbacks are simple generated items so the minigame is always playable.
- **§21 optional activities:** deferred (fishing, butterflies, kite, flowerbeds). Lots 3–4 and the minigame replay
  are the only optional spring extras now.
- **§22 sequential year:** first year is spring only until spring completes; then Cal opens summer, whose stories
  are not built, so summer shows scenery and "Summer stories are coming soon!". Autumn/winter stay closed in year one.
  Debug teacher settings can still open any season for testing. The existing winter mountain/snow story stays in
  code (winter only) and is unreachable in year one.
- **Old saves:** artwork is never deleted. Old hanami/sakura, house and weather drawings are offered as
  "Use my drawing" where the new flow asks for the same thing; old house designs are not auto-placed (the story
  starts at arrival). `save.v` stays 1 with additive fields.
- **Clothing store:** not built (reserve only).

### Slices
- Claude: layout, ground/paths, river model + mesh + nav, bridge generator, farm scenery, hanami grove composition
  and petals, bus-stop panorama camera with hysteresis, postcard camera, overhead river drawing panel.
- Worker S: spring story chain (farmer → river → bridge → arrivals → signs/houses → sakura → strawberries + rain →
  hungry resident → hanami rain/sun → picnic → minigame → Cal), save migration, sequential calendar, tests.
- Worker M: eating minigame (2D overlay), food map, read-only original-save imports, tests.

### Implementation notes — eating minigame

- The modal uses one visible 2D canvas and caches the player's portrait and each item's art for the
  session. A fixed-step simulation schedules arrivals at the mouth so that later items can fly faster
  while leaving keyboard players time to cross the play area between bites.
- The food list includes edible sketch-model categories. Cup and mug remain drink-prompt proxies, and
  the Zoo's mature bamboo stalk stays out of the picnic. Spring art gets first priority, followed by
  original-town drawings copied through the existing save loader. Generated pictures cover empty pools.
- Controller acceptance can read a fresh snapshot from `document.querySelector('[data-test="eating-game"]').eatingState()`.
  The snapshot includes phase, time left, head and mouth coordinates, active item positions, scores, and hearts.

### Implementation notes — spring story chain

- One saved `spring` story advances from arrival through river, bridge, arrivals, houses, sakura, strawberries,
  hungry, hanami-rain, picnic, minigame, closing and complete. Haru has the first request. Emi and Ren arrive
  together and commission lots 1 and 2 in order. Lots 3 and 4 become optional commissions after Cal's closing.
  Nori's wind request is winter-only. Kai's winter story keeps its debug access.
- A drawing is saved when it is accepted. Bridge crossing, strawberry growth and harvest, hanami weather and
  the minigame have checkpoints. On re-entry the SpringWorld API restores permanent creations before residents
  are placed. The bridge refits from its saved drawing on restoration, as the API takes art and returns the rise.
  Spring strawberries and picnic dishes are removed for other seasons and brought back on return.
- Cal's default first visit uses the current spring month, with March as the fallback for other dates.
  Year-one travel opens summer after the closing lesson. Explicit debug calendar settings override this sequence.
  The expansion writes `ms.seasons.v1`. Original-town bus and food art are read from their existing save.
- Migration starts old hanami and housing saves at arrival. Earlier house designs move to reusable drafts in
  the same save and can open directly at the house preview if they fit. Legacy sakura can be reused for the
  grove, and saved weather drawings use the existing reuse prompt.
- The story runs against the frozen spring and eating game interfaces. Overhead map alignment, bridge terrain
  and navigation, sign art, food imports and the eating overlay are supplied by the corresponding slices.
  The resident seats provide a position and look target, so bench seating uses a 0.42 m seat height.
  The controller can observe the stages, current marker, residents, growth, harvest and picnic through
  `window.__ms.state().seasons.stories` and `window.__ms.state().seasons.spring`.

### Integration, visual acceptance and fixes (Claude, 2026-12-12)
Judged from rendered frames (`scripts/spring-shots.mjs`, Apple A18 Pro), presets `arrival` and `complete`,
months 4/7/10/1, sun and rain.
- **Sakura see-through:** trees in front of a person open a soft screen-space disc around that person
  (per-person pixel centre, window depth and radius uniforms; ordered 4x4 dither on the rim). Only fragments
  nearer than the person are cut. Rejected: the whole-tree dithered fade (read as pixel noise and emptied the
  grove from the follow camera) and alpha blending (instance sorting).
- **Town View** becomes a high oblique overview `(-2,30,42) → (4,8,-6)`. This supersedes the 2026-12-11
  "slightly upward oblique camera": from 63 m south at 8 m height the drawn river, bridge, grove and lots were
  grazing slivers. A search keeps every lot, the farm, the bus stop, the north edge of the land and the winter
  mountain's peak inside 92% of the frame at 16:9 and 4:3. seasons.spec checks that framing instead of the
  old "sky above half the frame".
- **Bus-stop panorama** `(-2,18.5,29) → (0.5,0,-6)` (searched): Cal stays clear of the debug panel and off the
  bottom edge at 1366×768, and the shelter and farm stay in frame at 1024×768. Before, Cal sat under the panel,
  so a click on Cal went to the panel.
- **Postcard view:** from the farm bank about 6 m downstream, looking back up the river at the bridge with the
  grove behind it. The first version put the camera inside house 0.
- **Farm aisles 1 m** (beds 0.95 m on 1.95 m centres, ending short of the shed). With 0.5 m aisles the 0.28 m
  nav radius made two harvest spots unreachable, and Haru and the player stalled. `farm.test.ts` pins
  reachability; it fails on the old layout.
- **River ends:** the east run-out keeps a low valley in the outer hills and is carved past the fine grid,
  because the water sits at a fixed level and was running under the east hill. In the north the river still
  comes out of the hills, uncarved.
- **Winter banks:** the lush bank tint fades to bare earth with snow cover. Snow sits thinner on the carved
  slope, so the bank read as a green ring around the river.
- **Bugs found only in frames:** the plank deck rendered black (vertexColors without a colour attribute).
  River stones and reeds all sat at the origin as one 1 m "boulder" (`reveal` returned early on its first call).
- **Spec harness (Codex's seasons.spec, first browser run):**
  - The river is drawn on the overhead map with a real pointer drag through `data-map`; it was written against
    a stub that used the shared drawing panel.
  - The non-food precondition accepts any non-food label: the model reads the synthetic sun as "snowflake".
  - The guided fallback offers apple and banana, the suggestions with verified trace examples, not a sandwich.
  - The picnic game is continued through `eating-continue`.
- **Draw calls (A18 Pro):** follow views 31–83, bus-stop panorama and Town View 118 with every resident in
  view. Characters are about 60 of those (Cal alone 21); the river, bridge, grove and picnic are 3/4/4/6.
  Chromebook cost is not measured.
- **Deferred:** generated bare twigs for the winter sakura (the seasonal rule keeps the child's trunk; a typical
  trunk that ends at the crown reads as a stump).

## Plan review: spring refinements, landscape creation and the move to summer (2026-12-13)

User plan (40 sections, phases A–H), reviewed by Claude. **Accepted with the changes below.** Builds on the
2026-12-12 spring redesign; Four Seasons stays debug-only; no clothing store, no summer story.

### Shared UI (Part A) — accepted
- §2 Toy handover: the player says "Here you are!" / 「はい、どうぞ！」; "Give it to them" was an instruction shown as
  speech. Instructions (what to do) and lines (what the child says) stay separate everywhere; the toy moves only
  after the line succeeds.
- §3 Audio: one shared guard in the speech layer, keyed by utterance. A press while the same line plays is
  ignored (no restart, no queue), the button shows a playing state, and replay works once it ends. Four or more
  ignored presses within a few seconds show a silent "Please listen!" / 「さいごまで きいてね！」 once; the counter
  resets after quiet play. Separate from the microphone guard. Replays after playback ends never count.
- §4 Drawing popups: floating instructions never take pointer input, fade after ~4 s, hide at once when the
  pointer comes within a margin of them or a stroke starts, and may return after ~10 s idle if nothing is drawn
  under them. Rejection feedback is placed away from the problem point. The fixed instruction strip (English,
  Japanese, audio) and Next/Finish stay visible at 1366 × 768.
- The shared audio guard accepts promise-based playback as well as speech; recorded phonics uses the same
  button guard. A silent warning counts only presses ignored during playback, separately from microphone logic.
- Four Seasons house construction uses the shared drawing panel's instruction button, so that button is guarded
  there automatically. No separate audio replay button was found in `src/seasons/ui/houseDesigner.ts` or
  `src/seasons/spring/riverPanel.ts`; any new or independently implemented Four Seasons audio buttons still need
  wiring by the controller with `guardAudioButton`.

### Landscape creation (Part B) — accepted with changes
- §6 **Camera:** a near-top-down *perspective* camera (high, steep) over the real town, not a true orthographic
  camera: the engine has one perspective camera that every pass uses. Screen → world by intersecting the ground
  plane (the land where drawing matters is level). Strokes are kept in world x/z.
- §6 **Modes:** the river needs no Explore mode (the whole land, farmer, farm, bus stop and lots fit in one frame);
  Explore applies to choosing the bridge crossing. Undo, erase and clear; *rejected:* redo (no other drawing tool
  in the game has it).
- §7 **River:** topology stays the designer spine plus offsets (*rejected again:* free polylines; any drawing could
  isolate the bus stop or cut a lot). What changes is how much of the drawing survives: v2 saves 96 stations
  (was 48), no smoothing beyond gap filling, a doubled bend limit, and the **child's widths** (the painted spread
  across the river at each station; was a seeded wave). The allowed corridor is shown faintly on the land while
  drawing, and the fitted river previews on the land before "Make it!", so a correction is seen, never silent.
  v1 saves keep their 48 offsets and seeded widths.
- §9 **Bridge site:** the child walks (or taps, which walks) along the bank in a top-down follow view; the nearest
  valid crossing glows across the water and an invalid spot says why (too wide, too close to a house or tree,
  too curved). Valid anywhere along the river where both ends are reachable free ground. The guide exists only
  while choosing (consistent with "no markers" in the built world).
- §10 **Bridge:** drawn from above over the chosen crossing. The visible bridge is the child's drawing: a flat deck
  whose shape is the drawing's filled silhouette and whose top is the drawing itself, with a thin edge band in
  the drawing's own colour so it reads from the oblique camera; small abutments are tucked under the banks. No
  generated planks. The walking strip is fixed (nav), and the drawing must cover it bank to bank. Saved as the art
  plus the arc length `s` (v2). v1 bridges (side-view art at the fixed site) keep their original rendering: their
  art has no top view, and the plan's migration rule (§36) wins over §10 for them.
- §11 The landscape mode is a small reusable module (camera, ground mapping, brush strokes, preview hook) without
  future activities.

### Residents and houses (Part C) — accepted
- §12 Passengers start hidden inside, appear in the open doorway one at a time, step out along the door's normal
  and clear the door before the next; the door closes before the bus leaves.
- §13 Floors 1–3 chosen before the walls; the four drawing stages stay. Footprint unchanged; height grows less
  than linearly so three floors stay countryside-scale. Doors on the ground floor; windows anywhere on the walls.
  Old houses default to one floor.
- §13 Implementation: wall heights are 3, 5.1 and 6.9 metres for the same drawing; width and depth use the
  original one-floor fitting. Floor guides are temporary; floor changes refit all drawing layers together.
- §13 Openings retain their drawn textures: doors fit inside the ground-floor band and windows can be placed
  on any floor, with no per-floor quota. Existing roof seating and navigation use the fitted wall and door.
- §14 Emi's disappearance: the cause is confirmed in the slice before the fix. General rule in the story layer: the
  resident a compulsory objective needs is pinned outdoors, visible and reachable (no strolling, no going
  indoors); a failed route recovers by walking to the nearest reachable spot, with an off-screen snap as last
  resort.

### Camera occlusion and hanami (Part D) — accepted with a different technique
- §15 *Rejected:* whole-object 15–25 % alpha. Alpha-blended drawn art needs depth sorting (double-sided art planes
  break), and it fades parts that block nothing. Instead the sakura's screen-space see-through (dithered discs
  around people) becomes one shared module used by houses, sakura, scenery trees, the bridge and the bus: only
  fragments nearer the camera than a subject and inside its disc are thinned, foliage fully, walls and roofs to
  about 20 % coverage, trunks about half. Subjects are the player, the speaker and listener, and in cinematics
  every story character in frame near the look point plus registered objects (picnic). Discs ease in and out
  (hysteresis). Cost: a small uniform array per shared material; no per-frame raycasts.
- §16 The grove is re-planned around a picnic clearing and a trunk-free viewing corridor for the close, orbit and
  pull-back cameras; trees cluster behind and beside; a few petals float on the river.

### Agriculture and food (Part E) — accepted
- §17 The farmer's rain request is removed: irrigation channels carry river water to the beds and the
  strawberries grow (accelerated). Rain stays a weather choice; the scripted rain is the finale.
- §18 The child's answer sets the count ("One/Two/…/Five, please" accepted); the farmer picks that many into a
  basket of the child's strawberries and hands it over ("Here you are!" → "Thank you!" → "You're welcome!"). The
  basket sits on the picnic blanket later. Saved count; never handed twice.
- §19 Verified against the model: the edible categories are `FOOD_LABELS` in `src/seasons/food.ts` (24, all direct
  sketch-model categories). Suggestions come only from that list. The model cannot tell "unsupported food" from
  "unrecognised", so an uncertain drawing is never called wrong: the feedback offers suggestions. Food the child
  drew in the original town can be reused without recognition.

### Spring finale and summer (Parts F–G) — accepted
- New order: … houses → (Emi and Ren walk to the river) → sakura → strawberries (irrigation, handover) → hungry →
  picnic → minigame → **finale** → complete. The finale starts automatically after the game: close picnic, slow
  pivot, rain, a child's wish ("I want a sunny day."), the player answers ("Let's make it sunny!"), the sun
  drawing, sunshine, close-up, one continuous pull-back, a 5–8 s clean panorama, then the summer question.
- "Not yet" → spring free play (completed; picnic game replayable; Cal offers summer). "Yes, please!" → calendar
  time-lapse (months advance from the saved month to August), stop-motion resident schedules (stepped poses on
  scripted routes, not a sped-up simulation), and the land blends to summer (ground and grass colours, sakura
  pink → green from the same art, petals stop, brighter light, a few fast sun arcs). Summer arrives with
  "August · Summer" and safe exploration; summer stories show "coming soon".
- *Rejected:* cicada and summer ambience audio (the game has no ambient sound system; out of scope).
- Story API additions (frozen 2026-12-13, `stories/types.ts`, `spring/api.ts`): `ctx.scene(camera ⇒ …)` with a
  per-frame camera and a clean (HUD-free) mode; `WeatherRequest.answer`; `SpringWorld.designBridge`,
  `buildBridge(art, params, animate)`, `setIrrigation`, `setBasket`, `finaleViews`, `spots().picnicPlay`; town
  `blendSeason(from, to, t)` and `timeLapse(phase)` for the transition.

### Slices
- Claude: landscape mode (river and bridge), river v2 fitting, top-down bridge, shared see-through occlusion, grove
  re-plan, irrigation and basket visuals, finale cameras, season blend, integration and acceptance.
- Router (Codex expected): (1) shared UI (Part A); (2) house floors (§13); (3) spring story (§12, §14, §17–§19,
  §20–§34 story side, §36 migration) against the frozen APIs. Separate worktrees; Claude owns `src/seasons/spring/**`,
  `town.ts`, `gen/` and the river/bridge steps of `seasons.spec.ts`.

### Spring story implementation

- Emi could be in the house's `inside` phase when the second house completed. The old sakura stage then suspended
  her house routine with her model hidden. Gathering now waits for the house door exit before handing Emi and Ren
  to the story. The objective waits for a visible resident on ground connected to the player's route.
- Residents use the fitted bus doorstep and wait on the pavement until the bus clears the road. A temporary fitted
  bus covers old bus drawings without a usable door and debug visits without a bus drawing.
- The strawberry answer is saved before picking. Individual picks and the basket transfer are checkpoints, and
  legacy growth and harvest progress carry forward. Free food drawings use the model's confidence to distinguish
  a recognised non-food from an uncertain sketch. Imported drawings bypass recognition.
- Rain stays in the Weather menu. The first manual selection can create a rain drawing if the child has none.
- The finale holds one scene camera through the weather prompt and drawing. Sunlight resumes from its checkpoint.
  Yes saves the choice before the calendar starts, and August is committed through the regular month change.
  The calendar starts on day one of the saved month because the save has month granularity.

### Implementation notes (2026-12-13, acceptance)
- **A tapped request always reaches the talk.** In about 1 run in 3 of the spring chain, the player never reached Emi after a star tap. The approach failed (no reachable spot from where the player stood, or the walk failed), and the click handler returned silently. That broke §14's rule. Now a failed approach recovers to a spot reachable from the resident's side, and snaps beside them as a last resort. The approach runs while the controller is busy, so a failure can never be the child redirecting the player. Rejected: retrying the same walk (it fails the same way) and silent failure (the child taps and nothing happens). The exact trigger (a blocked start cell, or Emi moving after the player was placed) was not isolated, because the read-only diagnosis stopped at the Codex usage limit. The recovery covers both.
- **The seasons spec reads a request star's screen position on every poll.** It used to read it once, before the camera had settled after placing the player. This was a test race, not a game fault: the star was drawn and could be picked where it really was.
- **Finale accepted from frames** (the `spring-shots` `preset=finale` run): close-up and orbit, rain with umbrellas, the sun question, sun and picnic, the clean panorama, the summer offer, calendar pages June → July with the sakura going green, and August. `FINALE_PANORAMA` is kept as is. The house windows open during the time-lapse because of the existing warm-day rule in `lots.ts`.


## Plan review: Four Seasons summer — lake, matsuri, fireworks (2026-12-13)

User plan (44 sections, parts A–L), reviewed by Claude. **Accepted with the changes below.** Summer follows the
spring finale's time-lapse to August. Four Seasons stays debug-only (`ms.seasons.v1`; `ms.save.v1` read-only).
No clothing store, no autumn. Frozen interface: `src/seasons/summer/api.ts` (`SummerWorld`, `ctx.town.summer`).

### Geography (Part A) — accepted
- `LAKE_ZONE` x 20.5–35, z −24…−9.6 (north-east and east of the farm). `FESTIVAL_ZONE` x 20.2–32, z −8.6…−4.2:
  south of the lake and north of the river's east reach, on the farm side, so the festival is reached over the
  child's bridge. The old north-west lake reserve stays open meadow.
- Walkable `BOUNDS` grow east to x 36. `LAND` (used by river and bridge fitting) is unchanged, so saved rivers and
  bridges refit exactly as before.
- The east outer hill is flattened only where the lake and festival need it, with a smooth falloff. The northern
  hill stays as a gentle backdrop behind the lake.

### Lake (Part B) — accepted with changes
- The lake is painted with a round brush in landscape mode, reusing `LandscapeMode`. The top-down camera over the
  farm and the zone shows the zone faintly, as the river corridor does. Undo and clear; no redo (same rule as the river).
- **Fitting** (`summer/lake.ts`) works on a 0.5 m grid over the zone. It closes one-cell gaps and fills a loop
  drawn as an outline, because children often draw the outline of a lake rather than paint it. It keeps the
  largest body of water, smooths one cell of jaggedness and keeps a 1 m dry ring at the zone's edge, so the shore
  can be walked all round. The child's own strokes are never eroded. The minimum size is 24 m². The fitted lake
  previews on the land before "Make it!", as the river does.
- **Saved** as the fitted mask, run-length encoded (`geography.lake {v:1, cell, origin, cols, rows, mask}`), so
  a reload rebuilds the same lake. The lake is permanent and stays in every season.
- **Water** is one mesh with a light shader: ripples, a shallow edge tint from a baked distance-to-shore field,
  soft highlights. The ground is carved into a gentle bowl. There are no real-time reflections. During the
  fireworks the shader takes the positions and colours of the active bursts and draws stylized reflection streaks.
- Navigation: water cells become row-run capsules; `NavMap` is unchanged.
- **Vocabulary:** lake, water, swim, hot, summer, boat ("It's hot!", "I want to swim.", "Let's go swimming!",
  "What's this?" → "It's a lake."). *Rejected:* fishing, boats as objects (not built).

### Recreation (Part C) — accepted, small
- Residents stand, sit and walk around the lake, and two of them swim in the shallows. A swimming ring
  (free drawing, no recognition) floats around a swimmer: `setSwimmer(c, spot, ring)`. No minigame.
- *Rejected / deferred* (§12): fishing, watermelon, ice cream, insects. They would distract from the core flow.

### Festival, yukata, food (Parts D–F) — accepted with changes
- **Stalls** (`summer/festivalPlan.ts`): three yatai in a loose arc on the zone's north side. Counters face south,
  towards the follow camera, with gaps leading to the shore and open ground in front. They are not on a grid.
- **Yukata:** a 2D designer (`summer/yukataDesigner.ts`) on a fixed front-view template (`YUKATA_TEMPLATE`). The
  child picks the cloth and obi colours, stamps simple motifs (dots, stars, flowers, waves, stripes) and paints
  freely. Paint stays inside the robe and sleeves. The result is vector art in template coordinates
  (`YukataDesign`), and its strokes and stamps are preserved. In 3D (`setYukata`) a flared robe and hanging sleeves
  carry the template's regions, with a band in the obi colour. These meshes are added to the character's existing
  body and arm groups, so `characters.ts` is not changed. During the matsuri the requesting resident, the player
  and most residents wear it. Others get a hue-shifted cloth colour with the same art, so not everyone is identical.
- **Graphic Shop clothes (§18):** in summer, residents wear the child's printed shirts from the original town where
  they exist, spread across residents, through the existing `setShirt`. Ordinary clothes are the fallback.
- **Food question (§19–20):** "What food do you like?" has spoken choices limited to `FOOD_LABELS` foods that have
  an "I like …" phrase. The answer becomes stall 1's food: the child draws it with live guesses, targeted at that
  word. Stall 2 is any recognised food, with the spring hungry-food rules. **Stall 3 reuses earlier work**: the
  spring picnic food or the strawberries, otherwise a generated fallback. This keeps summer at two food drawings,
  because the plan's eight or nine creations are too many for one lesson.
- Residents visit stalls, buy, carry (`carryFood`) and eat, in a bounded loop of a few residents at a time.

### Fireworks and finale (Parts G–H) — accepted with changes
- **Drawing:** free drawing on dark "night sky" paper. No recognition and no live guesses. One firework is
  required and up to three are offered ("Draw another one?"). The show launches every design several times,
  at varied positions and scales, for about 35–45 s, so one drawing still gives a real show. This keeps the plan's
  "at least three fireworks" as launches, not as required drawings.
- **Effect** (`launchFirework`): the drawing's strokes are resampled to about 150 points with their colours. The
  rocket rises with a trail, then a flash. The particles start at the burst centre and expand to the drawn
  positions, so the shape is readable at the peak. They sparkle, droop under gravity and fade, leaving trails.
  All of this is one `Points` draw call per burst with a stateless shader (time uniform), at most four bursts
  alive. Sound is synthesized with WebAudio (whistle and boom) through the existing audio layer. There are no
  dynamic lights; the flash brightens the sky and the lake through uniforms.
- **Evening:** `setEvening(t)` blends the time-of-day presets continuously (day → golden hour → night), and
  lanterns glow through the shared `litUniform`. The lanterns are emissive paper globes on strings, one instanced
  mesh with no lights. The festival opens at golden hour. Residents change into yukata off-screen and come back
  in them.
- **Exploration (§29):** after the evening falls, the matsuri is free play until the child talks to the
  fireworks resident ("Let's watch the fireworks!"). Objective: "Enjoy the festival! Talk to … when you are
  ready."
- **Finale** (`fireworkViews`): the camera starts close on residents in yukata looking up, tilts to the sky, and
  shows the bursts with reactions. Then one continuous pull-back to the night panorama (lake, stalls, lanterns,
  fireworks, the town behind), held with the HUD hidden. Then "Autumn stories are coming soon!" and summer free
  play. Summer is complete, and nothing is forced.
- *Rejected:* ambient cicada and festival audio. The game has no ambient sound system; only firework sounds are added.

### Bridge arch (§33) — accepted
- A v2 bridge's deck gets a gentle arch in side profile: rise = min(0.35 m, 0.12 × span) × sin(π t) along the
  crossing. The top view is unchanged, because only y changes. Gaps remain gaps; `checkDeckArt` and the walking
  strip are untouched. Walkers' height follows the arched deck (`heightAt`). v1 bridges keep their own rise.

### Slices
- Claude (`src/seasons/summer/**` except the designer and the story, `layout.ts`, `scenery.ts`, `gen/**`,
  `town.ts`, `spring/deck.ts`): geography and flattening, lake tool, fit, water and carve, festival scenery,
  lanterns, evening blend, fireworks effect and sound, yukata on characters, cameras, bridge arch, integration
  and acceptance.
- Router: (1) **summer story chain** against `SummerWorld` and the interim `summer/world.ts`: stages, phrases,
  migration, Graphic Shop shirts, food question, unit tests and the seasons spec summer steps; (2) **yukata
  designer** UI against `YUKATA_TEMPLATE` / `YukataDesign`. They run in separate worktrees.

### Yukata designer implementation

- Revision starts with the saved cloth and obi colours and one undo group containing the saved strokes.
  Each new brush gesture or stamp adds one group. Clear removes all decoration after confirmation and keeps both colours.
- Brush and stamp paths split where they leave the cloth or cross the obi. The preview clips stroke edges to the
  garment and keeps folds, collar and obi separate from the saved art.
- The designer uses a native modal and redraws its canvas on changes, with pixel density capped at 2.

### Summer story implementation

- Summer borrows Emi, Ren, Haru and any residents of built lots 3–4. Three summer residents run the stalls.
  House routines yield while summer is active, and compulsory speakers stay outdoors on reachable ground.
- Accepted drawings and spoken food choices checkpoint before the next beat. A reload rebuilds the lake through
  the world, restores the current stall and clothing state, and leaves previously saved drawings in place.
- Favorite food uses the shared drawing panel's hint and magic-assist ladder. The second stall uses the same
  two free attempts and guided choices as spring. The third stall reads the spring picnic art.
- Matsuri life ticks about four times a second and keeps at most four shopping trips in progress. The finale
  samples its camera paths once, keeps at most four launches in flight and returns to daytime festival free play.

### Summer acceptance changes (Claude, 2026-12-13)

- **Finale start:** the crowd is placed at the shore viewing spots behind a short fade, not walked there.
  - Why: with everyone walking, the fireworks waited about 20 s on the festival view.
  - A spot inside an obstacle still falls back to walking.
- **Fireworks sit lower and farther away**, at 7 m (±1.5 m) beyond the lake's far shore, instead of 13.5 m over the water.
  - Why: the town camera's 38° lens cannot hold faces, the lake and bursts that are 12 m away and 13.5 m up in one frame.
  - The crowd-to-sky shot is now low (1.6 m) at the east end of the shore, tilted about 9° up. The heads and the lake form the bottom band; the bursts fill the top.
  - Rejected: widening the camera FOV for the scene. It is engine-global and would change every other view.
- **Launch side** now comes from the index hash.
  - Why: the finale passes fractional indexes, so `index % 2` sent every burst to one side.
- **Night readability:**
  - lanterns at each stall's front corners;
  - additive light pools on the ground;
  - a faint warm glow on the stall frames, driven by `litUniform`.
- **Fireworks:** 220 shape points, larger sparks, and 70 outward spray sparks that fade and fall faster than the drawn shape. Still one Points draw per burst.

## Plan review: Four Seasons Town visual, physical and gameplay refinements (2026-12-13, fs7)

User plan (40 sections, phases A–F), reviewed by Claude against the fs6 code. **Accepted with the changes below.**
Four Seasons stays debug-only; no summer story; `ms.seasons.v1` saves keep working.

### What the code review found (root causes, not guesses)
- **Bridge "changes after drawing" (§12):** three causes in `spring/deck.ts`. (1) The build animation scales the
  deck along its length (`slab.scale.x` 0→1), so the drawing visibly stretches into place. (2) `deckMask().solid`
  fills everything the strokes enclose, so outlined gaps become deck. (3) Walking uses a fixed invisible strip
  (`heightAt`, the nav opening), whatever was drawn; and `checkDeckArt` refuses a bridge that does not cover the
  strip, so an imperfect bridge can never be tested.
- **Food recognizer silent (§23):** Emi's food uses `g.drawFree`; free drawings deliberately never guess
  (`drawPanel.runGuess` returns on `spec.free`). The recognizer works; the panel just never asks it.
- **Cherry blossom question missing (§27):** `Game.ask` never speaks or shows `spec.question` (it is recognition
  context only); every other yes/no in the game calls `say` first (`Game.yesNo`). The picnic does not.
- **Bus "appears" (§3):** `enterSecondTown` parks the bus at the stop during the fade, then drives it away.
- **Sun out of the panorama (§31):** the drawn sun is a sky sprite at (−37, 27, −100); `FINALE_PANORAMA`
  looks down at the town and leaves it out of frame.

### Decisions
- **§2 Sign:** the original town's sign (thin grey pole, blue disc, no text), same proportions, beside the
  shelter. The return-by-bus anchor moves with it.
- **§3–4 Arrival:** after the fade the bus enters from beyond the right edge of the arrival panorama, eases to a
  stop at the stop, opens its door, the player steps out through the doorway (the `busExit` path), the door
  closes and the bus leaves left as now. The right side of the road gets natural verge scenery as needed;
  the land is not widened for it.
- **§5 Town size:** *rejected for now:* expanding `LAND`. First move the lots that hide the hanami area (saved
  houses follow their lot index, so moving a lot centre keeps saves). Expand only if frames show it is needed.
- **§6 River source:** the water ribbon and carve continue north past the visible land and fade into the hills
  and haze; the autumn valley reserve stays where it is.
- **§7–11 Grove:** `grovePlan` is rewritten: three main trees frame a picnic lawn, with open grass between the
  leftmost tree and the bank; then trees continue north along **both** banks from the actual river shape, with
  a minimum trunk spacing scaled by tree size and natural jitter. None south of the farm's north edge, none in
  the farm, the bridge mouth or a lot, and a walking margin on each bank. The see-through stays as the fallback.
- **§12–13 Bridge (v3):** the deck is the ink only: no silhouette fill, no planks, no stretch. Thickness copies
  the ink (same alpha mask). The build reveals the drawing along its length with a clip, never a scale.
  `checkDeckArt` only refuses an empty drawing or one that never touches the water.
- **§14 Support:** a lightweight grid over the deck frame (no physics). A cell is support if it is bank land
  or within `STEP_REACH` (0.2 m) of ink, so gaps up to about 0.4 m are stepped over and wider ones are not. A
  breadth-first search over support cells finds a route bank to bank; that route is what NPCs and the
  verified bridge's nav use.
- **§15–19 Test:** after the drawing the player is back in ordinary play beside the bridge ("Let's try it!").
  While unverified, the deck's whole drawing area is walkable and any unsupported step over water falls. A tap
  on the far bank follows the support route if one exists, else the straight line (so the gap is found).
  Reaching the far bank verifies the bridge (saved), then Haru crosses on the route and the story continues.
  A fall: splash, struggle pose, a wider camera, 3–5 s carried downstream along the real river (+s), fade back
  to the near bank, then Haru's feedback (gaps: "Oh no!" / "There are gaps!" / "We need more planks!";
  too short, when the fall is past the far end of the ink: "The bridge is too short!" / "Make it longer!"), and
  the bridge drawing reopens with every stroke, the same site and frame, and a temporary marker where the
  player fell. Nothing is taken away. A refresh mid-test restarts the test from the near bank.
- **§36 Saves:** v1 (side view) and v2 (filled deck) bridges keep their rendering and fixed strip and count as
  verified. Only new bridges, or one reopened after a fall, use v3. There is no later bridge-edit entry point,
  so "invalidate on edit" applies to the repair loop only.
- **§20–21 Doors:** a swept-sector clearance check against character circles: a door waits to close while
  anyone is in its doorway or swing sector, and reopens if someone steps in; an NPC waits at a spot outside the
  swing until the door is open enough. The player cannot pass a closed door.
- **§23 Food:** the free-drawing panel gains an optional guesser; Emi's food passes one that names only food
  labels ("Pizza?", then "I know! It's pizza!" when confident). Non-food guesses are not shown as food
  ("Hmm… draw some food!"). Finish stays always ready; the existing debounce and close-cancel apply.
- **§27 Dialogue:** Emi says "Do you like cherry blossoms?" before the prompt, then "Me too!" after "Yes, I
  do." The same say-before-ask rule is applied to the other Four Seasons asks whose question was never spoken.
- **§28–35 Finale:** the existing finale stays (rain after the game, the child's sun wish, the sun drawing,
  automatic finale). After the sun only "Thank you!" is said; the second line goes. The close picnic is
  livelier (eating, drinking, laughing, children playing, unsynchronised). One continuous pull-back of about
  8 s ends on a new postcard panorama with about a third sky and the child's sun in frame (the sun sprite is
  placed for the finale camera). The sun gently breathes (small scale and glow change every few seconds, no
  strobing, no bloom) everywhere it shows. Rain clears gradually. Hold 6 s, then the summer question fades in
  over the live scene.
- *Rejected:* rigid-body physics for bridge strokes (§37 agrees); a separate recognition system (§23 agrees).

### Slices
- Wave 1 (parallel worktrees): **bridge** (Part B, §36 bridge saves); **food + dialogue** (§23, §27);
  **physical fixes** (doors §20–21, basket §22, blanket and floor z-fighting §24–25, seated height §26).
- Wave 2: **town scenery + arrival** (§2–11), then **finale** (§28–35; its cameras depend on the new grove).
- Claude: this review, frozen decisions, merges, visual judgment from rendered frames, acceptance, release.

### Implementation notes (food and dialogue slice)
- Free drawings opt into the existing scheduled pen guesses; their Finish button remains ready. Recognition is synchronous, so a result cannot arrive after a newer recognition; the existing timer is cancelled on close. Food uses the top overall label, the submission acceptance and non-food thresholds, and the policy's lower plausible score. A confident non-food never becomes a food guess.
- Ask audit: spring river, strawberry count, handover thanks and picnic were missing their lines and now speak them; house construction was missing its line and now speaks it. Winter's reply helper now speaks all five possible lines before asking. Destination and Cal's month/season helper already spoke their lines. Weather prompts now speak their request; the finale already speaks its identical sunny request immediately beforehand, so that path reuses it. This covers winter snow, Nori's wind and the weather menu as well as the finale. The unregistered hanami story's food prompt already speaks its line; its picnic prompt is missing its line but remains outside the active story registry. There are no other direct question-bearing asks in the seasons tree.
### Implementation notes (physical fixes slice)
- Doors use the fitted leaf's actual hinge, width, thickness and animated angle in the house's local frame,
  so rotated lots and either hinge work without changing the child's drawing or opening animation. A pure
  circle/sector plus doorway test controls each animation step. Occupied closing sweeps pause immediately;
  clear sweeps resume on the next update, with no timer. Sliding doors also reserve their translated sweep;
  lifting doors keep their doorway blocked until raised.
- Residents approach a waiting point beyond the full sweep plus their own radius. A crossing reserves the
  doorway until the resident reaches the inside point or the outside waiting point. Another resident or the
  player in the doorway/sweep prevents a new crossing. Entry starts only when the current leaf clears the
  character's whole straight crossing. Four Seasons alone installs additive moving-obstacle collision hooks
  for the player and every scene resident; closed leaves block movement and approaching characters wait
  outside the opening sweep. Existing navigation still supplies the house walls. Hooks restore on disposal.
- Harness state remains available through the existing Four Seasons `town.houses` state: door progress and
  resident phase/entry/exit counts, plus read-only `clearance` (`blocked`, `passage`, `requestOpen`).
- The basket has one merged wicker mesh with outward exterior normals, inward wall normals and a capped
  solid base, with an open top. Berry centres remain inside the narrow inner base and above it; billboarding
  rotates each berry about its own centre rather than rotating the heap. The handle meets the existing hand
  anchor. Wicker plus instanced fruit remain two draw calls.
- The picnic lawn's terrain is at y=0; fallen petals reach about .0152 m. The blanket top is .026 m (a 4 mm
  lift) with negative polygon offset, clearing the grass/decor without changing the picnic layout. Plates
  follow that top height. No terrain or contact-shadow geometry was duplicated or removed.
- Houses have no separate foundation or upper-storey floor mesh: the wall extrusion's bottom cap overlaps
  the terrain. Lift only its shallow near-ground base edges by 12 mm, including raster-traced sloping bases.
  Upright edges and the facade still meet the ground. This applies to one-, two- and three-floor houses.
- Picnic `sitAt` uses an additive ground mode: surface height minus scaled pelvis/clothing and actual rotated
  leg/shoe support. Legs extend forward; the support follows the sitting transition, and no negative bench
  lift remains on standing. Default original-town bench/desk seating and its seat anchors are unchanged.
  Ground mode supports player, child and adult proportions; the existing story's seated population is retained.
- Unit coverage includes sector boundaries/radii, mirrored hinges, partial opening, obstructed closing and
  immediate clear closing, floor separation at all floor counts, and seated contact across scales/clothing.
  Existing house-story test fixtures were updated for the new doorway interface. Controller-owned browser
  acceptance and visual judgment remain outstanding; no evidence images were generated by this slice.
### Implementation notes (town scenery slice)
- **Sign and arrival:** the blue disc and pole reuse the original town's dimensions and colours at `BUS_SIGN`;
  the return interaction projects the disc centre at y=2.3. The panorama camera is unchanged. The incoming bus
  starts beyond its right frustum plane across the road's z range and y=0..3.5, allowing for the fitted body's
  leading extent and a further 1.5 m margin. A 16:9 envelope also covers narrower windows. It eases in over
  3.8 s, opens, reveals the player at the fitted doorway, uses `springBusExitPath` for the straight sill-to-land
  walk, closes, and departs. This adds about four seconds relative to the old parked-bus opening. Debug visits
  without a bus keep their panorama pause. Read-only `SeasonsExpansion.state().arrivalMotion` exposes phase,
  cycle-space bus x and door openness; the existing `window.__ms.game` seasons surface provides that state.
- **Right verge:** `MAIN_ROAD` already spans x=-66..66, beyond the arrival frustum and braking run, so no extra
  road width, land or camera shift is needed. Dashed markings now continue to its ends. Low irregular shrub
  groups at x=12.8..25, z approximately 2.7..2.9 and 9.7..10.1 carry the road into countryside without screening
  the bus. They share one merged foliage draw.
- **Lots:** lot 0 moves from (-3.6,-7.6) to (-7,-5.7), west of the foreground sightline to the river lawn;
  lot 3 moves from (-4.8,-20.6) to (-6.8,-21), west of the northern lawn frame. Headings, sizes and indices stay
  the same; saved houses and derived front-door paths follow their index. The other two lots and `LAND` stay
  fixed. `HOUSE_LOTS` now derives its rectangles from those same centres.
- **River source:** the water already continues to z=-70. Ground sampling/carving now reaches z=-74, with
  0.65 m longitudinal samples north of z=-40 and the existing 0.3 m town grid unchanged. The northern carve
  includes the hills' elevation instead of merely subtracting bed depth from their surface. It eases shut
  between z=-59 and -69 under the existing hill centred at (6,-64), hiding the ribbon end behind terrain and
  existing haze. The valley reserve z=-47..-29 gains no scenery; generic/seasonal decor also excludes it.
- **Picnic lawn:** generated and seasonal decor reserve x=-7.8..7.8, z=-23..-15.7, covering possible west-bank
  lawn positions across the river drawing corridor, with object-radius margins. Blanket centres, six seats,
  and tree frames follow the actual river bank. Main tree crowns use the renderer's maximum 3.8 m width to
  derive spacing: 0.9 times the sum of scaled 1.9 m canopy radii. All trees retain the child's instanced art,
  seasonal recolouring and see-through fallback. No `spring/world.ts` changes were needed.
  The two west framers target final world z=-17 and -21.2 at 6.4 m behind the bank; the north framer targets
  z=-24.2 at 2.3 m back. A deterministic outward/northward search avoids rotated lot footprints and crowns.
  Northern trees target z=-28.7..-23.4 on both banks, stopping before the valley reserve, with jittered setbacks
  and canopy spacing. Offset bank points are selected by their final world z: filtering centre-line z alone
  displaced trees and blankets several metres on extreme meanders. Trees south of z=-23 stay more than
  5.5 m behind the bank, clearing the selectable crossing mouths; all other trunks retain at least 1.65 m.
### Implementation notes (bridge slice)
- V3's top and thickness layers share an ink-only texture. Its UV direction is matched to `fromDeck`
  (`flipY=false`); the drawing preview uses that same texture, world frame and `DECK_Y`. V2 retains its
  original UV direction and filled texture. Construction clips local x through a uniform, without scaling.
- Support is computed once from round stroke capsules and the real river at 1/16 m cells. Invisible ink
  outside the texture is clipped before it can provide support. The pure module has no canvas or Three
  dependency; position queries allocate nothing. BFS waypoints are simplified only across supported cells.
- During a test, the player has a separate navigation map with an exact rectangular deck opening. The NPC
  map remains closed. Verified navigation uses a capsule chain intersected with support, plus an additive
  crossing-route hook so the town's coarser router cannot smooth a bend across a hole. Same-bank clicks keep
  normal land routing; far-bank taps, including Haru's marker, request a physical crossing.
- The story releases its activity lock for `testing`, then takes a scene lock for a fall or successful
  crossing. Read-only `spring.bridgeTest` exposes `idle/testing/fell/floating/repair/crossed/verified`, the
  failure point and its classification; `spring.state()` also snapshots this and the supported route. These
  are available through the existing `window.__ms.game.seasons.town.spring` harness surface. Only geography,
  art and verification are persisted; an unverified reload starts safely at the community landing.
- The float lasts four seconds, travels seven metres downstream along interpolated `RiverShape.at(+s)`
  stations, and uses existing surprised/wave poses, synthesized pop/bounce sounds and one reusable ripple.
  After the fade, Haru gives the three specified feedback lines using normal dialogue progression. Repair
  skips choosing a site, seeds every saved stroke and overlays the failure ring without saving it.
- Erasing geometrically cuts strokes into ordinary ink fragments; the live preview and saved result use
  those same fragments. An operation exceeding the existing Art save limits (200 strokes, 4000 coordinates
  per stroke) is refused with a tip and leaves the prior art intact, preventing silent loss on reload.
- On verification the child steps aside on the farm bank. Haru crosses from his waiting bank on the support
  waypoints, then follows the verified route back toward his existing farm-field destination before arrivals
  continue. A blocked demonstration retains verification and can be retried through the bridge-stage request.
- V1 and V2 formats remain implicitly verified and keep their existing rendering and walking strip. Missing
  or malformed V3 verification flags load as false; invalid V3 sites are dropped without a legacy fallback.

### Implementation notes (finale slice)
- After the saved sun is accepted, Ren says only "Thank you!". The clean cinematic holds the close picnic
  for 3 s, takes one eased 8 s pull-back, holds the panorama for 6 s, then uses the existing half-second
  summer-offer fade over the live world. The earlier rain, wish, drawing, calendar and August flow remain.
- The finale panorama is now position (0,23,60), looking at (0,9,-12). The shallow northern sightline is
  intended to leave roughly a third sky above the distant terrain and retain the developed town at 4:3;
  controller-owned rendered frames determine final composition. The world path is linear in position/look,
  with one shared ease in the cinematic rather than a second nested easing or a separate vertical curve.
- During the finale and calendar, the drawn sun is at (-32,31,-100), width 12 m. A finally cleanup restores
  its normal position and aspect-preserving size after either answer or an interrupted scene. Everywhere
  the drawn sun appears it breathes by +/-3% over a gently varying roughly five-second cycle, with a soft
  warm gradient halo. Animation changes scale/opacity only and allocates nothing per frame; no postprocess.
- Rain-to-sun transitions last 6 s: rain emission fades with the weather mix, drawn clouds drift outward
  and fade, and the existing background lighting, river highlights, wetness and puddles follow their mixes.
  Umbrellas close when sunshine is requested and blanket seating resumes.
- Picnic actions have independent timers: adults stay seated while eating the saved strawberry/food art,
  sipping a small shared-geometry cup, and laughing, cheering, nodding or gesturing. Ren alternates food and
  reactions with walks between the existing picnicPlay spots. Hand props reach the moving mouth and lower;
  resources are cached and released with SpringLife. Actors keep animating through pull-back, hold and offer.
- Harness semantics: existing `window.__ms.state().seasons.stories` spring data exposes `finaleBeat`
  (`close`, `pull`, `hold`, `offer`, `time-lapse`, `complete`). Existing town weather state adds copied finale
  sun placement plus clearing/transition state. The finale evidence script names frames from these beats
  instead of assuming a five-second pull. No acceptance checks or browser runs were added.
- Validation: `npm run typecheck` passed; `npm test` passed (119 files, 1220 tests). No screenshots produced;
  controller-owned visual and behavioural acceptance remains outstanding.

### Implementation notes (acceptance fixes)
- **Verified bridge / missing house request:** the real `SpringScenery.navExtras()` and `NavMap` reproduce
  a failed route from the child's step-aside position on the farm bank to Emi after arrivals. The proposed
  coarse-grid disconnection is not the cause in this reproduction: both bridge endpoints already route in
  both directions. Instead, `crossingRoute` treats bank land inside the drawing frame as on-deck and joins
  the farthest support-visible waypoint. On a solid drawing that diagonal cuts outside the verified route's
  capsule corridor, so `routeReaches` rejects it and `SpringLife.ready` never enables the house marker.
  Verified route joins now also require `nav.clearLine`; the child joins at the same-bank landing before
  following the proven waypoints. Unverified testing keeps its existing support-only routing. The exact ink,
  support grid, route-only opening and corridor width are unchanged. Unit regressions cover solid and bent
  diagonal drawings, both crossing directions, the farm-side step-aside position, Haru's return to the farm,
  resident arrivals and walks to lots, unsupported-water blocking, and Emi's actual story marker.

## 2026-12-13 — Plan review: resident arrival fix, eating game, sky and the seasonal time-lapse (fs8)
The user's plan in eight parts (A–H). It was accepted with changes, and Claude built it directly ("no router, do it yourself").
- **A. Arrival of Emi and Ren (accepted, root cause found):** after a verified bridge, the crossing path called
  `arrivals()` outside `engine.run`. The final walk to the plots was not locked and the stage was still
  `arrivals` with Haru's star showing, so a tap re-ran the whole sequence. `unloadSpringResidents` then hid the residents and drove
  the bus in again. Fix: one idempotent `residentArrival(ctx, life, camera?)`. A WeakMap holds its in-flight promise and
  concurrent callers join it. It runs inside the caller's scene or its own, so input stays locked to the end. Checkpoints
  `arrivalBus` → `arrivalAdmired` → `residentsArrived` make a reload resume without a second bus or repeated
  lines. A stale stage is never advanced. Rejected: a global "busy" flag in the engine, which would hide the
  bug for other stories instead of making this sequence idempotent. Harness trust: `preset=crossing dups=tap`
  reproduced the bug on the old code (2 unloads, lines twice) and passes on the new code.
- **B. Eating game (accepted, numbers chosen):** `EatingRound` replaces the precomputed flight plan.
  - Pace runs from 1× to 3×. Each food eaten adds 8%. A toy cuts 28% and resets the combo. The pace eases at 3/s, so objects already on screen speed up too.
  - The spawn interval is interpolated: 1.2 s at 1×, 0.8 s at 1.5×, 0.5 s at 2×, 0.36 s at 3×.
  - There are 5 lanes. The round opens with 3 foods and the first toy appears at 4.5 s. Toys are 28–42% of spawns, at most 2 in a row, and kept a reachable gap apart.
  - Mistake reactions depend on the object (`mistakeMood`): bike chatter, car beep, pencil spat out, toy surprise, dizzy. The toy is spat out as a sprite.
  - Also: combo chewing, "+N", "Combo ×N!", "Faster!"/"Slower" and a speed gauge.
  - Round length, hearts, best score, replay and the "spring completes regardless" rule are unchanged.
  - Rejected: a toy lowering the score (the pace cut and the combo reset already penalise it, and the game must stay gentle).
- **C. Sun, clouds, baskets (accepted):**
  - The player's sun breathes with a swell every ~3.4–5.6 s, and sunlight rises 6% with it. This also runs behind the finale and its overlay.
  - Clouds drift without wrap jumps: the shader wraps them over ±170 with edge fades. More far and high clouds were added.
  - The baskets' open-ended cylinder (the real cause of the see-through base) is replaced by a shared `wickerBasket` closed lathe with bevelled edges, so the normals are right. A unit test checks winding and normals, and a mirrored-winding test fails as it should. Strawberries sit on the floor inside.
  - Rejected: `DoubleSide`, which would hide the missing base rather than add one.
- **D–G. Time-lapse (accepted, modified):**
  - Three full days in 20 s. More cycles were rejected: at three, each frame's light changes by less than 3%, so nothing flashes. Days are blended `CLOCK_KEYS` (`BlendedTimeOfDay`).
  - The sun follows `skyArc` (east → west); the moon rises at night. Clouds run at 22× pace and ease back after.
  - The clock starts where the finale sun is and ends at its home position, so nothing jumps.
  - Residents move in stop-motion snapshots every 0.3–0.6 s at checked random spots (nav-valid and 1 m apart). At night the residents are indoors with lit windows; Haru is hidden.
  - Sakura green over the first 85%, and the calendar is linear. "August · Summer / 8月 · 夏" is held after the arrival.
  - Kept: the controller is cinematic-only (the existing `cinematic()` lock). The month is saved. No summer missions.
  - Not done: a summer ambient sound system (none exists to switch to). Strawberry crops switch at the season change rather than fading.
- **H.** Evidence: `spring-shots.mjs` presets `crossing` (with `dups=tap`) and `baskets`, plus lapse beats in `finale`.
  Chromebook frame cost was not measured.

## 2026-12-13 — Bus redesign lifecycle and rear overhang

- **Freeze cause, reproduced before editing the behavior:** the restored original-town bus, when offered for Four Seasons travel, intentionally holds `cycle.phase === "exchange"` with its door open. Redesign saved its candidate and waited in `while (!startVisit(...))`; `startVisit` refuses every phase except `gone`. Travel never becomes `gone` without boarding, and the activity holds the input lock until redesign returns. A unit reproduction exercised the actual `run`/`townUpdate` path and remained pending for 120 simulated seconds. Disposal and a lost animation promise were not involved in this reproduced failure: replacement had not yet reached `ensureBus`.
- **What/why:** accept and build the candidate off scene before changing the save or disposing the working model. Defer an old moving/passenger visit, bounded at 25 seconds; an empty stopped travel bus can be swapped directly at its existing door/parking anchor. Keep its stopped cycle and road reservation. Check the new full body against people, remove the old scene root, publish the new live model (collision and door consumers read it), explicitly replace Seasons' `originalBus` reference and clear its old star/door latch, dispose the old resources, then save the accepted art. Passenger continuations are invalidated only once no crossing is active. Preserve the existing cached parking object during actual boarding because recall/board compare its identity. `savedTravelBus` already constructs from the current accepted save. No spring resident cinematic behavior changes.
- **Recovery:** cancellation and constructor failure leave the working bus/art/save intact. Partially built GPU resources are disposed. Replacement waits have both frame and wall-clock deadlines and cancel their polling tween in `finally`; the redesign guard always releases, letting the existing activity `finally` release input. Ordinary arrivals still drive in and exchange passengers; road acquisition and visit completion now also have bounds, with feedback and passenger cleanup on timeout. Repeated redesigns leave one bus, not a second active bus at the stop.
- **Rejected:** disposing the old bus as soon as drawing opens (loses the working bus on cancel/failure); forcing a parked travel bus through an artificial passenger exchange; merely adding a timeout to the old infinite loop (would recover input but still refuse every parked-bus redesign); replacing the travel model without updating Seasons' cache (later recall/boarding would use disposed art).
- **Rear cause:** `fitBus` always selected the last usable axle sample, whose endpoint is `right - wheelRadius`. Thus the rear tyre ended at the silhouette's tail, even though the front wheel had a generous overhang. Orientation is front `-x`; cropping/extrusion did not remove the rear body.
- **Overhang approach:** keep the exact child polygon and texture coordinates; choose a supported rear axle inward from the tail, referencing 60% of the established front overhang, capped at 22% body length and at least 1.75 wheel radii when support/spacing allow. Require actual body behind the whole rear tyre and retain wheelbase, door clearance and short struts. Axles, chassis hardware, preview, wheel rotation and travel use the fitted values. Door/parking alignment stays derived from the fitted door; collision already uses the full body width, so the rear overhang remains solid in both towns. Compatible body-only saves receive this fit on load; saved chassis keep their earlier hubs because the child's chassis strokes were drawn around those exact attachments.
- **Rejected:** stretching/cropping the silhouette to manufacture a tail, moving only the displayed wheels, removing doorway protection, or substituting stock bus art. Geometry tests cover short, long, curved and irregular drawings, saved-art preservation and collision around every outline point; lifecycle tests cover the reproduced deadlock, cancel, failure/retry, bounded deferral, consecutive replacement and reference handoff. Browser/visual acceptance is intentionally left to the acceptance runner for this order.
- **Acceptance (Claude, 2026-12-13):** before/after preview cards for six shapes (rectangle, bumper, asymmetric, sloping, protrusion, detached): the rear tyre no longer overhangs the tail, the body extent is unchanged (−2.77 to 2.80 m), and the rear axle moves 2.40 → 1.58 m. bus.spec + postgameTown.spec 6/6 on the GTX 1080.

## 2026-12-13 — Plan review: spring arrival cinematic and post-housing progression fix

User plan (9 sections), accepted with changes; Claude implemented directly (diagnosis and camera composition), Codex wrote the tests through the router.
- **Freeze cause (reproduced in the browser before fixing):** the child standing on lot 2 when the second house was built. The house's walls and door sweep enclose that ground; Ren's move-in waited at the door for the doorway to clear (`beginPassage`), and `houses.run` awaited the move-in with no bound inside the activity's input lock, so the child could never step away. Input stayed locked (`busy` for 60 s+, Ren `at-door` for good). In the milder variant the child was shut inside the new walls, Emi's star never appeared (`routeReaches(player → Emi)` failed), and the game looked frozen after the riverside camera move. The spec never placed the player on the plot, so it passed. Not the cause: camera ownership, duplicate callbacks or the arrival lock.
- **Fix:** `standClearOf` walks the child off the house's footprint and door sweep (`buildSite.ts`, rotated-lot geometry) before the house is placed; the move-in is bounded (`MOVE_IN_LIMIT` 14 s, then `abandonMoveIn` releases the door and lock without moving anyone in view); `leaveHouseForSpring` is bounded (8 s); the gather is a scene with one cut to the riverside, and `keepPlayerInReach` places the child on connected ground during that cut if they cannot reach Emi.
- **Directed movement (`stories/spring/direct.ts`):** scripted events show meaningful movement and cut over travel. People are placed only at a camera cut (`directedArrival`: lead-ins about 2.4–2.9 m from the seat, staggered starts); walks are bounded (`walkWithin` stops the walker in place; `goWithin` for the child leaves speed and hold untouched). Rejected: snapping walkers that fail on screen; keeping the long gather walk with more recovery (the old `reach()` snapped Ren 12 m in one second).
- **Arrival:** three shots. (1) The existing wide panorama: the bus drives in from the right and stops (doors shut). (2) Cut to `doorwayView`; the doors open, Emi and Ren step off through the fitted doorway, 1.5 s hold beside the bus; the child walks to `doorwayWatch` during shot 1 so they never block the doorway. (3) Cut to `riversideView`: north of the riverbank seats looking south (river on the left, the road and bus stop behind), and the two walk their last steps while the bus closes up and pulls away in the background (`SpringBusDirector` in `unloadSpringResidents`). The admiration lines are unchanged, then a cut to `plotsView` (from the south-west, clear of the meadow tree) with the sale signs raised at the cut. The arrival now takes about 29 s at speed 1, including loading. The views were chosen from rendered candidates (`.ai/views1`, local).
- **Kept:** one arrival lock (`residentArrival`), the `arrivalBus`/`arrivalAdmired`/`residentsArrived` checkpoints (a reload resumes straight at the riverside without a second bus), bridge verification and the bus collision guards.


## 2026-12-13 — Continuous spring picnic with the player

- **What:** accepted and saved hungry-food art flows from Emi's existing thanks and picnic invitation straight into the existing picnic dialogue, cherry-blossom question and eating game. One guarded sequence retains the activity lock and conversation/cinematic camera throughout. Stages still advance `hungry` → `picnic` → `minigame` → automatic `finale`; saved picnic/game stages resume from their checkpoint and concurrent entry joins the running sequence. A cancelled or refused drawing leaves the hungry request available.
- **Player:** reserve a fourth ground seat alongside Emi, Ren and Haru in every grove layout, clear of residents and blanket props, with saved food within reach. Approach with bounded directed walks; placement is allowed only after a failed walk when hidden by a camera cut. Seat the child at `PICNIC_BLANKET_TOP_Y` with the existing ground-seat API, facing the group. Include the player in eating, drinking and happy reactions, the rain response, the sunny close shot and the existing eight-second pull-back. Stand during the game, reseat for the finale, and restore standing and controls on exit or reload.
- **Why:** Emi's invitation describes the immediate next event. A second request star and tap interrupt that promise, briefly expose free exploration and can reset the camera. The child's saved food and physical presence should make the picnic a shared event while preserving all dialogue, learning content and finale timing.
- **Rejected:** removing the saved `picnic`/`minigame` checkpoints (breaks existing saves and reload recovery); launching detached callbacks between activities (releases the lock and permits duplicate starts); teleporting a visible player or permanently changing walking speed (breaks the existing directed-movement contract); adding a second camera return between food and picnic.
- **Verification:** unit coverage covers continuity, cancellation, concurrent entry, old checkpoints and reserved seating. The existing spring-chain browser spec now checks the uninterrupted flow and seated player. This order runs only `npm run typecheck` and `npm test`; rendered and browser acceptance remains separate.

## 2026-12-14 — Plan review: arrival, river creation and bridge refinements (fs10)

User plan (27 sections, parts A–F), accepted with the changes below. Four Seasons stays debug-only. Claude: plan review, the bridge progression fix (D), the river cinematic (C), dialogue cleanup (§11), the bus-stop sign, merges and acceptance. Three slices through the router: river paint corridor + landscape instruction UI (B, §4), bridge geometry and width (E), Cal removal and calendar travel (A §2).
- **Bridge "try crossing again" (cause confirmed in source before fixing).** `support.route()` runs community → farm. After the child crossed, the story walked Haru through it reversed (farm → community, though he waited on the farm bank), then sent him to `farmField` on the farm side, a second crossing, with a 0.15 m check per waypoint that `return`ed early. `verified` was already saved, so the stage stayed `bridge`; Haru's star came back (`marker` → `requiredResident`), and tapping him entered the old v1/v2 branch of `bridge()`, whose own walk failed in the same way and said "Let's try crossing the bridge again." It is not a structural failure: the bridge had passed.
- **Fix:** structural verification, Haru's demonstration and the stage change are separate. `verified` is never cleared by NPC movement (only a new drawing clears it). One idempotent `haruCrosses` scene for every verified bridge (v1/v2/v3): at a cut to the bridge view Haru is placed at the community approach and the child beside the farm end; he walks the supported route forward once (bounded per waypoint, tolerance from his radius rather than 0.15 m), then to the field; if a walk fails, a fade places him at a reachable farm-side spot. Then checkpoint `haruCrossed`, advance, and the resident arrival under the same lock. The retry line is removed. Saves at `bridge` with a verified bridge run the scene automatically when the town is free, with no tap, redraw or second test.
- **Rejected:** removing the retry line alone (the stage would still stick); asking for a second player crossing; walking Haru with no supported route (he never crosses gaps); keeping Haru on the community bank during the test (the child crosses toward him, a clear goal).
- **River cinematic (§7–10):** two shots on the real river. (1) Low shot at a station downstream, looking upstream, while the existing carve and frothy fill front run towards the camera (camera from `RiverShape`, not fixed coordinates). (2) Cut behind Haru and the child on the community bank (placed at the cut, beside the water, facing the farm), both cheering; "A river!" / "Thank you!". The bridge request then begins "Oh no! My farm is over there." ("Thank you!" moves out of `bridge()`, so it is said once.) No new water system and no fluid simulation.
- **Instructions (§4):** the instruction strip and tip fade after about 4 s and hide at the first stroke; the 🔊 replay moves into the tool bar (bottom), outside the drawing area; an idle reminder shows above the bar, never over the land. The shared `LandscapeMode` gives the bridge the same behaviour.
- **River paint (§5–6):** one authoritative corridor (the region the fit actually allows, variable width along the spine) drives the visible boundary, a canvas clip of the live paint, the stored strokes (cut at the boundary into separate runs, never joined across the outside), the dabs given to the fit, erase, undo and the saved art. The cursor is never constrained. The fit's own smoothing is unchanged, so the child's curves and widths survive.
- **Bridge width (§12):** the walking guide widens from 1.1 m to about 1.9 m. The drawing frame stays 3.4 m wide, because existing v2/v3 art is stored in that pixel frame; a wider frame would shift every saved bridge. Walking height and support use the drawn ink across the whole frame, not only the old strip. No invisible surfaces.
- **Bridge sides and curbs (§13–15):** the six stacked darkened planes are replaced by real vertical walls built from the ink outline (one merged mesh, the ink's own colours, slightly darker from lighting), following the arch, so gaps and missing planks stay open. Low curbs appear only on runs of drawn ink along the outer edges; they are visual and never change support.
- **Bridge implementation:** trace the rendered texture's native alpha pixels (about 1.6 cm), merging collinear boundaries and subdividing along the common arch. One unlit vertex-colour mesh holds 0.16 m sides and 0.07 m curbs; the separate top retains snow cover, and both share the build reveal. Curbs require at least 0.4 m of connected outermost ink; their roughly 0.09 m width narrows on thin strokes to stay entirely on ink. The existing support flood now finishes to open all route-connected ink, retaining the 0.2 m step reach and fall classification; only the first 3 m of each existing bank approach are overpainted wider. Legacy v2 keeps its original UV orientation and fixed walking strip; the saved 3.4 m / 64 px-per-metre frame is unchanged.
- **Cal (§2):** the robot, its lesson and its collision are removed. Month travel moves to the calendar pill (top left), which becomes a button with the same choice and season questions, spoken by a "Calendar" narrator. Teacher settings, season locks, the spring → summer time-lapse and free travel are unchanged. Saves with `calendarLessonDone: false` never replay the lesson.
- **Implementation notes (Claude, acceptance):** the bridge request lines moved into the river celebration shot
  (the farm is across the water in that frame), so `bridge()` only repeats them for saves without `bridgeAsked`.
  After the child's crossing Haru says "You did it!" before his crossing. The rush shot is fast (the front reaches the
  camera about 1 s after it appears); kept as "energetic", fill lengthened 2.8 → 3.4 s. The landscape tool bar is
  `width: max-content` (centred with `left: 50%` it was capped at half the viewport and the 🔊 wrapped), and the mode tag
  moved to the bottom-left corner because it sat on the river's start at the hills. Saved river art keeps one stroke
  per clipped run (the slice's dab groups could exceed the art save's stroke limit on a long river).

## 2026-12-14 — Plan review: residential plot relocation

User plan (9 sections), accepted with one change; Claude placed the lots from rendered views.
- **What:** `LOTS_V2` moved west by 4–4.6 m, each lot by its own amount (lot 0 −11.4/−5.4, lot 1 −18.6/−6.2, lot 2
  −15.2/−13.8, lot 3 −11.2/−21.2), headings kept. Saved houses are keyed by lot index, so existing houses move with
  their art, floors and residents, and a reload never shifts them again. Signs, doors, door clearance, walls,
  nav, paths, approach points, construction and arrival cameras, scenery exclusions and the grove's spacing all
  derive from `LOTS_V2`.
- **Changed:** no westward expansion. `BOUNDS`/`LAND` already reach x −26; lot 1 keeps ~5 m from the edge and clear
  of the clothing-store reserve. The lake, festival, valley and mountain reserves are untouched.
- **Why:** the 1-floor house on lot 0 stood at the grove's south-west edge where the paths meet, and the sale signs
  stood in the hanami frame (before/after frames `.ai/fs10-before`, `.ai/fs10-after`). Now the houses read as a
  neighbourhood to the west with open meadow between them and the grove; the 3-floor house stays in the bus-stop
  panorama. Placement first; the see-through dither remains a fallback.
- **Rejected:** one identical offset for all lots (lot 1 would have entered the clothing-store reserve); widening
  the land (not needed, and it lengthens walks).

## 2026-12-14 — Plan review: post-game Pet Shop

> **Partly superseded 2026-12-15** ("Plan review: Pet Shop visibility and spring refinements"): the shop stands
> from the start of the game in place of the bakery and Mrs. Neko's house (never swapped), grey until the cat
> quest restores it; the cat quest uses the shop's roof. The "opens in full colour" and "both old buildings
> are hidden once it is open" bullets below no longer apply.

Accepted with these changes and additions:

- **Slice B implementation (2026-12-15):** the current brief supersedes the earlier release/redraw bullets below: save `released` at the indoor doorway (or on leaving mid-walk), then queue `pendingExits`; released enclosures stay empty/open and tapping them explains that the pet is in town. Redraw is offered only before release.
- **Slice B floor/cards:** each kind owns one living drawing card, disposed on replacement and visit cleanup. A small-pet nav map excludes only its own enclosure; routes cross its outside anchor, visit three clear floor points, and end at the room door. The room door opens on approach and closes after departure; enclosure doors remain open after release.
- **Slice B rendering/UI:** all enclosure bodies share one merged toon mesh, with four hinge meshes (five added draw calls, no new lights/shadows). Enclosure views leave the drawing target beside the panel at 1366×768; Neko's counter view faces her. The existing activity bubble supplies Space/click/touch release input without locking player movement.

- **Unlock = the festival AND Mrs. Neko's cat restored** (`petShopOpen` in `save.ts`). The missing-cat
  quest is told at her house, so the house can only become the shop once that quest is done. Saves
  that already restored the cat see the shop at their next town visit. Rejected: opening it with the
  other post-game shops (it would delete an unfinished quest's house).
- **One building on the combined footprint** of the bakery and her house (`PET_SHOP`, x -20.0..-12.8,
  door under the sign at x -16.4). Both old buildings are hidden once it is open. It opens in full
  colour: it is new, not a grey building to restore, so it is not a restoration spot.
- **Mrs. Neko is the owner and stands at the counter**; she leaves her street station. Her black roof
  cat moves to the east half of the Pet Shop roof and keeps its behaviour. The shop's own cat is a
  separate pet the child draws. Rejected: making her old cat one of the four pets (it would undo a
  finished quest and its saved art).
- **English** (Let's Try! 2 Unit "What animal do you like?"): the owner asks "What animal do you
  like?" and the child answers "I like dogs/cats/birds/snakes." (new phrases), then "Can you draw a
  dog?" — "Yes, I can." Tapping an empty enclosure skips the question for that animal. Any order.
- **Restoring**: strict recognition (new `dog` and `snake` words; `cat` and `bird` exist). The
  drawing comes to life in its enclosure exactly as drawn and is saved at once (`postgame.pets`).
- **Releasing**: near a filled, closed enclosure the prompt "Open cage / ケージをあける" (Space, click
  or tap). The door swings open; the pet walks out on the room's walkable floor, looks around the
  shop, and leaves through the shop's door. `released` is saved when the door opens. In town it steps
  out of the shop's street door the next time the town is shown (`pendingExits`, not saved) — no
  teleport into the middle of town.
- **Redraw**: tapping a pet's enclosure (full, or empty after release) offers "Draw again?"; the new
  drawing replaces that pet's art, in town too. There is only ever one pet of each kind.
- **Town life** uses the same upright drawing cards as the roof cat; each pet keeps to curated
  places (perches, rooftops, pavements, park) with bounded walks, cooldowns on every interaction and
  a stuck-recovery step. The interactions in the plan are kept; none changes saved state.
- **Performance**: at most four cards, no new lights or shadows beyond the existing blob shadows, no
  per-frame allocation; pets out of view update at ~10 Hz.
- **Slice C town pets:** released drawings use one street-facing card each, separate from Neko's
  original cat. Cat patrol points are paired on each roof; changing roofs requires a visible
  jump to the pavement, a nav route, then a jump up. The west Pet Shop slope is reserved for it.
- **Slice C encounters:** pets stay in the shop end of town. Every 40–80 seconds a director can
  bring available actors together by their ordinary routes, jumps and flights, with a 12-second
  staging limit and 28–35 second per-kind cooldowns. Residents use the existing stroller pause
  gate with a separately owned pet yield set. The debug force hook stages the same encounters,
  overriding cooldown and camera framing; pet clicks never take the activity lock.
- **Slice C lifetime:** pending exits clear only on reaching the pavement. Departure disposes all
  cards; repeated entry and replacement art preserve one actor per kind. Offscreen updates run
  at 10 Hz; routes allocate only when destinations change. Debug forcing retains encounter guards.
- **Slice A rooms:** `FREE_ROOM_PLACES` shares Bookstore/Pet Shop handling for non-slot saves,
  indoor hosts, after-talk exclusions and restoration totals. Pet progress counts drawings out of four;
  the new shop and its room start in full colour and do not contribute to town restoration.
- **Slice A town:** construct the shop once and swap its meshes, hotspot and cached nav map on each
  town visit. The frozen 7 m walls are inset 0.1 m from the former buildings' outer edges; their roof
  overhang covers both old footprints and the normal 0.1 m collision pad reaches both edges.
  Neko's street activity disappears while open; her original cat uses the east south-roof slope,
  selected from the save on every town visit, leaving the west half free for the later pet cat.
- **Slice A interior:** four empty low plinths reserve enclosure footprints with floor-level door
  anchors and reachable outside approaches. The room has its own hemisphere and sun light like the
  Bookstore (review change: borrowing the town's lights by re-parenting them was rejected as fragile;
  only the shown scene renders, so the cost is the same).

## 2026-12-15 — Plan review: Pet Shop visibility and spring refinements

User plan (17 sections), implemented directly by Claude at the user's request (no router). Accepted with these
changes, additions and rejections:

- **§1 Pet Shop visible from the start; visibility separated from access.** The `PET_SHOP` building replaces the
  bakery and Mrs. Neko's house from the first town visit and is never swapped: grey (the old `catHouse` restore
  uniform) until the cat quest restores it. The roof cat quest is played on the shop's roof. `petShopOpen` (the
  festival AND the cat restored) is now access only. When the cat comes home Neko says "Come to my Pet Shop!",
  walks into the shop door (bounded 6 s) and leaves the street; the shop opens at once, without a revisit. The
  town label stays hidden until it opens; a click on the locked shop gives `lockedWhy` ("After the sports
  festival" before the postgame, otherwise the cat hint). One nav map for every save (the bakery rect is gone).
  Rejected: keeping two separate buildings until the unlock (the swap was the reported visual jump).
- **§2 River creation.** The source moves to the valley floor (`RIVER_SOURCE_Z = -47`): the ground no longer cuts a
  trench into the northern hill, the channel ends at a cluster of head boulders and is filled from a head pool,
  so there is never an empty bed. The fill front follows a monotone keyed curve (`riverFrontCurve`): fast through
  the hidden head, slowing as it passes the two watchers, with a turbulent shader (rush-scaled speed, churn,
  streaks, bend froth, jagged foamy front) and a 90-point spray. The story cuts to the admire shot while the
  front is still 7 m short of them and they cheer when it arrives (1 m), then a 3 s settle. Rushing-water sound:
  one shared `waterRush` (noise through roar/hiss filters on the SFX bus), loudness from the front's distance,
  faded out at the end, with a hard 40 s lifetime so it can never loop forever. Rejected: hiding the source
  behind a mesh (a covered trench still reads as a cut hill).
- **§3 Bridge railings.** Rails follow the outermost ink of each side of the drawing (offset breaks over 0.3 m
  start a new run), 0.7 m high, posts every 0.5 m and two beams in the ink colour, in the deck's one mesh; ends
  stay open (0.15 m). A rail is only built where the deck is at least 0.6 m wide and has walkable support 0.6 m
  inward, so tightropes, outline-only drawings and ladder gaps keep their existing mechanics (fall through the
  gaps). Collision uses the same lines (`railBlocks`), the route search keeps 0.22 m clear of them, and no
  invisible surface is added anywhere else.
- **§4 Bus arrival.** The child is never moved for the shot (a safety step only if standing in the sweep or the
  doorway); residents route around the child; they walk off towards the bridge for `SET_OFF_SECONDS` (2.6 s)
  while the camera turns to follow, then the cut. Addition: the riverside cut now swings round (then lifts) to
  clear the sakura crowns when a built crossing lines the bank with trees (a crown filled the frame).
- **§5 Houses.** Windows hinge at the top. On completion: Emi's coral car and Ren's blue bicycle (after their
  shirts) park beside the side wall, clear of door and approach, one draw call each; a "Completed! / かんせい！"
  banner.
- **§6 Second-house door obstruction.** Root cause: the part-open door's swing sector blocked residents passing
  by, so a resident leaving or entering could be pinned against the leaf. The swing sector now blocks only the
  child; the leaf itself still blocks everyone, and the bounded recovery is kept. No camera cut to the river
  after the second house.
- **§7 "Change my house"** only when the resident is at their own house (within the home zone of the door or the
  lot, or inside). Away from home a click greets, or plays the spring chat.
- **§8 Emi's season quiz:** four season choices; spring is right, others say "Try again!".
- **§9 Spring chat:** after the cherry blossoms, Emi and Ren each have three small exchanges (Ren's change after
  the picnic and with rain). Optional, never asks the child to speak; any active request wins.
- **§10** The strawberry "Thank you." prompt comes straight after the handover.
- **§11** Food is passed hand to hand, then eaten from the hand (`handOverAndEat`).
- **§12** One picnic blanket, 25 % larger (2.5 × 2.125 m) between the two old places; four seats, the basket on
  the cloth.
- **§13** Picnic rain: everyone stays seated; no umbrellas.
- **§14** The sun pulse is one smooth sine (≈3.2 s) with a slight squash-and-stretch; size ±6 %, brightness, halo,
  rays and light on the same wave. Rejected: the earlier quick swell (read as flicker).
- **§15** The grove has real benches (one merged mesh, `BENCH_SEAT_Y` 0.42, nav capsules); residents sit on them
  instead of on air.
- **§16** Saves are unchanged in shape (`petShopOpen` keeps its meaning for access); no new lights; new meshes are
  merged (rails in the deck mesh, benches one mesh, vehicles one each).
- **Acceptance:** GPU (GTX 1080) evidence via `spring-shots` presets landscape/crossing/finale/complete and
  `petshop-shots` (which now shoots the grey shop mid-game), judged from frames; Tier 1 e2e.

## 2026-12-15 — Plan review: spring cinematic, arrival and environmental refinements (second pass)

User plan (6 sections). Claude implemented it directly (each item a small, judgement-heavy edit in code already in
context; a brief would have cost more than the change). Accepted with these changes:

- **§1 River shot restored as one continuous fill.** Cause of the missing shot: the 12-14 rush camera stood ~3 m
  *downstream* of Haru and the child, and the 12-15 story cut away when the front was still 7 m short of *them*,
  i.e. ~10 m short of the camera, so the water never reached the lens. Now `riverShots()` puts the low rush
  camera ~9 m *upstream* of the two (`rushAt`, at least 2 m inside the land) and shot 1 holds until the front
  reaches it (dry trench → water rushing at the lens); the cut then finds the same front about a second short of
  the two, who face upstream (`upstream`), Haru pointing, and turn and cheer as it passes them. One `buildRiver`
  call for both shots; nothing restarts. Fill beats come from distances at set speeds (`riverFillKeys`: ~9.5 m/s
  down the trench, ~7 m/s past the two, ~13 m/s downstream; the default river fills in 7.3 s instead of 8.6 s and
  the 3.75 m/s crawl past the two is gone). Foam, spray, turbulence and the bounded rush sound are unchanged.
- **§2 Drawing corridor to the screen edges.** Only the guide/clip polygon runs on (`RUN_OUT`: 14 m north up the
  valley floor, 18 m east); the fit's stations still span `ACTIVE`, so every saved river is unchanged, and paint
  in the run-out is ignored by the fit (`project().beyond`) because the built river already continues along the
  spine there. North it stops ≥4 m short of `RIVER_SOURCE_Z`, so no trench and no paint on the hill. The fitted
  preview already draws the whole built river, so guide, clip, preview and river agree. Rejected: widening
  `ACTIVE` (it would re-map every saved river's stations).
- **§3 Bus arrival.** The residents step off and wait on the pavement; the bus closes up and drives off; a new
  `SpringBusDirector.cleared` fires once the bus body's rear is past the westmost waiting resident (or when it
  has gone) and only then do they cross the road and head up the meadow (3.2 s, the camera turning from the
  doorway shot). The story waits until the bus has finished leaving and been removed before the cut to the
  riverside, where they start 5.2 m out and walk up to their places (bounded 6 s). The child is still never moved
  unless the bus itself would hit them. Evidence harness: `preset=crossing` now samples every rendered frame for
  a resident inside the bus body once out of the door; on the old code it reported 165 frames, up to 0.73 m deep.
- **§4 No grove benches.** Mesh, nav capsules, `SpringSpots.benches`, the finale's "bench" activity and the
  residents' bench strolls are gone; in fine weather they alternate between the water's edge and a stand under the
  blossoms (the shelter spots), in rain they keep under the trees. Planting the grove no longer rebuilds the nav
  map (nothing solid is added).
- **§5 "Let's have a picnic!" once.** It was said three times: Ren by the sakura (the proposal), Emi after the
  food, and Emi again as the picnic began (the back-to-back pair the user heard). Kept: Ren by the sakura, where
  the picnic is proposed and the strawberries and food then prepare it. Ren's optional pre-picnic chat line is now
  "I like picnics!". Unit test: the picnic sequence never says it.

## 2026-12-15 — Plan review: Pet Shop interior, Mrs. Neko's behaviour and one cat

User plan (12 sections), routed (Codex, two parallel slices then a third). Frozen by Claude before dispatch:

- **Access vs. activities.** `petShopOpen` = access, true for every save (the door works from a fresh game);
  `petActivitiesOpen` = `postGameOpen` (main story + sports festival). The missing-cat condition is gone. The
  exterior stays grey (the `catHouse` restore) until `petActivitiesOpen`, matching the still-grey town; it is
  never a second building.
- **No missing-cat quest.** The outdoor quest, Mrs. Neko's street station and star, its dialogue ("What does it look
  like?"; the proposed "What color is it?" is not added) and the legacy `RoofCat` are removed. Mrs. Neko lives
  inside, behind the counter.
- **One cat.** The Pet Shop cat is the only cat. Migration at load: a legacy `postgame.cat.art` with no Pet Shop cat
  becomes `pets.cat = { art, released: postgame.cat.restored }` (a legacy cat was already out on the roof); when
  both exist the Pet Shop cat wins. `postgame.cat` stays in the save type, read-only, for old saves.
- **Building.** Storefront window displays come from one shared definition used outside and inside; cat cage beside
  the snake; the interior exports a layout contract (counter, cage fronts, window spots, entrance) for the
  behaviour slice.
- **Mrs. Neko's panic** is derived from the saved release count (no stored animation state), with escape reactions
  as non-blocking exclamations (never compulsory dialogue), and pauses while the child talks to her.

### Implementation and acceptance (2026-12-15)

Codex built three slices through the router (A town/save, B building, C Neko; C had one correction round). Claude
reviewed every diff and ran all browser acceptance.
- **Building (B):** `src/world/petShopDisplays.ts` is the one storefront definition (cat tree + bowl, bed) used by the
  facade and the interior window displays; the counter moved beside the door; the cat condo stands between the bird cage
  and the snake terrarium. `petShopLayout` exports counter, cage fronts/doors, windows, entrance and obstacles.
  Before/after frames: exterior pixel-identical, interior draw calls 33 → 33.
- **Neko (C):** `nekoPanic.ts` is a pure, seeded state machine (level = released pets, 0–4): calm/tidy → glances →
  pacing between the counter and empty cages → running → frenzy/slump, with a quiet or sigh beat after every action.
  Escape barks ("My cat!", "My dog!", "My bird!", "A snake!"; "Oh no!", "Come back!") are bubbles at least 2.5 s
  apart, never during dialogue; the snake gets a longer surprise. `petShopNeko.ts` presents it (one pooled "!" sprite
  for levels 2+, one bubble element), stops walking while a pet is leaving, and pauses while she talks. `nekoWalk.ts`
  picks the first reachable, collision-free target, so a blocked route chooses another cage rather than standing still
  (the first version never moved at level 2: 0.00 m in 20 s; corrected 9.4 m). Before the festival she greets with
  "Come back later!" and the enclosures only show a hint.
- **Rejected in review:** moving the town cat's second roof point to the roof's east end (−14.2, slice A). It broke the
  cat-stalks-bird stage in three solo runs; the cat keeps the west half (−17.15).

## 2026-12-15 — Plan review: Pet Shop geometry and storefront wall, spring paths, river cinematic and bridge (third pass)

User plan (7 sections). Claude checked each claim against the source before building; all six diagnoses were right.
Claude did §4–5 directly; Codex built §1–2, §3 and §6 through the router in parallel worktrees; Claude reviewed,
corrected §1–2 and did all browser acceptance.

- **§1 Cage z-fighting — accepted.** Causes: duplicate stationary doorway uprights around the cat, bird and snake
  gate leaves (2.5–5 mm apart, i.e. coplanar); gate frames whose rails overlapped their stiles face to face; dog wires
  7.5 mm from the rails; and (found by the new test, also on the town facade) the display shelves ending in the same
  plane as the window jambs. Fixes remove the redundant boxes, butt the gate joints and narrow the shelves 4 cm.
  *Modified:* the regression is an axis-aligned box-face audit (`petShopGeometry.test.ts`, failed with 110 pairs on the
  old geometry) at 3 mm, not 1 cm: with near 0.1 / far 200 the depth step at the room's ~10 m is ~0.06 mm, so only
  truly coplanar faces flicker. Camera near/far and polygon offset were not touched.
- **§2 Storefront on the right wall — accepted.** The shared display definition is placed by a rigid +π/2 rotation:
  north window (cushion), door centred at z 0.6, south window (perch), the same order as the facade seen from inside.
  The 2.28 m frames either side of a centred door do not fit the old 6.2 m wall, so the room is 1.2 m deeper towards
  the camera (low sill); displays are never scaled. `indoorDoorFrame(offset)` moves only this room's door; the other
  eight rooms keep `INDOOR_DOOR_FRAME`. *Rejected in review:* Codex's counter in the middle front of the room — the
  child entering by the east door made Mrs. Neko turn away from every camera, so the greeting showed the back of her
  head over the counter. The counter now runs along the west wall with Neko behind it facing east (towards the door
  and three-quarters to the camera). The drawing views (enclosure in the ~200 px strip left of the 960 px panel) now
  stand on a bearing that clears the storefront wall's south end and turn so the enclosure lands in the strip; the
  terrarium uses a narrower bearing and the dog pen stands further back.
- **§3 Progressive paths — accepted, design frozen by Claude.** `planPaths` (`spring/pathNetwork.ts`) is a pure
  function of the geography: the river's bank walk, the bridge landings (3 m widened), each built house's door, rooted
  at the road crossing in front of the bus stop; each destination is nav-routed to the nearest point of the existing
  network, smoothed (corner cuts that hit an obstacle fall back to the router's line) and kept clear of empty lots'
  doors. *Modified:* the farm's two field lanes stay from the start (the farm exists from the start). Live changes fade
  over 1.5 s in at most 8 repaints; any geography change repaints the union of old and new paths; restore paints once.
  Decor keeps the old fixed routes only as a placement reserve and also hides instances under real paths; puddles,
  parking and summer use the current network. *Limitation:* saves do not record the order houses were built, so a
  reload plans them in lot order (branches may attach differently; every built door still gets its path).
- **§4 Arrival heading — accepted.** `ARRIVAL.heading` π (north, up the screen); after stepping off the bus the child
  turns to it at the normal turn rate (the walk out had left them facing along the exit path).
- **§5 River cinematic — accepted; cause confirmed.** During the 1.4 s trench carve `riverFront` is null and the wait
  read null as "finished", so shot 1 ended at once and shot 2's cue fired too. An explicit `riverFillPhase`
  (carving / filling / settling / idle) and `frontPassed()` now drive both waits; shot 1 holds until the front reaches
  the lens's own station (`rushLens`, 1.5 m past `rushAt`); the timeout is recovery only. Why the second pass looked
  verified: its evidence harness called `buildRiver` and held its own camera, bypassing the story's wait. The new e2e
  regression records every frame through the child's real "Make the river!" press and was shown failing on the old
  rule (0 carve frames in the rush shot) before passing.
- **§6 Default bridge crossing — accepted, one point corrected.** Causes: rivers fit up to `WIDTH_V2.max` 3.8 m but
  `MAX_WATER` was 3.5 m; `nearestValid` returned the target when nothing was valid; "Build here!" started enabled.
  `MAX_WATER` now derives from `WIDTH_V2.max`; `initialCrossing` prefers the story site, Build starts disabled and the
  first selection goes through the same `choose()` as a tap, so the highlighted, marked and submitted crossing are one
  value. *Corrected:* the plan asked to size the drawing frame by span — it already was (`deckLength`). A last-resort
  `fallbackCrossing` relaxes only width or bend and logs `bridge:fallback`; a sweep of 108 fitted rivers found a valid
  crossing in every case.

## 2026-12-15 — Forgiving spring bridge placement

- **One crossing coordinate.** River resampling records actual arc lengths with threshold overshoot; dividing `s`
  by 0.35 selected a different sample when a returned sample's `s` was looked up again. `RiverShape.at` now searches
  actual sample arc lengths. The crossing map stores these final values; selection, preview, Build, support,
  construction and new saved `s` reuse them. New v3 bridges carry `arc: true`. Unmarked v2/v3 bridges use the exact
  previous index lookup, and v1 keeps its previous fixed site. Repairs retain the original site and saved coordinate
  convention and cannot move the crossing. No existing save is migrated or reselected.
- **Actual deck geometry replaces the tangent threshold.** The full straight drawing frame, including overruns,
  is checked in strips at at most 0.15 m along / 0.2 m across. Each strip crosses water once; both landing sections
  must clear the soft banks onto stable ground. The footprint must clear houses, farm/navigation obstacles, tree
  trunks and town bounds. Both landing centres must pass the nav collision check and route to their respective
  town/farm destinations. Moderate bends are accepted when that geometry works, regardless of tangent dot product.
- **Forgiving selection.** Every actual sample (~0.35 m, finer than the previous 0.5 m scan) is considered. The
  initial crossing is the nearest valid one to the preferred story site, checked with the same rule as Build.
  Pointer selection keeps any valid crossing and otherwise snaps to the nearest valid sample. Valid stretches glow
  green; placement moves the camera smoothly and does not walk the child or emit rejection tips during dragging.
- **River-level feasibility before commitment.** The river drawing UI checks the fitted candidate with candidate
  river capsules and existing town obstacles, before showing its acceptance controls or carving geography. It tries
  perpendicular decks, then modest rotations of ±7.5° / ±15° supported by the deck frame; a chosen rotation is saved
  with the crossing. If none works, a bilingual child-friendly problem leaves the paint available for revision.
  The drawing is never changed to manufacture a crossing.
- **Rejected alternatives:** relaxing width/bend restrictions as an emergency fallback (could enable an unusable
  bridge); validating an unsnapped coordinate then snapping later (the original mismatch); straightening the child's
  river; moving old bridges to satisfy new rules; retaining a tangent-only cutoff for curved reaches.

## 2026-12-15 — Plan review: picnic cinematic, resident navigation, arched bridge, grove spacing and house shape tools

User plan (9 sections). Claude checked each claim against the source before routing. Split: story slices S1 (§1) and
S2 (§2–3, §7 story parts) in one worktree in sequence; grove G (§5) and shape tools T (§6) in parallel worktrees
through the router; Claude builds the bridge arch (§4) directly (a profile + constants change judged from frames)
and does all browser acceptance.

- **§1 Ren missing at the river — accepted; cause to be proven by S1.** Source facts: `SpringLife.gather()` stops
  each walker after `GATHER_LIMIT` and, when the walker is on screen, simply leaves them where they stopped
  (`holdPosition`); `advance(ctx, "gather")` runs at once; the sakura marker checks only Emi (`requiredResident` →
  EMI, `ready(EMI)`); the sakura `ctx.cinematic` never checks Ren. So any stuck Ren (house exit, door sector, the
  parked car/bicycle added 2026-12-15, a path through a lot) still speaks. S1 must reproduce the stuck walk and name
  the blocker with evidence. *Frozen rule:* a group scene names its cast; before it starts every cast member must be
  visible and within 0.8 m of their place (`castReady`). Missing walkers retry (another reachable spot, then a fresh
  route from where they stand) on the normal stroll update, never per frame; the star waits meanwhile. Unseen
  placement stays the last resort, and the scene's own opening cut counts as unseen (the same frame as the cut,
  as `arriveForPicnic` already does). The player and camera stay free after the second house.

  Browser evidence established a door-leaf blocker: the child holds a house door open, its solid leaf crosses a
  resident's straight route, and navigation does not include that leaf. Resident door walks now check the leaf and
  detour beyond its tip; repeated failed approaches wait for the door to close before retrying.
  Implementation: gathering tracks each resident and retries short walks on a timed update, with unseen placement
  only after three failures; `spring:gather-short` records the failed step and route state for browser diagnosis.
  The sakura marker waits for both residents, and the opening cut places anyone missing before dialogue.
- **§2 Picnic arrival cinematic — accepted, one continuity change.** The lawn is empty until the setup: blanket,
  dishes and basket are shown only once a new checkpoint `picnicLaid` is set (or the stage is past `picnic`).
  *Modified:* the plan has Haru carry the strawberries, but Haru handed the basket to the child at the farm ("Here
  you are!") and the child holds it from then on. Shot 1 is therefore the child and Haru arriving together, the
  child carrying the basket and Haru beside them; in shot 4 the child (not Haru) sets it on the blanket. Everything
  else as written: Ren with a folded blanket (a small folded slab in the blanket's pattern, held in both hands),
  Emi with the child's food drawing on a plate, Ren kneels (ground seat + reaching arms) and unfolds it in two
  folds into the existing full blanket, dishes go down from hands with a short reach, nobody teleports inside a
  shot, then everyone sits with the existing ground-sit easing and a wide shot under the blossoms. 12–18 s. No new
  "Let's have a picnic!". Reload before `picnicLaid` replays the setup; after it, everyone is seated.
- **§3 Picnic complete — accepted.** After the eating game (any score), back on the blanket: staggered laughter,
  claps/cheers seated, a short jingle, one sparkle burst, a card "Picnic Complete! / ピクニック かんせい！" that fades
  by itself, then the finale continues. Cause of the stand-up/teleport: `minigame()` calls `player.standUp()` before
  the overlay game and re-seats after; the player now stays seated. *Modified:* the finale's pre-rain orbit no
  longer sends a resident off to play (`picnicLife(..., play)` false there) so everyone stays on the blanket from the
  celebration into the rain. No umbrellas (already removed in the finale; the umbrella code stays only for strolls).
- **§4 Bridge arch — accepted, profile modified.** `deckArchRise` was min(0.35, 0.12·span). A sine over the span at
  30–40 % of span gives ~45° entrances. *Modified:* the arch runs over the whole deck length (span plus both
  overruns, which rest on the banks) with eased ends, rise ≈ 30 % of span (capped), tuned from side frames. Height,
  slab, edges and rails already read one function, so geometry, walking height and rails stay in step; v3 saves
  get the new arch automatically (rise is derived, not saved); v1 bridges keep their saved rise.
- **§5 Grove vs. scenery trees — accepted, simplified.** `grovePlan` ignores `seasonDecor` PLANTS. One pure
  occupancy function decides both: sakura first (they win), then each decor plant whose canopy/trunk overlaps a
  sakura canopy is nudged outward (deterministic small search) or dropped. Decor is hidden per instance; the
  swap happens under the planting cut. Deterministic from the saved geography; no per-frame checks.
  Implementation (default river, default crossing and farm paths, maximum-width drawing): the evergreens at
  (-9.4, -23.4) and (-3.1, -27.5), and the tree at (11.6, -27.6), move; none are dropped.
- **§6 House shape tools — accepted, representation frozen.** Shapes become ordinary strokes (closed polylines) in
  the existing `Drawing`/`Art` format, so saves and the house pipeline are unchanged. A filled shape is its outline
  plus solid scanline strokes inside, in drawing order (paint-bucket fills do not keep draw order). Tools appear only
  where a draw spec opts in (the house designer); freehand stays the default; Fill and Eraser both shown there.
  Touchpad "click pen" mode: click to anchor, click to commit. Each shape is one Undo.
  Implementation: the house opts into a compact shape palette; closed shapes keep their corners through the
  house art's 0.6 px simplification (Claude restored it in review: Codex had dropped it for every stroke),
  and filled shapes use inset scanline strokes. Other drawing specs retain their existing controls.
- **§8–9** accepted as written; Tier 1 runs because `drawPanel.ts` is shared UI.

## 2026-12-15 — Plan review: shared shape drawing toolkit for houses and bridges

User plan (10 sections), extending §6 of the plan above. Accepted with these decisions (frozen before routing):

- **One toolkit, opt-in per activity.** The shape geometry (`src/draw/shapes.ts`) plus one shared UI/gesture piece
  (toolbar buttons, Filled toggle, anchor → live preview → commit, touchpad click-click) used by both the drawing
  panel (house design and redesign) and the bridge's landscape drawing mode. Activities enable it by a flag; animals,
  trees, strawberries and every other drawing stay unchanged.
- **Tools.** Pen (default), Line, Rectangle, Rounded rectangle (new), Square, Triangle, Circle, Filled toggle, Fill,
  Eraser. *Modified:* "Wide brush" is not a new tool: both activities already have pen widths (the panel's widest
  dot; the bridge's "Paint"), which stay as they are and also set the width shapes are drawn with.
- **Representation.** Unchanged from §6: shapes are ordinary strokes in each activity's own format (house `Drawing`,
  bridge `BridgeStroke` in deck pixels), filled = outline plus inset scanlines, one Undo per shape (the bridge's
  Undo moves from "one stroke" to "one gesture"). No save-schema change.
- **Bridge physics are untouched.** Support is read from the rendered ink, so shapes behave exactly like freehand:
  outlines support only their lines, separate planks keep real gaps, nothing extends to the banks, erasing still
  cuts. Shapes are clipped by the deck frame like freehand ink. The higher arch (above) applies automatically.
- **Bridge Fill — added with a guard.** A tap floods the enclosed region of the current ink inside the deck frame
  and commits it as scanline strokes (in draw order). A region that reaches the frame edge is not enclosed: nothing
  is filled and a tip says "Close your shape first! / かたちを とじてから ぬろう！", so one stray tap cannot pave
  the whole frame.
- **Bridge toolbar.** The landscape bar is already a full row; the shape tools go in a compact vertical strip at
  the right edge, clear of the framed deck, at 1366×768.

Implementation: the house panel and bridge share the opt-in shape controls and gesture handling. Bridge shapes and
enclosed fills are committed as ordinary deck-pixel strokes, with gesture boundaries kept only while editing for Undo;
existing saved art and bridge support remain unchanged.

Picnic implementation (2026-12-15, Claude): `stories/spring/picnicSetup.ts` `layPicnic` (5 shots, ~14 s measured on
the GPU at speed 1), world `setPicnicSetup`/`picnicProp`/`lowerOntoBlanket`; `finale.ts` `picnicComplete` with
`audio.giggle` (per-person pitch) and `audio.fanfare`. Evidence `../ms-picnic/.ai/shots-picnic/` (`spring-shots.mjs
preset=picnic`): set-up, seated dialogue, card, rain; positions unchanged from the seat-down to the rain.

## 2026-12-15 — Spring river creation: a temporary rolling water front

- **What:** one procedural mesh (1,625 vertices, one draw call) replaces the last 4.8 m of the advancing ribbon.
  Its cross-section rises above the settled water, curls forward and back, then drops toward the trench bed.
  Smaller displaced waves trail behind it; vertex colours put white foam on the crest. Every row samples the
  child's centreline and local width, with the raised roll tapered inside the banks. The existing wall spray stays.
- **Why:** a shader front on a level ribbon reads head-on as blue paint, even with foam. Real silhouette and depth
  make the same water visibly rush down the dry trench. A shared curved edge and phase join the mesh to the
  ribbon using the existing fill value. Typed arrays and normals update in place; no simulation or render target.
- **Lifecycle:** allocate only when animated filling starts, ease the roll into the surface over the final 0.65 s,
  then remove and dispose geometry/material at fill completion (also on cleanup). Restored rivers never create it.
  The two cinematic shots, continuous fill curve, timing, reactions, drawing and saved river parameters stay intact.
- **Rejected:** shader-only colour changes or more spray particles: neither gives the leading water a raised,
  curling silhouette and a face with real depth.

## 2026-12-15 — Plan review: Four Seasons Town re-entry freeze
User plan (9 sections). Claude reviewed, reproduced and fixed it directly. The cause was one flag, the fix is
two lines plus a guard, so a worker brief would have cost more than the change.
- **Root cause (confirmed by reproduction, not inferred):** Town View was never reset when leaving. A new e2e round
  trip (`seasons.spec` "bus round trips after spring") left town with Town View on and came back by the real bus:
  arrival `complete`, stage `town`, no input lock, no activity, dialogue, modal, fade, map or talk, but
  `viewingTown: true`, so `canWalk` was false and the camera held the town overview. That is the reported freeze.
  Without Town View, round trips (incl. a reload) walked normally on the old code, so no second cause was found.
- **Fix:** `setTownView(on)` owns the flag, `aria-pressed` and label; `disposeTown()` turns it off and each arrival
  starts with it off on the bus-stop panorama. Town View still survives conversations and month changes inside one
  visit (teacher-settings test unchanged). Town View's walking restriction is unchanged.
- **Accepted as hardening (§4):** the bus-exit `walkTo` is bounded (`EXIT_WALK_LIMIT` 6 s; ~1–2 s normally). On a
  timeout or a landing > 0.5 m off, the child is stopped and stood at the clear spot (or the arrival mark if that is
  blocked), with a console warning. Height callback, speed, arms and collision were already restored in `finally`.
- **Rejected / not done:** no blanket reset of other state on arrival (the probe showed nothing else stale, and
  resetting live cinematic state would hide real bugs); no save migration (the flag is not saved, so affected players
  recover by riding again). §5's wider audit: the probe covers every lock that `canWalk`/`doorShortcutAllowed` read.
- **Tests:** three round trips with Town View left on once, reload then round trip, summer begun plus a month
  change. Each arrival requires `complete`, `town`, `canWalk`, no activity, follow/bus-stop camera, key movement
  > 0.4 m and a ground click walking > 1 m, Return button and calendar pill enabled. Before: failed at trip 2 with
  the state above. After: 3/3 (GTX 1080).

## 2026-12-15 — Plan review: spring stabilization, outstanding fixes and debug checkpoints (fifth pass)
User plan (13 sections). Accepted in full with three modifications. Claude built §2–8 directly (each was a small,
already-understood fix); Codex built §1 (checkpoints) and §9 (water front) through the router; Claude ran all
browser acceptance and judged the frames.
- **§1 Checkpoints:** 35 debug-only checkpoints (`src/seasons/debugCheckpoints.ts`, `debugSandbox.ts`), applied by
  writing a sandbox save and reloading straight into the town, so nav, NPCs, houses and runtimes are rebuilt by the
  normal load path. *Modified:* cinematic replay is the checkpoint placed just before each cinematic (a sandbox jump
  can never duplicate objects or rewards); no separate replay engine. Beats with no saved boundary (rain, sunshine,
  picnic celebration, river cinematic) land on the nearest earlier resumable point and say so in their label.
- **§2 Cameras:** the "tilt" was yaw, not roll: Town View, the bus-stop panorama and the Pet Shop overview had camera
  and target at different x (7°, 4°, 9°). Each now shares x; heights and framing kept. Cinematic oblique views untouched.
- **§3 Objective during drawing:** `setBusy(true)` now clears the exploration objective and its cache; the frame loop
  restores the current one when the activity ends. Seasons never sets objective text during an activity, so no
  activity instruction is lost.
- **§4 Haru's double crossing:** confirmed in code: the bridge test waits Haru on the farm bank (`world.ts`
  `startBridgeTest`), then `haruCrosses` placed him back on the community bank. Now his bank is measured along the
  bridge route; from the farm bank he walks on to his field under the farm view (no teleport, child not moved); from
  the community bank the old crossing remains. Frames: `.ai/stab/crossing*`.
- **§5/§6 Progression:** both recoveries waited on the camera looking away (`offscreen`) with no objective shown.
  Gather: after `GATHER_PLACE_AFTER` (5) failed attempts a resident is placed at their riverbank place even in view.
  Required-resident pin: after `PIN_PLACE_AFTER` (3) failed recoveries the resident is placed at the nearest point
  the child can reach (`spring:pin-placed` warning). New `Story.hint` objective while nobody has a star: "Meet Emi and
  Ren by the river!" / 「かわの そばで エミと レンに あおう！」 in the sakura gathering, otherwise "Find Emi!" etc.
  *Modified:* §6 was not reproduced: `spring-shots.mjs preset=handover` played the real harvest, handover and
  "Thank you." with 1, 3 and 5 strawberries on v2 and verified v3 bridges, and Emi's star and "Talk to Emi!" appeared
  within ~1 s each time. The hardening covers the only silent-wait path found in the code; the user's own save would
  be needed to confirm the original cause.
- **§7 Bus shapes:** the bus designer passes `shapes: true, eraser: true` to the shared draw panel; validation is
  unchanged. Found: a child who traces wheels onto the guide's (supplied) wheel circles is refused with "Make more
  room for the door!" (drawn wheels hang below the body and break the fit). Pre-existing, also with the pen; left for
  the user to decide (options: ignore ink inside the guide wheel circles, or a wheels-specific message).
- **§8:** `letsBuildAHouse` → `letsMakeAHouse`, "Let's make a house!" / 「いえを つくろう！」; "build" still accepted
  by recognition. Phrase ids are not saved, so no progress migration was needed.
- **§9 Water front:** see "Spring river creation: a temporary rolling water front" above, plus one correction round
  after the first GPU frames read as a pale smooth hump above the banks (now teal body, ragged foam lip, churning
  uneven crest capped near bank height, clamped to the trench width).
- *Modified:* §11's full playthrough is the scripted real-UI chain in `seasons.spec` (first bus → river → bridge →
  residents; two houses → riverside → strawberries → picnic → finale → summer) plus the checkpoint sweep; no human
  session was run. Roof generation untouched (§10).
- **Drawn bus wheels (user decision, same day):** stay refused (the fit supplies wheels); the guide paper now says
  "Wheels are ready! Don't draw wheels.・タイヤは もう あるよ", and ink inside a guide wheel below the body line turns
  the refusal into "The wheels are ready! Erase the wheels you drew." / 「タイヤは もう あるよ！ かいた タイヤを けしてね！」
  marked on that wheel, instead of the misleading door message. *Rejected:* silently ignoring the drawn wheels.

## 2026-12-15 — Four Seasons spring: a spacious shared picnic

- One 3.75 × 3.1875 m blanket replaces the 2.5 × 2.125 m version: both dimensions grow by 50%.
  Its single texture contains exactly 6 × 6 pink and cream checks, with no repetition; the carried fold shares it.
- Four inward-facing seats occupy the two side edges in pairs, leaving the water-facing edge empty. Hip and leg
  footprints stay on the cloth, supported at `PICNIC_BLANKET_TOP_Y`. Dishes sit beside the feet, about 0.61 m from
  their eater, and the basket occupies the open centre. Plates, food, basket and arm reach keep their existing sizes.
- `placePicnic` chooses a bank-relative site from the actual saved `RiverShape`, trying nearby stations and farther
  inland offsets before planting trees. Clearance measures the filled rotated rectangle against every river segment,
  expanded by its widest endpoint and the full bank slope. This conservative envelope guarantees at least 1.5 m
  between every part of the cloth and the bank top, including curved edges and variable widths. Lots, farm, road,
  reserved footpaths, fixed scenery trunks and land boundaries exclude candidate sites.
- `picnicLayout` transforms the blanket, seats, dish slots, basket, right-hand unfold edge and camera anchors together.
  The grove reserves the resulting clearing and river-facing cinematic approach before placing its blossom framers.
  Ren unfolds from the right edge with a nearby hand target following the actual cloth scale. Prop placement and
  seating include walks; the wider setup and finale cameras frame the enlarged group. Standard picnic views keep
  camera and target at the same world x to avoid yaw. Seated rain, sunshine and celebration retain the existing flow.
- Save review: `SeasonsSave.geography` stores river/bridge/lake geometry; picnic progress stores stages, food artwork,
  harvest count and the `picnicLaid` flag. Blanket centres, seats and prop coordinates are not persisted. Existing
  saves rebuild the same shared layout through the normal grove/world load path; no migration is necessary.
- Rejected: multiplying dishes, basket or reach by 1.5, putting a sitter on the water-facing edge, shrinking the cloth,
  or reducing river clearance to retain old coordinates. A site must satisfy the full clearance before it is accepted.
- Validation: unit coverage checks real texture cells/repetition, shared folded material, dimensions, seat/leg boxes,
  pairwise spacing, unscaled dish reach and separation, straight/curved narrow/wide river envelopes and grove trunks.
  Browser capture and final aesthetic judgment remain with the controller for this order.

## 2026-12-15 — Plan review: automatic bridge placement, simplified spring quests, spacious picnic (sixth pass)

User plan (6 sections: auto-select a bridge crossing and snap, Emi alone leads the sakura quest, a 50 % larger 6×6
blanket, 1.5 m river clearance, adapted cameras, saves/tests/docs). Accepted with one change: the plan's "the player
approaches the crossing" is a smooth camera move to the selected crossing; the child is no longer walked there while
choosing (walking during a drag fought the snapping). Routing: §1 and §3–5 to Codex in separate worktrees (entries
above), §2 by Claude directly (story text and gating, small and judgment-led).

- **Emi alone (§2).** After the second house only Emi walks to the riverbank (`GATHERER`); the sakura star needs only
  her within `GATHER_REACH` = 1.5 m; the objective while she walks is "Meet Emi by the river!" /
  「かわの そばで エミに あおう！」; she says all three lines, and "Let's have a picnic!" is said once, by her. Ren
  stays home until the picnic set-up, which already places him carrying the blanket. *Rejected:* keeping Ren as a
  silent second walker (a second resident was the main source of stuck gathering in the fifth pass).
- **Controller additions.** `placePicnic` no longer throws when no site reaches 1.5 m clearance: it logs
  `picnic:clearance-fallback` and keeps the driest otherwise-valid clearing, so an unusual painted river cannot break
  the town (a sweep of 400 varied v2 rivers found a 1.5 m site every time). The bridge chooser may rotate a deck up to
  ±15° (Codex addition, kept: it widens the usable crossings on bends without relaxing any safety rule).

## 2026-12-16 — Plan review: summer expansion — larger lake, swimming and an interactive matsuri

- The first manual launch is a required story step; food and goldfish stations keep stars until tried. The starred path previously skipped every new activity.

User plan (13 sections: eastward expansion, larger lake drawing, player swimming, matsuri moved east, goldfish
scooping, food ordering and eating, a fireworks launch station, open festival progression, softlock rules, debug
checkpoints, performance, saves, staged acceptance). **Accepted with the changes below.** Branch `fs11` from main.

**Geography (§1–2).**
- `LAKE_ZONE` grows east from x 35 to **43** (14.5 → 22.5 m, +55 %); z unchanged (-24 … -9.6). `BOUNDS.maxX` 36 →
  **59**. The old festival strip south of the lake (x 20–43, z -8.6 … -4) becomes the **lakeside promenade**: path,
  benches facing the water, a small sandy beach where swimming starts. The matsuri moves to the **east grounds**
  `FESTIVAL_ZONE` x 44–57, z -22 … -3.5, north of the river's east reach (bank ≈ z -2) and east of any lake.
- The east grounds are a north–south **lane** (x ≈ 46.5) along the lake's east side, entered from the promenade by a
  lantern gate at the south. Stalls stand on the lane's east side, counters turned west-south-west (towards the lane
  and the lake, and three-quarters towards the north-looking follow camera). South → north: food 1, food 2, goldfish
  scooping, food 3. The lane's lake side has benches and the **fireworks launch station** on a small wooden deck.
  Lantern strings cross the lane. Fireworks burst over the lake's north half, seen from the lane and promenade.
- *Rejected:* stretching spring geography; a festival south of the lake (no room, and it sat between lake and river).
- **Saves (§2, §12): no new lake format.** `LakeParams` already carries its own `origin`, `cols`, `rows` and `cell`,
  and `decodeLake` uses only those, so an old 29-column mask rebuilds exactly where it was. New lakes are the same
  `v: 1` record with 45 columns. *Rejected:* versioned metadata (nothing would read it). Old lakes keep working; their
  east shore simply faces a wider lawn before the lane. In summer free play Ren offers **"Let's make the lake
  bigger!"**: the landscape tool opens seeded with the existing water (`drawLake(initial)`), so the child adds to it.

**Swimming (§3).** Once the swimming ring exists (stage ≥ swim with `ringMade`), the lake is walkable for the
**player only** (a second nav, `swimNav`, identical to the town nav without the lake). Depth comes from the lake's
shore-distance field: the child wades in, sinks smoothly over ~1 m to swimming depth, the ring (the child's drawing,
flat on the water, unchanged) appears around the waist, speed drops to ~60 %, the swim pose paddles; walking out
reverses it. Entry and exit are possible anywhere on the shore (the fitted lake always has a dry ring), so no fixed
entry points can trap anyone; the promenade beach is the visual invitation. The river stays blocked. A one-time
hint: "Walk into the lake to swim!". NPC swimmers glide between spots instead of bobbing in place, keep ≥ 1.4 m apart,
and leave by walking to the nearest shore point. No drowning, timers or damage.

- Player swimming uses the available swim nav only when the saved ring and summer progress permit it; the regular nav remains authoritative for shore recovery.
- Depth drives damped immersion, speed and hysteretic pose/ring transitions; the follow camera stays at ground height.

**Festival interactions (§5–7).** All three are reached by **talking to a resident**, the game's one interaction
mechanism (stars, click, Space): two new festival residents join from the festival stage — **Sora** at the goldfish
stall and **Taka**, the fireworks master, at the launch station. *Rejected:* a new clickable-prop mechanism.
- **Goldfish (kingyo sukui).** First visit: "Can you draw a goldfish?" (forgiving, minimum ink; saved as
  `creations["summer-goldfish"]`); later visits offer Play / Draw a new goldfish. The game is a 2D canvas overlay
  over a close camera on the 3D tank: 8 fish from the one drawing (size 0.8–1.2, own swim rhythm, tail wiggle), a
  paper poi that follows the pointer, **press = lower into the water, release = lift**; a fish over the poi's centre
  area at lift is caught and arcs into the bowl by itself (touchpad-friendly: no drag to the bowl). Paper durability
  drops while submerged, per lift, more for big or struggling fish and fast moves while submerged; it darkens,
  thins and tears visibly; at 0 it breaks and the round ends. Then Sora: "How many goldfish?" → the child says the
  real count ("Three goldfish.", 1–8); none caught: "Let's try again!" without the question. Best count saved
  (`goldfishBest`). Retry at once with a new poi; nothing costs anything.
- **Food ordering.** Keeper: "What do you want?" → the child: "<Food>, please." (only that stall's food is the
  answer; normal speech, sentence builder, anti-spam and tap rescue) → "Here you are!" with the food visibly
  travelling from the keeper's hand to the child's → "Thank you." The child carries it; an **Eat** button (with the
  food's picture) plays three bites (hand to mouth, bites cut out of the child's own drawing, crumbs), sitting first
  when a bench is within reach, then "Yum!". One item at a time: ordering while holding food first finishes the
  current one (a quick eat). Repeatable forever, no money.
- **Launch station.** Taka: "Are you ready?" → the child: "Let's go!" → a big "3, 2, 1!" countdown the first time
  only; then a panel with the child's (up to three) firework cards and one large launch button (also Space/Enter).
  The 3D lever drops, a launch sound plays, the rocket rises over the lake and bursts in the drawing; cooldown 1 s,
  at most 4 bursts alive. Residents react "Wow!" / "Beautiful!". Exit returns control.

**Progression (§8–9).** Stages are unchanged (saved strings stay valid): arrival → lake → swim → festival → yukata →
food → stalls → fireworks → evening → matsuri → finale → complete. The goldfish drawing happens at the stall, not as
a preparation quest (no new stage, nothing to migrate). `matsuri` is free play: objective "Enjoy the festival! Talk
to Ren when you're ready."; Ren asks "Are you ready for the big fireworks?" (Yes / Not yet); only Ren must be
present. Finale gathering stays behind a fade. After `complete`, summer opens in the day (swimming) with a
**Day / Night** button that turns the festival evening on and off, so every activity stays playable. Stations never
depend on other residents' positions; required NPCs keep the bounded walk / reachable-spot / off-screen snap rules.

**Debug checkpoints (§10)** for every activity listed, each generating its prerequisites (fixture lake, ring,
yukata, foods, fireworks, goldfish) in the sandboxed save and placing the player at the activity.

**Routing.** Claude: geography, lake zone, landscape tool, terrain, vegetation, lake/festival scenery and stations'
3D props, lighting, cameras, Town View, frozen API (`summer/api.ts` additions). Codex slices through the router:
(1) the goldfish game and launch panel as self-contained overlays, (2) player swimming and the swim/eat poses,
(3) story, food ordering, progression, NPC life, checkpoints and specs.

**Goldfish and launch overlays.**

- The goldfish tank advances a seeded simulation in 60 Hz steps. Each fish needs 0.15 s continuously within the
  scoop's centre before release, with at most two fish per lift. Catching the last fish also ends a round.
- The best display tracks completed rounds during the visit. Done and Escape return the current round, including
  an empty round after Again. A first visit with no catch and no ended round returns null.
- Both overlays use native modal input isolation. The launch backdrop is transparent and the controls stay at the
  bottom. The first eligible press starts the countdown and queues one launch, with readiness checked again at Go.
- The launch button shows a timed refill for cooldown and a spinning arc while all burst slots are occupied.
- The five keepers stay at the world-provided stations while the stalls are shown. Mio swims before the
  stalls appear, and Emi joins daytime free-play swimming. NPCs glide one at a time through deep water,
  checking separation along the glide as well as at its destination.
- Food stays in the child's hand until eaten. Ordering again finishes the held food before the new speech prompt.
  Goldfish best scores and manual launch counts save as soon as they change. Ren offers the finale even before
  the child has used the launcher.
- Completed summer starts in daylight on entry. The Day/Night choice and Ren's one enlargement offer per visit
  are temporary. A small legacy lake gives Ren a daytime request marker so his offer is reachable from the town.
- Activity checkpoints seed their prerequisites through the existing sandbox. Placement metadata is consumed
  once the town accepts input. The debug story state exposes held food, bite count, lighting and activity records.

**Station staging (Claude, after judging rendered frames).**

- The launch view sits low on the promenade side, south of the deck. The child at the console is on the right and
  the lake and bursts are on the left. Rejected alternatives: behind the child, where the sign arch and a lantern
  pole filled the frame, and a raised view, which cropped the child out. Taka stands just off the deck's back
  corner, beside the arch post. A spot on the deck put him behind the child or under the launch panel.
- Talking to Sora or Taka walks the child to the tank or console, facing its work, before that station's view
  opens. Otherwise the station camera could cut to an empty console.
- The stall-side lantern row stands in the gaps between counters, not at an even 3.3 m spacing. That spacing
  put a pole in front of the goldfish tank and the third stall. The lake-side row stays even. Cross strings
  run slightly diagonal, which reads as hand-strung. A unit test keeps poles at least 0.9 m from every counter
  front.
- The launch sign is two one-sided faces back to back, so it reads correctly from the lane and from the deck. One
  double-sided plane mirrors the text from behind.

## 2026-12-19 — Draw to 3D for drawn objects
- Use the pure Draw to 3D conversion/reconstruction engine at upstream commit
  `46f579ea321a77b9f3e49e3664f71a059a89be45`. The known vocabulary label
  chooses the category; no new recognition call, network service, or save migration.
- Market fruit/vegetables/egg, zoo bananas/bamboo, and gym soccer/basketball use
  the existing living-object root and animations. True rolling balls are spheres;
  organic fruit uses drawing-preserving volume reconstruction with localized colour
  parts (e.g. an apple stem). Unknown/invalid drawings keep the old artwork plane.
- Spring picnic plates, held food, summer stall displays, carried/bitten food,
  and the drawn goldfish in the 3D tank use reconstructed volumes. The 2D
  minigames and the farm's dense instanced background fruit retain their original
  renderer. The swim ring fills the band between its outlines, excluding its
  central opening, and must retain a hole to be accepted.
- Toy displays use the engine's beveled car body (original four wheels and anchors),
  inflated plush, a separately modeled top face and cone/handle, and separate
  kendama ball, handle and string. The toy play stages stay unchanged.
- The adapter consumes the existing filled artwork at 128px, caps each reconstruction
  at 4,800 triangles, caches successful and failed CPU results by drawing/category,
  and uses one shared atlas/draw call per reconstructed object. Counter duplicates
  and tank fish share geometry. Saved drawings, model mode, buildings, bridges,
  buses, bicycle, kites, books, scissors, clothing and animated pets are untouched.

## 2026-12-19 — Plan review: 2D-to-3D for school, sport, furniture and plant drawings
User plan (14 objects; extend `drawnVolume.ts`; exclusions; Chromebook budget). Accepted with these changes:
- **Drawing mode only.** Models mode keeps its procedural `build*` models. Reconstruction always starts from
  the child's saved artwork (no stand-in models, no save migration): old saves get the volumes on load.
- **Reuse before invention.** Pencil, crayon, baseball bat (lathe about the long axis), eraser (bevel), ruler
  (thin extrusion) and notebook (bevel) already exist as engine categories; they only need wiring, depth tuning
  and logical detail placement. Pen is added (same display/grip as the pencil). New structure is built only where
  the physical form demands it: milk carton (box + folded gable top), schoolbag (rounded body with depth),
  chair/desk (frame reconstruction: wide regions — seat, top — span the depth; thin strokes — legs, rails —
  become rods repeated front and back), racket (frame ring + handle, string bed kept open/cut-out), hoop (true
  horizontal rim, net hanging below with real openings).
- **Schoolbag reversal is deliberate.** The 2026-11-29 corrective pass returned the drawn bag to a flat card; this
  user plan supersedes that for display, packing and Taro's back, as a closed rounded volume (no hinge in drawing
  mode; the flap stays models-mode only).
- **Plants share geometry.** Flower beds and the sakura grove draw many copies of one drawing; each gets one
  shared reconstructed geometry (instanced), with a lower per-copy triangle cap, so draw calls do not grow.
  The grove keeps its seasonal recolour, time-lapse dissolve, sway, snow and see-through; seasons with a
  different silhouette (bare winter) get their own cached geometry.
- **Interface frozen before parallel work:** `structuredVolume.ts` (`reconstructStructured({raw, filled},
  category, maxTriangles)`), dispatched from `drawnVolume.ts`. Failure anywhere keeps the flat drawing.
- **Acceptance:** unit tests per category (closed/manifold, triangle cap, openings kept, legs separated) and a
  shots script viewing each object front, side, rear and elevated; existing store/school/gym/market/town/spring
  specs must still pass. Visuals judged from rendered frames.
- Rejected: one uniform inflate for everything (loses openings and structure); replacing drawings with standard
  models (the plan forbids it); per-copy reconstruction for flowers/trees (Chromebook cost).

### Implementation — stationery, milk and schoolbag (2026-12-19)
- The living drawing adapter maps pen to `marker`, bat to `baseball-bat`, milk to `milk-carton`,
  and dispatches chair/desk/racket/hoop through the frozen structured interface. It renders raw and
  filled artwork at the same 128px resolution; null or invalid results retain the existing drawing.
- Pencil/pen/crayon/bat use the engine's lathe with a vertical axis after `uprightArt`; the drawn
  outline supplies the taper and handle. Host bevel/extrusion depths are relative to ink bounds:
  eraser 0.32 of its shorter side, ruler 0.10 of width, notebook 0.075 of width, schoolbag 0.52 of
  width (rounded bevel 0.065 of width). The schoolbag stays closed with no drawing-mode hinge.
- Milk uses a closed rectangular body, depth 0.95 of drawn width, with two folded roof panels.
  Broad upper rows locate the shoulders and the drawn highest rows locate the ridge; drawings
  without a usable peak retain the flat fallback. No engine/vendor changes are needed.
- Front UVs retain the artwork. A strip in the same texture atlas supplies representative colours
  per drawing row to sides and backs, retaining colour bands without duplicating front lettering,
  pockets or tick marks. Notebook edges use alternating paper lines across the thickness and
  sampled cover bands. UV seams preserve closed geometry and one material/draw call per object.
- Geometry fits the existing DISPLAY box and keeps the bottom-centre origin. Notebook, crayon and
  schoolbag meshes move forward half their depth inside the unchanged living root: the notebook's
  back rests on its board, the crayon clears its ledge, and the bag clears its wall/Taro's shirt.
  Existing display/packing/back attachment, GRIPS, entrances and glow paths remain in use.
- Successful and failed conversions remain cached by drawing/category. Upright artwork is cached
  too, so repeated anchors share fitted geometry and atlas while retaining per-object glow materials.
  The 4,800-triangle cap is checked against both diagnostics and actual indices.
- Validation attempted: `npm run typecheck` and `npm test` both blocked by the checkout's missing
  already-declared `earcut` package. Browser/visual acceptance belongs to the controller; the
  unrun `scripts/volume-shots.mjs` records four-angle, display and held/back evidence plus renderer
  and draw calls. No gameplay state machine or save format was added.
### Implementation — shared flower and sakura volumes

- `objects/plantVolume.ts` uses the vendored drawing-preserving organic inflation at 128 px and imports
  `volumeMesh` from `drawnVolume.ts` without changing that adapter. Flowers use modest relief; sakura crown
  depth is inferred near 82% of the widest continuous drawn crown span. Local horizontal ink runs cap wood
  depth, so a trunk and separated bare branches stay thin rather than filling their intervening empty space.
  Original canvas framing is retained: winter's remaining wood is not stretched into the missing canopy.
- CPU successes and failures are cached by the original Art/category/season. Live users share one geometry
  and atlas through reference-counted, idempotent leases; the last release disposes GPU resources while the
  CPU result remains reusable. The grove also registers leases with its existing SceneAssets owner.
  Actual per-copy caps are 900 flower / 2,500 tree triangles; invalid, open, non-manifold or over-budget
  reconstruction keeps the existing sprite or two-plane instanced fallback.
- Each bed draws its volume copies in one InstancedMesh, with small yaw variation toward the usual camera,
  the existing growth timing and per-copy sway phases. A narrow lower stalk occupying at least 18% of the
  drawing height replaces the existing green stem; head-only drawings retain that stem. This avoids placing
  an entire drawn plant on a second stem. Flower Book reuse and picker pictures are unchanged.
- Each grove look uses one instanced volume draw, preserving the seasonal art function, shader crown sway,
  snow, see-through and incoming/outgoing `uDissolve`. Each seasonal silhouette has its own cache entry;
  transitions fill their instance matrices separately, including mixed successful/fallback looks. Petals
  remain unchanged. Animation changes transforms/uniforms only, with no per-frame geometry generation.
- No state machine is added. Existing `flowerState()` and the grove's `growing` getter retain their read-only
  growth observations. Unit coverage checks closed geometry and triangle caps, crown/trunk depth, bare
  branch thickness, blank fallback, original-art seasonal cache identity and shared resource lifetime.
  Visual and draw-call acceptance remains with the controller.
### Structural reconstruction implementation
- `structuredVolume.ts` keeps the frozen four-category interface and uses the pinned engine's `convert`,
  mask/component/distance helpers, mesh validation and physical-property measurements. Host code isolates
  semantic rasters, places the converted parts and packs their textures; no vendor code changes.
- Furniture uses broad horizontal silhouette bands (at least 55% of drawing width). A desk's first band is
  its tabletop; a chair needs a separate upper backrest (panel or side-view post) and lower seat. The seat/top is extruded through
  95% / 70% of its drawn width respectively. Two separated thin lower strokes must be visible for at
  least 45% of the lower frame; their shapes become narrow rods, copied to front/back depth for four legs.
  Thin broad lower bands become front/back rails. The backrest retains its drawn panel/support silhouette
  but only 7% of seat-width depth, attached at the seat's rear edge. Unclear structures keep the flat art.
  If auto-fill merges the backrest, seat and cross-rail gaps into one broad region (legs may start at the
  backrest and pass through the seat), detection retries the raw mask, which retains the child's explicit
  panel fills. The same panel/leg evidence thresholds still apply; gaps are excluded from the frame mesh.
- Rackets require an enclosed head and a narrow lower handle. The ink-plus-enclosed-background envelope
  identifies the broad upper lobe and its transition to four consecutive narrow shaft rows (at most 35%
  of drawing width). Only enclosed cells above that neck belong to the head, so string cells stay included
  while grip cavities are excluded. An inward distance band becomes a closed rounded frame following the
  child's outline. The handle's raw row spans are filled between their edges before the engine's tube sweep,
  turning a U outline with grip bands into one shaft while retaining its drawn colours/bands. Strings are
  deliberately omitted: no opaque face or auto-fill crosses the geometrically open head centre.
- Hoops require an enclosed, wide shallow rim near the top and a hanging net with openings. The drawn rim
  width determines a circular rounded ring, rotated into XZ; its colour is sampled from the drawn rim.
  The child's raw net strokes are thin closed extrusions with their actual holes, wrapped into two tapered
  half-cones and stretched vertically to meet the rim. One contour-smoothing pass avoids collinear cap/side
  T-junctions in dense net cells. Both hoop centre and net cells stay geometrically open, so no alpha-test
  material is needed. Rectangular input rasters use an independent square rim raster to retain circularity.
- Front slab faces retain the child's cropped artwork. Hidden faces and inferred rear rods use opaque
  sampled-colour atlas swatches, rather than projecting the front picture through the object's depth.
  Every returned part is revalidated after placement/wrapping, the actual triangle total must fit the caller's
  cap, and the complete assembly is centred in X/Z with its bottom at Y=0. Each part has measured volume;
  whole-assembly mass/volume remain unavailable because structural joints overlap (as in engine multipart).
- **Hoop anchor integration:** `gym.ts` places roots at `RINGS.y - 0.48` (2.12 m for the 2.6 m rings).
  Reconstruction retains the drawn net-to-rim height in pixel metres; uniform fitting means its exact
  displayed height depends on the drawing. Find the `STRUCTURED_PART` diagnostic with message `rim`, then
  use that part's final bounds centre `rimY` and the adapter scale
  `s = min(fit.w / dimensions[0], fit.h / dimensions[1])`. The existing anchor needs a local mesh offset
  `0.48 - s * rimY` in Y to align the horizontal rim precisely to `RINGS`; keep the living-object root
  convention and the gym anchors unchanged. This offset belongs in the adapter/integration worker's scope.
- Synthetic unit tests cover four separated legs, depth, filled panels and rails, head/hoop centre rays,
  net taper, rectangular input, front/hidden texture handling, invalid drawings, manifold closure and budgets.
  The four controller fixtures from `.ai/fixture-drawings.txt` also run at renderArt's actual 128px-long-side
  scale and stroke widths without a DOM: engine round-polylines provide raster coverage, and the game's
  bucket, automatic interior-fill and fill-growth helpers reproduce raw/filled inputs. Pixel preconditions
  verify the chair frame gaps and racket head/grip cavities differ between raw and automatically filled art.
  The CPU benchmark reports medians of five 128px reconstructions after warm-up; measured desktop medians
  were approximately chair 9 ms, desk 7 ms, racket 20 ms and hoop 24 ms (not Chromebook measurements).
  No state machine is introduced; part roles and final bounds are exposed read-only in the returned result.

## 2026-12-19 — Plan review: hoop clear of the backboard, soccer ball on the schoolyard
User plan (two visual faults, root causes not offsets). Claude implemented it directly (user: "do yourself").
- **Hoop root cause:** the ring anchors (`RINGS`) sat 4.5 cm in front of the backboard's painted face
  (z -2.595), which suited the old flat hoop picture. A reconstructed 3D rim is round and centred on the
  anchor, so its back half (radius up to 0.25 m at the 0.5 m fit) and the back of the net passed through the
  board. The models-mode hoop (r 0.2) did the same.
- **Decision:** `RINGS.z` is now derived: board front + `HOOP_BOARD_BEHIND_ROOT` (0.30 m), enough for the
  widest possible drawn rim plus clearance. The rim centre stays on `RINGS`, so the basketball shot's target is
  the real ring. Each hoop owns a steel mounting bracket (`addHoopBracket`: plate on the board, arm under the
  rim's back edge, brace) whose length comes from the actual rim geometry (`rimBackZ`, `rimTube` measured from
  the `rim` part, like `rimY`). If an unusual drawing's net reached past its rim, the mesh moves forward so
  nothing but the bracket is within 4.5 cm of the board. A flat fallback picture keeps its old place just in
  front of the board. Rejected: a fixed bracket on the board with the rim moved per drawing (the shot target
  would have to follow each drawing), and scaling drawings down (changes the child's proportions).
- **Soccer root cause:** the ball and the drawn sphere were correct (bottom at y 0, `rad` = real radius); the
  soccer cutaway placed and bounced the ball on y 0, but the schoolyard surface is 0.04 and the goal mat 0.076
  (`GROUND_TOP`), so it sank 4–7.6 cm. **Decision:** `groundTopAt(x, z)` reads the rendered ground patches;
  the pass, the shot start and `bounceOut` use it (the gym floor keeps y 0). Rejected: lifting the ball by a
  constant.
- Not changed (noticed): the baseball cutaway's home plate is placed at y 0.02, under the 0.04 schoolyard.
## 2026-12-20 — Shared bonus shops and World Restored

Pet Shop access now follows the shared bonus-shop unlock after the sports festival, superseding the 2026-12-15 decision that access was open from a fresh game. Existing pet progress is retained. My Alphabet Book counts as one Book Store unit when all letters are complete; Book Store restoration itself remains unchanged.

World Restored derives 60 unique units from saved progress: eight Stationery Store displays; five School units; seven Zoo units; seven Market units; six Gym units; five Toy Store orders; six Graphics Shop units; four Book Store units (three stories and the alphabet book); four pet drawings; six flowerbeds; the bus; and the bicycle. Redesigns, releases and replays do not add units. Four Seasons is excluded.

The compact bar sits at the top centre above the objective during free exploration. It is hidden on the title screen, in Four Seasons, during dialogue, speech, drawing, designers and other full-screen activities, scripted scenes, cutaways and timing or sports overlays. The objective moves down only while the bar is visible.
# 2026-12-20: Category-aware automatic fill

For dark neutral outlines, empty enclosed regions of naturally white objects use warm white `#fbfaf6`; deliberate bucket fills and strokes remain unchanged. Dark neutral means sRGB weighted luminance (0.2126 R + 0.7152 G + 0.0722 B) at most 0.25 and chroma (max − min channel) at most 0.12, with channels normalized to 0–1. (Claude's review changed HSV saturation ≤ 0.18 to chroma: the palette's black crayon `#263238` is blue-grey, saturation 0.32, so it still got grey interiors; the default navy magic ink `#2f3a75`, chroma 0.27, deliberately keeps its tint.) Other ink and categories keep the existing soft tint. The selected game targets and recognition labels are milk, egg, soccerBall / soccer ball, panda, cloud, snowflake, sheep and baseball; `milk-carton` and `soccer-ball` are their reconstruction IDs. Penguin is excluded because much of its body is naturally dark. Saved artwork is unchanged.


## 2026-12-20 — Gym swing timing

- Badminton and baseball share a timing meter: the initial bar has 15% miss at each end, 20% weak on each side and a central 30% perfect zone. Each ball takes one alternating-direction sweep, with contact at its midpoint: initially 1.4 seconds for baseball and 2 seconds for badminton. Each non-perfect swing widens the perfect zone by five percentage points (up to 60%) and adds 150 ms to the sweep (up to 2.2 and 2.8 seconds respectively). After three unattended balls a bilingual hint pulses.
- For Japanese fourth-graders the controls and progression are forgiving: from baseball pitch four a non-miss swing is perfect, and from pitch six every swing is perfect; the fourth consecutive badminton miss becomes a weak return. Three returns finish the rally. Baseball still finishes with the existing home-run window gag so its saved step and persistent window agree. Both activities can be interrupted by leaving, with their temporary equipment and interface cleaned up.

## 2026-12-20 — Drawing canvas alignment
- The ink and stencil bitmaps were fitted on opening and window resize only, while the paper's grid layout can change independently after fitting. CSS then stretches the bitmap, scaling a CSS-pixel pointer coordinate away from the crosshair; the dot itself is centred on that coordinate. The bus guide is drawn on the separate stencil and adds no input offset. The size mismatch is established from the code; browser offset measurements are pending controller acceptance.
- **Measured by Claude (GTX 1080, 2026-12-20):** the new regression test fails on the old code (23.8 px vertical after a late layout change) and passes with the fix. But in the real bus flow on the old code (open, the "taller" rejection, preview → revise) at 1366×768, 1366×657 (a Chromebook screen minus browser bars) and 1024×640, at DPR 1 and 1.25, the bitmap always matched the CSS size and new ink landed within 0.3 px of the pointer. So the user's reported "slightly above the crosshair" is **not reproduced**; the refit guards a real failure mode but may not be their cause. Open: reproduce on the real Chromebook (mouse vs touchpad vs touch, still vs moving, which screen of the bus flow).
- Observe the shared paper size and refit/redraw both layers when it changes. Also check synchronously on pointer-down, before the observer can run. Existing CSS-pixel strokes, fill seeds and undo history are retained.

## 2026-12-20 — Pet Shop: Come here, return pets, and one cage action

- **State and save contract:** each `PetId` derives `EMPTY` from no art, `IN_CAGE` from art with
  `released: false`, and `IN_TOWN` from art with `released: true`. `FOLLOWING` is transient. The saved
  shape remains `{ art, released }`; returning through the enclosure door sets `released: false` and
  saves immediately. Reloading while a pet is following restores it as `IN_TOWN` at its ordinary town
  home and routine, with no follower or finder state restored. A release and return can repeat indefinitely.
- **One pet:** scene ownership transfers between town life, following and the enclosure. Redrawing replaces
  the same pet's art in place, including a pet in town or following; cancellation preserves the old art and
  state. Development assertions and functional checks reject simultaneous town/shop instances of one pet.
- **One primary action:** Space, clicking and tapping use the same action for the enclosure's current state.
  A separate pencil button beside the prompt has a minimum 44 px touch target and opens the existing drawing
  flow whenever art exists. Opening an occupied cage never asks whether to redraw or opens the canvas.

| Pet state | Primary action | Japanese | Result |
| --- | --- | --- | --- |
| `EMPTY` | Draw animal | どうぶつを かく | Existing recognised drawing flow |
| `IN_CAGE` | Open cage | ケージをあける | Existing walk-out release flow |
| `IN_TOWN` | Find animal | どうぶつを さがす | Neko names the town location; a town finder star stays until called |
| `FOLLOWING`, in the shop | Return animal | どうぶつを もどす | Walk through the open enclosure door, close it and save |

- **Call and reachability:** a reachable town pet within about 2 m offers “Call the dog” (or its kind).
  The existing command speech ask teaches “Come here!” / “ここに おいで！”; microphone, mic-off tap rescue
  and sentence builder retain their existing paths. A successful answer starts following with a happy hop;
  cancelling leaves the pet in its prior state. A pet being found comes down from a roof or perch to a
  reachable ground point; other pets retain the encounter director, roof stages and existing home range.
- **Following and transitions:** the pet uses navigation and its existing locomotion, keeps about 1–1.5 m
  behind the child and avoids obstacles and actors. After about 3 s without progress, or over about 12 m
  behind, it recovers to a free reachable point behind the player. It follows through the Pet Shop doorway
  in either direction. At another building it waits outside that door and resumes on exit. Leaving town
  by bus, Four Seasons or the title screen ends following and leaves the saved pet `IN_TOWN`.
- **Gating and Neko:** all activities use `petActivitiesOpen`. Neko's panic continues to derive from the
  saved released count, so it calms as pets return. Access predicates and the save/unlock functions are
  outside this change.
- **Controller acceptance:** `window.__ms.state().petFollow` exposes read-only following/finding identity,
  scene, position, return progress, door waiting and the call prompt; `petShop` and `postgame.pets()` show
  scene ownership. The Pet Shop functional spec covers both mic-off and fake-recognizer call/return cycles,
  pencil replacement/cancellation, reload and releasing again. Browser and frame acceptance remains owned
  by the controller; this entry does not record it as passed.


## 2026-12-20 — Larger zoo pandas
- Doubled the aspect-preserving panda drawing fit to 2.12 m square and the zoo's model anchor scale from 1.5 to 3.0. Shadows follow the new scale.
- Kept the enclosure boundary, moved its rocks, tree, log and bamboo towards the edges, and gave the two pandas separate short walking lanes and feeding spots. The larger navigation radius protects their footprint; upright walking and sitting keep the bottom grounded.
- Other animals, story, save data, the town mini zoo, book and shirt artwork remain unchanged. Visual acceptance is controller-owned.

## 2026-12-20 — Plan review: timing meter, bonus-shop Pet Shop, white fill, school front, pandas, World Restored, pet recall
User plan, 12 sections; implemented on branch `dv3` (Claude: items 4 and 8 and review; Codex via the router: sports, progress, white fill, crosshair, pets, pandas). Decisions taken in review:
- **§2 Pet Shop unlock:** the pasted body ("no new cinematic or separate unlock quest… all three bonus shops behave consistently") overrides the heading. The Pet Shop unlocks with the Toy Store and Graphics Shop after the sports festival. This reverses 2026-12-15's open-from-a-fresh-game access. §12's "inspect the unlock cinematic" became an inspection of the locked and unlocked exterior. Rejected: a dedicated unlock cutscene.
- **§4 School label:** the label sits over the entrance (`labelOnDoor`, anchor at the door x, height 4.7, 0.5 in front of the facade). Each frame its screen x is the projected entrance point, so it stays centred over the door at any camera angle or window size. It moved down from 5.0 to clear the clock face. Rejected: a fixed screen offset, which drifts with camera yaw.
- **§8 School clock:** one source of truth, `schoolClockTime(save)`. It reads no wall clock: hidden until the clock digits are written, 8:00 after them, 8:30 after the bell, and derived from the save, so it survives reload by construction. The classroom and the exterior tower hands (which replace the baked-in 10-past-ten boxes) both read it. Rejected: storing a separate time field.
- **§9 World Restored:** it includes the town spots (flower beds, bus, bike) as well as the shops. These are unique, persistent world restorations the child can see, so 100% means the town looks finished. Four Seasons and repeatables stay out.
- **§3 White fill:** the threshold is chroma, not saturation (see "Category-aware automatic fill").
- **§5 Pandas:** a 2× panda does not fit the old garden without clipping, so the props moved to the edges and each panda got its own lane. The plan's "don't redesign environments" was traded for its "no clipping" requirement in this one pen. The walk bob was removed so the larger bottom stays on the ground.
- **§7 Crosshair:** not reproduced on desktop (see "Drawing canvas alignment"). The fix guards the one mechanism found; still open until it is seen on a Chromebook.
- **Review fixes (Claude):** the festival lines and the post-festival objective now name three shops as an English list ("the Toy Store, Graphics Shop and Pet Shop"; `listEn`) instead of "X and the Y and the Z". A visible objective now pushes toasts down (112 px, or 150 px under World Restored), because a two-line objective under the bar covered "Come here!". In the panda pen, the front rock moved back inside the fence.

## 2026-12-22 — Plan review: drawn-object backs, outline eggs, always-🔊, faster sports, World Restored in the place card
User plan, 5 sections; Claude directly (each item small and understood once inspected). Decisions taken in review:
- **§1 Drawn pen/pencil/crayon/bat backs:** the converter was not at fault: the lathe already gives these a
  textured "back" half (the drawing seen through). The host's `manufacturedSurfaces` then remapped every
  non-front triangle to one colour per row, sampled from the outer 22% of the row. On a narrow pen that band
  is almost all outline ink, so the rear went dark grey. Revolved categories now keep the drawing on the back
  (`revolved` in `manufacturedVolume.ts`). The flat solids (eraser, ruler, notebook, milk, schoolbag) keep the
  row-colour policy on purpose: it stops a bag's pocket or a ruler's ticks being stamped onto its back.
  Rejected: forcing `backFace: "through"` globally or changing the vendor converter. Not changed: heightfield
  and multipart families (food, plush, fish) use the converter's "representative interior colour" back by design.
- **§2 Outline eggs:** the gap is closed in the game's own automatic fill (`outlineBridges` in `draw/fill.ts`,
  used by `paintFills`), not in the 3D converter's repairs. That fill is what makes an outline solid before
  either the 2D sprite or the 3D volume is built, so both stay consistent and the child's line colours remain
  over the usual soft fill. Rule: join free stroke ends (one stroke's two ends, or ends of two strokes) when the gap
  is ≤ 30% of the outline's larger extent and ≤ 15% of its drawn length; nearest gaps first, each end once.
  The joins exist only in the fill mask; visible lines are unchanged. A circle closes with an opening up to about
  35°. A U, a C with a 60°+ mouth, a smile or a line never qualifies. Closed loops are untouched, so a ring's
  opening still comes from `ringRaster`. Rejected: turning on the converter's `fillEnclosedRegions` (it fills
  every hole and paints them paper-white) or a larger `closeGapsRadius` (it grows every shape and still can't
  tell a gap from a mouth). Known limit: an outline that ends against the middle of its own line (a "6") is not
  joined; two parallel strokes with short gaps at both ends (a pencil drawn as two lines) are joined and filled.
- **§3 🔊:** one shared rule, `showsWholeSentence(shown, target)` in `speech/support.ts`. A say-card gets
  one 🔊 whenever its visible text contains the whole target sentence: the model at any level or hint step,
  tap mode's hint 2, and goal lines that quote it ("Say: This is for you."). Frames and starters
  ("Do you have a ___?") don't. The existing guard (a second 🔊 replaces the first) and the mic are unchanged.
- **§4 Sports tempo:** baseball 1400 → 1200 ms and badminton 2000 → 1700 ms per sweep. Growth (+150 ms per
  non-perfect) and the ceilings (2200 / 2800 ms) stay, so assistance now has more room to slow the ball. The
  forced-success thresholds are unchanged. Flight and meter already share `timingLayout().sweepMs`.
- **§5 World Restored:** a quiet row inside the upper-left place card (label + Japanese, thin bar, %),
  under the place pips. The objective is back at top 14 px; the `below-world-restored` classes and modal
  overrides are removed. The Magic Pen badge moves to 130 px when the row shows (`.hud-place.has-world`).
  The label stays "World Restored" (the plan's "Town Restored" was illustrative; the measure and tests use the
  existing name). Pre-existing, unchanged: at ≤1024 px wide a long objective can reach under the place card's
  right edge (neither width changed).

## 2026-12-28 — Plan review: Four Seasons autumn (Waterfall Valley, harvest, scarves, first snow)
User plan, 9 sections; Claude directly at the user's request (no Codex). Accepted overall; changes made in review:
- **Handover from summer:** the summer finale's "Autumn stories are coming soon!" is replaced by Ren offering
  autumn (Yes → a short lapse to 1 October; Not yet → the calendar). The plan began autumn "after the festival" but
  named no transition; reusing the spring→summer pattern keeps one way of moving between seasons.
- **Valley as its own scene:** built on entry and disposed on exit while the town stays in memory (no reload), so
  the 4 GB Chromebook budget is one extra scene, not two towns. Reached only by the north-shore trail, open only in
  autumn ("Let's come back in autumn!" otherwise), so the story order cannot be skipped. Rejected: extending the town
  map (it would add the valley's triangles to every town frame).
- **Waterfall drawn on the cliff itself** (landscape mode projected onto the curved face), like the river and lake,
  not on paper. The child's strokes set the falls' positions, widths and branches; a stroke that reaches the top or
  the pool is extended with a tip rather than refused.
- **Harvest produce:** apples, sweet potatoes, pumpkins (three orders, three residents). Chestnuts moved to valley
  scenery: a fourth order repeated the same dialogue with no new language.
- **Scarf = colour + drawn pattern** (shop menu, then `drawFree` on coloured paper), worn by everyone from the
  finale on. Rejected: a full garment designer like the yukata (too long for one autumn step).
- **Finale in the valley** introduces winter with first snow and "Winter is coming!"; winter itself stays
  "coming soon" in the calendar. Free exploration follows, with residents at valley viewpoints.
- Rejected from the plan: nothing.

## 2026-12-28 — Plan review: Four Seasons winter (mountain, ski resort, snow activities, snow festival, year finale)
User plan, 15 sections. Accepted overall as the last chapter of year one; changes made in review:
- **West district (§1):** the walkable land grows west from x -26 to x -64 (z -30…3) and the winter mountain moves
  from the north-west skyline (x -24, z -52) to stand behind it (x -50, z -50). The mountain is rebuilt from its
  saved drawing, so a legacy mountain simply appears in the new place; nothing else moves. The resort (lodge,
  rental hut, lift base, plaza, sledding hill, snow field) sits on flat land at its foot, reached by a countryside
  path from the houses and by the main road, which already runs that far. The west outer hills flatten there like
  the summer grounds did. Rejected: keeping the mountain north (its foot is beyond the north edge, not west).
- **Skiing and sledding are cutaway runs (§5–6),** not walkable slopes in the town: one self-contained run scene
  (`winter/slope/`) built on entry and disposed on exit, used for the long ski course (chairlift ride first, three
  levels) and the short sled course (race two residents). The town only shows the mountain, the lift with moving
  chairs and residents sledding on the hill. This keeps the town's triangle budget and gives a proper downhill
  camera. The course backdrop is the child's own mountain and its drawn profile sets the steep sections.
- **Resort construction (§4):** one drawing, the lift chair (it becomes every chair on the lift), then a
  construction cinematic raises the lodge, rental hut, lift stations, signs, fences and benches one by one. Rejected:
  a drawing for every building (six drawings in a row is fatigue, not play). Skis and sled are drawn as planned.
- **Snowmen (§7):** rolled in the snow field (the ball grows with the distance rolled and leaves a grass track),
  2 or 3 balls (two is the Japanese yukidaruma), stacked with one button, decorated from a parts picker (eyes,
  nose, mouth, hat, arms, scarf = the autumn scarf or a colour). Up to 6 stay in the save and appear every winter.
  Rejected: drawing every face part (the picker keeps it quick; the drawing budget goes to skis, sled, sculpture).
- **Lodge (§8):** its own small interior scene like Waterfall Valley (built on entry, disposed on exit), open all
  year. Menu: hot chocolate, soup, curry rice, stew, roasted sweet potato (the autumn sweet potato drawing when
  there is one). Foods are modelled, not drawn: the lodge is about ordering and eating, not another drawing.
- **Snow festival (§10):** the child draws one snow sculpture (built as a large snow volume from the drawing),
  makes a snowman for the festival and lights snow lanterns (yukidōrō) along the path by tapping them; residents
  add their own snow rabbits and a kamakura. Evening: candlelit lanterns, glowing sculptures, warm drinks, scarves.
  No fireworks: candlelight and snow keep it apart from the summer matsuri.
- **Year finale (§11):** a memory album of the child's own drawings (river, bridge, house, lake, firework,
  waterfall, scarf, mountain, skis, snowman…) over a camera tour while the town itself blends winter → spring and
  the cherry blossoms return; Cal and everyone thank the child; then every season is open. Rejected: re-building
  each season's scenery for the montage (Waterfall Valley and the night festival are separate heavy scenes).
- **Off-season (§13):** mountain, lodge, lift stations and plaza stay all year; the lift stops; the lodge stays
  open; the sledding hill is grass; skiing, sledding and snowmen wait for winter ("Let's come back in winter!");
  snowmen return each winter.
- **Legacy winter saves:** Kai's old `winter-ski` story (mountain + snow) folds into the new `winter` story: a saved
  mountain is reused without drawing; a finished `winter-ski` skips to the resort.
- Rejected from the plan: nothing else. Four Seasons stays debug-only.

### Winter snow crafts implementation

Snowballs start at 0.22 m radius and grow by 0.05 m per metre walked, up to 0.9 m for the base and 85% of the
previous radius for each upper ball, with a 0.22 m minimum. Stacking takes 0.8 seconds. A 200-segment track
and shared model parts keep rolling and saved snowmen light. The bilingual picker previews the autumn scarf.
The festival carving uses 8% ink tint and a 0.3 m plinth for 2.4 m total height. Lanterns, the kamakura and
resident figures use emissive materials and candle sprites. Rejected individual scene lights and shadows.
### Winter lodge implementation

The 14 × 10 m cutaway room has four tables and 12 chairs. Each chair blocks walking and has a separate
approach point. The child carries the tray to the nearest free chair, takes three bites and says “It's hot!”
once per visit. The five dishes share a steam texture. The hearth uses emissive coals and seven flame sprites.
Full-depth ceiling beams were rejected because they cross the follow camera's view of the counter.
### Winter implementation notes — slope runs (slice A)

The cutaway samples the mountain crest at one-metre intervals for the downhill grade. The 260, 360 and 460 m ski
courses have 6, 9 and 12 gates and speed limits of 9, 12 and 15 m/s. The 120 m sled race takes up to two companions.
Physics runs at 60 Hz, a fall lasts 1.2 s and the lift takes 12 s including dismount. The scene owns a 400-segment
track buffer and 300 snow particles. Rejected a second copy of the town for the lift view. The chair travels over
the first 90 m of the ski course.
### Winter resort scenery implementation
The west district uses eight construction beats, three lift towers, eight chairs on a roughly 60 m loop
and shared chair artwork. The lift runs at 1.6 m/s. The unit budget is 40 draws and 60,000 triangles
with two riders and two sledders. The frozen path bends through the lodge reserve and the sled start
lies inside it. The walls are inset to leave the path clear. Navigation still receives the full
rotated footprint bounds. Moving the anchors was ruled out because the story uses the same positions.

### Codex implementation notes — winter story

Kai's old story keeps its save ID. On the first eligible winter visit, a completed winter-ski record
starts at the resort and a saved mountain starts at snowfall. Later stages keep their own progress.
The winter cast takes over the borrowed residents' house routines and wears the saved autumn scarf.
The finished resort stays available for lodge visits throughout the year.

The first ski and sled runs advance on a finished result, regardless of falls or place. Replays use
the same gear and companions. The snowman activity owns decoration. Only rolling allows walking
through the activity lock. A full field temporarily reserves the oldest slot and commits the change
when the child accepts the new design.

The third bite records the lodge meal. Walking out advances to the festival. Each lantern tap saves
its index, and the evening requires all three preparations and eight distinct lights. A save with all
preparations finished at the festival stage lets Kai start the evening. Dusk uses the town day clock
and the winter lights. The finale restores night on entry and returns to daytime for spring.

Debug slope runs start without changing story progress. Debug lodge entry leaves the counter ready
for a tap. The winter layout and slice interfaces stayed as supplied.

### Integration notes (Claude) — winter district layout
- **Lodge moved** to (-51.5, -5) facing the plaza: the first footprint overlapped the district path and the sled
  start (found by the resort slice). The district path now ends at its door.
- **Chairlift runs west, not north.** Seen from the town's south-facing cameras a line straight up the mountain read
  as a vertical tower with stacked chairs. The line now climbs from the plaza (-37, -26.5) west-north-west to a top
  station at (-55, -37.5), y 6, so it reads as a diagonal across the mountain's foot. The top station stands on a
  modelled **shoulder** (a lathe mound, painted per season because its slopes are too steep for the snow-cover
  shader) so it never floats whatever mountain the child drew. Rejected: raycasting the drawn mountain for the top
  height (every mountain differs; rebuilding the line on each redraw adds risk for little gain).
- **Caption cards never take pointer events.** An invisible (opacity 0) finale caption blocked the "What season do
  you like?" answers; `cine.ts` cards are now `pointer-events: none`.
- The grey vertical wisps in high town views are chimney smoke particles, not an artefact.
- The legacy January skier test in `seasons.spec.ts` now checks only what still applies (a saved mountain is
  permanent, January snow covers town and melts in spring); the skier's flow lives in `winter.spec.ts`.
- **Town View:** the spring/summer/autumn Town View keeps framing the town and farm; the moved mountain is framed by
  the winter Town View (`TOWN_VIEW_WINTER`). Rejected: widening every Town View to x -50 (the town would shrink).
- **Lodge entry:** the whole lodge building is the tap target, and tapping Yuki outside takes the child in (she
  stands by the door, so taps land on her). The lodge's "What do you want?" is a choice ask (any food).
