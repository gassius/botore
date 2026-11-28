import { describe, it, expect } from 'vitest';
import { Value } from '@sinclair/typebox/value';
import {
  CreateBattleRequestSchema,
  BattleStartedResponseSchema,
  FightComputeResponseSchema,
  OpponentSchema,
  opponentToFighterSnapshot,
  BotLoadoutSchema,
  SaveBotLoadoutRequestSchema,
  BackendHealthSchema,
  CataloguePartSchema,
  AtlasManifestResponseSchema,
  CoreAttributesSchema,
  FighterSnapshotV2Schema,
  QuirkAttributesSchema,
  SecondaryAttributesSchema,
  StatProfileSchema,
} from '../src/index.js';

describe('API contracts', () => {
  it('accepts a valid battle request and rejects malformed payloads', () => {
    const ok = { opponentId: 'opponent-1' };
    expect(Value.Check(CreateBattleRequestSchema, ok)).toBe(true);
    for (const bad of [{}, { opponentId: '' }, { opponentId: 42 }, [], null, 'x']) {
      expect(Value.Check(CreateBattleRequestSchema, bad)).toBe(false);
    }
  });

  it('validates battle response shape (uuid, outcome, xp bounds)', () => {
    const ok = {
      battleId: '0b3f7c9e-1111-4222-8333-944455566677',
      status: 'completed',
      outcome: { winner: 'knight', reason: 'defeat' },
      xpAwarded: 2,
      replayChecksum: 'a'.repeat(64),
    };
    expect(Value.Check(BattleStartedResponseSchema, ok)).toBe(true);
    expect(Value.Check(BattleStartedResponseSchema, { ...ok, xpAwarded: 3 })).toBe(false);
    expect(Value.Check(BattleStartedResponseSchema, { ...ok, battleId: 'nope' })).toBe(false);
  });

  it('validates F3 fight response (full replay, persisted XP)', () => {
    const ok = {
      battleId: '0b3f7c9e-1111-4222-8333-944455566677',
      status: 'completed',
      rulesVersion: 'combat-v1',
      seed: 'ab'.repeat(16),
      outcome: { winner: 'player-hero', reason: 'defeat' },
      replay: {
        replayVersion: 1,
        rulesVersion: 'combat-v1',
        battleId: '0b3f7c9e-1111-4222-8333-944455566677',
        seed: 'ab'.repeat(16),
        inputHash: 'a'.repeat(64),
        fighters: [{}, {}],
        events: [{ type: 'battle_started' }],
        outcome: { winner: 'player-hero', loser: 'opp-sir-bot', reason: 'defeat' },
        checksum: 'b'.repeat(64),
      },
      replayChecksum: 'b'.repeat(64),
      xpAwarded: 2,
      loadoutVersionIds: {
        attacker: '0b3f7c9e-1111-4222-8333-944455566677',
        defender: '0b3f7c9e-2222-4333-8444-955566677788',
      },
      atlasVersions: { attacker: 'v1', defender: 'v1' },
      allowancesRemaining: 2,
      utcDay: '2026-11-08',
      persistence: 'persisted',
      repeated: false,
      service: 'combat-v1',
    };
    expect(Value.Check(FightComputeResponseSchema, ok)).toBe(true);
    expect(
      Value.Check(FightComputeResponseSchema, { ...ok, persistence: 'repeated', repeated: true }),
    ).toBe(true);
    expect(Value.Check(FightComputeResponseSchema, { ...ok, status: 'computed' })).toBe(false);
    expect(Value.Check(FightComputeResponseSchema, { ...ok, persistence: 'pending_f3' })).toBe(
      false,
    );
    expect(Value.Check(FightComputeResponseSchema, { ...ok, xpAwarded: 0 })).toBe(false);
    expect(
      Value.Check(FightComputeResponseSchema, { ...ok, coinsAwarded: 20, coinBalance: 220 }),
    ).toBe(true);
    expect(Value.Check(FightComputeResponseSchema, { ...ok, coinsAwarded: -1 })).toBe(false);
  });

  it('opponent schema rejects negative stats', () => {
    expect(
      Value.Check(OpponentSchema, {
        characterId: 'o1',
        displayName: 'O',
        hp: 10,
        strength: -1,
        agility: 1,
        speed: 1,
        weaponKind: 'sword',
        weaponPower: 1,
      }),
    ).toBe(false);
  });

  it('maps opponent → fighter snapshot', () => {
    const snap = opponentToFighterSnapshot({
      characterId: 'o1',
      displayName: 'One',
      hp: 12,
      strength: 3,
      agility: 4,
      speed: 5,
      weaponKind: 'axe',
      weaponPower: 2,
    });
    expect(snap).toEqual({
      characterId: 'o1',
      displayName: 'One',
      hp: 12,
      strength: 3,
      agility: 4,
      speed: 5,
      weaponKind: 'axe',
      weaponPower: 2,
    });
  });

  it('accepts proof catalogue part and bot loadout shapes', () => {
    expect(
      Value.Check(CataloguePartSchema, {
        partId: 'weapon-sword',
        slotKind: 'weapon',
        displayName: 'Sword',
        weaponKind: 'sword',
        weaponPower: 3,
        soundTags: ['weapon.sword'],
        mediaKey: 'parts/weapon-sword',
        isActive: true,
      }),
    ).toBe(true);

    expect(
      Value.Check(BotLoadoutSchema, {
        chassis: 'chassis-basic',
        paint: 'paint-crimson',
        weapon: 'weapon-sword',
        shield: null,
        drone: null,
        decals: [],
        soundTags: ['chassis.light', 'weapon.sword'],
      }),
    ).toBe(true);

    expect(
      Value.Check(SaveBotLoadoutRequestSchema, {
        characterId: 'player-hero',
        loadout: {
          chassis: 'chassis-basic',
          paint: 'paint-crimson',
          weapon: 'weapon-sword',
        },
        atlasVersion: 'v1',
      }),
    ).toBe(true);
  });

  it('accepts A4 shape slots on catalogue rows and loadouts', () => {
    expect(
      Value.Check(CataloguePartSchema, {
        partId: 'body-boiler',
        slotKind: 'body',
        displayName: 'Barrel boiler',
        weaponKind: null,
        weaponPower: null,
        soundTags: [],
        mediaKey: 'parts/body-boiler',
        isActive: true,
      }),
    ).toBe(true);

    const shapedLoadout = {
      chassis: 'chassis-basic',
      paint: 'paint-crimson',
      weapon: 'weapon-sword',
      shield: null,
      drone: null,
      decals: [],
      soundTags: ['chassis.light', 'weapon.sword'],
      head: 'head-welder',
      body: 'body-boiler',
      arms: 'arms-heavy',
      legs: 'legs-piston',
    };
    expect(Value.Check(BotLoadoutSchema, shapedLoadout)).toBe(true);
    expect(Value.Check(BotLoadoutSchema, { ...shapedLoadout, head: 42 })).toBe(false);

    expect(
      Value.Check(SaveBotLoadoutRequestSchema, {
        characterId: 'player-hero',
        loadout: {
          chassis: 'chassis-basic',
          paint: 'paint-crimson',
          weapon: 'weapon-sword',
          head: null,
          body: 'body-slab',
        },
      }),
    ).toBe(true);
  });

  it('validates backend health snapshot envelope', () => {
    expect(
      Value.Check(BackendHealthSchema, {
        status: 'ok',
        service: 'health',
        checks: { database: true },
        checked_at: '2026-11-08T00:00:00.000Z',
      }),
    ).toBe(true);
    expect(Value.Check(BackendHealthSchema, { status: 'nope', checks: {} })).toBe(false);
  });

  it('accepts published atlas manifest response and rejects final budgets', () => {
    const ok = {
      ok: true as const,
      version: 'v1',
      status: 'published' as const,
      publishedAt: '2026-11-08T00:00:00.000Z',
      budgetsFinal: false as const,
      manifest: { version: 'v1' },
      entries: [
        {
          assetKey: 'parts.chassis-basic.body',
          kind: 'image' as const,
          partId: 'chassis-basic',
          role: 'body',
          path: 'parts/chassis-basic/body.png',
          storagePath: 'v1/parts/chassis-basic/body.png',
          soundTags: ['chassis.light'],
        },
      ],
      bucket: 'atlas' as const,
      prefix: 'v1/',
    };
    expect(Value.Check(AtlasManifestResponseSchema, ok)).toBe(true);
    expect(Value.Check(AtlasManifestResponseSchema, { ...ok, budgetsFinal: true })).toBe(false);
    expect(Value.Check(AtlasManifestResponseSchema, { ...ok, status: 'draft' })).toBe(false);
  });

  it('validates combat-v2 FighterSnapshotV2 and related schemas', () => {
    const snap = {
      characterId: 'player-hero',
      displayName: 'Hero',
      rulesVersion: 'combat-v2' as const,
      core: { str: 3, spd: 3, agi: 3, sta: 3 },
      sec: { qa: 50, ha: 44, ap: 32, bd: 44, dd: 32, rd: 44 },
      hp: 43,
      energy: 56,
      tempo: 115,
      weaponKind: 'sword' as const,
    };
    expect(Value.Check(FighterSnapshotV2Schema, snap)).toBe(true);
    expect(Value.Check(FighterSnapshotV2Schema, { ...snap, rulesVersion: 'combat-v1' })).toBe(
      false,
    );
    expect(Value.Check(CoreAttributesSchema, { ...snap.core, str: 11 })).toBe(false);
    expect(Value.Check(SecondaryAttributesSchema, { ...snap.sec, qa: 101 })).toBe(false);
    expect(Value.Check(QuirkAttributesSchema, { qa: 0, ha: -3, ap: 2, bd: 3, dd: 3, rd: 0 })).toBe(
      true,
    );
    expect(Value.Check(QuirkAttributesSchema, { qa: 4, ha: 0, ap: 0, bd: 0, dd: 0, rd: 0 })).toBe(
      false,
    );
    expect(Value.Check(StatProfileSchema, { core: { str: 1 }, sec: { ha: 16 } })).toBe(true);
  });

  it('CataloguePartSchema accepts parts with and without statProfile', () => {
    const base = {
      partId: 'weapon-sword',
      slotKind: 'weapon' as const,
      displayName: 'Sword',
      weaponKind: 'sword' as const,
      weaponPower: 3,
      soundTags: ['weapon.sword'],
      mediaKey: 'parts/weapon-sword',
      isActive: true,
    };
    expect(Value.Check(CataloguePartSchema, base)).toBe(true);
    expect(
      Value.Check(CataloguePartSchema, {
        ...base,
        statProfile: { sec: { qa: 3, ha: 3 } },
      }),
    ).toBe(true);
  });
});
