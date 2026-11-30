/**
 * Load recorded golden replays for F10 until F9 live fight→replay wire lands.
 * Always labelled DEV — never presented as a completed backend confirmation.
 */
import { runGoldenBattle, goldenBattle } from '@botore/test-fixtures';
import {
  validateReplay,
  validateReplayV2,
  verifyReplay,
  verifyReplayV2,
  type BattleReplay,
  type BattleReplayV2,
} from '@botore/replay';
import sealedCombatV2Parity18 from '../../assets/replay-fixtures/combat-v2-parity-18-sealed.json';
import { confirmedResultFromDevReplay, type ConfirmedFightResult } from './confirmedResult';

export function loadDevGoldenConfirmedResult(index = 0): ConfirmedFightResult {
  const sealed = runGoldenBattle(goldenBattle(index));
  const replay = validateReplay(sealed);
  verifyReplay(replay);
  return confirmedResultFromDevReplay(replay);
}

/** Design-capture / ENG-5: sealed parity-v2 case 0 (18 actions). */
export function loadDevCombatV2Parity18ConfirmedResult(): ConfirmedFightResult {
  const replay = validateReplayV2(sealedCombatV2Parity18);
  verifyReplayV2(replay);
  return confirmedResultFromDevReplay(replay);
}

/** Determinism helper: same fixture index → identical checksum + event seqs. */
export function replayIdentityFingerprint(replay: BattleReplay | BattleReplayV2): string {
  const seqs = replay.events.map((e) => `${e.seq}:${e.type}`).join('|');
  return `${replay.checksum}::${seqs}`;
}
