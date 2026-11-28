# Combat v2 — deterministic rules

Rules version: `combat-v2`. Spec source:
[Game design: Attributes & Fights](https://app.clickup.com/90122060531/docs/2kxv30qk-1092/2kxv30qk-2112)
(§8). Implementation: `packages/combat-engine/src/v2.ts` (import
`@botore/combat-engine/v2`). v1 stays frozen in `src/index.ts`.

All arithmetic is integer-only; all randomness flows through the injected
`Rng` (`sha256-counter-v1`). Python floor division (`//`) is required on
negatives — use `floorDiv`, never `Math.trunc`.

## Constants (`COMBAT_V2`)

| Knob           |                                    Value |
| -------------- | ---------------------------------------: |
| HP_BASE        |                                       40 |
| Energy         |                               32 + 8·STA |
| Tempo          | 100 + 3·SPD + 2·STA; ×75/100 while Tired |
| Tired          |                energy·100 < 30·maxEnergy |
| Opening jitter |                   `nextInt(30)` A then B |
| Delays         |                      Quick 90 / Hard 170 |
| Costs          |               Hard 8 / Quick 1 / Block 2 |
| Hit base       |                         72 (clamp 10–95) |
| Damage roll    |                                   85–100 |
| Crit           |                4 + AP_eff/10 %, ×150/100 |
| Block          |         BD/2 % (max 50) → ×40/100 damage |
| Shaken cap     |                                       24 |
| Action cap     |                                       60 |

## One action (draw order is part of the rules)

1. **Recover** — `energy = min(max, energy + 2 + STA//4)`; `shaken = max(0, shaken − 1)`.
2. **Attack choice** — always `nextInt(100)`; Hard iff `energy ≥ 8` and roll <
   `clamp(15, 80, 30 + (HA−QA)//2)`, else Quick. Pay 8 / 1.
3. **Hit** — `AP_eff = AP − shaken − (10 if Tired)`; avoid = DD (Hard) / RD
   (Quick); `hit% = clamp(10, 95, 72 + (AP_eff−avoid)//3 + (−8 Hard | +4 Quick))`.
   Miss → `avoided{by: dodge|reflex}`.
4. **Damage** (on hit) — base `3 + HA//5` (Hard) or `3 + QA//14` (Quick);
   `dmg = base * (85+nextInt(16)) // 100`; crit → `×150//100`; block →
   `×40//100` and defender energy −2; `dmg = max(1, dmg)`; unblocked hit →
   `shaken = min(24, shaken + dmg//3)`.
5. **Time** — `next += delay * 100 // max(1, tempo)` with tempo after Pay.
6. Cap 60 actions → higher `hp*100//maxHP` wins; equal → draw
   (`action_limit_tiebreak`).

Tired for the hit roll is evaluated after Recover and before Pay.

## Snapshot

`FighterSnapshotV2` carries final `core` / `sec` / derived `hp` / `energy` /
`tempo` / `weaponKind`. The engine recomputes derived values from `core` and
throws `snapshot_inconsistent` on disagreement. It never reads the catalogue.

## Events (§8.5 + UX-4 HUD after-fields)

`battle_started{rulesVersion,attackerMaxEnergy,defenderMaxEnergy}` →
`turn_started{actor,time}` →
`attack_selected{attack,energyAfter,shakenAfter}` →
`avoided` | `damage_applied{crit,blocked,energyAfter,shakenAfter}` →
optional `status_changed{tired|shaken,on}` → `character_defeated?` →
`battle_ended`.

`energyAfter` / `shakenAfter` are the numeric meters after that step (HUD fill
and `SHAKEN −n`); `status_changed` remains a boolean on/off edge only.
`maxEnergy` on `battle_started` is per fighter for the energy-bar denominator.

## Parity

Exact seed parity against `scripts/combat-v2-parity/` (checked-in
`parity-v2.json`). Statistical matrix reference: `matrix-v2.json` at 20 000
fights/cell (±1.5 pp).
