# combat-v2 parity harness

Generator-only scripts (not product code). They produce the checked-in fixtures
under `packages/combat-engine/test/fixtures/`.

## Files

| File              | Role                                                                           |
| ----------------- | ------------------------------------------------------------------------------ |
| `sim.py`          | Reference combat-v2 rules + `sha256-counter-v1` + full event stream + checksum |
| `gen_fixtures.py` | Writes / checks `parity-v2.json` and `matrix-v2.json`                          |

## Exact seed parity (`parity-v2.json`)

The Python sim always draws the attack roll before the energy gate (same as TS),
emits the full v2 event stream (including UX-4 `energyAfter` / `shakenAfter` /
computed `maxEnergy`), and seals the envelope with a port of `canonicalJson` +
`computeChecksumV2`.

```bash
python3 scripts/combat-v2-parity/sim.py                   # RNG + checksum self-check
python3 scripts/combat-v2-parity/gen_fixtures.py          # regenerate parity-v2.json
python3 scripts/combat-v2-parity/gen_fixtures.py --check  # re-verify
```

`packages/combat-engine/test/parity.test.ts` requires an exact match on
**events**, **checksum**, outcome, finals, and draw count (tolerance = 0).

## Statistical matrix (`matrix-v2.json`)

Uses `sha256-counter-v1` with deterministic per-fight seeds:

`sha256("botore/matrix/v2/{key}/{i}").hexdigest()`

```bash
python3 scripts/combat-v2-parity/gen_fixtures.py --matrix          # n=20000
python3 scripts/combat-v2-parity/gen_fixtures.py --matrix --n 2000
```

The Vitest suite runs the **TypeScript engine** against the same seeds
(reduced n=2000 ±4 pp in CI; `FULL_MATRIX=1` for full ±1.5 pp).
