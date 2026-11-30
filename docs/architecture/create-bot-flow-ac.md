# Create Bot flow — measurable acceptance criteria

Engineering gate for the signed-off Create Bot UX
([1amjtrf0x3k](https://app.clickup.com/t/1amjtrf0x3k) comment `1500380000187530`).
UI implementation lives in [1amjtrf0x3m](https://app.clickup.com/t/1amjtrf0x3m) /
open stack Customise readability → Create Bot (#121 → #122). **Do not duplicate
that UI in this ticket’s PR**; keep floors here as the contract those PRs must
meet.

Reference frame: **390×844** (one phone). Sign-off extract:
`inbox/create-bot-2026-11-30/spec-from-signoff.md` (Project store).

Constants under test:
`apps/game/src/garage/create-bot/createBotAcceptance.ts`
(`apps/game/test/create-bot-flow-ac.test.ts`).

## Ownership split

| Concern                                                                      | Owner                                                 |
| ---------------------------------------------------------------------------- | ----------------------------------------------------- |
| Measurable floors, contrast token, checklist (this doc + tests)              | 1amjtrf0x3k                                           |
| Step 1/2 screen assembly, `CustomiseScreen mode="create"`, progress chrome   | 1amjtrf0x3m (#122)                                    |
| Shared Customise type scale / sprite size (`CUSTOMISE_BOT_SIZE`, `labelInk`) | 1amjtrf0x3f (#121) — wins on every shared Step 2 size |

## Flow (2 steps)

### AC-F1 — NAME & BUILD (Step 1)

- [ ] Sprite preview + name field + **New name** reroll.
- [ ] Presets exactly: Balanced `2/1/1/2`, Brute `6/0/0/0`, Striker `1/5/0/0`,
      Evader `0/1/5/0`, Tank `2/0/0/4` (free points; sum 6).
- [ ] Four core steppers + live secondaries.
- [ ] **No** paint, weapon, or frame controls on Step 1.
- [ ] Primary CTA when valid: `NEXT: LOOK →`.

### AC-F2 — LOOK (Step 2)

- [ ] Reuses **`CustomiseScreen` with `mode="create"`** on a draft (same
      component, not a fork).
- [ ] Header remains **CREATE BOT**.
- [ ] Only **PAINT** and **WEAPON** tabs; no prices, locks, or EQUIP/DISCARD;
      picks apply instantly.
- [ ] Frame tabs hidden (Step 1 cores stay true); frame swaps remain in
      post-create Customise.
- [ ] Footer: **BACK** + **CREATE BOT**.

### AC-F3 — Progress

- [ ] Two segments **163×24** (gap 8) at design y ≈ 110.
- [ ] Current = mustard; done = white with ✓ (tappable → prior step); upcoming =
      paper.

### AC-F4 — Back / validation

- [ ] Step 2 back (header, Android back, footer BACK) → Step 1 keeping name,
      points, paint, and weapon.
- [ ] Step 1 back → Ludus with **nothing created**.
- [ ] Name **1–12** chars after trim; `{n}/12` counter.
- [ ] Empty name: red border, helper **Name your bot**, primary **NAME YOUR BOT**.
- [ ] Server-rejected name: **Pick another name** on Step 1.
- [ ] All **6** free points spent; while points remain, primary
      **SPEND ALL 6 POINTS** and disabled.

## Layout floors (Step 1, pt @ 390×844)

### AC-L1

| Region         | Measure                                                                                                    |
| -------------- | ---------------------------------------------------------------------------------------------------------- |
| Hero panel     | 28,142 · **334×168** (implementation may shorten height slightly if CTA clears; see layout tokens in #122) |
| Sprite visible | **≥ max(140, 0.28×390) = 140** dp fully visible; sign-off target **148** (box ≈ 218 with current atlas)    |
| Name column    | x 196; input **152×48**                                                                                    |
| Build row      | y ≈ 318                                                                                                    |
| Presets        | 5 × **62×36** at y ≈ 354                                                                                   |
| Steppers       | **50** pitch from y ≈ 398; −/+ **44×44**                                                                   |
| Secondaries    | 3×2 of **107×44** at y ≈ 624                                                                               |
| Primary        | **334×52** at y ≈ 752                                                                                      |
| Scroll         | Fits **without scrolling** at 390×844                                                                      |

## Type / contrast

### AC-T1

- [ ] No player-facing text below **12 sp**.
- [ ] Secondaries: labels **12/800**, values **16/800**.
- [ ] Readable secondary ink token **`#5E574C`** (`labelInk`); do **not** use
      steel `#938A7C` for readable text on cream/paper (fails AA).
- [ ] Lowest text contrast pair **≥ 4.5:1** (WCAG 2.2 AA normal text); sign-off
      reports **4.68:1**.
- [ ] Gain green is never placed on paper fills.

## Step 2 size floors (until 3f overrides)

### AC-S2

- [ ] Sprite visible **≥ 160** dp (or `#121` `CUSTOMISE_BOT_SIZE` when landed).
- [ ] Stats labels **≥ 12** sp; values **≥ 16** sp.
- [ ] When Customise readability ([1amjtrf0x3f](https://app.clickup.com/t/1amjtrf0x3f))
      merges, **3f tokens win** on every shared size — keep Step 1 tokens
      isolated.

## Player-facing copy hygiene

### AC-H1

- [ ] No ID, debug, or `MOCK` text on player-facing Create Bot screens.
- [ ] No **Tale of the Tape** copy on Create Bot.

## Verification

```bash
pnpm --filter @botore/game exec vitest run test/create-bot-flow-ac.test.ts
pnpm verify
```

UI/behaviour AC-F\* / AC-L1 assembly is proven by #122 tests + native 390×844
captures once that stack lands. This ticket’s unit file gates the **numeric
floors and token contract** immediately on `main`.
