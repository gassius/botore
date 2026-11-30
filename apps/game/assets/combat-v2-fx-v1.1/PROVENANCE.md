# Provenance · ART-2 combat-v2-fx-v1.1

- **Built:** 2026-11-28 (Europe/Madrid) by the Game Art Director bot on the shared box.
- **v1.1:** same day, a tuning pass after UI/UX signed off v1 (ticket comment, read-only). Same inputs, same tools, same clip names and frame counts. v1 is superseded and kept as `Botore-ART2-combat-v2-fx-v1.zip`. It's procedural: every pixel and every pose comes from the scripts in `source/` run over the packs listed below. No generative-image models and no third-party art were used.
- **Inputs (read-only, none of them modified):**
  - `botore-art/2026-11-17-kit-v003/v003.3/kit-v003.3` (rig, parts, base clips, `mfasm.py`/`rig.py`)
  - `botore-art/2026-11-18-a4-weapons` (WeaponKit, IK, weapon clips)
  - `botore-art/2026-11-18-a4-shapes` (ShapeKit, eye-visibility check)
  - `botore-art/2026-11-18-a4-paints` (paint schemes)
  - `botore-art/2026-11-09-first-kit/environment-v001` (Repair Yard wall, floor and markings, plus hit-spark and dodge-dust, used for the previews only)
  - `botore-art/2026-11-28-attr-icons` `palette.json` (ART-1 v1.1/v1.2 palette, petrol #296D69 locked)
- **Repo reference:** Botore repo `5ff8ed5` (2026-11-28 20:18 Europe/Madrid), read-only: `workshopFrameClips.ts`, `EventFxLayer.tsx`, and `clips.json` (which is kit + A4 weapons merged). Nothing was pushed.
- **Tools:** Python 3.13.5, Pillow 12.3.0, NumPy 2.5.5, SciPy 1.18.1 (least-squares IK, EDT outlines).
- **Spec:** `botore-design/attributes-fights-2026-11-28/design.md`, Art direction v0.3, the ART-2 ticket `1amjtrf0qt3`, and the UI/UX sign-off comment that confirmed the timings against UX-4 (`botore-design-critiques/attributes-fights-2026-11-28/ux-4/spec.md`).
- **Licence:** same as the rest of the Botore art packs (project-internal, owned by Carlos González Rico).
