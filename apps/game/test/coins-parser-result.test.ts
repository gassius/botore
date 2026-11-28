import { describe, expect, it } from 'vitest';
import { parseCombatSuccess } from '../src/fight/request/parseCombatResponse';
import { buildResultCardModel } from '../src/result-overlay/resultCardModel';
import type { ConfirmedFightResult } from '../src/replay/confirmedResult';

const baseBody = {
  battleId: '0b3f7c9e-1111-4222-8333-944455566677',
  rulesVersion: 'combat-v1',
  seed: 'ab'.repeat(32),
  outcome: { winner: 'player-hero', reason: 'defeat' },
  replay: { checksum: 'c'.repeat(64) },
  replayChecksum: 'c'.repeat(64),
  xpAwarded: 2,
  allowancesRemaining: 1,
  utcDay: '2026-11-28',
  repeated: false,
  persistence: 'persisted',
  loadoutVersionIds: { attacker: null, defender: null },
  atlasVersions: { attacker: 'v1', defender: 'v1' },
};

function confirmedStub(
  overrides: Partial<ConfirmedFightResult> & {
    readonly serverConfirmed: boolean;
  },
): ConfirmedFightResult {
  const { serverConfirmed, ...rest } = overrides;
  return {
    source: serverConfirmed ? 'server' : 'dev-fixture',
    serverConfirmed,
    battleId: 'battle-1',
    rulesVersion: 'combat-v1',
    replayChecksum: 'c'.repeat(64),
    outcome: { reason: 'defeat', winner: 'player-hero', loser: 'opp-1' },
    xpAwarded: serverConfirmed ? 2 : null,
    coinsAwarded: serverConfirmed ? 20 : null,
    coinBalance: serverConfirmed ? 220 : null,
    allowancesRemaining: serverConfirmed ? 1 : null,
    utcDay: serverConfirmed ? '2026-11-28' : null,
    persistence: serverConfirmed ? 'persisted' : null,
    newRecord: null,
    media: { environmentVersion: 'v001', kitVersion: 'v002' },
    builds: {
      attacker: { chassis: 'chassis-basic', paint: 'paint-crimson', weapon: 'weapon-sword' },
      defender: { chassis: 'chassis-basic', paint: 'paint-cobalt', weapon: 'weapon-sword' },
    },
    replay: {
      battleId: 'battle-1',
      rulesVersion: 'combat-v1',
      checksum: 'c'.repeat(64),
      seed: '0',
      fighters: [
        { characterId: 'player-hero', displayName: 'Hero' },
        { characterId: 'opp-1', displayName: 'Opp' },
      ],
      events: [],
      outcome: { reason: 'defeat', winner: 'player-hero', loser: 'opp-1' },
    } as never,
    label: serverConfirmed ? 'CONFIRMED' : 'DEV',
    ...rest,
  };
}

describe('parseCombatSuccess coins fields', () => {
  it('accepts coinsAwarded/coinBalance only when numbers', () => {
    const withCoins = parseCombatSuccess(
      { ...baseBody, coinsAwarded: 20, coinBalance: 220 },
      { opponentId: 'opp-sir-bot', idempotencyKey: 'k1' },
    );
    expect(withCoins?.coinsAwarded).toBe(20);
    expect(withCoins?.coinBalance).toBe(220);

    const without = parseCombatSuccess(baseBody, {
      opponentId: 'opp-sir-bot',
      idempotencyKey: 'k1',
    });
    expect(without?.coinsAwarded).toBeUndefined();
    expect(without?.coinBalance).toBeUndefined();

    const bad = parseCombatSuccess(
      { ...baseBody, coinsAwarded: '20', coinBalance: '220' },
      { opponentId: 'opp-sir-bot', idempotencyKey: 'k1' },
    );
    expect(bad?.coinsAwarded).toBeUndefined();
    expect(bad?.coinBalance).toBeUndefined();
  });
});

describe('buildResultCardModel coinsAwarded', () => {
  it('includes coins only when server confirmed', () => {
    expect(buildResultCardModel(confirmedStub({ serverConfirmed: true })).coinsAwarded).toBe(20);
    expect(buildResultCardModel(confirmedStub({ serverConfirmed: false })).coinsAwarded).toBe(0);
  });
});
