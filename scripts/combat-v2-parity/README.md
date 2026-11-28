# combat-v2 parity harness

Generator-only scripts (not product code). They produce the checked-in fixtures
under `packages/combat-engine/test/fixtures/`.

## Files

| File              | Role                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------- |
| `sim.py`          | Reference combat-v2 rules + `sha256-counter-v1` port + `random.Random` matrix adapter |
| `gen_fixtures.py` | Writes / checks `parity-v2.json` and `matrix-v2.json`                                 |

## Exact seed parity (`parity-v2.json`)

The Python sim always draws the attack roll before the energy gate (same as TS)
and uses a hashlib port of `sha256-counter-v1`:

- key = `sha256(bytes.fromhex(seed))` (32 bytes)
- each draw hashes `key || be64(counter)` and takes the first 4 bytes as a
  big-endian uint32, with rejection sampling `limit = 2^32 - 2^32 % n`

Verify the port first (`python3 sim.py` → golden `[2,5,4,1]`).

```bash
python3 scripts/combat-v2-parity/gen_fixtures.py          # regenerate parity-v2.json
python3 scripts/combat-v2-parity/gen_fixtures.py --check  # CI-friendly re-verify
```

`packages/combat-engine/test/parity.test.ts` loads the fixture and requires an
exact match on winner, actions, final HP/energy, reason, and draw count
(tolerance = 0). Regenerating the fixture is a deliberate, reviewed change.

## Statistical matrix (`matrix-v2.json`)

AC6 uses a `random.Random` reference at **20 000 fights/cell** (the design
pack's `out_matrix.txt` was n=3000 and is not valid for ±1.5 pp).

```bash
python3 scripts/combat-v2-parity/gen_fixtures.py --matrix          # n=20000
python3 scripts/combat-v2-parity/gen_fixtures.py --matrix --n 2000 # reduced
pnpm --filter @botore/combat-engine run parity:matrix              # TS full run
```

CI default uses a reduced TS matrix (n=2000/cell, ±4 pp) unless the full run
is opted into via the `matrix full` test name.
