import { describe, it, expect } from 'vitest';
import { compileAnimationQueue } from '../src/replay-playback';
import {
  ACTIVE_ENVIRONMENT_ASSET_VERSION,
  ENVIRONMENT_LAYER_Z,
  fxCueSiblingZ,
  fxRendersAboveFloor,
} from '../src/arena';
import { startPlacement } from '../src/arena/scenePlacement';
import { assembleBot } from '../src/assembler/assemble';
import { kitLayerAnchorLeft } from '../src/assembler/kitMath';
import { ACTIVE_WORKSHOP_FRAME_ASSET_VERSION } from '../src/assembler/workshopFramePin';
import {
  applyAnimationCommand,
  assemblerLoadoutFromBuild,
  confirmedResultFromDevReplay,
  confirmedResultFromFightResponse,
  confirmedResultFromFightSuccess,
  ConfirmedResultIntegrityError,
  initialPlaybackUi,
  initialPresentationState,
  loadDevGoldenConfirmedResult,
  normalizeHpAfter,
  pauseState,
  playbackUiAfterAdvance,
  progressFromPosition,
  replayContentFits,
  replayIdentityFingerprint,
  reservedReplayChromeHeight,
  DEFAULT_REPLAY_CHROME,
  isServerPlaybackReady,
  resolveFirstRunConfirmedResult,
  resolvePlaybackMedia,
  resolveSessionConfirmedResult,
  restartState,
  resumeState,
  sealedBuildsForDevReplay,
  stageViewportFromPlayer,
  togglePlayState,
  tryConfirmedResultFromFight,
} from '../src/replay';
import type { FightComputeResponse } from '@botore/contracts';
import type { FightSuccess } from '../src/fight/request/types';
import { loadDevCombatV2Parity18ConfirmedResult } from '../src/replay/loadDevReplay';

describe('F10 canonical replay determinism', () => {
  it('same golden fixture yields identical fingerprint on repeat', () => {
    const a = loadDevGoldenConfirmedResult(0);
    const b = loadDevGoldenConfirmedResult(0);
    expect(replayIdentityFingerprint(a.replay)).toBe(replayIdentityFingerprint(b.replay));
    expect(a.replay.checksum).toBe(b.replay.checksum);
    expect(compileAnimationQueue(a.replay)).toEqual(compileAnimationQueue(b.replay));
  });

  it('labels DEV fixtures and never invents XP / allowances', () => {
    const result = loadDevGoldenConfirmedResult(0);
    expect(result.label).toBe('DEV');
    expect(result.serverConfirmed).toBe(false);
    expect(result.xpAwarded).toBeNull();
    expect(result.allowancesRemaining).toBeNull();
    expect(result.outcome).toEqual(result.replay.outcome);
  });
});

describe('F10 stored builds drive assembler (not scene paintAlias)', () => {
  it('DEV sealed builds use explicit paints opposite illustrative scene aliases', () => {
    const result = loadDevGoldenConfirmedResult(0);
    // Scene near=oxide/crimson, far=petrol/cobalt — sealed builds are inverted.
    expect(result.builds.attacker.paint).toBe('paint-cobalt');
    expect(result.builds.defender.paint).toBe('paint-crimson');
    const near = assemblerLoadoutFromBuild(result.builds.attacker);
    const far = assemblerLoadoutFromBuild(result.builds.defender);
    expect(near.paint).toBe('paint-cobalt');
    expect(far.paint).toBe('paint-crimson');
    expect(near.weapon).toBe(`weapon-${result.replay.fighters[0].weaponKind}`);
    expect(far.weapon).toBe(`weapon-${result.replay.fighters[1].weaponKind}`);
  });

  it('different saved paints produce different assembler loadouts', () => {
    const base = loadDevGoldenConfirmedResult(0);
    const petrolAttacker = sealedBuildsForDevReplay(
      base.replay.fighters as Parameters<typeof sealedBuildsForDevReplay>[0],
    );
    const oxideAttacker = {
      attacker: { ...petrolAttacker.attacker, paint: 'paint-crimson' as const },
      defender: { ...petrolAttacker.defender, paint: 'paint-cobalt' as const },
    };
    expect(assemblerLoadoutFromBuild(petrolAttacker.attacker).paint).toBe('paint-cobalt');
    expect(assemblerLoadoutFromBuild(oxideAttacker.attacker).paint).toBe('paint-crimson');
    expect(assemblerLoadoutFromBuild(oxideAttacker.defender).paint).toBe('paint-cobalt');
  });

  it('older stored media pin is unavailable — not silently substituted', () => {
    const base = loadDevGoldenConfirmedResult(0);
    const historical = confirmedResultFromDevReplay(base.replay, {
      environmentVersion: 'environment-v000',
      kitVersion: ACTIVE_WORKSHOP_FRAME_ASSET_VERSION,
      atlasVersions: { attacker: 'v1', defender: 'v1' },
    });
    const media = resolvePlaybackMedia(historical);
    expect(media.usesStoredVersions).toBe(true);
    expect(media.assetsAvailable).toBe(false);
    expect(media.environmentVersion).toBe('environment-v000');
    expect(media.environmentVersion).not.toBe(ACTIVE_ENVIRONMENT_ASSET_VERSION);
    expect(media.unavailableReason).toMatch(/environment-v000/);
  });

  it('active matching pins remain available', () => {
    const result = loadDevGoldenConfirmedResult(0);
    const media = resolvePlaybackMedia(result);
    expect(media.assetsAvailable).toBe(true);
    expect(media.environmentVersion).toBe(ACTIVE_ENVIRONMENT_ASSET_VERSION);
    expect(media.kitVersion).toBe(ACTIVE_WORKSHOP_FRAME_ASSET_VERSION);
  });
});

describe('F10 FX hierarchy above floor', () => {
  it('places dodge/defeat/hit FX sibling z above opaque floor', () => {
    expect(ENVIRONMENT_LAYER_Z.floor).toBe(10);
    expect(fxCueSiblingZ('dodge')).toBe(ENVIRONMENT_LAYER_Z.dodgeFx);
    expect(fxCueSiblingZ('defeat')).toBe(ENVIRONMENT_LAYER_Z.defeatFx);
    expect(fxCueSiblingZ('hit')).toBe(ENVIRONMENT_LAYER_Z.hitFx);
    expect(fxRendersAboveFloor('dodge')).toBe(true);
    expect(fxRendersAboveFloor('defeat')).toBe(true);
    expect(fxRendersAboveFloor('hit')).toBe(true);
    expect(fxCueSiblingZ('dodge')).toBeGreaterThan(ENVIRONMENT_LAYER_Z.floor);
    expect(fxCueSiblingZ('hit')).toBeGreaterThan(ENVIRONMENT_LAYER_Z.nearActor);
  });
});

describe('F10 stage layout reserves chrome', () => {
  it('short player viewport keeps stage below reserved chrome (no whole-height consume)', () => {
    const playerW = 300;
    const playerH = 280;
    const reserved = reservedReplayChromeHeight(DEFAULT_REPLAY_CHROME, { showResult: true });
    const stage = stageViewportFromPlayer(playerW, playerH, reserved);
    expect(reserved).toBeGreaterThan(100);
    expect(stage.height).toBe(playerH - reserved);
    expect(stage.height).toBeLessThan(playerH);
    expect(stage.height + reserved).toBe(playerH);
    expect(replayContentFits(360, 560, DEFAULT_REPLAY_CHROME, { showResult: true })).toBe(true);
    expect(replayContentFits(300, 280, DEFAULT_REPLAY_CHROME, { showResult: true })).toBe(
      stage.height >= 48,
    );
  });
});

describe('F10 playback pause / progress / restart', () => {
  it('toggle/pause/resume and restart freeze and advance progress without recomputing fight', () => {
    const total = 10;
    let state = initialPlaybackUi(total);
    expect(state.playing).toBe(false);
    expect(state.progress).toBe(0);

    state = resumeState(state);
    expect(state.playing).toBe(true);

    state = playbackUiAfterAdvance(state, 4);
    expect(state.commandIndex).toBe(4);
    expect(state.progress).toBe(progressFromPosition(4, total));
    expect(state.playing).toBe(true);

    state = pauseState(state);
    expect(state.playing).toBe(false);
    expect(state.commandIndex).toBe(4);

    state = togglePlayState(state);
    expect(state.playing).toBe(true);
    expect(state.commandIndex).toBe(4);

    const fingerprintBefore = loadDevGoldenConfirmedResult(0).replay.checksum;
    state = restartState(total);
    expect(state.playing).toBe(true);
    expect(state.commandIndex).toBe(0);
    expect(state.progress).toBe(0);
    expect(loadDevGoldenConfirmedResult(0).replay.checksum).toBe(fingerprintBefore);
  });
});

describe('F10 event-driven FX binding', () => {
  it('spawns hit/dodge/defeat FX only from matching animation commands', () => {
    const result = loadDevGoldenConfirmedResult(0);
    const nearId = result.replay.fighters[0].characterId;
    const farId = result.replay.fighters[1].characterId;
    const maxHp = { near: result.replay.fighters[0].hp, far: result.replay.fighters[1].hp };
    let state = initialPresentationState(nearId, farId);

    state = applyAnimationCommand(state, { kind: 'turn_banner', actor: nearId }, 1, maxHp);
    expect(state.activeFx).toEqual([]);

    state = applyAnimationCommand(
      state,
      { kind: 'attack_anim', actor: nearId, attack: 'weapon', heavyPhase: 'strike' },
      2,
      maxHp,
    );
    expect(state.activeFx).toEqual([]);
    expect(state.near.motionPose).toBe('heavy_attack');

    state = applyAnimationCommand(state, { kind: 'dodge_anim', actor: farId }, 3, maxHp);
    expect(state.activeFx).toEqual([{ family: 'dodge', targetSlot: 'far', cueKey: 'dodge-3' }]);
    expect(state.far.motionPose).toBe('dodge');

    state = applyAnimationCommand(
      state,
      { kind: 'damage_pop', target: farId, amount: 5, hpAfter: maxHp.far - 5 },
      4,
      maxHp,
    );
    expect(state.activeFx[0]?.family).toBe('hit');
    expect(state.activeFx[0]?.targetSlot).toBe('contact');
    expect(state.far.motionPose).toBe('hit');
    expect(state.hp.far).toBeCloseTo(normalizeHpAfter(maxHp.far - 5, maxHp.far));

    state = applyAnimationCommand(state, { kind: 'defeat_anim', characterId: farId }, 5, maxHp);
    expect(state.activeFx[0]?.family).toBe('defeat');
    expect(state.far.motionPose).toBe('defeat');

    const queue = compileAnimationQueue(result.replay);
    const hasDamagePop = queue.some((c) => c.kind === 'damage_pop');
    const hasDodgeFx = queue.some(
      (c) => c.kind === 'dodge_anim' || (c.kind === 'motion_beat' && c.fxFamily === 'dodge'),
    );
    const hasDefeatFx = queue.some(
      (c) => c.kind === 'defeat_anim' || (c.kind === 'motion_beat' && c.fxFamily === 'defeat'),
    );
    // Golden may or may not include each family; when present they stay event-driven.
    expect(hasDamagePop || hasDodgeFx || hasDefeatFx).toBe(true);
  });
});

describe('confirmed result integrity + server mapping', () => {
  it('copies XP/outcome from FightComputeResponse and verifies envelope', () => {
    const base = loadDevGoldenConfirmedResult(0);
    const response = {
      battleId: base.replay.battleId,
      status: 'completed',
      rulesVersion: base.replay.rulesVersion,
      seed: base.replay.seed,
      outcome: {
        winner: base.replay.outcome.winner,
        reason: base.replay.outcome.reason,
      },
      replay: base.replay,
      replayChecksum: base.replay.checksum,
      xpAwarded: 2,
      loadoutVersionIds: {
        attacker: '22222222-2222-4222-8222-222222222222',
        defender: '33333333-3333-4333-8333-333333333333',
      },
      atlasVersions: { attacker: 'v1', defender: 'v1' },
      allowancesRemaining: 1,
      utcDay: '2026-11-08',
      persistence: 'persisted',
      repeated: false,
      service: 'combat-v1',
    } as unknown as FightComputeResponse;

    const confirmed = confirmedResultFromFightResponse(response, base.builds);
    expect(confirmed.serverConfirmed).toBe(true);
    expect(confirmed.label).toBe('CONFIRMED');
    expect(confirmed.xpAwarded).toBe(2);
    expect(confirmed.allowancesRemaining).toBe(1);
    // Win with XP but no server record signal → no NEW RECORD stamp/cue.
    expect(confirmed.newRecord).toBeNull();
    expect(confirmed.builds.attacker.paint).toBe(base.builds.attacker.paint);
    const media = resolvePlaybackMedia(confirmed);
    expect(media.usesStoredVersions).toBe(true);
  });

  it('maps explicit server newRecord without inventing it from XP', () => {
    const base = loadDevGoldenConfirmedResult(0);
    const withRecord = {
      battleId: base.replay.battleId,
      status: 'completed',
      rulesVersion: base.replay.rulesVersion,
      seed: base.replay.seed,
      outcome: {
        winner: base.replay.outcome.winner,
        reason: base.replay.outcome.reason,
      },
      replay: base.replay,
      replayChecksum: base.replay.checksum,
      xpAwarded: 2,
      newRecord: true,
      loadoutVersionIds: {
        attacker: '22222222-2222-4222-8222-222222222222',
        defender: '33333333-3333-4333-8333-333333333333',
      },
      atlasVersions: { attacker: 'v1', defender: 'v1' },
      allowancesRemaining: 1,
      utcDay: '2026-11-08',
      persistence: 'persisted',
      repeated: false,
      service: 'combat-v1',
    } as unknown as FightComputeResponse;
    expect(confirmedResultFromFightResponse(withRecord, base.builds).newRecord).toBe(true);
  });

  it('rejects tampered checksum before confirmation', () => {
    const base = loadDevGoldenConfirmedResult(0);
    const tampered = {
      ...base.replay,
      checksum: '0'.repeat(64),
    };
    expect(() => confirmedResultFromDevReplay(tampered as typeof base.replay)).toThrow(
      ConfirmedResultIntegrityError,
    );
  });

  it('rejects mismatched battleId / checksum on FightSuccess', () => {
    const base = loadDevGoldenConfirmedResult(0);
    const fight: FightSuccess = {
      battleId: 'other-battle-id',
      status: 'completed',
      rulesVersion: 'combat-v1',
      seed: base.replay.seed,
      outcome: {
        winner: base.replay.outcome.winner,
        reason: base.replay.outcome.reason,
      },
      replay: base.replay,
      replayChecksum: base.replay.checksum,
      xpAwarded: 2,
      allowancesRemaining: 1,
      utcDay: '2026-11-09',
      repeated: false,
      persistence: 'persisted',
      loadoutVersionIds: {
        attacker: '22222222-2222-4222-8222-222222222222',
        defender: '33333333-3333-4333-8333-333333333333',
      },
      atlasVersions: { attacker: 'v1', defender: 'v1' },
      sealedBuilds: {
        attacker: base.builds.attacker,
        defender: base.builds.defender,
      },
      opponentId: 'opp-sir-bot',
      idempotencyKey: 'idem-test-key-01',
    };
    expect(() => confirmedResultFromFightSuccess(fight)).toThrow(ConfirmedResultIntegrityError);
  });

  it('maps F9 FightSuccess with sealed builds when envelope verifies', () => {
    const base = loadDevGoldenConfirmedResult(0);
    const fight: FightSuccess = {
      battleId: base.battleId,
      status: 'completed',
      rulesVersion: base.rulesVersion,
      seed: base.replay.seed,
      outcome: {
        winner: base.replay.outcome.winner,
        reason: base.replay.outcome.reason,
      },
      replay: base.replay,
      replayChecksum: base.replay.checksum,
      xpAwarded: 2,
      allowancesRemaining: 1,
      utcDay: '2026-11-09',
      repeated: false,
      persistence: 'persisted',
      loadoutVersionIds: {
        attacker: '22222222-2222-4222-8222-222222222222',
        defender: '33333333-3333-4333-8333-333333333333',
      },
      atlasVersions: { attacker: 'v1', defender: 'v1' },
      sealedBuilds: {
        attacker: { ...base.builds.attacker, paint: 'paint-cobalt' },
        defender: { ...base.builds.defender, paint: 'paint-crimson' },
      },
      opponentId: 'opp-sir-bot',
      idempotencyKey: 'idem-test-key-01',
    };
    const confirmed = confirmedResultFromFightSuccess(fight);
    expect(confirmed.serverConfirmed).toBe(true);
    expect(confirmed.xpAwarded).toBe(2);
    expect(confirmed.builds.attacker.paint).toBe('paint-cobalt');
    expect(confirmed.builds.defender.paint).toBe('paint-crimson');
    expect(resolveSessionConfirmedResult(fight)?.label).toBe('CONFIRMED');
  });

  it('falls back to DEV golden when FightSuccess replay is not sealed (standalone only)', () => {
    const prevAllow = process.env.EXPO_PUBLIC_ALLOW_DEV_SCAFFOLD;
    process.env.EXPO_PUBLIC_ALLOW_DEV_SCAFFOLD = '1';
    try {
      const scaffold: FightSuccess = {
        battleId: 'dev-battle',
        status: 'completed',
        rulesVersion: 'combat-v1',
        seed: '0'.repeat(64),
        outcome: { winner: 'player-hero', reason: 'defeat' },
        replay: { note: 'DEV scaffold — not sealed' },
        replayChecksum: 'dev-checksum',
        xpAwarded: 0,
        allowancesRemaining: 2,
        utcDay: '2026-11-09',
        repeated: false,
        persistence: 'persisted',
        loadoutVersionIds: { attacker: 'a', defender: 'b' },
        atlasVersions: { attacker: 'v1', defender: 'v1' },
        opponentId: 'opp',
        idempotencyKey: 'idem-dev',
      };
      const resolved = resolveSessionConfirmedResult(scaffold);
      expect(resolved?.label).toBe('DEV');
      expect(resolved?.serverConfirmed).toBe(false);
      expect(resolved?.xpAwarded).toBeNull();
      expect(resolved?.builds.attacker.paint).toBe('paint-cobalt');
      expect(resolveSessionConfirmedResult(null)?.label).toBe('DEV');
      expect(isServerPlaybackReady(scaffold)).toBe(false);
      expect(tryConfirmedResultFromFight(scaffold)).toBeNull();
    } finally {
      if (prevAllow === undefined) delete process.env.EXPO_PUBLIC_ALLOW_DEV_SCAFFOLD;
      else process.env.EXPO_PUBLIC_ALLOW_DEV_SCAFFOLD = prevAllow;
    }
  });

  it('falls back to DEV when FightSuccess lacks sealedBuilds (standalone only)', () => {
    const prevAllow = process.env.EXPO_PUBLIC_ALLOW_DEV_SCAFFOLD;
    process.env.EXPO_PUBLIC_ALLOW_DEV_SCAFFOLD = '1';
    try {
      const base = loadDevGoldenConfirmedResult(0);
      const fight: FightSuccess = {
        battleId: base.battleId,
        status: 'completed',
        rulesVersion: base.rulesVersion,
        seed: base.replay.seed,
        outcome: {
          winner: base.replay.outcome.winner,
          reason: base.replay.outcome.reason,
        },
        replay: base.replay,
        replayChecksum: base.replay.checksum,
        xpAwarded: 2,
        allowancesRemaining: 1,
        utcDay: '2026-11-09',
        repeated: false,
        persistence: 'persisted',
        loadoutVersionIds: { attacker: 'a', defender: 'b' },
        atlasVersions: { attacker: 'v1', defender: 'v1' },
        opponentId: 'opp',
        idempotencyKey: 'idem-no-builds',
      };
      const resolved = resolveSessionConfirmedResult(fight);
      expect(resolved?.label).toBe('DEV');
      expect(isServerPlaybackReady(fight)).toBe(false);
    } finally {
      if (prevAllow === undefined) delete process.env.EXPO_PUBLIC_ALLOW_DEV_SCAFFOLD;
      else process.env.EXPO_PUBLIC_ALLOW_DEV_SCAFFOLD = prevAllow;
    }
  });

  it('C3 first-run resolve refuses fixture fallback and keeps garage sealed builds', () => {
    expect(resolveFirstRunConfirmedResult(null).status).toBe('blocked');

    const scaffold: FightSuccess = {
      battleId: 'dev-battle',
      status: 'completed',
      rulesVersion: 'combat-v1',
      seed: '0'.repeat(64),
      outcome: { winner: 'player-hero', reason: 'defeat' },
      replay: { note: 'DEV scaffold — not sealed' },
      replayChecksum: 'dev-checksum',
      xpAwarded: 0,
      allowancesRemaining: 2,
      utcDay: '2026-11-09',
      repeated: false,
      persistence: 'persisted',
      loadoutVersionIds: { attacker: 'a', defender: 'b' },
      atlasVersions: { attacker: 'v1', defender: 'v1' },
      sealedBuilds: {
        attacker: {
          chassis: 'chassis-basic',
          paint: 'paint-oxide',
          weapon: 'weapon-axe',
          loadoutVersionId: 'garage-attacker',
          atlasVersion: 'v1',
        },
        defender: {
          chassis: 'chassis-basic',
          paint: 'paint-petrol',
          weapon: 'weapon-sword',
          loadoutVersionId: 'garage-defender',
          atlasVersion: 'v1',
        },
      },
      opponentId: 'opp',
      idempotencyKey: 'idem-dev',
    };
    const blocked = resolveFirstRunConfirmedResult(scaffold);
    expect(blocked.status).toBe('blocked');
    if (blocked.status === 'blocked') {
      expect(blocked.reason).toBe('invalid_replay');
    }

    const base = loadDevGoldenConfirmedResult(0);
    const live: FightSuccess = {
      battleId: base.battleId,
      status: 'completed',
      rulesVersion: base.rulesVersion,
      seed: base.replay.seed,
      outcome: {
        winner: base.replay.outcome.winner,
        reason: base.replay.outcome.reason,
      },
      replay: base.replay,
      replayChecksum: base.replay.checksum,
      xpAwarded: 2,
      allowancesRemaining: 1,
      utcDay: '2026-11-09',
      repeated: false,
      persistence: 'persisted',
      loadoutVersionIds: {
        attacker: '22222222-2222-4222-8222-222222222222',
        defender: '33333333-3333-4333-8333-333333333333',
      },
      atlasVersions: { attacker: 'v1', defender: 'v1' },
      sealedBuilds: {
        attacker: {
          chassis: 'chassis-basic',
          paint: 'paint-oxide',
          weapon: 'weapon-axe',
          loadoutVersionId: 'garage-attacker',
          atlasVersion: 'v1',
        },
        defender: {
          chassis: 'chassis-basic',
          paint: 'paint-petrol',
          weapon: 'weapon-sword',
          loadoutVersionId: 'garage-defender',
          atlasVersion: 'v1',
        },
      },
      opponentId: 'opp-sir-bot',
      idempotencyKey: 'idem-live-c3',
    };
    const ok = resolveFirstRunConfirmedResult(live);
    expect(ok.status).toBe('confirmed');
    if (ok.status === 'confirmed') {
      expect(ok.confirmed.serverConfirmed).toBe(true);
      expect(ok.confirmed.xpAwarded).toBe(2);
      expect(ok.confirmed.allowancesRemaining).toBe(1);
      expect(ok.confirmed.builds.attacker.paint).toBe('paint-oxide');
      expect(ok.confirmed.builds.attacker.weapon).toBe('weapon-axe');
      expect(ok.confirmed.builds.defender.paint).toBe('paint-petrol');
      // Must not silently swap to fixture cobalt/crimson.
      expect(ok.confirmed.builds.attacker.paint).not.toBe('paint-cobalt');
    }
    expect(isServerPlaybackReady(live)).toBe(true);
  });

  it('accepts sealed combat-v2 FightSuccess without DESIGN_CAPTURE / ALLOW_DEV_SCAFFOLD', () => {
    const prevCapture = process.env.EXPO_PUBLIC_DESIGN_CAPTURE;
    const prevScaffold = process.env.EXPO_PUBLIC_ALLOW_DEV_SCAFFOLD;
    delete process.env.EXPO_PUBLIC_DESIGN_CAPTURE;
    delete process.env.EXPO_PUBLIC_ALLOW_DEV_SCAFFOLD;
    try {
      const base = loadDevCombatV2Parity18ConfirmedResult();
      expect(base.replay.rulesVersion).toBe('combat-v2');
      const live: FightSuccess = {
        battleId: base.battleId,
        status: 'completed',
        rulesVersion: 'combat-v2',
        seed: base.replay.seed,
        outcome: {
          winner: base.replay.outcome.winner,
          reason: base.replay.outcome.reason,
        },
        replay: base.replay,
        replayChecksum: base.replay.checksum,
        xpAwarded: 2,
        allowancesRemaining: 2,
        utcDay: '2026-11-30',
        repeated: false,
        persistence: 'persisted',
        loadoutVersionIds: {
          attacker: '22222222-2222-4222-8222-222222222222',
          defender: '33333333-3333-4333-8333-333333333333',
        },
        atlasVersions: { attacker: 'v1', defender: 'v1' },
        sealedBuilds: {
          attacker: {
            chassis: 'chassis-basic',
            paint: 'paint-oxide',
            weapon: 'weapon-sword',
            loadoutVersionId: 'garage-attacker',
            atlasVersion: 'v1',
          },
          defender: {
            chassis: 'chassis-basic',
            paint: 'paint-petrol',
            weapon: 'weapon-axe',
            loadoutVersionId: 'garage-defender',
            atlasVersion: 'v1',
          },
        },
        opponentId: 'opp-sir-bot',
        idempotencyKey: 'idem-live-v2-c3',
      };

      expect(isServerPlaybackReady(live)).toBe(true);
      const confirmed = confirmedResultFromFightSuccess(live);
      expect(confirmed.rulesVersion).toBe('combat-v2');
      expect(confirmed.replay.rulesVersion).toBe('combat-v2');
      expect(confirmed.serverConfirmed).toBe(true);
      expect(confirmed.xpAwarded).toBe(2);

      const ok = resolveFirstRunConfirmedResult(live);
      expect(ok.status).toBe('confirmed');
      if (ok.status === 'confirmed') {
        expect(ok.confirmed.replay.rulesVersion).toBe('combat-v2');
      }
    } finally {
      if (prevCapture === undefined) delete process.env.EXPO_PUBLIC_DESIGN_CAPTURE;
      else process.env.EXPO_PUBLIC_DESIGN_CAPTURE = prevCapture;
      if (prevScaffold === undefined) delete process.env.EXPO_PUBLIC_ALLOW_DEV_SCAFFOLD;
      else process.env.EXPO_PUBLIC_ALLOW_DEV_SCAFFOLD = prevScaffold;
    }
  });

  it('blocked first-run copy stays human-readable (no protocol jargon)', () => {
    const blocked = resolveFirstRunConfirmedResult(null);
    expect(blocked.status).toBe('blocked');
    if (blocked.status === 'blocked') {
      expect(blocked.message).not.toMatch(/combat-v1|sealed|fixture|garage/i);
    }

    const scaffold: FightSuccess = {
      battleId: 'dev-battle',
      status: 'completed',
      rulesVersion: 'combat-v1',
      seed: '0'.repeat(64),
      outcome: { winner: 'player-hero', reason: 'defeat' },
      replay: { note: 'not a sealed replay' },
      replayChecksum: 'dev-checksum',
      xpAwarded: 0,
      allowancesRemaining: 2,
      utcDay: '2026-11-30',
      repeated: false,
      persistence: 'persisted',
      loadoutVersionIds: { attacker: 'a', defender: 'b' },
      atlasVersions: { attacker: 'v1', defender: 'v1' },
      sealedBuilds: {
        attacker: {
          chassis: 'chassis-basic',
          paint: 'paint-oxide',
          weapon: 'weapon-axe',
          loadoutVersionId: 'garage-attacker',
          atlasVersion: 'v1',
        },
        defender: {
          chassis: 'chassis-basic',
          paint: 'paint-petrol',
          weapon: 'weapon-sword',
          loadoutVersionId: 'garage-defender',
          atlasVersion: 'v1',
        },
      },
      opponentId: 'opp',
      idempotencyKey: 'idem-jargon',
    };
    const invalid = resolveFirstRunConfirmedResult(scaffold);
    expect(invalid.status).toBe('blocked');
    if (invalid.status === 'blocked') {
      expect(invalid.message).not.toMatch(/combat-v1|sealed|fixture|garage/i);
      expect(invalid.message).toMatch(/try again/i);
    }
  });
});

describe('F10 dual sealed bots + play advance (clip-safe left mirror)', () => {
  it('far sealed defender kit pivots stay inside actor box under per-layer left mirror', () => {
    const result = loadDevGoldenConfirmedResult(0);
    const placement = startPlacement();
    expect(placement.far.facing).toBe('left');
    const farLoadout = assemblerLoadoutFromBuild(result.builds.defender);
    expect(farLoadout.paint).toBe('paint-crimson');
    const nearLoadout = assemblerLoadoutFromBuild(result.builds.attacker);
    expect(nearLoadout.paint).toBe('paint-cobalt');
    expect(nearLoadout.paint).not.toBe(farLoadout.paint);

    const size = placement.far.size;
    const far = assembleBot({
      loadout: farLoadout,
      facing: 'left',
      placeholder: false,
    });
    expect(far.mirrored).toBe(true);
    const scale = size / far.canvas.width;
    for (const layer of far.layers) {
      if (layer.worldPivotX === undefined) continue;
      const left = kitLayerAnchorLeft(layer.worldPivotX, scale, size, true);
      expect(left).toBeGreaterThanOrEqual(0);
      expect(left).toBeLessThanOrEqual(size);
      // Parent scaleX:-1 would place this pivot outside the clip on Expo web.
      const parentMirrorLeft = layer.worldPivotX * scale;
      expect(left).not.toBe(parentMirrorLeft);
    }
  });

  it('Play advances through recorded hit/dodge commands without recomputing the fight', () => {
    const result = loadDevGoldenConfirmedResult(0);
    const queue = compileAnimationQueue(result.replay);
    const checksum = result.replay.checksum;
    expect(queue.some((c) => c.kind === 'damage_pop')).toBe(true);
    expect(queue.some((c) => c.kind === 'defeat_anim' || c.kind === 'damage_pop')).toBe(true);

    let ui = restartState(queue.length);
    expect(ui.playing).toBe(true);
    expect(ui.progress).toBe(0);

    const hitIndex = queue.findIndex((c) => c.kind === 'damage_pop');
    expect(hitIndex).toBeGreaterThan(0);
    ui = playbackUiAfterAdvance(ui, hitIndex + 1);
    expect(ui.playing).toBe(true);
    expect(ui.progress).toBeGreaterThan(0);
    expect(ui.commandIndex).toBe(hitIndex + 1);
    expect(loadDevGoldenConfirmedResult(0).replay.checksum).toBe(checksum);
  });
});
