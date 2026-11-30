/**
 * Confirmed fight result / progression — only from server-confirmed data.
 * Prefer F9 `FightSuccess` / FightComputeResponse when present; otherwise DEV
 * golden fixtures. Never invent XP, allowances, or outcomes from art.
 */
import {
  ReplayValidationError,
  validateReplay,
  validateReplayV2,
  verifyReplay,
  verifyReplayV2,
  type BattleOutcome,
  type BattleReplay,
  type BattleReplayV2,
  type FighterSnapshot,
} from '@botore/replay';
import type { FightComputeResponse } from '@botore/contracts';
import { readServerNewRecordSignal } from '../audio/uiCueHelpers';
import type { FightSuccess } from '../fight/request/types';
import { ACTIVE_ENVIRONMENT_ASSET_VERSION } from '../arena/environmentPin';
import { ACTIVE_WORKSHOP_FRAME_ASSET_VERSION } from '../assembler/workshopFramePin';
import { playerFacingDisplayName } from '../identity/platformPlayerId';
import { sealedBuildsForDevReplay, type SealedFightBuilds } from './fighterLoadout';

export type ResultSource = 'server' | 'dev-fixture';

export interface HistoricalMediaVersions {
  readonly environmentVersion: string;
  readonly kitVersion: string;
  readonly atlasVersions?: {
    readonly attacker: string;
    readonly defender: string;
  };
  readonly loadoutVersionIds?: {
    readonly attacker: string;
    readonly defender: string;
  };
}

export interface ConfirmedFightResult {
  readonly source: ResultSource;
  /** Always true for server; DEV fixtures must set false and label UI. */
  readonly serverConfirmed: boolean;
  readonly battleId: string;
  readonly rulesVersion: string;
  readonly replayChecksum: string;
  readonly outcome: BattleOutcome;
  readonly xpAwarded: number | null;
  /** Server-confirmed coin award only — never invent client-side. */
  readonly coinsAwarded: number | null;
  /** Server-confirmed balance after award — null when omitted. */
  readonly coinBalance: number | null;
  readonly allowancesRemaining: number | null;
  readonly utcDay: string | null;
  readonly persistence: 'persisted' | 'repeated' | null;
  /**
   * Explicit server NEW RECORD signal when present.
   * `true` only when combat-v1 reports a real record; `null` when absent
   * (do not treat win/XP as a record).
   */
  readonly newRecord: boolean | null;
  readonly media: HistoricalMediaVersions;
  /** Authoritative sealed builds for assembler — not scene paint aliases. */
  readonly builds: SealedFightBuilds;
  /** Sealed combat-v1 or combat-v2 replay (rulesVersion discriminates). */
  readonly replay: BattleReplay | BattleReplayV2;
  readonly label: 'CONFIRMED' | 'DEV';
}

export class ConfirmedResultIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfirmedResultIntegrityError';
  }
}

function outcomeFromReplay(replay: { readonly outcome: BattleOutcome }): BattleOutcome {
  return replay.outcome;
}

function assertVerified(replay: BattleReplay | BattleReplayV2): void {
  try {
    if (replay.rulesVersion === 'combat-v2') {
      verifyReplayV2(replay as BattleReplayV2);
    } else {
      verifyReplay(replay as BattleReplay);
    }
  } catch (err) {
    if (err instanceof ReplayValidationError) {
      throw new ConfirmedResultIntegrityError(err.message);
    }
    throw err;
  }
}

/**
 * Validate a sealed replay for the response rulesVersion.
 * combat-v2 must use validateReplayV2 — v1 validateReplay rejects v2 event shapes
 * and was blocking Start Fight on hosted Dev after the combat-v2 flag flipped.
 */
export function validateSealedReplay(
  raw: unknown,
  rulesVersion: string,
): BattleReplay | BattleReplayV2 {
  try {
    const envelopeRules =
      raw !== null && typeof raw === 'object' && 'rulesVersion' in raw
        ? (raw as { rulesVersion?: unknown }).rulesVersion
        : undefined;
    if (rulesVersion === 'combat-v2' || envelopeRules === 'combat-v2') {
      return validateReplayV2(raw);
    }
    return validateReplay(raw);
  } catch (err) {
    if (err instanceof ReplayValidationError) {
      throw new ConfirmedResultIntegrityError(err.message);
    }
    throw err;
  }
}

function assertReplayEnvelope(
  replay: BattleReplay | BattleReplayV2,
  expected: { battleId: string; rulesVersion: string; replayChecksum: string },
): void {
  assertVerified(replay);
  if (replay.battleId !== expected.battleId) {
    throw new ConfirmedResultIntegrityError(
      `replay battleId mismatch: envelope=${replay.battleId} response=${expected.battleId}`,
    );
  }
  if (replay.rulesVersion !== expected.rulesVersion) {
    throw new ConfirmedResultIntegrityError(
      `replay rulesVersion mismatch: envelope=${replay.rulesVersion} response=${expected.rulesVersion}`,
    );
  }
  const checksum = expected.replayChecksum || replay.checksum;
  if (checksum !== replay.checksum) {
    throw new ConfirmedResultIntegrityError(
      `replay checksum mismatch: envelope=${replay.checksum} response=${checksum}`,
    );
  }
}

function buildsFromFightSuccess(fight: FightSuccess): SealedFightBuilds {
  if (!fight.sealedBuilds) {
    throw new ConfirmedResultIntegrityError(
      'sealedBuilds required — refuse scene-slot paint substitution for confirmed fights',
    );
  }
  return {
    attacker: {
      ...fight.sealedBuilds.attacker,
      loadoutVersionId:
        fight.sealedBuilds.attacker.loadoutVersionId ?? fight.loadoutVersionIds.attacker,
      atlasVersion: fight.sealedBuilds.attacker.atlasVersion ?? fight.atlasVersions.attacker,
    },
    defender: {
      ...fight.sealedBuilds.defender,
      loadoutVersionId:
        fight.sealedBuilds.defender.loadoutVersionId ?? fight.loadoutVersionIds.defender,
      atlasVersion: fight.sealedBuilds.defender.atlasVersion ?? fight.atlasVersions.defender,
    },
  };
}

/**
 * Build a confirmed result from a live FightComputeResponse.
 * Presentation must not alter outcome / XP / allowances.
 */
export function confirmedResultFromFightResponse(
  response: FightComputeResponse,
  builds?: SealedFightBuilds,
): ConfirmedFightResult {
  const replay = validateSealedReplay(response.replay, response.rulesVersion);
  assertReplayEnvelope(replay, {
    battleId: response.battleId,
    rulesVersion: response.rulesVersion,
    replayChecksum: response.replayChecksum,
  });
  return {
    source: 'server',
    serverConfirmed: true,
    battleId: response.battleId,
    rulesVersion: response.rulesVersion,
    replayChecksum: response.replayChecksum,
    outcome: outcomeFromReplay(replay),
    xpAwarded: response.xpAwarded,
    coinsAwarded: typeof response.coinsAwarded === 'number' ? response.coinsAwarded : null,
    coinBalance: typeof response.coinBalance === 'number' ? response.coinBalance : null,
    allowancesRemaining: response.allowancesRemaining,
    utcDay: response.utcDay,
    persistence: response.persistence,
    newRecord: readServerNewRecordSignal(response),
    media: {
      environmentVersion: ACTIVE_ENVIRONMENT_ASSET_VERSION,
      kitVersion: ACTIVE_WORKSHOP_FRAME_ASSET_VERSION,
      atlasVersions: response.atlasVersions,
      loadoutVersionIds: response.loadoutVersionIds,
    },
    builds:
      builds ??
      sealedBuildsForDevReplay(
        replay.fighters as unknown as readonly [FighterSnapshot, FighterSnapshot],
      ),
    replay,
    label: 'CONFIRMED',
  };
}

/**
 * Map F9 `FightSuccess` (combat-v1 / combat-v2 response) → confirmed presentation model.
 * Outcome comes from the sealed replay; XP/allowances from the server payload only.
 */
export function confirmedResultFromFightSuccess(fight: FightSuccess): ConfirmedFightResult {
  const replay = validateSealedReplay(fight.replay, fight.rulesVersion);
  assertReplayEnvelope(replay, {
    battleId: fight.battleId,
    rulesVersion: fight.rulesVersion,
    replayChecksum:
      fight.replayChecksum ||
      (typeof fight.replay === 'object' &&
      fight.replay !== null &&
      'checksum' in fight.replay &&
      typeof (fight.replay as { checksum: unknown }).checksum === 'string'
        ? (fight.replay as { checksum: string }).checksum
        : ''),
  });
  const loadoutVersionIds =
    typeof fight.loadoutVersionIds.attacker === 'string' &&
    typeof fight.loadoutVersionIds.defender === 'string'
      ? {
          attacker: fight.loadoutVersionIds.attacker,
          defender: fight.loadoutVersionIds.defender,
        }
      : undefined;
  const persistence =
    fight.persistence === 'persisted' || fight.persistence === 'repeated'
      ? fight.persistence
      : fight.repeated
        ? 'repeated'
        : 'persisted';
  return {
    source: 'server',
    serverConfirmed: true,
    battleId: fight.battleId,
    rulesVersion: fight.rulesVersion,
    replayChecksum: fight.replayChecksum || replay.checksum,
    outcome: outcomeFromReplay(replay),
    xpAwarded: fight.xpAwarded,
    coinsAwarded: typeof fight.coinsAwarded === 'number' ? fight.coinsAwarded : null,
    coinBalance: typeof fight.coinBalance === 'number' ? fight.coinBalance : null,
    allowancesRemaining: fight.allowancesRemaining,
    utcDay: fight.utcDay,
    persistence,
    newRecord: readServerNewRecordSignal(fight),
    media: {
      environmentVersion: ACTIVE_ENVIRONMENT_ASSET_VERSION,
      kitVersion: ACTIVE_WORKSHOP_FRAME_ASSET_VERSION,
      atlasVersions: fight.atlasVersions,
      ...(loadoutVersionIds ? { loadoutVersionIds } : {}),
    },
    builds: buildsFromFightSuccess(fight),
    replay,
    label: 'CONFIRMED',
  };
}

/**
 * DEV-only: wrap a sealed recorded replay from @botore/replay / golden fixtures.
 * XP / allowances stay null — never fake completed backend progression.
 */
export function confirmedResultFromDevReplay(
  replay: BattleReplay | BattleReplayV2,
  media?: Partial<HistoricalMediaVersions>,
  builds?: SealedFightBuilds,
): ConfirmedFightResult {
  assertVerified(replay);
  return {
    source: 'dev-fixture',
    serverConfirmed: false,
    battleId: replay.battleId,
    rulesVersion: replay.rulesVersion,
    replayChecksum: replay.checksum,
    outcome: outcomeFromReplay(replay),
    xpAwarded: null,
    coinsAwarded: null,
    coinBalance: null,
    allowancesRemaining: null,
    utcDay: null,
    persistence: null,
    newRecord: null,
    media: {
      environmentVersion: media?.environmentVersion ?? ACTIVE_ENVIRONMENT_ASSET_VERSION,
      kitVersion: media?.kitVersion ?? ACTIVE_WORKSHOP_FRAME_ASSET_VERSION,
      ...(media?.atlasVersions ? { atlasVersions: media.atlasVersions } : {}),
      ...(media?.loadoutVersionIds ? { loadoutVersionIds: media.loadoutVersionIds } : {}),
    },
    builds:
      builds ??
      sealedBuildsForDevReplay(
        replay.fighters as unknown as readonly [FighterSnapshot, FighterSnapshot],
      ),
    replay: replay as BattleReplay,
    label: 'DEV',
  };
}

export type PlaybackMediaResolution = {
  readonly environmentVersion: string;
  readonly kitVersion: string;
  readonly usesStoredVersions: boolean;
  /**
   * When false, historical pins are not present in the client pack —
   * do not silently render the active substitute as that historical fight.
   */
  readonly assetsAvailable: boolean;
  readonly unavailableReason: string | null;
};

/** Resolve which media pin to render. Historical fights must keep stored versions when present. */
export function resolvePlaybackMedia(result: ConfirmedFightResult): PlaybackMediaResolution {
  const environmentVersion = result.media.environmentVersion;
  const kitVersion = result.media.kitVersion;
  const usesStoredVersions =
    environmentVersion !== ACTIVE_ENVIRONMENT_ASSET_VERSION ||
    kitVersion !== ACTIVE_WORKSHOP_FRAME_ASSET_VERSION ||
    Boolean(result.media.atlasVersions) ||
    Boolean(result.media.loadoutVersionIds);

  const envOk = environmentVersion === ACTIVE_ENVIRONMENT_ASSET_VERSION;
  const kitOk = kitVersion === ACTIVE_WORKSHOP_FRAME_ASSET_VERSION;
  if (!envOk || !kitOk) {
    return {
      environmentVersion,
      kitVersion,
      usesStoredVersions: true,
      assetsAvailable: false,
      unavailableReason: !envOk
        ? `Historical environment ${environmentVersion} not packed (active ${ACTIVE_ENVIRONMENT_ASSET_VERSION})`
        : `Historical kit ${kitVersion} not packed (active ${ACTIVE_WORKSHOP_FRAME_ASSET_VERSION})`,
    };
  }

  return {
    environmentVersion,
    kitVersion,
    usesStoredVersions,
    assetsAvailable: true,
    unavailableReason: null,
  };
}

/**
 * Resolve a fight participant id to a player-facing bot display name.
 * Never returns raw character ids (e.g. `player-hero`), UUIDs, or checksums.
 */
export function fighterDisplayName(
  characterId: string | null | undefined,
  fighters: readonly Pick<FighterSnapshot, 'characterId' | 'displayName'>[] = [],
): string {
  if (!characterId) return playerFacingDisplayName(null);
  const match = fighters.find((f) => f.characterId === characterId);
  if (match) {
    // Prefer displayName; if it is itself an internal id, fall back to Pilot.
    return playerFacingDisplayName(match.displayName);
  }
  // Bare character ids are not player-facing labels.
  return playerFacingDisplayName(null);
}

/** Player-facing outcome line — display names only, never raw character ids. */
export function formatOutcomeLine(
  outcome: BattleOutcome,
  fighters: readonly Pick<FighterSnapshot, 'characterId' | 'displayName'>[] = [],
): string {
  if (outcome.reason === 'action_limit_tiebreak') {
    return outcome.winnerByTiebreak
      ? `Tiebreak → ${fighterDisplayName(outcome.winnerByTiebreak, fighters)}`
      : 'Action-limit draw';
  }
  return outcome.winner ? `Winner: ${fighterDisplayName(outcome.winner, fighters)}` : 'No winner';
}
