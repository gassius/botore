# Botore attribute icons (ART-1) — v1.2

Ticket: [ART-1 `1amjtrf0qry`](https://app.clickup.com/t/1amjtrf0qry), part of Improve Attributes and Fights (`1amjtrf0qr6`). Spec: `/workspace/botore-design/attributes-fights-2026-11-28/design.md`.
Status: **v1.2 delivered.** UI/UX and Art Supervisor signed off v1.1; this is a non-blocking follow-up for the 20 pt UX slot. Carlos still approves by eye.

**Current seal:** `Botore-ART1-attr-icons-v1.2.zip`.  
**Superseded:** `Botore-ART1-attr-icons-v1.1.zip` (signed-off art, kept in this folder; do not ship). `Botore-ART1-attr-icons-v1.zip` is the earlier first pass, also superseded.

10 icons in the riveted bolt-head style of the approved coin A (graphite outline, steel rivets with a slot, two-tone cel shading with the shade at lower-right, cream highlight at upper-left). The 2 pt ink outline is locked (it matches the ShapeKit and coin weight). Petrol shade `#296D69` is locked.

## v1.2 changelog

- **`dd` only.** Wider gap between the two ghost copies and the front token, with slightly smaller hexes, so the afterimage reads as three copies at 20 pt and 24 pt, not as one stepped bar. The v1.1 drawing is at `archive/attr-dd-v1.1.svg`. Every other icon is unchanged (byte-identical SVG and 24 / 40 pt PNGs versus v1.1).
- **20 pt exports.** All ten icons now have `attr-<id>-20@{1,2,3}x.png` (20 / 40 / 60 px) for the UX-1 to UX-3 20 pt slot, in addition to 24 pt and 40 pt. The contact sheet and the validator include the 20 pt size.

## v1.1 changelog (superseded)

- Steel family lightened for the dark band: body `#BCB6A5`, shade `#938A7C`, highlight `#E4D8B8`.
- `spd`: two thick streaks detached from the gear.
- `dd`: sidestep bolt-head with ghost copies, no arrow (gap tightened in v1.1, widened in v1.2).
- `str`: 3-bar robot fist kept over the v1 punching arm.

## Icons

| id | Attribute | Family | Accent | Metaphor |
|---|---|---|---|---|
| `str` | Strength | Core | steel #BCB6A5 | Three chunky robot finger bars, a thumb block and a short riveted cuff, tilted into a punch |
| `spd` | Speed | Core | steel #BCB6A5 | Gear on the right with two thick speed streaks clearly detached on the left |
| `agi` | Agility | Core | steel #BCB6A5 | Coil spring between two plates |
| `sta` | Stamina | Core | steel #BCB6A5 | Battery lying on a diagonal, three charge cells |
| `qa` | Quick Attack | Offence | mustard #F4B820 | Lightning bolt strike |
| `ha` | Hard Attack | Offence | mustard #F4B820 | Heavy sledge hammer with bolt-head faces |
| `ap` | Precision | Offence | mustard #F4B820 | Crosshair bolt-target: disc, ring, hex bolt at the centre |
| `bd` | Block | Defence | petrol #27877B | Riveted heater shield with a hex boss |
| `dd` | Dodge | Defence | petrol #27877B | Hex bolt-head token sidestepping, with two lighter-petrol ghost copies behind it (no arrow); gap widened in v1.2 so the afterimage reads at 20 pt |
| `rd` | Reflex | Defence | petrol #27877B | Eye with a hex-bolt pupil and three reaction rays |

Ids are the file keys: `str spd agi sta qa ha ap bd dd rd`. `qa`/`ha`/`ap`/`bd`/`dd`/`rd` are the six secondaries and `str spd agi sta` the four core attributes, as in the spec.

## Families (one accent colour per family)

| Family | Ids | Accent (body) | Shade / light |
|---|---|---|---|
| Core | str spd agi sta | Steel `#BCB6A5` | shade `#938A7C`, highlight `#E4D8B8`, dark metal `#817D70` |
| Offence | qa ha ap | Mustard `#F4B820` | pressed `#D69812`, cream `#F4E4C8` |
| Defence | bd dd rd | Petrol `#27877B` | shade `#296D69` (locked), ghost `#7EC4B8`, cream `#F4E4C8` |

Neutrals shared by every icon: ink `#302D27` (outline, 2 pt, locked), white `#FFF8E8` (highlight strokes), cream `#F4E4C8`, mid-steel `#938A7C` for rivets. Nothing else appears (`palette.json`, checked by the validator). Oxide `#E8771C` is not used.

`petrol_hi` `#7EC4B8` is a Petrol→cream tint, used only for the Dodge afterimage ghosts. `steel_hi` `#E4D8B8` is A6 paint trim, used only as a steel highlight.

## Files

- `svg/attr-<id>.svg`: master. 24 × 24 pt grid (`viewBox="0 0 24 24"`), art inside the 2 pt safe margin (2..22 pt), a 2 pt ink outline, transparent background, no text.
- `png/attr-<id>-<size>@<n>x.png`: `<size>` is `20`, `24` or `40` (pt), `<n>` is 1, 2 or 3. Pixel sizes: 20 / 40 / 60, 24 / 48 / 72 and 40 / 80 / 120. 90 files, RGBA. Use 20 pt in the UX-1 to UX-3 slot, 24 pt in table rows, 40 pt where an icon leads a card.
- `previews/contact-sheet-390x844.png` (and `@3x`): all 10 on the cream card `#F4E4C8` and on the Tale of the Tape band `#3F463C`, with a greyscale row, at 20, 24 and 40 pt real size.
- `previews/silhouettes-390x520@3x.png`: solid-black silhouettes at 80 pt and at real 20 / 24 / 40 pt.
- `previews/hero-96pt.png`: all 10 at 96 pt on both backgrounds.
- `palette.json`, `manifest.json`, `validation/`, `source/`.
- `archive/attr-str-v1.svg`, `archive/attr-dd-v1.1.svg`: superseded drawings kept for comparison.
- `Botore-ART1-attr-icons-v1.1.zip` and `Botore-ART1-attr-icons-v1.zip`: superseded seals, do not ship.

## How to use

- Pick the 20, 24 or 40 pt PNG by the slot, then @1x/@2x/@3x by device pixel ratio. Don't scale PNGs; if you need another size use the SVG.
- Don't recolour. Family colour is part of the art. They are not tintable.
- Always put the attribute name next to the icon or give it an `accessibilityLabel` (for example "Strength"). The icon alone is never the only carrier of meaning.
- On the dark band `#3F463C` the ink outline merges into the background by design (graphite on dark green); the coloured body carries the read. Keep at least 4 pt of free space around the icon.
- Minimum size is 20 pt (UX slot). Below that the rivets and shading turn to noise.

## Validation

`python3 source/validate_icons.py` and `python3 source/validate_icons.py --sealed` (adds the SHA256SUMS and zip check). Results are in `validation/validate-output.txt` and `validation/validate-output-sealed.txt`. Rebuild with `python3 source/build_icons.py && python3 source/make_sheets.py` (needs `cairosvg`, `Pillow`, `numpy`).

The dark-band pop check reports each icon's body mean ΔE against (weakest mustard ΔE − 3). That ΔE floor is unreachable for a steel that still passes on cream, because mustard's ΔE is chroma (b* ≈ 76). Core icons are required to meet (weakest mustard body mean ΔL* − 3). The ΔE shortfall is recorded in the report.

Verify the pack: `sha256sum -c SHA256SUMS` from this folder.
