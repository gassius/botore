# Botore · ART-2 · Combat v2 animation set (`combat-v2-fx-v1.1`)

ClickUp ticket `1amjtrf0qt3`. This pack is built on kit **v003.3**, with the A4 weapons, shapes and paints, and plays at **30 fps**. It uses the same rig, the same pose format and the same clip schema as `apps/game/assets/workshop-frame-kit-v003/animation/clips.json`, the file the repo reads through `workshopFrameClips.ts` (checked against repo `5ff8ed5`). The style anchor is ART-1 icons v1.1/v1.2: steel and mustard, with petrol `#296D69` locked, and a 2 pt ink outline on the FX.

**v1.1 is the current pack.** v1 (`Botore-ART2-combat-v2-fx-v1.zip`, sha256 `527cc352d40860755f0af5c4a3c956b24b741ad871dd6c30a2d7c7c424548d9f`) is signed off and kept in this folder, but it is **superseded**. ENG-5 can still wire v1; v1.1 is a drop-in with the same clip names and frame counts, tuned after UI/UX review.

UI/UX confirmed the timings against UX-4 (callout pop 120 / hold 480 / fade 200 ms). The crit flash, 4×30 ms, is a single pulse, so it doesn't strobe. If a duration ever changes, re-run `source/author.py` with new key frames and then the validator.

## v1.1 tuning (same names, same frame counts)

Changes vs v1, from the UI/UX sign-off comment:

1. **Block — bigger guard**, so the reduced-motion still reads without a freeze or a flash. On f2–f7 the weapon or forearm is raised about 6 pt (15 rig px at the fight scale, the same scale as the 2 pt outline = 5 rig px). The torso leans back another 2.5°. Two-handed weapons also sit more upright (axe/hammer 62°→54°, spear 64°→56°) so the weapon head actually rises; in v1 the 62° angle cancelled most of the grip raise and the hammer and spear still read close to idle. The 2H main grip only moves 4 px, but the axe/hammer head rises 30 px and the spear head 41 px, which puts both hands at chest height.
2. **Shaken — roughly double the wobble** (peak root x 5.36→10.71 px, torso 7.28→14.55°, head 12.46→24.92°; dagger head 9.14→18.28°). Still 400 ms, still no flash. The dagger keeps a short IK hold (12, 16) px forward and down so the doubled wobble cannot swing the blade through the face; the other six weapons still use FK arms.
3. **Reflex — a moderate bump only** (~25%: root x −18→−23, torso −14→−18°, head −22→−27°), because the UX-4 REFLEX! callout already carries it.
4. **Shield arm overlap** is unchanged; ENG-5 fixes it with a layer-order change.

## What's in the pack

| path | what |
|---|---|
| `animation/clips-combat-v2.json` | 7 new clips for each of the 7 weapons (`clips[weapon][clip]`), in the kit schema (`frames`, `meta`, `keys`, `events`, `loop`, `fx`) |
| `fx/crit/crit-00..03.png` | Crit flash, 4 frames × 30 ms = **120 ms**. Each frame is a 256² transparent PNG with the 2 sparks composited in, pivot at the centre (the contact point) |
| `fx@2x/crit/` | The same art at 512² |
| `fx/crit/layers/` | The flash on its own (`crit-flash-0N.png`) plus the **2 spark sprites** (`crit-spark-a.png`, a mustard shard; `crit-spark-b.png`, a steel hex nut), so the engine can animate them itself |
| `fx/crit/crit.json` | Frame timing, pivot, z, mirroring, the peak and reduced-motion frame, and the spark tracks |
| `reduced-motion/stills{,@2x}/rm-<clip>-<weapon>.png` | One still per state per weapon, plus `rm-crit_flash.png`. See `reduced-motion.json` for which frame each still is and the hold rule |
| `previews/fight/eng5-replay-v2-18action-390x844.webm` | ENG-5 AC6 — full parity case 0 replay (18 actions) on Expo web preview 390×844 (**not** native acceptance) |
| `previews/fight/eng5-replay-v2-shield-block-390x844.png` | ART D2 — first block frame, defender `weapon_shield`, near arm behind shield (web preview 390×844, **not** native acceptance) |
| `previews/gif/<clip>-phone-390x844.gif` | Each clip in context on the Repair Yard at phone size, against a real opponent (block, avoid_dodge, avoid_reflex, tired_idle, shaken, crit_flash) |
| `previews/gif/<clip>-all-weapons.gif` | All 7 weapons side by side |
| `previews/contact-sheet-<clip>.png`, `contact-sheet-all-builds.png` | Key-frame sheets for 5 builds: stock sword; heaviest build with hammer; can+slab+heavy arms with spear (long weapon); shield; dagger with heavy arms |
| `previews/reduced-motion-stills-sheet.png` | All the stills on one sheet |
| `validation/frame-table.{md,csv}` | The frame table |
| `validation/qa-report.json` | Raster QA over all **252 builds** (7 weapons × 36 shape combos) |
| `source/` | The scripts that build everything (see Rebuild below) |

## Frame table (30 fps, the same for every weapon)

| clip | frames | ms | ticket | loop | keys | contact | reduced-motion frame |
|---|---|---|---|---|---|---|---|
| block | 11 | 366.7 | 300–400 | no | f0 idle · f2 guard · f3 impact · f5 absorb · f7 guard_hold · f10 idle | 3 | 3 (impact) |
| avoid_dodge (sidestep) | 12 | 400.0 | 350–450 | no | f0 idle · f2 load · f5 sidestep · f7 clear · f11 idle | – | 5 (sidestep) |
| avoid_reflex (head/torso snap) | 7 | 233.3 | 200–260 | no | f0 idle · f2 snap · f3 snap_hold · f6 idle | – | 2 (snap) |
| tired_idle | 36 | 1200.0 | 1200 | yes | f0 tired · f9 exhale · f18 low · f27 inhale | – | 0 |
| shaken | 12 | 400.0 | 400 | no | f0 idle · f3 wobble_a · f6 wobble_b · f8 wobble_c · f11 idle | – | 3 (wobble_a) |
| tired_in (extra) | 7 | 233.3 | 150–300 | no | f0 idle · f6 tired | – | – |
| tired_out (extra) | 7 | 233.3 | 150–300 | no | f0 tired · f6 idle | – | – |
| crit_flash (FX) | 4 | 120 | 120 | no | pop · peak · ring+shards · fade | – | 1 (peak) |

## How the engine uses it

- **Loading:** load `clips-combat-v2.json` next to the kit clips and merge them per weapon. Everything else plays exactly like the existing clips: one frame per tick, no tween, and the shapes are swapped through the normal ShapeKit attachments. The clips are per weapon only, because shapes keep their world attachment points.
- **Suggested TS change:** extend `WorkshopFrameClipName` with `'block' | 'avoid_dodge' | 'avoid_reflex' | 'tired_idle' | 'tired_in' | 'tired_out' | 'shaken'`, and point `workshopFrameClip()` at the merged root. The existing `dodge` clip is untouched.
- **Block:** start the block so that its `events.contact_frame` (f3) lands on the attacker's `contact_frame`. Then freeze **both** bots for the attacker's `hit_stop_frames`. The block has no hit-stop baked in, by the same rule as `hit_react`.
- **Dodge:** fire the existing `fx/dodge-dust-*` at f2 (the push-off). On a miss, skip the attacker's hit-stop frames.
- **Tired:** play `tired_in` once, then loop `tired_idle` while Tired is on, then play `tired_out` once. The joins are pop-free (validator-checked).
- **Shaken:** play once after a hit lands and return to idle. The arms stay FK on every weapon except the dagger, so the weapon swings with the body. The dagger holds its blade a little forward and down so it cannot pass through the face.
- **Crit:** play the 4 frames at 30 ms each, centred on the contact point (the attacker's weapon head), at z above `hitFx` (80), mirrored with the attacker's facing. The playback is driven by milliseconds, the same way as `EventFxLayer`'s `frameMs`, so it doesn't depend on the 30 fps tick. You can either draw the composited frames, or draw `layers/crit-flash-0N` and move the 2 sparks along `crit.json` `spark_a/b.track`.
- **Reduced motion:** don't play the clip. Show its still for the length of the clip (or the UX-4 static callout time), then go back to idle. Hold the tired still for as long as Tired is on. For a crit, show the peak frame once. The stills are rendered with stock shapes in oxide. In the engine, prefer rendering `frames[reduced_motion_frame]` with the player's real build, and use the PNGs as a fallback.

## Decisions I made (the ticket left these open)

1. **"10 shape combos"** is read as the 10 shape parts (3 heads, 3 chests, 2 arms, 2 legs). QA covers all **36** combinations of them with each of the 7 weapons, which is 252 builds.
2. **Clip names:** I added `block`, `avoid_dodge`, `avoid_reflex`, `tired_idle` and `shaken`, plus `tired_in` and `tired_out` so entering and leaving the tired state doesn't pop. They live in a separate file with the same schema, so nothing already wired changes.
3. **Block hit-stop** comes from the engine (see above), not from frames baked into the clip.
4. **Crit timing** is 4 × 30 ms and driven by milliseconds, not by the 30 fps clip tick, because 120 ms isn't a whole number of 33 ms ticks. In the 30 fps preview GIF it shows as 4 ticks.
5. **Two-handed guard (axe, hammer, spear):** a raised, angled haft (~62°) instead of an upright bar. The rig's arm reach (~163 px) can't hold the haft upright with both hands on it, and a horizontal bar puts the axe blade across the face. The off-hand stays on `grip_off` on every frame (0.02 px error).
6. **Shield block:** the shield comes forward and the near fist braces on its rim. The near arm draws over part of the shield, which is the rig's z-order, so that's accepted as a QA exception (see weak spots).
7. **Shaken** keeps the arms FK on six of the seven weapons, so the weapon swings with the body. The dagger is the exception: a short IK hold keeps the blade off the face at the doubled amplitude.
8. **Motion limit:** no part turns more than 120°/frame. The guard raise is a deliberate 2-frame snap (up to 113°/frame on the arm), and the kit's own axe attack reaches 177°/frame. No IK basin flips are left: every key is solved with continuity from the previous one, and the frames between keys are blended in joint space.
9. **Elbow-drop rule** applies only to the near arm, which draws over the head, so forearms stay off the visor.
10. **Dodge amplitude:** the root moves 66 px. Anything smaller didn't read at phone size. Peak speed is 39 px/frame, against 43.6 for the kit dodge.

## Weak spots (worst first)

1. **Shield block, near arm over the shield:** unchanged from v1, and accepted by UI/UX. The near (right) arm still crosses the shield face on the guard and impact frames because of the kit's z-order. ENG-5 will fix this with a layer-order change. QA still allows a 3,500 px² exception.
2. **Two-handed tired_idle on a visor head with heavy arms:** the heavy pauldron sits close to the visor. Eye visibility bottoms out at 0.81 against a 0.80 limit. It passes, but only just. Unchanged in v1.1.
3. **The spear's raised guard is the highest of the two-handers.** The more vertical angle lifts the spear head 41 px, vs 30 px for the axe and hammer. It reads clearly against idle, which is what we wanted, but it's a slightly bigger pose change than the 6 pt request on its own.
4. **The guard snap is still the fastest arm motion in the set** (94–109°/frame in v1.1, down from 85–113° in v1). It stays inside the 120°/frame limit.
5. **Reflex is still a small move**, by request: the REFLEX! callout carries it. The bump is about 25% over v1.

## Validation

Run `python3 source/validate.py` (exit code 0 means it passed). It checks:
- the schema and fps, and that each duration is in the ticket's range;
- that every weapon has the same frame count;
- that clips start and end at idle, and that the tired chain joins cleanly;
- the motion limits and the 2H off-hand lock;
- that the QA report covers all 252 builds and is bound to the clips' sha256, with 0 failures;
- the crit's 120 ms and its 2 sparks;
- transparency (RGBA, transparent corner, visible art) on every FX and still PNG;
- that every still and preview is present and the phone GIF size is right;
- lowercase file names, and SHA256SUMS.

## Rebuild

From `source/`, run in this order:
1. `python3 author.py all` writes the clips.
2. `python3 fx_crit.py` makes the crit FX.
3. `python3 qsum.py all full` runs raster QA (about 5 min on 8 cores).
4. `python3 previews.py all` makes the sheets, GIFs and stills.
5. `python3 frame_table.py` writes the frame table.
6. `python3 validate.py` runs the checks.

`search2h.py` is the probe I used to find reachable two-handed guard targets.
