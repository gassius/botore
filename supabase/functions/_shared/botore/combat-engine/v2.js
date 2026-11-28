/**
 * Combat v2 — deterministic, integer-only, seeded auto-battler.
 *
 * PURE PACKAGE: imports only @botore/{rng,replay}. No clocks, no
 * Math.random(), no IO. Formulas: docs/architecture/combat-v2.md (spec §8).
 *
 * Rules version: "combat-v2". v1 lives in ./index.ts and is frozen.
 */
import {} from '../rng/index.js';
import { REPLAY_VERSION, computeChecksumV2, computeInputHashV2, } from '../replay/index.js';
export const RULES_VERSION_V2 = 'combat-v2';
/** All combat-v2 tuning knobs in one table (spec §8 / §8.1). */
export const COMBAT_V2 = Object.freeze({
    HP_BASE: 40,
    ENERGY_BASE: 32,
    ENERGY_PER_STA: 8,
    TEMPO_BASE: 100,
    TEMPO_PER_SPD: 3,
    TEMPO_PER_STA: 2,
    TEMPO_TIRED_NUM: 75,
    TEMPO_TIRED_DEN: 100,
    TIRED_ENERGY_PCT: 30,
    OPENING_JITTER: 30,
    DELAY_QUICK: 90,
    DELAY_HARD: 170,
    COST_HARD: 8,
    COST_QUICK: 1,
    COST_BLOCK: 2,
    RECOVER_BASE: 2,
    RECOVER_STA_DIV: 4,
    HARD_BIAS_BASE: 30,
    HARD_BIAS_MIN: 15,
    HARD_BIAS_MAX: 80,
    HIT_BASE: 72,
    HIT_FLOOR: 10,
    HIT_CEIL: 95,
    HIT_HARD_MOD: -8,
    HIT_QUICK_MOD: 4,
    TIRED_PRECISION_PENALTY: 10,
    DMG_BASE: 3,
    DMG_HA_DIV: 5,
    DMG_QA_DIV: 14,
    DMG_ROLL_BASE: 85,
    DMG_ROLL_SPAN: 16,
    CRIT_BASE: 4,
    CRIT_AP_DIV: 10,
    CRIT_MULT_NUM: 150,
    CRIT_MULT_DEN: 100,
    BLOCK_BD_DIV: 2,
    BLOCK_MAX: 50,
    BLOCK_DMG_NUM: 40,
    BLOCK_DMG_DEN: 100,
    SHAKEN_CAP: 24,
    SHAKEN_DMG_DIV: 3,
    MAX_ACTIONS: 60,
});
/**
 * Python `//` semantics (floor division), including negatives.
 * `Math.trunc(a / b)` disagrees on negatives — do not substitute.
 */
export function floorDiv(a, b) {
    return Math.floor(a / b);
}
function clamp(lo, hi, v) {
    if (v < lo)
        return lo;
    if (v > hi)
        return hi;
    return v;
}
export function derivedMaxHp(sta) {
    return COMBAT_V2.HP_BASE + sta;
}
export function derivedMaxEnergy(sta) {
    return COMBAT_V2.ENERGY_BASE + COMBAT_V2.ENERGY_PER_STA * sta;
}
export function derivedTempo(spd, sta) {
    return COMBAT_V2.TEMPO_BASE + COMBAT_V2.TEMPO_PER_SPD * spd + COMBAT_V2.TEMPO_PER_STA * sta;
}
export function isTired(energy, maxEnergy) {
    return energy * 100 < COMBAT_V2.TIRED_ENERGY_PCT * maxEnergy;
}
export function effectiveTempo(baseTempo, energy, maxEnergy) {
    if (!isTired(energy, maxEnergy))
        return baseTempo;
    return floorDiv(baseTempo * COMBAT_V2.TEMPO_TIRED_NUM, COMBAT_V2.TEMPO_TIRED_DEN);
}
export class SnapshotInconsistentError extends Error {
    constructor(message) {
        super(message);
        this.name = 'SnapshotInconsistentError';
    }
}
function assertSnapshotConsistent(f) {
    const maxHp = derivedMaxHp(f.core.sta);
    const maxEnergy = derivedMaxEnergy(f.core.sta);
    const baseTempo = derivedTempo(f.core.spd, f.core.sta);
    if (f.hp !== maxHp || f.energy !== maxEnergy || f.tempo !== baseTempo) {
        throw new SnapshotInconsistentError(`snapshot_inconsistent: ${f.characterId} expected hp=${maxHp} energy=${maxEnergy} tempo=${baseTempo}, got hp=${f.hp} energy=${f.energy} tempo=${f.tempo}`);
    }
    if (f.rulesVersion !== RULES_VERSION_V2) {
        throw new SnapshotInconsistentError(`snapshot_inconsistent: ${f.characterId} rulesVersion must be ${RULES_VERSION_V2}`);
    }
    return { maxHp, maxEnergy, baseTempo };
}
function hardBias(ha, qa) {
    return clamp(COMBAT_V2.HARD_BIAS_MIN, COMBAT_V2.HARD_BIAS_MAX, COMBAT_V2.HARD_BIAS_BASE + floorDiv(ha - qa, 2));
}
/**
 * Runs combat-v2 to completion. Deterministic given identical inputs + RNG.
 */
export function simulateBattleV2Full(input) {
    const { battleId, seed, attacker, defender, rng } = input;
    const aMeta = assertSnapshotConsistent(attacker);
    const bMeta = assertSnapshotConsistent(defender);
    let drawCount = 0;
    const counted = {
        algorithm: rng.algorithm,
        nextInt(maxExclusive) {
            drawCount += 1;
            return rng.nextInt(maxExclusive);
        },
        nextIntInRange(minInclusive, maxInclusive) {
            drawCount += 1;
            return rng.nextIntInRange(minInclusive, maxInclusive);
        },
    };
    const actors = {
        a: {
            snapshot: attacker,
            maxHp: aMeta.maxHp,
            maxEnergy: aMeta.maxEnergy,
            baseTempo: aMeta.baseTempo,
            hp: attacker.hp,
            energy: attacker.energy,
            shaken: 0,
            next: 0,
            tired: false,
            shakenOn: false,
        },
        b: {
            snapshot: defender,
            maxHp: bMeta.maxHp,
            maxEnergy: bMeta.maxEnergy,
            baseTempo: bMeta.baseTempo,
            hp: defender.hp,
            energy: defender.energy,
            shaken: 0,
            next: 0,
            tired: false,
            shakenOn: false,
        },
    };
    const events = [];
    let seq = 0;
    const emit = (ev) => {
        events.push({ ...ev, seq });
        seq += 1;
    };
    emit({
        type: 'battle_started',
        attacker: attacker.characterId,
        defender: defender.characterId,
        rulesVersion: RULES_VERSION_V2,
        attackerMaxEnergy: aMeta.maxEnergy,
        defenderMaxEnergy: bMeta.maxEnergy,
    });
    // Opening jitter: A first, then B (draw order is part of the rules).
    actors.a.next = counted.nextInt(COMBAT_V2.OPENING_JITTER);
    actors.b.next = counted.nextInt(COMBAT_V2.OPENING_JITTER);
    syncStatusFlags(actors.a);
    syncStatusFlags(actors.b);
    let actions = 0;
    let defeatedId = null;
    while (actions < COMBAT_V2.MAX_ACTIONS && defeatedId === null) {
        // Lowest next acts; exact tie → nominal attacker (a).
        const actKey = actors.a.next < actors.b.next ? 'a' : actors.b.next < actors.a.next ? 'b' : 'a';
        const self = actors[actKey];
        const foeKey = actKey === 'a' ? 'b' : 'a';
        const foe = actors[foeKey];
        emit({ type: 'turn_started', actor: self.snapshot.characterId, time: self.next });
        actions += 1;
        // Recover (before Tired eval for hit roll).
        self.energy = Math.min(self.maxEnergy, self.energy +
            COMBAT_V2.RECOVER_BASE +
            floorDiv(self.snapshot.core.sta, COMBAT_V2.RECOVER_STA_DIV));
        self.shaken = Math.max(0, self.shaken - 1);
        const tiredForHit = isTired(self.energy, self.maxEnergy);
        // Attack choice: ALWAYS draw, even when energy forces Quick.
        const bias = hardBias(self.snapshot.sec.ha, self.snapshot.sec.qa);
        const attackRoll = counted.nextInt(100);
        const hard = self.energy >= COMBAT_V2.COST_HARD && attackRoll < bias;
        const attack = hard ? 'hard' : 'quick';
        // Pay
        const cost = hard ? COMBAT_V2.COST_HARD : COMBAT_V2.COST_QUICK;
        self.energy = Math.max(0, self.energy - cost);
        emit({
            type: 'attack_selected',
            actor: self.snapshot.characterId,
            attack,
            energyAfter: self.energy,
            shakenAfter: self.shaken,
        });
        // Hit roll (Tired from after Recover / before Pay).
        const apEff = self.snapshot.sec.ap - self.shaken - (tiredForHit ? COMBAT_V2.TIRED_PRECISION_PENALTY : 0);
        const avoid = hard ? foe.snapshot.sec.dd : foe.snapshot.sec.rd;
        const hitMod = hard ? COMBAT_V2.HIT_HARD_MOD : COMBAT_V2.HIT_QUICK_MOD;
        const hitPct = clamp(COMBAT_V2.HIT_FLOOR, COMBAT_V2.HIT_CEIL, COMBAT_V2.HIT_BASE + floorDiv(apEff - avoid, 3) + hitMod);
        const hitRoll = counted.nextInt(100);
        if (hitRoll >= hitPct) {
            emit({
                type: 'avoided',
                actor: foe.snapshot.characterId,
                by: hard ? 'dodge' : 'reflex',
            });
        }
        else {
            // Damage
            const base = hard
                ? COMBAT_V2.DMG_BASE + floorDiv(self.snapshot.sec.ha, COMBAT_V2.DMG_HA_DIV)
                : COMBAT_V2.DMG_BASE + floorDiv(self.snapshot.sec.qa, COMBAT_V2.DMG_QA_DIV);
            const dmgRoll = COMBAT_V2.DMG_ROLL_BASE + counted.nextInt(COMBAT_V2.DMG_ROLL_SPAN);
            let dmg = floorDiv(base * dmgRoll, 100);
            const critChance = COMBAT_V2.CRIT_BASE + floorDiv(Math.max(0, apEff), COMBAT_V2.CRIT_AP_DIV);
            const crit = counted.nextInt(100) < critChance;
            if (crit) {
                dmg = floorDiv(dmg * COMBAT_V2.CRIT_MULT_NUM, COMBAT_V2.CRIT_MULT_DEN);
            }
            const blockPct = clamp(0, COMBAT_V2.BLOCK_MAX, floorDiv(foe.snapshot.sec.bd, COMBAT_V2.BLOCK_BD_DIV));
            const blocked = counted.nextInt(100) < blockPct;
            if (blocked) {
                dmg = floorDiv(dmg * COMBAT_V2.BLOCK_DMG_NUM, COMBAT_V2.BLOCK_DMG_DEN);
                foe.energy = Math.max(0, foe.energy - COMBAT_V2.COST_BLOCK);
            }
            dmg = Math.max(1, dmg);
            const newHp = Math.max(0, foe.hp - dmg);
            foe.hp = newHp;
            if (!blocked) {
                foe.shaken = Math.min(COMBAT_V2.SHAKEN_CAP, foe.shaken + floorDiv(dmg, COMBAT_V2.SHAKEN_DMG_DIV));
            }
            emit({
                type: 'damage_applied',
                target: foe.snapshot.characterId,
                amount: dmg,
                targetHpAfter: newHp,
                crit,
                blocked,
                energyAfter: foe.energy,
                shakenAfter: foe.shaken,
            });
            if (newHp === 0) {
                defeatedId = foe.snapshot.characterId;
                emit({ type: 'character_defeated', characterId: defeatedId });
            }
        }
        // Advance time (tempo after Pay).
        const tempo = effectiveTempo(self.baseTempo, self.energy, self.maxEnergy);
        const delay = hard ? COMBAT_V2.DELAY_HARD : COMBAT_V2.DELAY_QUICK;
        self.next += floorDiv(delay * 100, Math.max(1, tempo));
        // status_changed for both fighters when Tired/shaken flags flip.
        emitStatusChanges(emit, actors.a);
        emitStatusChanges(emit, actors.b);
    }
    let outcome;
    if (defeatedId !== null) {
        const winner = defeatedId === attacker.characterId ? defender.characterId : attacker.characterId;
        emit({ type: 'battle_ended', winner, reason: 'defeat' });
        outcome = { winner, loser: defeatedId, reason: 'defeat' };
    }
    else {
        const hpFracA = floorDiv(actors.a.hp * 100, Math.max(1, actors.a.maxHp));
        const hpFracB = floorDiv(actors.b.hp * 100, Math.max(1, actors.b.maxHp));
        let tiebreakWinner = null;
        if (hpFracA > hpFracB)
            tiebreakWinner = attacker.characterId;
        else if (hpFracB > hpFracA)
            tiebreakWinner = defender.characterId;
        emit({ type: 'battle_ended', winner: tiebreakWinner, reason: 'action_limit_tiebreak' });
        outcome = {
            winner: null,
            loser: null,
            reason: 'action_limit_tiebreak',
            winnerByTiebreak: tiebreakWinner,
        };
    }
    const fighters = [attacker, defender];
    const inputHash = computeInputHashV2(fighters);
    const envelope = {
        replayVersion: REPLAY_VERSION,
        rulesVersion: RULES_VERSION_V2,
        battleId,
        seed,
        inputHash,
        fighters,
        events,
        outcome,
    };
    const replay = Object.freeze({
        ...envelope,
        checksum: computeChecksumV2(envelope),
    });
    return {
        replay,
        actions,
        hpA: actors.a.hp,
        hpB: actors.b.hp,
        enA: actors.a.energy,
        enB: actors.b.energy,
        drawCount,
    };
}
function syncStatusFlags(actor) {
    actor.tired = isTired(actor.energy, actor.maxEnergy);
    actor.shakenOn = actor.shaken > 0;
}
function emitStatusChanges(emit, actor) {
    const tired = isTired(actor.energy, actor.maxEnergy);
    if (tired !== actor.tired) {
        actor.tired = tired;
        emit({
            type: 'status_changed',
            actor: actor.snapshot.characterId,
            status: 'tired',
            on: tired,
        });
    }
    const shakenOn = actor.shaken > 0;
    if (shakenOn !== actor.shakenOn) {
        actor.shakenOn = shakenOn;
        emit({
            type: 'status_changed',
            actor: actor.snapshot.characterId,
            status: 'shaken',
            on: shakenOn,
        });
    }
}
/** Product API — returns the sealed replay envelope only. */
export function simulateBattleV2(input) {
    return simulateBattleV2Full(input).replay;
}
//# sourceMappingURL=v2.js.map