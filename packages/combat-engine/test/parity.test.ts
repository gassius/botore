import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createSha256Rng, seedToKeyMaterial } from '@botore/rng';
import { type BattleEventV2, type BattleOutcome, type FighterSnapshotV2 } from '@botore/replay';
import {
  COMBAT_V2,
  derivedMaxEnergy,
  derivedMaxHp,
  derivedTempo,
  simulateBattleV2Full,
} from '../src/v2.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(HERE, 'fixtures');

/** Dense fight loops under V8 coverage are ~2–4× slower and flaky vs fixed timeouts; unit job still runs them. */
const underCoverage = process.env['BOTORE_VITEST_COVERAGE'] === '1';

interface ParityCase {
  id: string;
  label: string;
  seed: string;
  attacker: FighterSnapshotV2;
  defender: FighterSnapshotV2;
  expected: {
    winner: string | null;
    winnerByTiebreak: string | null;
    actions: number;
    hpA: number;
    hpB: number;
    enA: number;
    enB: number;
    reason: string;
    drawCount: number;
    attackerMaxEnergy: number;
    defenderMaxEnergy: number;
    events: BattleEventV2[];
    checksum: string;
    outcome: BattleOutcome;
  };
}

interface ParityFixture {
  version: number;
  rulesVersion: string;
  count: number;
  cases: ParityCase[];
}

interface MatrixCell {
  winPct: number;
  median: number;
  timeoutPct: number;
  n: number;
}

interface MatrixFixture {
  version: number;
  n: number;
  rng: string;
  seedScheme: string;
  cells: Record<string, MatrixCell>;
}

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

function makeArchetype(name: string, characterId: string): FighterSnapshotV2 {
  const [stre, spd, agi, sta] = ARCH[name]!;
  const core = { str: stre, spd, agi, sta };
  const sec = { qa: 0, ha: 0, ap: 0, bd: 0, dd: 0, rd: 0 };
  for (const key of Object.keys(SEC_WEIGHTS) as (keyof typeof SEC_WEIGHTS)[]) {
    const [c, wStr, wSpd, wAgi, wSta] = SEC_WEIGHTS[key];
    sec[key] = clamp(0, 100, c + wStr * stre + wSpd * spd + wAgi * agi + wSta * sta);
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

/** Match scripts/combat-v2-parity/sim.py matrix_fight_seed. */
function matrixFightSeed(key: string, i: number): string {
  return createHash('sha256').update(`botore/matrix/v2/${key}/${i}`, 'utf8').digest('hex');
}

function loadParity(): ParityFixture {
  return JSON.parse(readFileSync(join(FIXTURES, 'parity-v2.json'), 'utf8')) as ParityFixture;
}

function loadMatrix(): MatrixFixture {
  return JSON.parse(readFileSync(join(FIXTURES, 'matrix-v2.json'), 'utf8')) as MatrixFixture;
}

function runMatrixCell(
  nameA: string,
  nameB: string,
  key: string,
  n: number,
): { winPct: number; median: number; timeoutPct: number } {
  const a = makeArchetype(nameA, 'a');
  const b = makeArchetype(nameB, 'b');
  let wins = 0;
  const lengths: number[] = [];
  let timeouts = 0;
  for (let i = 0; i < n; i++) {
    const aIsAtt = i % 2 === 0;
    const att = aIsAtt ? a : b;
    const dfn = aIsAtt ? b : a;
    const seed = matrixFightSeed(key, i);
    const result = simulateBattleV2Full({
      battleId: `m-${i}`,
      seed,
      attacker: att,
      defender: dfn,
      rng: createSha256Rng(seedToKeyMaterial(seed)),
    });
    lengths.push(result.actions);
    let w: string | null;
    if (result.replay.outcome.reason === 'action_limit_tiebreak') {
      timeouts += 1;
      w = result.replay.outcome.winnerByTiebreak;
    } else {
      w = result.replay.outcome.winner;
    }
    if (w === null) continue;
    if (aIsAtt) {
      if (w === att.characterId) wins += 1;
    } else if (w === dfn.characterId) {
      wins += 1;
    }
  }
  lengths.sort((x, y) => x - y);
  return {
    winPct: Math.round((1_000_000 * wins) / n) / 10_000,
    median: lengths[Math.floor(lengths.length / 2)]!,
    timeoutPct: Math.round((1_000_000 * timeouts) / n) / 10_000,
  };
}

describe('combat v2 — exact seed parity', () => {
  const fixture = loadParity();

  it(`has ≥200 cases (got ${fixture.count})`, () => {
    expect(fixture.count).toBeGreaterThanOrEqual(200);
    expect(fixture.cases.length).toBe(fixture.count);
    expect(fixture.rulesVersion).toBe('combat-v2');
  });

  it('every case matches exactly on events + checksum (0 mismatches)', () => {
    const mismatches: string[] = [];
    for (const c of fixture.cases) {
      const result = simulateBattleV2Full({
        battleId: c.id,
        seed: c.seed,
        attacker: c.attacker,
        defender: c.defender,
        rng: createSha256Rng(seedToKeyMaterial(c.seed)),
      });
      const exp = c.expected;
      const started = result.replay.events.find((e) => e.type === 'battle_started');
      if (started?.type !== 'battle_started') {
        mismatches.push(`${c.id} missing battle_started`);
        continue;
      }
      // maxEnergy must be computed from core.sta, not copied from snapshot.energy.
      expect(started.attackerMaxEnergy).toBe(derivedMaxEnergy(c.attacker.core.sta));
      expect(started.defenderMaxEnergy).toBe(derivedMaxEnergy(c.defender.core.sta));
      expect(started.attackerMaxEnergy).toBe(exp.attackerMaxEnergy);
      expect(started.defenderMaxEnergy).toBe(exp.defenderMaxEnergy);

      if (result.actions !== exp.actions) {
        mismatches.push(`${c.id} actions: ${result.actions} vs ${exp.actions}`);
        continue;
      }
      if (result.drawCount !== exp.drawCount) {
        mismatches.push(`${c.id} drawCount: ${result.drawCount} vs ${exp.drawCount}`);
        continue;
      }
      if (result.hpA !== exp.hpA || result.hpB !== exp.hpB) {
        mismatches.push(`${c.id} hp`);
        continue;
      }
      if (result.enA !== exp.enA || result.enB !== exp.enB) {
        mismatches.push(`${c.id} energy`);
        continue;
      }
      try {
        expect(result.replay.events).toEqual(exp.events);
      } catch {
        mismatches.push(`${c.id} events`);
        continue;
      }
      if (result.replay.checksum !== exp.checksum) {
        mismatches.push(`${c.id} checksum: ${result.replay.checksum} vs ${exp.checksum}`);
        continue;
      }
      try {
        expect(result.replay.outcome).toEqual(exp.outcome);
      } catch {
        mismatches.push(`${c.id} outcome`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('HUD after-fields on emitted events match engine state', () => {
    for (const c of fixture.cases.slice(0, 40)) {
      const result = simulateBattleV2Full({
        battleId: c.id,
        seed: c.seed,
        attacker: c.attacker,
        defender: c.defender,
        rng: createSha256Rng(seedToKeyMaterial(c.seed)),
      });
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
          expect(e.shakenAfter).toBeGreaterThanOrEqual(0);
          expect(e.shakenAfter).toBeLessThanOrEqual(COMBAT_V2.SHAKEN_CAP);
        }
      }
      expect(result.replay.events).toEqual(c.expected.events);
      expect(result.replay.checksum).toBe(c.expected.checksum);
    }
  });
});

describe('combat v2 — statistical matrix (TS engine)', () => {
  const matrix = loadMatrix();

  it('matrix-v2.json is present with 20k sha256-seeded cells', () => {
    expect(matrix.n).toBe(20_000);
    expect(matrix.rng).toBe('sha256-counter-v1');
    expect(matrix.seedScheme).toBe('sha256(botore/matrix/v2/{key}/{i})');
    expect(Object.keys(matrix.cells).length).toBe(90);
  });

  it.skipIf(underCoverage)(
    'reduced matrix (n=2000) within ±4 pp of reference via TS engine',
    () => {
      const errs: string[] = [];
      const medians: number[] = [];
      const timeouts: number[] = [];
      for (const [key, ref] of Object.entries(matrix.cells)) {
        const [a, b] = key.split('|') as [string, string];
        const cell = runMatrixCell(a, b, key, 2000);
        if (Math.abs(cell.winPct - ref.winPct) > 4.0) {
          errs.push(`${key}: ${cell.winPct} vs ${ref.winPct}`);
        }
        medians.push(cell.median);
        timeouts.push(cell.timeoutPct);
      }
      expect(errs).toEqual([]);
      expect(Math.max(...timeouts)).toBeLessThan(1);
      const mean = medians.reduce((x, y) => x + y, 0) / medians.length;
      expect(mean).toBeGreaterThanOrEqual(14);
      expect(mean).toBeLessThanOrEqual(24);
    },
    300_000,
  );

  it('matrix full (n=20000) within ±1.5 pp via TS engine — opt-in FULL_MATRIX=1', () => {
    if (process.env['FULL_MATRIX'] !== '1') {
      const medians = Object.values(matrix.cells).map((c) => c.median);
      const mean = medians.reduce((a, b) => a + b, 0) / medians.length;
      expect(mean).toBeGreaterThanOrEqual(17);
      expect(mean).toBeLessThanOrEqual(20);
      for (const c of Object.values(matrix.cells)) {
        expect(c.timeoutPct).toBeLessThan(1);
        expect(c.n).toBe(20_000);
      }
      return;
    }
    const errs: string[] = [];
    for (const [key, ref] of Object.entries(matrix.cells)) {
      const [a, b] = key.split('|') as [string, string];
      const cell = runMatrixCell(a, b, key, 20_000);
      if (Math.abs(cell.winPct - ref.winPct) > 1.5) {
        errs.push(`${key}: ${cell.winPct} vs ${ref.winPct}`);
      }
    }
    expect(errs).toEqual([]);
  }, 600_000);
});
