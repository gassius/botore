# Provenance: ART-1 attribute icons v1.2

- Every image is procedural: Python generates the SVG masters from hand-written path geometry (`source/build_icons.py`), `cairosvg` rasterises the PNGs, and Pillow composes the sheets (`source/make_sheets.py`). No generative image model, no third-party art, no stock icons, no traced references.
- This is v1.2 (28 November 2026, Europe/Madrid). It supersedes v1.1, which UI/UX and Art Supervisor signed off and which remains in `Botore-ART1-attr-icons-v1.1.zip`. v1 remains in `Botore-ART1-attr-icons-v1.zip`. The v1.1 Dodge SVG is at `archive/attr-dd-v1.1.svg`. The v1 Strength SVG is at `archive/attr-str-v1.svg`.
- v1.2 changes: Dodge only (wider gap between ghost copies so the afterimage reads at 20 pt and 24 pt) plus 20 pt PNG exports for all ten icons and a 20 pt row on the contact sheet and in the validator. The other nine SVG masters and their 24 / 40 pt PNGs are byte-identical to v1.1.
- Style reference (read only, not modified): the approved coin A riveted bolt-head, `/workspace/botore-design-critiques/coins-2026-11-28/`. Copied from it: graphite outline `#302D27`, slotted steel rivet, pressed-shade cel crescent at lower-right, cream/light highlight, hex bolt head.
- Palette sources (read only): Art Direction v0.3 working doc `/workspace/botore-art-production-guide/2kxv30qk-332-verified.md`; A6 `paints.json` v4; the coin spec palette; UI kit tokens. Dark band `#3F463C` is from the A6 SCREENS-SPEC.
- Locked after the v1.1 sign-off: petrol shade `#296D69`; 2 pt ink outline (matches the ShapeKit and coin weight).
- Palette body values are unchanged from v1.1: core body `#BCB6A5`, shade `#938A7C`, highlight `#E4D8B8`, dark metal `#817D70`; mustard `#F4B820` / pressed `#D69812`; petrol `#27877B` / shade `#296D69` / ghost `#7EC4B8`.
- Caveat: no single file named "Art Direction v0.3 palette" exists. The palette in `palette.json` is assembled from the sources above.
- Spec read: `/workspace/botore-design/attributes-fights-2026-11-28/design.md` and `tickets/ART-1.md`. v1.2 follows the UI/UX sign-off note that UX-1 to UX-3 use a 20 pt slot.
- Fonts: DejaVu Sans, only for the labels on the preview sheets. Nothing is embedded in the icons.
- Nothing outside this folder was written. No ClickUp, no repo, no messages.
- Author: Game Art Director's production hand (Grok Bot) for Carlos González Rico, 2026-11-28 (Europe/Madrid).
- Seal: `SHA256SUMS` covers every file in the folder except itself and the two post-seal outputs `validation/report-sealed.json` and `validation/validate-output-sealed.txt`. Current zip: `Botore-ART1-attr-icons-v1.2.zip`. The v1 and v1.1 zips are kept beside it and are also listed in `SHA256SUMS`.
