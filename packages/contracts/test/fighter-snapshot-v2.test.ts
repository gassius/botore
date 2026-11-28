import { describe, expect, it, expectTypeOf } from 'vitest';
import { Value } from '@sinclair/typebox/value';
import type { Static } from '@sinclair/typebox';
import type { FighterSnapshotV2 as ReplayFighterSnapshotV2 } from '@botore/replay';
import { deriveFighterV2 } from '@botore/domain';
import { EQUIPMENT_PROFILES } from '@botore/domain';
import { FighterSnapshotV2Schema } from '../src/index.js';

type ContractsSnap = Static<typeof FighterSnapshotV2Schema>;

describe('FighterSnapshotV2 contracts ↔ replay equality', () => {
  it('compile-time: contracts Static and replay type are mutually assignable', () => {
    // TypeBox Static is mutable; replay fields are readonly — assert mutual
    // assignability (the ENG-3 contract) rather than branded exact equality.
    expectTypeOf<ContractsSnap>().toMatchTypeOf<ReplayFighterSnapshotV2>();
    expectTypeOf<ReplayFighterSnapshotV2>().toMatchTypeOf<ContractsSnap>();
    const asContracts = (s: ReplayFighterSnapshotV2): ContractsSnap => s;
    const asReplay = (s: ContractsSnap): ReplayFighterSnapshotV2 => s;
    void asContracts;
    void asReplay;
  });

  it('runtime: deriveFighterV2 sample validates against contracts schema', () => {
    const sample = deriveFighterV2({
      characterId: 'player-hero',
      displayName: 'Hero',
      core: { str: 3, spd: 3, agi: 3, sta: 3 },
      equipment: [EQUIPMENT_PROFILES['weapon-sword']!],
      weaponKind: 'sword',
    });
    expect(Value.Check(FighterSnapshotV2Schema, sample)).toBe(true);
    const keys = Object.keys(sample).sort();
    expect(keys).toEqual(
      [
        'characterId',
        'core',
        'displayName',
        'energy',
        'hp',
        'rulesVersion',
        'sec',
        'tempo',
        'weaponKind',
      ].sort(),
    );
    // Replay-shaped object (same keys) also validates.
    const replayShaped: ReplayFighterSnapshotV2 = sample;
    expect(Value.Check(FighterSnapshotV2Schema, replayShaped)).toBe(true);
  });

  it('rejects wrong rulesVersion on both sides of the contract', () => {
    const sample = deriveFighterV2({
      characterId: 'player-hero',
      displayName: 'Hero',
      core: { str: 3, spd: 3, agi: 3, sta: 3 },
      equipment: [EQUIPMENT_PROFILES['weapon-sword']!],
      weaponKind: 'sword',
    });
    expect(Value.Check(FighterSnapshotV2Schema, { ...sample, rulesVersion: 'combat-v1' })).toBe(
      false,
    );
  });
});
