/**
 * Design-capture / preview fixtures for Result overlay W–L + XP bar.
 * Never used as live server truth — E2 ranking rows own production W–L.
 */
import type { ConfirmedFightResult } from '../replay/confirmedResult';
import {
  loadDevCombatV2Parity18ConfirmedResult,
  loadDevGoldenConfirmedResult,
} from '../replay/loadDevReplay';
import { compileAnimationQueue } from '../replay-playback';
import type { BotFightRecordSnapshot } from './types';

export type ResultCaptureScenario =
  | 'victory-new-record'
  | 'victory'
  | 'defeat'
  /** Sealed parity case 0 — 18-action combat-v2 replay (ENG-5 AC6). */
  | 'combat-v2-18'
  /** Shield defender build + seek to first block frame (ART D2 still). */
  | 'combat-v2-shield-block';

export function parseResultCaptureScenario(
  raw: string | null | undefined,
): ResultCaptureScenario | null {
  const v = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (v === 'victory-new-record' || v === 'victory_new' || v === 'new-record') {
    return 'victory-new-record';
  }
  if (v === 'victory' || v === 'win') return 'victory';
  if (v === 'defeat' || v === 'loss') return 'defeat';
  if (
    v === 'combat-v2-18' ||
    v === 'combat_v2_18' ||
    v === 'combat-v2' ||
    v === 'v2-18' ||
    v === 'v2_18'
  ) {
    return 'combat-v2-18';
  }
  if (
    v === 'combat-v2-shield-block' ||
    v === 'combat_v2_shield_block' ||
    v === 'shield-block' ||
    v === 'shield_block' ||
    v === 'v2-shield-block'
  ) {
    return 'combat-v2-shield-block';
  }
  return null;
}

/**
 * Design-capture: land the first shield-block pop on the defender (paused).
 */
export function combatV2ShieldBlockSeekProgress(): number {
  const base = loadDevCombatV2Parity18ConfirmedResult();
  const queue = compileAnimationQueue(base.replay);
  const nearId = base.replay.fighters[0]!.characterId;
  const farId = base.replay.fighters[1]!.characterId;
  const blockIdx = queue.findIndex(
    (cmd) =>
      cmd.kind === 'damage_pop' && cmd.blocked && (cmd.target === nearId || cmd.target === farId),
  );
  if (blockIdx < 0) return 0.35;
  let attackIdx = blockIdx;
  while (attackIdx > 0 && queue[attackIdx]?.kind !== 'attack_tag') attackIdx -= 1;
  const cueSeq = Math.min(queue.length, attackIdx + 2);
  return Math.min(0.99, cueSeq / Math.max(queue.length, 1));
}

/**
 * Design-capture only — sealed golden replay with player-POV outcome forced for
 * victory/defeat Result overlay stills (action band evidence). Not live truth.
 */
export function confirmedResultForResultCapture(
  scenario: ResultCaptureScenario,
): ConfirmedFightResult {
  if (scenario === 'combat-v2-shield-block') {
    const base = loadDevCombatV2Parity18ConfirmedResult();
    return {
      ...base,
      source: 'server',
      serverConfirmed: true,
      xpAwarded: 24,
      coinsAwarded: 20,
      coinBalance: 220,
      allowancesRemaining: 1,
      utcDay: '2026-11-18',
      persistence: 'persisted',
      newRecord: null,
      label: 'CONFIRMED',
      builds: {
        ...base.builds,
        defender: {
          ...base.builds.defender,
          weapon: 'weapon_shield',
          soundTags: ['chassis.light', 'weapon.shield'],
        },
      },
    };
  }
  if (scenario === 'combat-v2-18') {
    const base = loadDevCombatV2Parity18ConfirmedResult();
    return {
      ...base,
      source: 'server',
      serverConfirmed: true,
      xpAwarded: 24,
      coinsAwarded: 20,
      coinBalance: 220,
      allowancesRemaining: 1,
      utcDay: '2026-11-18',
      persistence: 'persisted',
      newRecord: null,
      label: 'CONFIRMED',
    };
  }
  const base = loadDevGoldenConfirmedResult(0);
  const fighters = base.replay.fighters;
  const playerId = fighters[0]?.characterId ?? 'player-hero';
  const opponentId = fighters[1]?.characterId ?? 'opp-1';
  const isDefeat = scenario === 'defeat';
  const winner = isDefeat ? opponentId : playerId;
  const loser = isDefeat ? playerId : opponentId;
  return {
    ...base,
    // Capture stills need XP / plate reviewable like a confirmed fight.
    source: 'server',
    serverConfirmed: true,
    xpAwarded: isDefeat ? 8 : 24,
    coinsAwarded: isDefeat ? 10 : 20,
    coinBalance: isDefeat ? 210 : 220,
    // D10 Result mockup: "Fights remaining: 1"
    allowancesRemaining: 1,
    utcDay: '2026-11-18',
    persistence: 'persisted',
    newRecord: scenario === 'victory-new-record' ? true : null,
    outcome: { reason: 'defeat', winner, loser },
    label: 'CONFIRMED',
  };
}

/** Fixture snapshots matching apk-2026-11-18 D10 Result mockup numbers. */
export function resultCaptureRecord(scenario: ResultCaptureScenario): BotFightRecordSnapshot {
  if (scenario === 'defeat') {
    return {
      wins: 11,
      losses: 7,
      level: 4,
      // Design-capture ToTT / Result stills — same streak figure as D10 review pack.
      streakEndedAt: 3,
      xpBarOldRatio: 0.56,
      xpBarNewRatio: 0.64,
    };
  }
  if (scenario === 'victory-new-record') {
    return {
      wins: 13,
      losses: 6,
      level: 4,
      bestWinStreak: 3,
      xpBarOldRatio: 0.56,
      xpBarNewRatio: 0.78,
    };
  }
  // d10-fight-end-result.png — Record 13W – 6L · Best win streak 3 · Level 4
  return {
    wins: 13,
    losses: 6,
    level: 4,
    bestWinStreak: 3,
    xpBarOldRatio: 0.56,
    xpBarNewRatio: 0.78,
  };
}
