#!/usr/bin/env python3
"""
Generate / check combat-v2 parity fixtures and the statistical matrix reference.

Usage:
  python3 scripts/combat-v2-parity/gen_fixtures.py            # write parity-v2.json
  python3 scripts/combat-v2-parity/gen_fixtures.py --check    # verify committed fixtures
  python3 scripts/combat-v2-parity/gen_fixtures.py --matrix   # write matrix-v2.json (20k/cell)
  python3 scripts/combat-v2-parity/gen_fixtures.py --matrix --n 2000

Regenerating fixtures is a deliberate, reviewed change.
"""
from __future__ import annotations

import argparse
import json
import sys
from hashlib import sha256
from pathlib import Path

from sim import ARCH, EQUIP, make_archetype, matrix_cell, simulate_sha256

ROOT = Path(__file__).resolve().parents[2]
FIXTURES = ROOT / "packages/combat-engine/test/fixtures"
PARITY_PATH = FIXTURES / "parity-v2.json"
MATRIX_PATH = FIXTURES / "matrix-v2.json"


def derive_seed(context: str) -> str:
    """Match @botore/rng deriveSeed."""
    return sha256(context.encode("utf-8")).hexdigest()


def expected_from_res(res: dict, att: dict, dfn: dict) -> dict:
    return {
        "winner": res["winner"],
        "winnerByTiebreak": res["winnerByTiebreak"],
        "actions": res["actions"],
        "hpA": res["hpA"],
        "hpB": res["hpB"],
        "enA": res["enA"],
        "enB": res["enB"],
        "reason": res["reason"],
        "drawCount": res["drawCount"],
        "attackerMaxEnergy": res["attackerMaxEnergy"],
        "defenderMaxEnergy": res["defenderMaxEnergy"],
        "events": res["events"],
        "checksum": res["checksum"],
        "outcome": res["outcome"],
    }


def build_parity_cases() -> list:
    cases = []
    idx = 0

    def add(label: str, att, dfn, seed_ctx: str):
        nonlocal idx
        seed = derive_seed(seed_ctx)
        battle_id = f"parity-{idx:04d}"
        res = simulate_sha256(att, dfn, seed, battle_id=battle_id, emit_events=True)
        cases.append(
            {
                "id": battle_id,
                "label": label,
                "seed": seed,
                "attacker": att,
                "defender": dfn,
                "expected": expected_from_res(res, att, dfn),
            }
        )
        idx += 1

    names = list(ARCH.keys())
    for name in names:
        for s in range(4):
            att = make_archetype(name, "none", character_id=f"{name}-a")
            opp = "Brute" if name == "Balanced" else "Balanced"
            dfn = make_archetype(opp, "none", character_id=f"{opp}-b")
            add(f"arch:{name}:s{s}", att, dfn, f"botore/parity/v2/{idx}")

    for eq in EQUIP:
        att = make_archetype("Balanced", eq, character_id="bal-eq")
        dfn = make_archetype("Brute", "none", character_id="brute-eq")
        add(f"equip:{eq}", att, dfn, f"botore/parity/v2/{idx}")

    quirk = {"qa": 3, "ha": -2, "ap": 1, "bd": -3, "dd": 2, "rd": -1}
    att = make_archetype("Balanced", "sword", quirk=quirk, character_id="quirk-a")
    dfn = make_archetype("Evader", "dagger", character_id="quirk-b")
    add("quirk:nonzero", att, dfn, f"botore/parity/v2/{idx}")

    for s in range(8):
        att = make_archetype("Glass-STR", "hammer", character_id="gstr")
        dfn = make_archetype("Glass-STA", "shield", character_id="gsta")
        add(f"tired-shaken:{s}", att, dfn, f"botore/parity/v2/{idx}")

    pairs = [
        ("Striker", "Tank"),
        ("Evader", "Brute"),
        ("Bruiser", "Glass-AGI"),
        ("Glass-SPD", "Tank"),
        ("Glass-AGI", "Glass-STR"),
        ("Bruiser", "Striker"),
        ("Tank", "Evader"),
        ("Glass-STA", "Brute"),
    ]
    for a_name, b_name in pairs:
        for s in range(6):
            att = make_archetype(a_name, "none", character_id="pa")
            dfn = make_archetype(b_name, "none", character_id="pb")
            add(f"pair:{a_name}-vs-{b_name}:{s}", att, dfn, f"botore/parity/v2/{idx}")

    while len(cases) < 220:
        name = names[len(cases) % len(names)]
        opp = names[(len(cases) + 3) % len(names)]
        eq = list(EQUIP.keys())[len(cases) % len(EQUIP)]
        att = make_archetype(name, eq, character_id="x")
        dfn = make_archetype(opp, "none", character_id="y")
        add(f"fill:{len(cases)}", att, dfn, f"botore/parity/v2/{idx}")

    cap_found = None
    for s in range(500):
        att = make_archetype("Glass-STA", "shield", character_id="cap-a")
        dfn = make_archetype("Glass-STA", "shield", character_id="cap-b")
        seed = derive_seed(f"botore/parity/v2/cap-search/{s}")
        battle_id = f"parity-{idx:04d}"
        res = simulate_sha256(att, dfn, seed, battle_id=battle_id, emit_events=True)
        if res["reason"] == "action_limit_tiebreak":
            cap_found = (att, dfn, seed, res, s, battle_id)
            break
    if cap_found:
        att, dfn, seed, res, s, battle_id = cap_found
        cases.append(
            {
                "id": battle_id,
                "label": f"action-cap:natural:{s}",
                "seed": seed,
                "attacker": att,
                "defender": dfn,
                "expected": expected_from_res(res, att, dfn),
            }
        )
        idx += 1
    else:
        att = make_archetype("Glass-STA", "none", character_id="cap-syn-a")
        dfn = make_archetype("Glass-STA", "none", character_id="cap-syn-b")
        for snap in (att, dfn):
            snap["sec"]["qa"] = 0
            snap["sec"]["ha"] = 0
            snap["sec"]["ap"] = 0
        seed = derive_seed("botore/parity/v2/cap-synthetic")
        battle_id = f"parity-{idx:04d}"
        res = simulate_sha256(att, dfn, seed, battle_id=battle_id, emit_events=True)
        cases.append(
            {
                "id": battle_id,
                "label": "action-cap:synthetic-zero-offense",
                "seed": seed,
                "attacker": att,
                "defender": dfn,
                "note": "Synthetic zero-offense Glass-STA mirror to force action_limit_tiebreak",
                "expected": expected_from_res(res, att, dfn),
            }
        )
        assert res["reason"] == "action_limit_tiebreak", res
        idx += 1

    return cases


def write_parity():
    FIXTURES.mkdir(parents=True, exist_ok=True)
    cases = build_parity_cases()
    payload = {
        "version": 2,
        "rulesVersion": "combat-v2",
        "count": len(cases),
        "cases": cases,
    }
    PARITY_PATH.write_text(json.dumps(payload, indent=2, sort_keys=True) + "\n")
    print(f"wrote {PARITY_PATH} ({len(cases)} cases)")


def check_parity() -> int:
    if not PARITY_PATH.exists():
        print(f"MISSING {PARITY_PATH}", file=sys.stderr)
        return 1
    data = json.loads(PARITY_PATH.read_text())
    mismatches = 0
    for case in data["cases"]:
        res = simulate_sha256(
            case["attacker"],
            case["defender"],
            case["seed"],
            battle_id=case["id"],
            emit_events=True,
        )
        exp = case["expected"]
        for key in (
            "winner",
            "winnerByTiebreak",
            "actions",
            "hpA",
            "hpB",
            "enA",
            "enB",
            "reason",
            "drawCount",
            "attackerMaxEnergy",
            "defenderMaxEnergy",
            "checksum",
        ):
            if res[key] != exp[key]:
                print(
                    f"MISMATCH {case['id']} {case['label']} {key}: got {res[key]!r} expected {exp[key]!r}"
                )
                mismatches += 1
                break
        else:
            if res["events"] != exp["events"]:
                print(f"MISMATCH {case['id']} {case['label']} events")
                mismatches += 1
    if mismatches:
        print(f"FAIL: {mismatches} mismatches / {data['count']}")
        return 1
    print(f"OK: {data['count']} parity cases match (events + checksum)")
    return 0


def write_matrix(n: int):
    FIXTURES.mkdir(parents=True, exist_ok=True)
    names = list(ARCH.keys())
    cells = {}
    for i, a in enumerate(names):
        for j, b in enumerate(names):
            if i == j:
                continue
            key = f"{a}|{b}"
            print(f"matrix {key} n={n}…", flush=True)
            cells[key] = matrix_cell(a, b, n=n, key=key)
    payload = {
        "version": 2,
        "rulesVersion": "combat-v2",
        "n": n,
        "rng": "sha256-counter-v1",
        "seedScheme": "sha256(botore/matrix/v2/{key}/{i})",
        "note": "Statistical reference for TS-engine matrix check. Seeds are deterministic.",
        "cells": cells,
    }
    MATRIX_PATH.write_text(json.dumps(payload, indent=2, sort_keys=True) + "\n")
    print(f"wrote {MATRIX_PATH}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--matrix", action="store_true")
    ap.add_argument("--n", type=int, default=20_000)
    args = ap.parse_args()
    if args.check:
        sys.exit(check_parity())
    if args.matrix:
        write_matrix(args.n)
        return
    write_parity()


if __name__ == "__main__":
    main()
