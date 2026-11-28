#!/usr/bin/env python3
"""
combat-v2 reference simulator for parity fixtures / matrix generation.

NOT product code. Mirrors packages/combat-engine/src/v2.ts with:
  - sha256-counter-v1 RNG (exact TS port)
  - attack roll ALWAYS drawn before the energy gate
  - Python // floor division on negatives
  - full v2 event stream + sealed envelope checksum (canonicalJson port)

See README.md.
"""
from __future__ import annotations

from dataclasses import dataclass
from hashlib import sha256
from typing import Any, Callable, Dict, List, Literal, Optional, Tuple

# --- COMBAT_V2 constants (design.md §8 / §8.1) --------------------------------
P = {
    "HP_BASE": 40,
    "ENERGY_BASE": 32,
    "ENERGY_PER_STA": 8,
    "TEMPO_BASE": 100,
    "TEMPO_PER_SPD": 3,
    "TEMPO_PER_STA": 2,
    "TEMPO_TIRED_NUM": 75,
    "TEMPO_TIRED_DEN": 100,
    "TIRED_ENERGY_PCT": 30,
    "OPENING_JITTER": 30,
    "DELAY_QUICK": 90,
    "DELAY_HARD": 170,
    "COST_HARD": 8,
    "COST_QUICK": 1,
    "COST_BLOCK": 2,
    "RECOVER_BASE": 2,
    "RECOVER_STA_DIV": 4,
    "HARD_BIAS_BASE": 30,
    "HARD_BIAS_MIN": 15,
    "HARD_BIAS_MAX": 80,
    "HIT_BASE": 72,
    "HIT_FLOOR": 10,
    "HIT_CEIL": 95,
    "HIT_HARD_MOD": -8,
    "HIT_QUICK_MOD": 4,
    "TIRED_PRECISION_PENALTY": 10,
    "DMG_BASE": 3,
    "DMG_HA_DIV": 5,
    "DMG_QA_DIV": 14,
    "DMG_ROLL_BASE": 85,
    "DMG_ROLL_SPAN": 16,
    "CRIT_BASE": 4,
    "CRIT_AP_DIV": 10,
    "CRIT_MULT_NUM": 150,
    "CRIT_MULT_DEN": 100,
    "BLOCK_BD_DIV": 2,
    "BLOCK_MAX": 50,
    "BLOCK_DMG_NUM": 40,
    "BLOCK_DMG_DEN": 100,
    "SHAKEN_CAP": 24,
    "SHAKEN_DMG_DIV": 3,
    "MAX_ACTIONS": 60,
}

SEC_WEIGHTS = {
    "qa": (20, 0, 5, 3, 1),
    "ha": (20, 8, -2, 0, 1),
    "ap": (20, -2, 1, 5, 0),
    "bd": (20, 5, -1, 0, 4),
    "dd": (20, -1, 0, 5, 0),
    "rd": (20, -1, 5, 3, 1),
}

ARCH: Dict[str, Tuple[int, int, int, int]] = {
    "Balanced": (3, 3, 3, 3),
    "Brute": (8, 1, 1, 2),
    "Striker": (2, 7, 2, 1),
    "Evader": (1, 3, 7, 1),
    "Tank": (3, 1, 1, 7),
    "Glass-STR": (10, 2, 0, 0),
    "Glass-SPD": (0, 10, 2, 0),
    "Glass-AGI": (0, 2, 10, 0),
    "Glass-STA": (0, 2, 0, 10),
    "Bruiser": (5, 2, 1, 4),
}

EQUIP: Dict[str, Dict[str, int]] = {
    "none": {},
    "sword": {"qa": 3, "ha": 3},
    "axe": {"qa": -5, "ha": 16, "ap": -7, "rd": -7},
    "mace": {"ha": 10, "ap": -6, "bd": 4, "rd": -6},
    "dagger": {"qa": 11, "ha": -8, "ap": 5, "rd": -4},
    "hammer": {"qa": -8, "ha": 20, "ap": -8, "rd": -8},
    "spear": {"qa": 2, "ap": 10, "rd": -4},
    "shield": {"ha": -8, "bd": 16, "rd": -4},
}

WEAPON_KIND = {
    "none": "sword",
    "sword": "sword",
    "axe": "axe",
    "mace": "axe",
    "dagger": "dagger",
    "hammer": "axe",
    "spear": "sword",
    "shield": "dagger",
}

REPLAY_VERSION = 1
RULES_VERSION_V2 = "combat-v2"


def clamp(lo: int, hi: int, v: int) -> int:
    return lo if v < lo else hi if v > hi else v


def floor_div(a: int, b: int) -> int:
    return a // b


# --- canonicalJson + checksum (port of @botore/replay) -----------------------
def canonical_json(value: Any) -> str:
    """Match packages/replay canonicalJson: sorted keys, JSON.stringify scalars."""
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        # JS JSON.stringify on integers has no trailing .0
        if isinstance(value, float) and value.is_integer():
            return str(int(value))
        return json_number(value)
    if isinstance(value, str):
        return json_dumps_str(value)
    if isinstance(value, list):
        return "[" + ",".join(canonical_json(v) for v in value) + "]"
    if isinstance(value, dict):
        keys = sorted(value.keys())
        parts = [f"{json_dumps_str(k)}:{canonical_json(value[k])}" for k in keys]
        return "{" + ",".join(parts) + "}"
    raise TypeError(f"canonical_json unsupported type: {type(value)}")


def json_dumps_str(s: str) -> str:
    # Match JSON.stringify for ordinary ASCII/unicode strings.
    import json as _json

    return _json.dumps(s, ensure_ascii=False)


def json_number(n: float | int) -> str:
    import json as _json

    return _json.dumps(n)


def sha256_hex(data: bytes) -> str:
    return sha256(data).hexdigest()


def compute_input_hash_v2(fighters: List[Dict[str, Any]]) -> str:
    return sha256_hex(canonical_json(fighters).encode("utf-8"))


def compute_checksum_v2(envelope: Dict[str, Any]) -> str:
    return sha256_hex(canonical_json(envelope).encode("utf-8"))


# --- sha256-counter-v1 (exact port of packages/rng) ---------------------------
class Sha256CounterV1:
    def __init__(self, seed_hex: str):
        if not all(c in "0123456789abcdef" for c in seed_hex) or not (
            16 <= len(seed_hex) <= 128
        ):
            raise ValueError(f"bad seed: {seed_hex[:16]}…")
        raw = bytes.fromhex(seed_hex)
        self.key = sha256(raw).digest()
        self.counter = 0
        self.draws = 0

    def _next_raw32(self) -> int:
        inp = self.key + self.counter.to_bytes(8, "big")
        self.counter += 1
        digest = sha256(inp).digest()
        return int.from_bytes(digest[:4], "big")

    def next_int(self, n: int) -> int:
        if not isinstance(n, int) or n <= 0 or n > 0xFFFFFFFF:
            raise ValueError(f"next_int bad n={n}")
        limit = 0x100000000 - (0x100000000 % n)
        while True:
            self.draws += 1
            value = self._next_raw32()
            if value < limit:
                return value % n


@dataclass
class Core:
    stre: int
    spd: int
    agi: int
    sta: int

    def as_dict(self) -> Dict[str, int]:
        return {"str": self.stre, "spd": self.spd, "agi": self.agi, "sta": self.sta}


@dataclass
class Sec:
    qa: int
    ha: int
    ap: int
    bd: int
    dd: int
    rd: int

    def as_dict(self) -> Dict[str, int]:
        return {
            "qa": self.qa,
            "ha": self.ha,
            "ap": self.ap,
            "bd": self.bd,
            "dd": self.dd,
            "rd": self.rd,
        }


def derive_sec(
    core: Core,
    quirk: Optional[Dict[str, int]] = None,
    equip: Optional[Dict[str, int]] = None,
) -> Sec:
    quirk = quirk or {}
    equip = equip or {}
    out: Dict[str, int] = {}
    for name, (const, w_str, w_spd, w_agi, w_sta) in SEC_WEIGHTS.items():
        raw = (
            const
            + w_str * core.stre
            + w_spd * core.spd
            + w_agi * core.agi
            + w_sta * core.sta
            + quirk.get(name, 0)
            + equip.get(name, 0)
        )
        out[name] = clamp(0, 100, raw)
    return Sec(**out)


def snapshot_from_core(
    character_id: str,
    display_name: str,
    core: Core,
    sec: Sec,
    weapon_kind: str = "sword",
) -> Dict[str, Any]:
    hp = P["HP_BASE"] + core.sta
    energy = P["ENERGY_BASE"] + P["ENERGY_PER_STA"] * core.sta
    tempo = P["TEMPO_BASE"] + P["TEMPO_PER_SPD"] * core.spd + P["TEMPO_PER_STA"] * core.sta
    return {
        "characterId": character_id,
        "displayName": display_name,
        "rulesVersion": "combat-v2",
        "core": core.as_dict(),
        "sec": sec.as_dict(),
        "hp": hp,
        "energy": energy,
        "tempo": tempo,
        "weaponKind": weapon_kind,
    }


def make_archetype(
    name: str,
    equip_name: str = "none",
    quirk: Optional[Dict[str, int]] = None,
    character_id: Optional[str] = None,
) -> Dict[str, Any]:
    stre, spd, agi, sta = ARCH[name]
    core = Core(stre, spd, agi, sta)
    sec = derive_sec(core, quirk=quirk, equip=EQUIP[equip_name])
    cid = character_id or name.lower().replace("-", "")
    return snapshot_from_core(cid, name, core, sec, WEAPON_KIND[equip_name])


@dataclass
class Actor:
    snap: Dict[str, Any]
    max_hp: int
    max_energy: int
    base_tempo: int
    hp: int
    energy: int
    shaken: int = 0
    next_t: int = 0
    tired: bool = False
    shaken_on: bool = False


def is_tired(energy: int, max_energy: int) -> bool:
    return energy * 100 < P["TIRED_ENERGY_PCT"] * max_energy


def effective_tempo(base: int, energy: int, max_energy: int) -> int:
    if not is_tired(energy, max_energy):
        return base
    return floor_div(base * P["TEMPO_TIRED_NUM"], P["TEMPO_TIRED_DEN"])


def hard_bias(ha: int, qa: int) -> int:
    return clamp(
        P["HARD_BIAS_MIN"],
        P["HARD_BIAS_MAX"],
        P["HARD_BIAS_BASE"] + floor_div(ha - qa, 2),
    )


def derived_max_energy(sta: int) -> int:
    return P["ENERGY_BASE"] + P["ENERGY_PER_STA"] * sta


RngFn = Callable[[int], int]


def emit_status_changes(emit: Callable[[Dict[str, Any]], None], actor: Actor) -> None:
    tired = is_tired(actor.energy, actor.max_energy)
    if tired != actor.tired:
        actor.tired = tired
        emit(
            {
                "type": "status_changed",
                "actor": actor.snap["characterId"],
                "status": "tired",
                "on": tired,
            }
        )
    shaken_on = actor.shaken > 0
    if shaken_on != actor.shaken_on:
        actor.shaken_on = shaken_on
        emit(
            {
                "type": "status_changed",
                "actor": actor.snap["characterId"],
                "status": "shaken",
                "on": shaken_on,
            }
        )


def simulate(
    attacker: Dict[str, Any],
    defender: Dict[str, Any],
    next_int: RngFn,
    *,
    battle_id: str = "b",
    seed: str = "0" * 64,
    emit_events: bool = False,
) -> Dict[str, Any]:
    """Run one fight. When emit_events, builds full v2 stream + checksum."""

    def assert_consistent(f: Dict[str, Any]) -> Tuple[int, int, int]:
        sta = f["core"]["sta"]
        spd = f["core"]["spd"]
        max_hp = P["HP_BASE"] + sta
        max_en = P["ENERGY_BASE"] + P["ENERGY_PER_STA"] * sta
        tempo = P["TEMPO_BASE"] + P["TEMPO_PER_SPD"] * spd + P["TEMPO_PER_STA"] * sta
        if f["hp"] != max_hp or f["energy"] != max_en or f["tempo"] != tempo:
            raise ValueError("snapshot_inconsistent")
        return max_hp, max_en, tempo

    a_meta = assert_consistent(attacker)
    b_meta = assert_consistent(defender)
    # maxEnergy is COMPUTED from core.sta (not copied from snapshot.energy).
    a = Actor(attacker, a_meta[0], a_meta[1], a_meta[2], attacker["hp"], attacker["energy"])
    b = Actor(defender, b_meta[0], b_meta[1], b_meta[2], defender["hp"], defender["energy"])

    events: List[Dict[str, Any]] = []
    seq = 0

    def emit(ev: Dict[str, Any]) -> None:
        nonlocal seq
        if emit_events:
            events.append({**ev, "seq": seq})
            seq += 1

    emit(
        {
            "type": "battle_started",
            "attacker": attacker["characterId"],
            "defender": defender["characterId"],
            "rulesVersion": RULES_VERSION_V2,
            "attackerMaxEnergy": a.max_energy,
            "defenderMaxEnergy": b.max_energy,
        }
    )

    a.next_t = next_int(P["OPENING_JITTER"])
    b.next_t = next_int(P["OPENING_JITTER"])
    a.tired = is_tired(a.energy, a.max_energy)
    b.tired = is_tired(b.energy, b.max_energy)
    a.shaken_on = a.shaken > 0
    b.shaken_on = b.shaken > 0

    actions = 0
    defeated: Optional[str] = None

    while actions < P["MAX_ACTIONS"] and defeated is None:
        if a.next_t < b.next_t:
            self, foe = a, b
        elif b.next_t < a.next_t:
            self, foe = b, a
        else:
            self, foe = a, b  # tie → attacker

        emit({"type": "turn_started", "actor": self.snap["characterId"], "time": self.next_t})
        actions += 1

        self.energy = min(
            self.max_energy,
            self.energy
            + P["RECOVER_BASE"]
            + floor_div(self.snap["core"]["sta"], P["RECOVER_STA_DIV"]),
        )
        self.shaken = max(0, self.shaken - 1)
        tired_for_hit = is_tired(self.energy, self.max_energy)

        bias = hard_bias(self.snap["sec"]["ha"], self.snap["sec"]["qa"])
        attack_roll = next_int(100)
        hard = self.energy >= P["COST_HARD"] and attack_roll < bias
        attack = "hard" if hard else "quick"

        cost = P["COST_HARD"] if hard else P["COST_QUICK"]
        self.energy = max(0, self.energy - cost)
        emit(
            {
                "type": "attack_selected",
                "actor": self.snap["characterId"],
                "attack": attack,
                "energyAfter": self.energy,
                "shakenAfter": self.shaken,
            }
        )

        ap_eff = (
            self.snap["sec"]["ap"]
            - self.shaken
            - (P["TIRED_PRECISION_PENALTY"] if tired_for_hit else 0)
        )
        avoid = foe.snap["sec"]["dd"] if hard else foe.snap["sec"]["rd"]
        hit_mod = P["HIT_HARD_MOD"] if hard else P["HIT_QUICK_MOD"]
        hit_pct = clamp(
            P["HIT_FLOOR"],
            P["HIT_CEIL"],
            P["HIT_BASE"] + floor_div(ap_eff - avoid, 3) + hit_mod,
        )
        hit_roll = next_int(100)
        if hit_roll >= hit_pct:
            emit(
                {
                    "type": "avoided",
                    "actor": foe.snap["characterId"],
                    "by": "dodge" if hard else "reflex",
                }
            )
        else:
            base = (
                P["DMG_BASE"] + floor_div(self.snap["sec"]["ha"], P["DMG_HA_DIV"])
                if hard
                else P["DMG_BASE"] + floor_div(self.snap["sec"]["qa"], P["DMG_QA_DIV"])
            )
            dmg_roll = P["DMG_ROLL_BASE"] + next_int(P["DMG_ROLL_SPAN"])
            dmg = floor_div(base * dmg_roll, 100)
            crit_chance = P["CRIT_BASE"] + floor_div(max(0, ap_eff), P["CRIT_AP_DIV"])
            crit = next_int(100) < crit_chance
            if crit:
                dmg = floor_div(dmg * P["CRIT_MULT_NUM"], P["CRIT_MULT_DEN"])
            block_pct = clamp(
                0, P["BLOCK_MAX"], floor_div(foe.snap["sec"]["bd"], P["BLOCK_BD_DIV"])
            )
            blocked = next_int(100) < block_pct
            if blocked:
                dmg = floor_div(dmg * P["BLOCK_DMG_NUM"], P["BLOCK_DMG_DEN"])
                foe.energy = max(0, foe.energy - P["COST_BLOCK"])
            dmg = max(1, dmg)
            foe.hp = max(0, foe.hp - dmg)
            if not blocked:
                foe.shaken = min(
                    P["SHAKEN_CAP"],
                    foe.shaken + floor_div(dmg, P["SHAKEN_DMG_DIV"]),
                )
            emit(
                {
                    "type": "damage_applied",
                    "target": foe.snap["characterId"],
                    "amount": dmg,
                    "targetHpAfter": foe.hp,
                    "crit": crit,
                    "blocked": blocked,
                    "energyAfter": foe.energy,
                    "shakenAfter": foe.shaken,
                }
            )
            if foe.hp == 0:
                defeated = foe.snap["characterId"]
                emit({"type": "character_defeated", "characterId": defeated})

        tempo = effective_tempo(self.base_tempo, self.energy, self.max_energy)
        delay = P["DELAY_HARD"] if hard else P["DELAY_QUICK"]
        self.next_t += floor_div(delay * 100, max(1, tempo))

        emit_status_changes(emit, a)
        emit_status_changes(emit, b)

    if defeated is not None:
        winner = (
            defender["characterId"]
            if defeated == attacker["characterId"]
            else attacker["characterId"]
        )
        reason: Literal["defeat", "action_limit_tiebreak"] = "defeat"
        winner_by_tb = None
        outcome: Dict[str, Any] = {
            "winner": winner,
            "loser": defeated,
            "reason": "defeat",
        }
        emit({"type": "battle_ended", "winner": winner, "reason": "defeat"})
    else:
        frac_a = floor_div(a.hp * 100, max(1, a.max_hp))
        frac_b = floor_div(b.hp * 100, max(1, b.max_hp))
        if frac_a > frac_b:
            winner_by_tb = attacker["characterId"]
        elif frac_b > frac_a:
            winner_by_tb = defender["characterId"]
        else:
            winner_by_tb = None
        winner = None
        reason = "action_limit_tiebreak"
        outcome = {
            "winner": None,
            "loser": None,
            "reason": "action_limit_tiebreak",
            "winnerByTiebreak": winner_by_tb,
        }
        emit(
            {
                "type": "battle_ended",
                "winner": winner_by_tb,
                "reason": "action_limit_tiebreak",
            }
        )

    out: Dict[str, Any] = {
        "winner": winner,
        "winnerByTiebreak": winner_by_tb,
        "actions": actions,
        "hpA": a.hp,
        "hpB": b.hp,
        "enA": a.energy,
        "enB": b.energy,
        "reason": reason,
        "attackerMaxEnergy": a.max_energy,
        "defenderMaxEnergy": b.max_energy,
    }

    if emit_events:
        fighters = [attacker, defender]
        input_hash = compute_input_hash_v2(fighters)
        envelope = {
            "replayVersion": REPLAY_VERSION,
            "rulesVersion": RULES_VERSION_V2,
            "battleId": battle_id,
            "seed": seed,
            "inputHash": input_hash,
            "fighters": fighters,
            "events": events,
            "outcome": outcome,
        }
        checksum = compute_checksum_v2(envelope)
        out["events"] = events
        out["checksum"] = checksum
        out["inputHash"] = input_hash
        out["outcome"] = outcome

    return out


def simulate_sha256(
    attacker: Dict[str, Any],
    defender: Dict[str, Any],
    seed_hex: str,
    *,
    battle_id: str = "b",
    emit_events: bool = True,
) -> Dict[str, Any]:
    rng = Sha256CounterV1(seed_hex)
    out = simulate(
        attacker,
        defender,
        rng.next_int,
        battle_id=battle_id,
        seed=seed_hex,
        emit_events=emit_events,
    )
    out["drawCount"] = rng.draws
    return out


def matrix_cell_seed(key: str) -> int:
    """Stable per-cell seed0 from sha256(key) — never Python's randomised hash()."""
    return int.from_bytes(sha256(key.encode("utf-8")).digest()[:4], "big")


def matrix_fight_seed(key: str, i: int) -> str:
    """Per-fight hex seed shared by Python generator and the TS engine test."""
    return sha256(f"botore/matrix/v2/{key}/{i}".encode("utf-8")).hexdigest()


def matrix_cell(name_a: str, name_b: str, n: int, key: Optional[str] = None) -> Dict[str, Any]:
    """
    Statistical matrix cell using sha256-counter-v1 with deterministic seeds.
    Same seeds as the TS engine matrix test (matrix_fight_seed).
    """
    cell_key = key or f"{name_a}|{name_b}"
    a = make_archetype(name_a, character_id="a")
    b = make_archetype(name_b, character_id="b")
    wins = 0
    lengths: List[int] = []
    timeouts = 0
    for i in range(n):
        if i % 2 == 0:
            att, dfn = a, b
            a_is_att = True
        else:
            att, dfn = b, a
            a_is_att = False
        seed = matrix_fight_seed(cell_key, i)
        res = simulate_sha256(att, dfn, seed, battle_id=f"m-{i}", emit_events=False)
        lengths.append(res["actions"])
        if res["reason"] == "action_limit_tiebreak":
            timeouts += 1
            w = res["winnerByTiebreak"]
        else:
            w = res["winner"]
        if w is None:
            continue
        if a_is_att:
            if w == att["characterId"]:
                wins += 1
        else:
            if w == dfn["characterId"]:
                wins += 1
    lengths.sort()
    median = lengths[len(lengths) // 2]
    return {
        "winPct": round(100.0 * wins / n, 4),
        "median": median,
        "timeoutPct": round(100.0 * timeouts / n, 4),
        "n": n,
        "seedScheme": "sha256(botore/matrix/v2/{key}/{i})",
    }


if __name__ == "__main__":
    key = bytes([7] * 32)

    class _K(Sha256CounterV1):
        def __init__(self):
            self.key = key
            self.counter = 0
            self.draws = 0

    r = _K()
    got = [r.next_int(6) for _ in range(4)]
    assert got == [2, 5, 4, 1], got
    bal = make_archetype("Balanced", "sword")
    assert bal["sec"]["qa"] == 50 and bal["sec"]["ha"] == 44
    assert bal["hp"] == 43 and bal["energy"] == 56
    # maxEnergy computed, not copied
    res = simulate_sha256(bal, make_archetype("Brute"), "aabbccdd" * 4, battle_id="t")
    assert res["attackerMaxEnergy"] == derived_max_energy(3)
    assert isinstance(res["events"], list) and res["events"][0]["type"] == "battle_started"
    assert res["events"][0]["attackerMaxEnergy"] == derived_max_energy(3)
    assert len(res["checksum"]) == 64
    print("sim.py self-check OK")
