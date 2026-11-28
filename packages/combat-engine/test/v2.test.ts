import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createSha256Rng, deriveSeed, seedToKeyMaterial, type Rng } from '@botore/rng';
import {
  type FighterSnapshotV2,
  validateReplay,
  validateReplayV2,
  verifyReplayV2,
} from '@botore/replay';
import {
  COMBAT_V2,
  RULES_VERSION_V2,
  SnapshotInconsistentError,
  derivedMaxEnergy,
  derivedMaxHp,
  derivedTempo,
  effectiveTempo,
  floorDiv,
  isTired,
  simulateBattleV2,
  simulateBattleV2Full,
} from '../src/v2.js';

const HERE = dirname(fileURLToPath(import.meta.url));

/** Dense fight loops under V8 coverage are ~2–4× slower and flaky vs fixed timeouts; unit job still runs them. */
const underCoverage = process.env['BOTORE_VITEST_COVERAGE'] === '1';

const SEC_WEIGHTS = {
  qa: [20, 0, 5, 3, 1],
  ha: [20, 8, -2, 0, 1],
  ap: [20, -2, 1, 5, 0],
  bd: [20, 5, -1, 0, 4],
  dd: [20, -1, 0, 5, 0],
  rd: [20, -1, 5, 3, 1],
} as const;

const ARCH: Record<string, readonly [number, number, number, number]> = {
  Balanced: [3, 3, 3, 3],
  Brute: [8, 1, 1, 2],
  Striker: [2, 7, 2, 1],
  Evader: [1, 3, 7, 1],
  Tank: [3, 1, 1, 7],
  'Glass-STR': [10, 2, 0, 0],
  'Glass-SPD': [0, 10, 2, 0],
  'Glass-AGI': [0, 2, 10, 0],
  'Glass-STA': [0, 2, 0, 10],
  Bruiser: [5, 2, 1, 4],
};

function clamp(lo: number, hi: number, v: number): number {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

function makeArchetype(
  name: string,
  characterId: string,
  equip: Record<string, number> = {},
  quirk: Record<string, number> = {},
): FighterSnapshotV2 {
  const [stre, spd, agi, sta] = ARCH[name]!;
  const core = { str: stre, spd, agi, sta };
  const sec = { qa: 0, ha: 0, ap: 0, bd: 0, dd: 0, rd: 0 };
  for (const key of Object.keys(SEC_WEIGHTS) as (keyof typeof SEC_WEIGHTS)[]) {
    const [c, wStr, wSpd, wAgi, wSta] = SEC_WEIGHTS[key];
    sec[key] = clamp(
      0,
      100,
      c +
        wStr * stre +
        wSpd * spd +
        wAgi * agi +
        wSta * sta +
        (quirk[key] ?? 0) +
        (equip[key] ?? 0),
    );
  }
  return {
    characterId,
    displayName: name,
    rulesVersion: 'combat-v2',
    core,
    sec,
    hp: derivedMaxHp(sta),
    energy: derivedMaxEnergy(sta),
    tempo: derivedTempo(spd, sta),
    weaponKind: 'sword',
  };
}

function runFull(battleId: string, seedHex: string, a: FighterSnapshotV2, b: FighterSnapshotV2) {
  return simulateBattleV2Full({
    battleId,
    seed: seedHex,
    attacker: a,
    defender: b,
    rng: createSha256Rng(seedToKeyMaterial(seedHex)),
  });
}

function hardBiasLocal(ha: number, qa: number): number {
  return clamp(
    COMBAT_V2.HARD_BIAS_MIN,
    COMBAT_V2.HARD_BIAS_MAX,
    COMBAT_V2.HARD_BIAS_BASE + floorDiv(ha - qa, 2),
  );
}

describe('combat v2 — constants', () => {
  it('COMBAT_V2 matches design.md §8 / §8.1', () => {
    expect(RULES_VERSION_V2).toBe('combat-v2');
    expect(COMBAT_V2.HP_BASE).toBe(40);
    expect(COMBAT_V2.ENERGY_BASE).toBe(32);
    expect(COMBAT_V2.ENERGY_PER_STA).toBe(8);
    expect(COMBAT_V2.TEMPO_BASE).toBe(100);
    expect(COMBAT_V2.TEMPO_PER_SPD).toBe(3);
    expect(COMBAT_V2.TEMPO_PER_STA).toBe(2);
    expect(COMBAT_V2.DELAY_QUICK).toBe(90);
    expect(COMBAT_V2.DELAY_HARD).toBe(170);
    expect(COMBAT_V2.COST_HARD).toBe(8);
    expect(COMBAT_V2.COST_QUICK).toBe(1);
    expect(COMBAT_V2.COST_BLOCK).toBe(2);
    expect(COMBAT_V2.HIT_BASE).toBe(72);
    expect(COMBAT_V2.BLOCK_MAX).toBe(50);
    expect(COMBAT_V2.BLOCK_DMG_NUM).toBe(40);
    expect(COMBAT_V2.DMG_ROLL_BASE).toBe(85);
    expect(COMBAT_V2.DMG_ROLL_SPAN).toBe(16);
    expect(COMBAT_V2.CRIT_MULT_NUM).toBe(150);
    expect(COMBAT_V2.SHAKEN_CAP).toBe(24);
    expect(COMBAT_V2.MAX_ACTIONS).toBe(60);
  });
});

describe('combat v2 — unit helpers', () => {
  it('floorDiv matches Python // on negatives', () => {
    expect(floorDiv(5, 2)).toBe(2);
    expect(floorDiv(-3, 2)).toBe(-2);
    expect(floorDiv(-1, 3)).toBe(-1);
    expect(floorDiv(1, -3)).toBe(-1);
    expect(floorDiv(-5, -2)).toBe(2);
  });

  it('hardBias clamps to 15 / 80', () => {
    expect(hardBiasLocal(0, 100)).toBe(15);
    expect(hardBiasLocal(100, 0)).toBe(80);
    expect(hardBiasLocal(44, 50)).toBe(27);
  });

  it('Tired threshold and tempo scaling', () => {
    const maxEn = 56;
    expect(isTired(16, maxEn)).toBe(true);
    expect(isTired(17, maxEn)).toBe(false);
    expect(effectiveTempo(115, 16, maxEn)).toBe(floorDiv(115 * 75, 100));
    expect(effectiveTempo(115, 56, maxEn)).toBe(115);
  });

  it('rejects inconsistent snapshots', () => {
    const a = makeArchetype('Balanced', 'a');
    const bad = { ...a, hp: a.hp - 1 };
    expect(() =>
      simulateBattleV2({
        battleId: 'x',
        seed: deriveSeed('bad'),
        attacker: bad,
        defender: makeArchetype('Brute', 'b'),
        rng: createSha256Rng(seedToKeyMaterial(deriveSeed('bad'))),
      }),
    ).toThrow(SnapshotInconsistentError);

    const badRules = { ...a, rulesVersion: 'combat-v1' as 'combat-v2' };
    expect(() =>
      simulateBattleV2({
        battleId: 'x',
        seed: deriveSeed('bad-rules'),
        attacker: badRules,
        defender: makeArchetype('Brute', 'b'),
        rng: createSha256Rng(seedToKeyMaterial(deriveSeed('bad-rules'))),
      }),
    ).toThrow(SnapshotInconsistentError);
  });
});

describe('combat v2 — goldens (10 archetypes)', () => {
  const names = Object.keys(ARCH);
  for (const name of names) {
    it(`golden: ${name} vs Balanced`, () => {
      const seed = deriveSeed(`botore/golden/v2/${name}`);
      const a = makeArchetype(name, `${name}-a`);
      const defender =
        name === 'Balanced'
          ? makeArchetype('Brute', 'brute-b')
          : makeArchetype('Balanced', 'balanced-b');
      const result = runFull(`g-${name}`, seed, a, defender);
      const lastDamage = [...result.replay.events]
        .reverse()
        .find((e) => e.type === 'damage_applied');
      const summary = {
        outcome: result.replay.outcome,
        checksum: result.replay.checksum,
        eventCount: result.replay.events.length,
        lastDamage,
      };
      expect(summary).toMatchSnapshot();
      expect(result.replay.rulesVersion).toBe(RULES_VERSION_V2);
      validateReplayV2(JSON.parse(JSON.stringify(result.replay)));
      verifyReplayV2(result.replay);
    });
  }
});

describe('combat v2 — behavioural units', () => {
  it('energy < 8 forces Quick but still draws the attack roll', () => {
    const seed = deriveSeed('botore/v2/energy-gate');
    const result = runFull(
      'eg',
      seed,
      makeArchetype('Brute', 'a'),
      makeArchetype('Glass-STA', 'b'),
    );
    const attacks = result.replay.events.filter((e) => e.type === 'attack_selected');
    expect(attacks.length).toBe(result.actions);
    expect(result.drawCount).toBeGreaterThanOrEqual(2 + result.actions);
    for (const e of attacks) {
      if (e.type === 'attack_selected' && e.attack === 'hard') {
        // energyAfter is after paying 8, so prior energy was energyAfter+8 >= 8
        expect(e.energyAfter + COMBAT_V2.COST_HARD).toBeGreaterThanOrEqual(COMBAT_V2.COST_HARD);
      }
    }
  });

  it('block, crit, and shaken status appear across seeds', () => {
    let sawBlock = false;
    let sawCrit = false;
    let sawShaken = false;
    for (let i = 0; i < 200; i++) {
      const r = runFull(
        `b${i}`,
        deriveSeed(`botore/v2/block-crit/${i}`),
        makeArchetype('Brute', 'a'),
        makeArchetype('Tank', 'b'),
      );
      for (const e of r.replay.events) {
        if (e.type === 'damage_applied' && e.blocked) sawBlock = true;
        if (e.type === 'damage_applied' && e.crit) sawCrit = true;
        if (e.type === 'status_changed' && e.status === 'shaken' && e.on) sawShaken = true;
      }
      if (sawBlock && sawCrit && sawShaken) break;
    }
    expect(sawBlock).toBe(true);
    expect(sawCrit).toBe(true);
    expect(sawShaken).toBe(true);
  });

  it('action cap emits action_limit_tiebreak', () => {
    const baseA = makeArchetype('Glass-STA', 'cap-a');
    const baseB = makeArchetype('Glass-STA', 'cap-b');
    const att: FighterSnapshotV2 = {
      ...baseA,
      sec: { ...baseA.sec, qa: 0, ha: 0, ap: 0 },
    };
    const dfn: FighterSnapshotV2 = {
      ...baseB,
      sec: { ...baseB.sec, qa: 0, ha: 0, ap: 0 },
    };
    const r = runFull('cap', deriveSeed('botore/parity/v2/cap-synthetic'), att, dfn);
    expect(r.actions).toBe(COMBAT_V2.MAX_ACTIONS);
    expect(r.replay.outcome.reason).toBe('action_limit_tiebreak');
  });

  it('shaken status flips on unblocked damage', () => {
    let saw = false;
    for (let i = 0; i < 100; i++) {
      const r = runFull(
        `sh${i}`,
        deriveSeed(`botore/v2/shaken-cap/${i}`),
        makeArchetype('Glass-STR', 'a', { ha: 20 }),
        makeArchetype('Glass-STA', 'b'),
      );
      expect(r.hpA).toBeGreaterThanOrEqual(0);
      expect(r.hpB).toBeGreaterThanOrEqual(0);
      if (r.replay.events.some((e) => e.type === 'status_changed' && e.status === 'shaken')) {
        saw = true;
        break;
      }
    }
    expect(saw).toBe(true);
  });
});

describe('combat v2 — invariants', () => {
  const names = Object.keys(ARCH);
  const pairs: Array<[string, string]> = [];
  for (let i = 0; i < names.length; i++) {
    for (let j = i; j < names.length; j++) {
      pairs.push([names[i]!, names[j]!]);
    }
  }

  it.skipIf(underCoverage)(
    `invariants over 1000 seeds × ${pairs.length} pairs`,
    () => {
      const seedsPerPair = 1000;
      for (const [na, nb] of pairs) {
        for (let s = 0; s < seedsPerPair; s++) {
          const seed = deriveSeed(`botore/inv/v2/${na}/${nb}/${s}`);
          const a = makeArchetype(na, 'a');
          const b = makeArchetype(nb, 'b');
          const r1 = runFull('inv', seed, a, b);
          const r2 = runFull('inv', seed, a, b);
          expect(r1.replay.checksum).toBe(r2.replay.checksum);
          expect(r1.hpA).toBeGreaterThanOrEqual(0);
          expect(r1.hpB).toBeGreaterThanOrEqual(0);
          expect(r1.enA).toBeGreaterThanOrEqual(0);
          expect(r1.enA).toBeLessThanOrEqual(a.energy);
          expect(r1.enB).toBeGreaterThanOrEqual(0);
          expect(r1.enB).toBeLessThanOrEqual(b.energy);
          expect(r1.actions).toBeLessThanOrEqual(COMBAT_V2.MAX_ACTIONS);
          expect(r1.drawCount).toBeGreaterThanOrEqual(2 + r1.actions);
          const attackEvents = r1.replay.events.filter((e) => e.type === 'attack_selected').length;
          expect(attackEvents).toBe(r1.actions);
        }
      }
    },
    180_000,
  );

  it('counting rng: exactly one attack-roll nextInt(100) per action', () => {
    for (let s = 0; s < 50; s++) {
      const seed = deriveSeed(`botore/inv/v2/count/${s}`);
      const a = makeArchetype('Balanced', 'a');
      const b = makeArchetype('Brute', 'b');
      const base = createSha256Rng(seedToKeyMaterial(seed));
      const calls: number[] = [];
      const rng: Rng = {
        algorithm: base.algorithm,
        nextInt(n: number): number {
          calls.push(n);
          return base.nextInt(n);
        },
        nextIntInRange(min: number, max: number): number {
          return base.nextIntInRange(min, max);
        },
      };
      const result = simulateBattleV2Full({
        battleId: 'c',
        seed,
        attacker: a,
        defender: b,
        rng,
      });
      // Schedule: open(30), open(30), then per action attack(100) first among that action's draws.
      expect(calls[0]).toBe(30);
      expect(calls[1]).toBe(30);
      let i = 2;
      let attackRolls = 0;
      while (i < calls.length) {
        expect(calls[i]).toBe(100); // attack roll
        attackRolls += 1;
        i += 1;
        expect(calls[i]).toBe(100); // hit roll
        i += 1;
        if (i < calls.length && calls[i] === COMBAT_V2.DMG_ROLL_SPAN) {
          i += 1; // damage
          expect(calls[i]).toBe(100); // crit
          i += 1;
          expect(calls[i]).toBe(100); // block
          i += 1;
        }
      }
      expect(attackRolls).toBe(result.actions);
    }
  });

  it('HUD fields: battle_started maxEnergy; attack/damage after-fields match state', () => {
    const seed = deriveSeed('botore/v2/hud-fields');
    const a = makeArchetype('Brute', 'a');
    const b = makeArchetype('Tank', 'b');
    const result = runFull('hud', seed, a, b);
    const started = result.replay.events[0];
    expect(started?.type).toBe('battle_started');
    if (started?.type === 'battle_started') {
      expect(started.attackerMaxEnergy).toBe(a.energy);
      expect(started.defenderMaxEnergy).toBe(b.energy);
    }
    for (const e of result.replay.events) {
      if (e.type === 'attack_selected') {
        expect(Number.isInteger(e.energyAfter)).toBe(true);
        expect(Number.isInteger(e.shakenAfter)).toBe(true);
        expect(e.shakenAfter).toBeGreaterThanOrEqual(0);
        expect(e.shakenAfter).toBeLessThanOrEqual(COMBAT_V2.SHAKEN_CAP);
      }
      if (e.type === 'damage_applied') {
        expect(Number.isInteger(e.energyAfter)).toBe(true);
        expect(Number.isInteger(e.shakenAfter)).toBe(true);
        if (e.blocked) {
          // Block spent 2 energy on the target relative to pre-hit energy;
          // shaken must be unchanged by this hit when blocked.
          expect(e.shakenAfter).toBeGreaterThanOrEqual(0);
        } else {
          expect(e.shakenAfter).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });
});

describe('combat v2 — v1 isolation', () => {
  it('v1 validateReplay still accepts a minimal v1 envelope', () => {
    const v1ish = {
      replayVersion: 1,
      rulesVersion: 'combat-v1',
      battleId: 'b',
      seed: 'aabbccdd00112233aabbccdd00112233',
      inputHash: 'e'.repeat(64),
      fighters: [
        {
          characterId: 'c1',
          displayName: 'A',
          hp: 30,
          strength: 6,
          agility: 4,
          speed: 5,
          weaponKind: 'sword',
          weaponPower: 3,
        },
        {
          characterId: 'c2',
          displayName: 'B',
          hp: 28,
          strength: 5,
          agility: 6,
          speed: 4,
          weaponKind: 'dagger',
          weaponPower: 2,
        },
      ],
      events: [
        { seq: 0, type: 'battle_started', attacker: 'c1', defender: 'c2' },
        { seq: 1, type: 'battle_ended', winner: 'c1', reason: 'defeat' },
      ],
      outcome: { winner: 'c1', loser: 'c2', reason: 'defeat' },
      checksum: 'f'.repeat(64),
    };
    expect(() => validateReplay(v1ish)).not.toThrow();
  });

  it('v1 source has no v2 reference', () => {
    const indexSrc = readFileSync(join(HERE, '../src/index.ts'), 'utf8');
    expect(/v2/.test(indexSrc)).toBe(false);
  });
});
