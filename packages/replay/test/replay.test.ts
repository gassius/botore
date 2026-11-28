import { describe, it, expect } from 'vitest';
import {
  type BattleReplay,
  type BattleReplayV2,
  REPLAY_VERSION,
  canonicalJson,
  computeChecksum,
  computeChecksumV2,
  computeInputHashV2,
  sealReplay,
  sealReplayV2,
  validateReplay,
  validateReplayV2,
  verifyReplay,
  verifyReplayV2,
  ReplayValidationError,
} from '../src/index.js';

function sampleEnvelope(): Omit<BattleReplay, 'checksum'> {
  return {
    replayVersion: 1,
    rulesVersion: 'combat-v1',
    battleId: 'b-123',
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
      { seq: 1, type: 'turn_started', actor: 'c1' },
      { seq: 2, type: 'attack_selected', actor: 'c1', attack: 'weapon' },
      { seq: 3, type: 'damage_applied', target: 'c2', amount: 8, targetHpAfter: 20 },
      { seq: 4, type: 'battle_ended', winner: 'c1', reason: 'defeat' },
    ],
    outcome: { winner: 'c1', loser: 'c2', reason: 'defeat' },
  };
}

describe('replay package', () => {
  it('seals and verifies checksums', () => {
    const replay = sealReplay(sampleEnvelope());
    expect(() => verifyReplay(replay)).not.toThrow();
    const tampered = { ...replay, outcome: { ...replay.outcome, winner: 'c2' } };
    expect(() => verifyReplay(tampered as BattleReplay)).toThrow(ReplayValidationError);
  });

  it('checksum is order-stable under key reordering (canonical JSON)', () => {
    const env = sampleEnvelope();
    const reordered = JSON.parse(JSON.stringify(env)) as Record<string, unknown>;
    const keys = Object.keys(reordered).reverse();
    const rebuilt: Record<string, unknown> = {};
    for (const k of keys) rebuilt[k] = reordered[k];
    expect(canonicalJson(env)).toBe(canonicalJson(rebuilt));
    expect(computeChecksum(env)).toBe(computeChecksum(rebuilt as typeof env));
  });

  it('validates a well-formed replay', () => {
    const replay = sealReplay(sampleEnvelope());
    expect(() => validateReplay(JSON.parse(JSON.stringify(replay)))).not.toThrow();
  });

  it('rejects malformed payloads with precise issues', () => {
    expect(() => validateReplay('nope')).toThrow(ReplayValidationError);
    expect(() => validateReplay({})).toThrow(ReplayValidationError);
    const bad = sampleEnvelope() as unknown as Record<string, unknown>;
    bad['replayVersion'] = 99;
    bad['events'] = [];
    try {
      validateReplay(bad);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ReplayValidationError);
      const issues = (err as ReplayValidationError).issues.join(';');
      expect(issues).toContain('replayVersion');
      expect(issues).toContain('non-empty');
    }
  });

  it('enforces monotonic sequence numbers and event bookends', () => {
    const env = sampleEnvelope();
    const nonMonotonic = {
      ...env,
      events: [
        { seq: 0, type: 'battle_started' as const, attacker: 'c1', defender: 'c2' },
        { seq: 0, type: 'turn_started' as const, actor: 'c1' },
        { seq: 1, type: 'battle_ended' as const, winner: null, reason: 'defeat' as const },
      ],
    };
    try {
      validateReplay(nonMonotonic);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ReplayValidationError);
      expect((err as ReplayValidationError).issues.join(';')).toMatch(/monotonic/);
    }

    const noEnd = {
      ...env,
      events: env.events.filter((e) => e.type !== 'battle_ended'),
    };
    try {
      validateReplay(noEnd);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ReplayValidationError);
      expect((err as ReplayValidationError).issues.join(';')).toContain('battle_ended');
    }
  });

  it('REPLAY_VERSION stays 1', () => {
    expect(REPLAY_VERSION).toBe(1);
  });
});

function sampleV2Envelope(): Omit<BattleReplayV2, 'checksum'> {
  return {
    replayVersion: 1,
    rulesVersion: 'combat-v2',
    battleId: 'b-v2',
    seed: 'aabbccdd00112233aabbccdd00112233',
    inputHash: 'e'.repeat(64),
    fighters: [
      {
        characterId: 'c1',
        displayName: 'A',
        rulesVersion: 'combat-v2',
        core: { str: 3, spd: 3, agi: 3, sta: 3 },
        sec: { qa: 50, ha: 44, ap: 32, bd: 44, dd: 32, rd: 44 },
        hp: 43,
        energy: 56,
        tempo: 115,
        weaponKind: 'sword',
      },
      {
        characterId: 'c2',
        displayName: 'B',
        rulesVersion: 'combat-v2',
        core: { str: 8, spd: 1, agi: 1, sta: 2 },
        sec: { qa: 22, ha: 100, ap: 2, bd: 67, dd: 17, rd: 14 },
        hp: 42,
        energy: 48,
        tempo: 107,
        weaponKind: 'axe',
      },
    ],
    events: [
      {
        seq: 0,
        type: 'battle_started',
        attacker: 'c1',
        defender: 'c2',
        rulesVersion: 'combat-v2',
        attackerMaxEnergy: 56,
        defenderMaxEnergy: 48,
      },
      { seq: 1, type: 'turn_started', actor: 'c1', time: 12 },
      {
        seq: 2,
        type: 'attack_selected',
        actor: 'c1',
        attack: 'hard',
        energyAfter: 50,
        shakenAfter: 0,
      },
      {
        seq: 3,
        type: 'damage_applied',
        target: 'c2',
        amount: 11,
        targetHpAfter: 31,
        crit: false,
        blocked: false,
        energyAfter: 48,
        shakenAfter: 3,
      },
      { seq: 4, type: 'status_changed', actor: 'c2', status: 'shaken', on: true },
      { seq: 5, type: 'battle_ended', winner: 'c1', reason: 'defeat' },
    ],
    outcome: { winner: 'c1', loser: 'c2', reason: 'defeat' },
  };
}

describe('replay package — combat-v2', () => {
  it('validates a well-formed v2 replay with HUD after-fields', () => {
    const replay = sealReplayV2(sampleV2Envelope());
    expect(() => validateReplayV2(JSON.parse(JSON.stringify(replay)))).not.toThrow();
    expect(() => verifyReplayV2(replay)).not.toThrow();
  });

  it('rejects missing rulesVersion and missing HUD after-fields', () => {
    const badRules = sampleV2Envelope() as unknown as Record<string, unknown>;
    badRules['rulesVersion'] = 'combat-v1';
    expect(() => validateReplayV2(badRules)).toThrow(ReplayValidationError);

    const env = sampleV2Envelope();
    const events = env.events.map((e) => {
      if (e.type === 'attack_selected') {
        const { shakenAfter: _s, ...rest } = e;
        return rest;
      }
      return e;
    });
    expect(() => validateReplayV2({ ...env, events })).toThrow(ReplayValidationError);

    const noMax = sampleV2Envelope();
    const started = noMax.events[0] as Record<string, unknown>;
    delete started['attackerMaxEnergy'];
    expect(() => validateReplayV2(noMax)).toThrow(ReplayValidationError);
  });

  it('rejects unknown v2 event types', () => {
    const env = sampleV2Envelope();
    const events = [
      env.events[0]!,
      { seq: 1, type: 'nope' as 'turn_started', actor: 'c1', time: 0 },
      env.events[env.events.length - 1]!,
    ];
    expect(() => validateReplayV2({ ...env, events })).toThrow(ReplayValidationError);
  });

  it('v1 snapshot checksum path unchanged', () => {
    const env = sampleEnvelope();
    const a = computeChecksum(env);
    const b = computeChecksum(env);
    expect(a).toBe(b);
    expect(REPLAY_VERSION).toBe(1);
  });

  it('covers v2 validation error branches and checksum helpers', () => {
    expect(() => validateReplayV2(null)).toThrow(ReplayValidationError);
    expect(() => validateReplayV2('x')).toThrow(ReplayValidationError);

    const base = sampleV2Envelope();
    const badVersion = { ...base, replayVersion: 99 };
    expect(() => validateReplayV2(badVersion)).toThrow(ReplayValidationError);

    expect(() => validateReplayV2({ ...base, battleId: '' })).toThrow(ReplayValidationError);
    expect(() => validateReplayV2({ ...base, seed: 'ZZ' })).toThrow(ReplayValidationError);
    expect(() => validateReplayV2({ ...base, inputHash: 'nope' })).toThrow(ReplayValidationError);
    expect(() => validateReplayV2({ ...base, fighters: [base.fighters[0]] })).toThrow(
      ReplayValidationError,
    );
    expect(() => validateReplayV2({ ...base, events: [] })).toThrow(ReplayValidationError);

    const badFighter = {
      ...base,
      fighters: [{ not: 'a fighter' }, base.fighters[1]],
    };
    expect(() => validateReplayV2(badFighter)).toThrow(ReplayValidationError);

    const missingCore = {
      ...base,
      fighters: [
        { ...base.fighters[0], core: 'x' as unknown as (typeof base.fighters)[0]['core'] },
        base.fighters[1],
      ],
    };
    expect(() => validateReplayV2(missingCore)).toThrow(ReplayValidationError);

    const missingSec = {
      ...base,
      fighters: [
        { ...base.fighters[0], sec: null as unknown as (typeof base.fighters)[0]['sec'] },
        base.fighters[1],
      ],
    };
    expect(() => validateReplayV2(missingSec)).toThrow(ReplayValidationError);

    const badCoreInt = {
      ...base,
      fighters: [
        {
          ...base.fighters[0],
          core: { str: 1.5, spd: 3, agi: 3, sta: 3 },
          displayName: 1 as unknown as string,
          characterId: 1 as unknown as string,
          weaponKind: 1 as unknown as string,
          hp: 1.2,
        },
        base.fighters[1],
      ],
    };
    expect(() => validateReplayV2(badCoreInt)).toThrow(ReplayValidationError);

    const badSecInt = {
      ...base,
      fighters: [
        {
          ...base.fighters[0],
          sec: { ...base.fighters[0].sec, qa: 1.5 },
          rulesVersion: 'x' as 'combat-v2',
        },
        base.fighters[1],
      ],
    };
    expect(() => validateReplayV2(badSecInt)).toThrow(ReplayValidationError);

    const nonMono = {
      ...base,
      events: [
        base.events[0]!,
        { seq: 0, type: 'turn_started' as const, actor: 'c1', time: 1 },
        base.events[base.events.length - 1]!,
      ],
    };
    expect(() => validateReplayV2(nonMono)).toThrow(ReplayValidationError);

    const badStarted = {
      ...base,
      events: [
        {
          seq: 0,
          type: 'battle_started' as const,
          attacker: 'c1',
          defender: 'c2',
          rulesVersion: 'combat-v1' as 'combat-v2',
          attackerMaxEnergy: 56,
          defenderMaxEnergy: 48,
        },
        base.events[base.events.length - 1]!,
      ],
    };
    expect(() => validateReplayV2(badStarted)).toThrow(ReplayValidationError);

    const badTurn = {
      ...base,
      events: [
        base.events[0]!,
        { seq: 1, type: 'turn_started' as const, actor: 'c1', time: 1.5 as unknown as number },
        base.events[base.events.length - 1]!,
      ],
    };
    expect(() => validateReplayV2(badTurn)).toThrow(ReplayValidationError);

    const badAttack = {
      ...base,
      events: [
        base.events[0]!,
        {
          seq: 1,
          type: 'attack_selected' as const,
          actor: 'c1',
          attack: 'weapon' as 'quick',
          energyAfter: 1.5 as unknown as number,
          shakenAfter: 1.5 as unknown as number,
        },
        base.events[base.events.length - 1]!,
      ],
    };
    expect(() => validateReplayV2(badAttack)).toThrow(ReplayValidationError);

    const badAvoid = {
      ...base,
      events: [
        base.events[0]!,
        { seq: 1, type: 'avoided' as const, actor: 'c2', by: 'luck' as 'dodge' },
        base.events[base.events.length - 1]!,
      ],
    };
    expect(() => validateReplayV2(badAvoid)).toThrow(ReplayValidationError);

    const badDmg = {
      ...base,
      events: [
        base.events[0]!,
        {
          seq: 1,
          type: 'damage_applied' as const,
          target: 'c2',
          amount: 1.5 as unknown as number,
          targetHpAfter: 1,
          crit: 'yes' as unknown as boolean,
          blocked: 'no' as unknown as boolean,
          energyAfter: 1.5 as unknown as number,
          shakenAfter: 1.5 as unknown as number,
        },
        base.events[base.events.length - 1]!,
      ],
    };
    expect(() => validateReplayV2(badDmg)).toThrow(ReplayValidationError);

    const badStatus = {
      ...base,
      events: [
        base.events[0]!,
        {
          seq: 1,
          type: 'status_changed' as const,
          actor: 'c1',
          status: 'poison' as 'tired',
          on: 'yes' as unknown as boolean,
        },
        base.events[base.events.length - 1]!,
      ],
    };
    expect(() => validateReplayV2(badStatus)).toThrow(ReplayValidationError);

    const noStart = {
      ...base,
      events: [
        { seq: 0, type: 'turn_started' as const, actor: 'c1', time: 0 },
        base.events[base.events.length - 1]!,
      ],
    };
    expect(() => validateReplayV2(noStart)).toThrow(ReplayValidationError);

    const noEnd = {
      ...base,
      events: [base.events[0]!, { seq: 1, type: 'turn_started' as const, actor: 'c1', time: 0 }],
    };
    expect(() => validateReplayV2(noEnd)).toThrow(ReplayValidationError);

    const sealed = sealReplayV2(base);
    expect(() => verifyReplayV2(sealed)).not.toThrow();
    const tampered = { ...sealed, battleId: 'other' };
    expect(() => verifyReplayV2(tampered)).toThrow(ReplayValidationError);

    expect(computeInputHashV2(base.fighters).length).toBe(64);
    expect(computeChecksumV2(base).length).toBe(64);
  });
});
