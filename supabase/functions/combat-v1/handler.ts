/**
 * combat-v1 Edge Function request handler (F2 compute + F3 persist).
 *
 * Exported for Deno tests so the shipped Edge path is exercised without
 * spinning Deno.serve. Pure combat packages stay framework-neutral; this
 * file is the only Edge/Deno boundary (CSPRNG + HTTP + Supabase clients).
 *
 * Persistence: after compute, calls persist_fight_result (one Postgres
 * transaction: allowance + battle + replay + attacker XP + outbox + idempotency).
 */
import { createSha256Rng, seedToKeyMaterial, deriveSeed } from '../_shared/botore/rng/index.js';
import { simulateBattle } from '../_shared/botore/combat-engine/index.js';
import { simulateBattleV2 } from '../_shared/botore/combat-engine/v2.js';
import {
  validateReplay,
  verifyReplay,
  validateReplayV2,
  verifyReplayV2,
} from '../_shared/botore/replay/index.js';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, idempotency-key',
};

/** Frozen combat-v1 golden vector (packages/combat-engine snapshot). */
export const FROZEN_GOLDEN = {
  battleId: 'b-golden-1',
  seedContext: 'botore/golden/1',
  checksum: 'd2a7c18d60ac6f5b27fcd9cfb4f183905e9c95c2b0cb8b1983549b57e8d49e2f',
  eventCount: 36,
  outcome: {
    winner: 'rogue',
    loser: 'knight',
    reason: 'defeat' as const,
  },
  attacker: {
    characterId: 'knight',
    displayName: 'Sir Bot',
    hp: 34,
    strength: 6,
    agility: 4,
    speed: 5,
    weaponKind: 'sword' as const,
    weaponPower: 3,
  },
  defender: {
    characterId: 'rogue',
    displayName: 'Dex Bot',
    hp: 26,
    strength: 4,
    agility: 7,
    speed: 8,
    weaponKind: 'dagger' as const,
    weaponPower: 2,
  },
};

/**
 * Frozen combat-v2 golden (ENG-2 Balanced vs Brute snapshot via vendored v2.js).
 * Seed context + fighter ids must match packages/combat-engine golden.
 */
export const FROZEN_GOLDEN_V2 = {
  battleId: 'g-Balanced',
  seedContext: 'botore/golden/v2/Balanced',
  checksum: 'ef4ca050fe2a373c607fe591ee40ee154be4d0fd42760925edda4c6c1cd01d75',
  eventCount: 45,
  outcome: {
    winner: 'brute-b',
    loser: 'Balanced-a',
    reason: 'defeat' as const,
  },
  attacker: {
    characterId: 'Balanced-a',
    displayName: 'Balanced',
    rulesVersion: 'combat-v2' as const,
    core: { str: 3, spd: 3, agi: 3, sta: 3 },
    sec: { qa: 47, ha: 41, ap: 32, bd: 44, dd: 32, rd: 44 },
    hp: 43,
    energy: 56,
    tempo: 115,
    weaponKind: 'sword' as const,
  },
  defender: {
    characterId: 'brute-b',
    displayName: 'Brute',
    rulesVersion: 'combat-v2' as const,
    core: { str: 8, spd: 1, agi: 1, sta: 2 },
    sec: { qa: 30, ha: 84, ap: 10, bd: 67, dd: 17, rd: 22 },
    hp: 42,
    energy: 48,
    tempo: 107,
    weaponKind: 'sword' as const,
  },
};

export type FighterRowV1 = {
  characterId: string;
  displayName: string;
  hp: number;
  strength: number;
  agility: number;
  speed: number;
  weaponKind: 'sword' | 'axe' | 'dagger';
  weaponPower: number;
  loadoutVersionId: string;
  atlasVersion: string;
};

export type FighterRowV2 = {
  characterId: string;
  displayName: string;
  rulesVersion: 'combat-v2';
  core: { str: number; spd: number; agi: number; sta: number };
  sec: { qa: number; ha: number; ap: number; bd: number; dd: number; rd: number };
  hp: number;
  energy: number;
  tempo: number;
  weaponKind: 'sword' | 'axe' | 'dagger';
  weaponPower: number;
  loadoutVersionId: string;
  atlasVersion: string;
};

/** @deprecated Use FighterRowV1; kept as alias for existing Deno tests. */
export type FighterRow = FighterRowV1;

export type FightContext =
  | {
      ok: true;
      code: string;
      utcDay: string;
      allowancesRemaining: number;
      rulesVersion: string;
      attacker: FighterRowV1 | FighterRowV2;
      defender: FighterRowV1 | FighterRowV2;
    }
  | {
      ok: false;
      code: string;
      message: string;
      allowancesRemaining?: number;
      utcDay?: string;
    };

export type FighterSnapshot = {
  characterId: string;
  displayName: string;
  hp: number;
  strength: number;
  agility: number;
  speed: number;
  weaponKind: 'sword' | 'axe' | 'dagger';
  weaponPower: number;
};

export type FighterSnapshotV2 = {
  characterId: string;
  displayName: string;
  rulesVersion: 'combat-v2';
  core: { str: number; spd: number; agi: number; sta: number };
  sec: { qa: number; ha: number; ap: number; bd: number; dd: number; rd: number };
  hp: number;
  energy: number;
  tempo: number;
  weaponKind: 'sword' | 'axe' | 'dagger';
};

export type PersistFightArgs = {
  accountId: string;
  idempotencyKey: string;
  opponentId: string;
  battleId: string;
  seed: string;
  rulesVersion: string;
  replay: unknown;
  attacker: {
    characterId: string;
    hp: number;
    weaponKind: string;
    weaponPower: number;
    loadoutVersionId: string;
  };
  defender: {
    characterId: string;
    hp: number;
    weaponKind: string;
    weaponPower: number;
    loadoutVersionId: string;
  };
  utcDay: string;
};

export type PersistFightResult =
  | {
      ok: true;
      repeated: boolean;
      battleId: string;
      xpAwarded: number;
      replayChecksum: string;
      winnerId: string | null;
      reason: 'defeat' | 'action_limit_tiebreak';
      allowancesRemaining: number;
    }
  | {
      ok: false;
      code: string;
      message: string;
      allowancesRemaining?: number;
    };

/** Result of lookup_fight_by_idempotency (before eligibility). */
export type IdempotentFightLookup =
  | { ok: true; found: false }
  | {
      ok: true;
      found: true;
      battleId: string;
      xpAwarded: number;
      replayChecksum: string;
      winnerId: string | null;
      reason: 'defeat' | 'action_limit_tiebreak';
      seed: string;
      utcDay: string;
      allowancesRemaining: number;
      replay: unknown;
      loadoutVersionIds: { attacker: string | null; defender: string | null };
      atlasVersions: { attacker: string; defender: string };
    }
  | { ok: false; code: string; message: string };

/** Optional coin award payload from get_battle_coin_award (additive; omit on failure). */
export type CoinAwardInfo = {
  coinsAwarded: number;
  coinBalance: number;
};

/** Injectable deps so Deno tests can exercise auth / eligibility / persist without a live DB. */
export type CombatDeps = {
  getUserId: (authHeader: string) => Promise<string | null>;
  lookupFightByIdempotency: (
    accountId: string,
    idempotencyKey: string,
  ) => Promise<IdempotentFightLookup>;
  prepareFightContext: (accountId: string, opponentId: string) => Promise<FightContext>;
  persistFightResult: (args: PersistFightArgs) => Promise<PersistFightResult>;
  loadPersistedReplay?: (battleId: string) => Promise<unknown | null>;
  /** Optional: load coinsAwarded/coinBalance after persist. Errors → omit fields, still 200. */
  loadCoinAward?: (accountId: string, battleId: string) => Promise<CoinAwardInfo | null>;
  createBattleSeed?: () => string;
  createBattleId?: () => string;
};

async function maybeCoinFields(
  deps: CombatDeps,
  accountId: string,
  battleId: string,
): Promise<{ coinsAwarded?: number; coinBalance?: number }> {
  if (!deps.loadCoinAward) return {};
  try {
    const award = await deps.loadCoinAward(accountId, battleId);
    if (!award || typeof award.coinsAwarded !== 'number' || typeof award.coinBalance !== 'number') {
      return {};
    }
    return { coinsAwarded: award.coinsAwarded, coinBalance: award.coinBalance };
  } catch {
    return {};
  }
}

/** Sole CSPRNG boundary for fight seeds (Web Crypto). */
export function createBattleSeed(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let hex = '';
  for (const b of bytes) hex += b.toString(16).padStart(2, '0');
  return hex;
}

export function toSnapshot(row: FighterRowV1): FighterSnapshot {
  return {
    characterId: row.characterId,
    displayName: row.displayName,
    hp: row.hp,
    strength: row.strength,
    agility: row.agility,
    speed: row.speed,
    weaponKind: row.weaponKind,
    weaponPower: row.weaponPower,
  };
}

/** Strip loadout/atlas/weaponPower; pass exactly FighterSnapshotV2 keys to the engine. */
export function toSnapshotV2(row: FighterRowV2): FighterSnapshotV2 {
  return {
    characterId: row.characterId,
    displayName: row.displayName,
    rulesVersion: 'combat-v2',
    core: row.core,
    sec: row.sec,
    hp: row.hp,
    energy: row.energy,
    tempo: row.tempo,
    weaponKind: row.weaponKind,
  };
}

function isFighterRowV2(row: FighterRowV1 | FighterRowV2): row is FighterRowV2 {
  return (
    typeof row === 'object' &&
    row !== null &&
    'rulesVersion' in row &&
    (row as FighterRowV2).rulesVersion === 'combat-v2' &&
    'core' in row &&
    'sec' in row
  );
}

function rulesVersionFromReplay(replay: unknown): string {
  if (
    typeof replay === 'object' &&
    replay !== null &&
    'rulesVersion' in replay &&
    typeof (replay as { rulesVersion: unknown }).rulesVersion === 'string'
  ) {
    return (replay as { rulesVersion: string }).rulesVersion;
  }
  return 'combat-v1';
}

export function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/**
 * Run combat-v1 on the Edge vendored pure packages.
 * Used by the HTTP handler and by the frozen golden Deno gate.
 */
export function computeCombatReplay(input: {
  battleId: string;
  seed: string;
  attacker: FighterSnapshot;
  defender: FighterSnapshot;
}) {
  const replay = simulateBattle({
    battleId: input.battleId,
    seed: input.seed,
    attacker: input.attacker,
    defender: input.defender,
    rng: createSha256Rng(seedToKeyMaterial(input.seed)),
  });
  validateReplay(replay);
  verifyReplay(replay);
  return replay;
}

/** Run combat-v2 on the Edge vendored pure packages (ENG-2/ENG-3). */
export function computeCombatReplayV2(input: {
  battleId: string;
  seed: string;
  attacker: FighterSnapshotV2;
  defender: FighterSnapshotV2;
}) {
  const replay = simulateBattleV2({
    battleId: input.battleId,
    seed: input.seed,
    attacker: input.attacker,
    defender: input.defender,
    rng: createSha256Rng(seedToKeyMaterial(input.seed)),
  });
  validateReplayV2(replay);
  verifyReplayV2(replay);
  return replay;
}

/** Assert the frozen golden fixture against the Edge-shipped vendored engine. */
export function runFrozenGoldenCombat() {
  const seed = deriveSeed(FROZEN_GOLDEN.seedContext);
  const replay = computeCombatReplay({
    battleId: FROZEN_GOLDEN.battleId,
    seed,
    attacker: FROZEN_GOLDEN.attacker,
    defender: FROZEN_GOLDEN.defender,
  });
  return replay;
}

/** Assert the frozen v2 golden against Edge-shipped vendored v2.js. */
export function runFrozenGoldenCombatV2() {
  const seed = deriveSeed(FROZEN_GOLDEN_V2.seedContext);
  return computeCombatReplayV2({
    battleId: FROZEN_GOLDEN_V2.battleId,
    seed,
    attacker: FROZEN_GOLDEN_V2.attacker,
    defender: FROZEN_GOLDEN_V2.defender,
  });
}

export async function handleCombatRequest(req: Request, deps: CombatDeps): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return json({ error: 'method not allowed', code: 'method_not_allowed' }, 405);
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    return json({ error: 'missing bearer token', code: 'unauthenticated' }, 401);
  }

  const idempotencyKey = (req.headers.get('Idempotency-Key') ?? '').trim();
  if (idempotencyKey.length < 8 || idempotencyKey.length > 128) {
    return json(
      {
        error: 'Idempotency-Key header required (8..128 chars)',
        code: 'invalid_idempotency_key',
      },
      400,
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'invalid JSON body', code: 'invalid_body' }, 400);
  }

  const opponentId =
    typeof body === 'object' &&
    body !== null &&
    'opponentId' in body &&
    typeof (body as { opponentId: unknown }).opponentId === 'string'
      ? (body as { opponentId: string }).opponentId.trim()
      : '';

  if (!opponentId) {
    return json({ error: 'body must be { opponentId: string }', code: 'invalid_body' }, 400);
  }

  try {
    const accountId = await deps.getUserId(authHeader);
    if (!accountId) {
      return json({ error: 'invalid or expired token', code: 'unauthenticated' }, 401);
    }

    // P1: resolve existing idempotency key BEFORE eligibility/compute.
    const prior = await deps.lookupFightByIdempotency(accountId, idempotencyKey);
    if (!prior || typeof prior !== 'object' || !('ok' in prior)) {
      return json({ error: 'malformed idempotency lookup', code: 'lookup_invalid' }, 500);
    }
    if (!prior.ok) {
      const status = prior.code === 'forbidden' || prior.code === 'unauthenticated' ? 401 : 400;
      return json({ error: prior.message, code: prior.code }, status);
    }
    if (prior.found) {
      const outcome = (
        prior.replay as {
          outcome?: { reason?: string; winner?: string; winnerByTiebreak?: string | null };
        }
      )?.outcome;
      const winner =
        outcome?.reason === 'defeat'
          ? (outcome.winner ?? prior.winnerId)
          : (outcome?.winnerByTiebreak ?? prior.winnerId);
      const coinFields = await maybeCoinFields(deps, accountId, prior.battleId);
      return json(
        {
          battleId: prior.battleId,
          status: 'completed',
          rulesVersion: rulesVersionFromReplay(prior.replay),
          seed: prior.seed,
          outcome: { winner, reason: prior.reason },
          replay: prior.replay,
          replayChecksum: prior.replayChecksum,
          xpAwarded: prior.xpAwarded,
          loadoutVersionIds: prior.loadoutVersionIds,
          atlasVersions: prior.atlasVersions,
          allowancesRemaining: prior.allowancesRemaining,
          utcDay: prior.utcDay,
          persistence: 'repeated',
          repeated: true,
          service: 'combat-v1',
          ...coinFields,
        },
        200,
      );
    }

    const ctx = await deps.prepareFightContext(accountId, opponentId);
    if (!ctx || typeof ctx !== 'object' || !('ok' in ctx)) {
      return json({ error: 'malformed fight context', code: 'fight_context_invalid' }, 500);
    }

    if (!ctx.ok) {
      const status =
        ctx.code === 'allowance_exhausted'
          ? 409
          : ctx.code === 'unknown_opponent' || ctx.code === 'no_character'
            ? 404
            : ctx.code === 'unauthenticated' || ctx.code === 'forbidden'
              ? 401
              : 400;
      return json({ error: ctx.message, code: ctx.code }, status);
    }

    const battleId = (deps.createBattleId ?? (() => crypto.randomUUID()))();
    const seed = (deps.createBattleSeed ?? createBattleSeed)();
    // Persist the rulesVersion of the branch actually taken. If the flag says
    // combat-v2 but a fighter row is still v1-shaped, fall back to v1 rather
    // than labeling a v1 replay as combat-v2 (persist would reject that).
    const useV2 =
      ctx.rulesVersion === 'combat-v2' &&
      isFighterRowV2(ctx.attacker) &&
      isFighterRowV2(ctx.defender);
    const rulesVersion = useV2 ? 'combat-v2' : 'combat-v1';

    const replay = useV2
      ? computeCombatReplayV2({
          battleId,
          seed,
          attacker: toSnapshotV2(ctx.attacker as FighterRowV2),
          defender: toSnapshotV2(ctx.defender as FighterRowV2),
        })
      : computeCombatReplay({
          battleId,
          seed,
          attacker: toSnapshot(ctx.attacker as FighterRowV1),
          defender: toSnapshot(ctx.defender as FighterRowV1),
        });

    const persisted = await deps.persistFightResult({
      accountId,
      idempotencyKey,
      opponentId,
      battleId,
      seed,
      rulesVersion,
      replay,
      attacker: {
        characterId: ctx.attacker.characterId,
        hp: ctx.attacker.hp,
        weaponKind: ctx.attacker.weaponKind,
        weaponPower: ctx.attacker.weaponPower,
        loadoutVersionId: ctx.attacker.loadoutVersionId,
      },
      defender: {
        characterId: ctx.defender.characterId,
        hp: ctx.defender.hp,
        weaponKind: ctx.defender.weaponKind,
        weaponPower: ctx.defender.weaponPower,
        loadoutVersionId: ctx.defender.loadoutVersionId,
      },
      utcDay: ctx.utcDay,
    });

    if (!persisted || typeof persisted !== 'object' || !('ok' in persisted)) {
      return json({ error: 'malformed persist result', code: 'persist_invalid' }, 500);
    }

    if (!persisted.ok) {
      const status =
        persisted.code === 'allowance_exhausted'
          ? 409
          : persisted.code === 'unknown_opponent'
            ? 404
            : persisted.code === 'forbidden' || persisted.code === 'unauthenticated'
              ? 401
              : 400;
      return json({ error: persisted.message, code: persisted.code }, status);
    }

    // Same-key race: persistence short-circuited to an earlier battle.
    if (persisted.repeated && persisted.battleId !== battleId) {
      const raced = await deps.lookupFightByIdempotency(accountId, idempotencyKey);
      if (raced.ok && raced.found) {
        const outcome = (
          raced.replay as {
            outcome?: { reason?: string; winner?: string; winnerByTiebreak?: string | null };
          }
        )?.outcome;
        const winner =
          outcome?.reason === 'defeat'
            ? (outcome.winner ?? raced.winnerId)
            : (outcome?.winnerByTiebreak ?? raced.winnerId);
        const coinFields = await maybeCoinFields(deps, accountId, raced.battleId);
        return json(
          {
            battleId: raced.battleId,
            status: 'completed',
            rulesVersion: rulesVersionFromReplay(raced.replay),
            seed: raced.seed,
            outcome: { winner, reason: raced.reason },
            replay: raced.replay,
            replayChecksum: raced.replayChecksum,
            xpAwarded: raced.xpAwarded,
            loadoutVersionIds: raced.loadoutVersionIds,
            atlasVersions: raced.atlasVersions,
            allowancesRemaining: raced.allowancesRemaining,
            utcDay: raced.utcDay,
            persistence: 'repeated',
            repeated: true,
            service: 'combat-v1',
            ...coinFields,
          },
          200,
        );
      }
    }

    const outcome = (
      replay as {
        outcome?: { reason?: string; winner?: string; winnerByTiebreak?: string | null };
      }
    ).outcome;
    const winner =
      outcome?.reason === 'defeat'
        ? (outcome.winner ?? persisted.winnerId)
        : (outcome?.winnerByTiebreak ?? persisted.winnerId);

    const coinFields = await maybeCoinFields(deps, accountId, persisted.battleId);

    return json(
      {
        battleId: persisted.battleId,
        status: 'completed',
        rulesVersion: rulesVersionFromReplay(replay) || rulesVersion,
        seed,
        outcome: {
          winner,
          reason: persisted.reason,
        },
        replay,
        replayChecksum: persisted.replayChecksum,
        xpAwarded: persisted.xpAwarded,
        loadoutVersionIds: {
          attacker: ctx.attacker.loadoutVersionId,
          defender: ctx.defender.loadoutVersionId,
        },
        atlasVersions: {
          attacker: ctx.attacker.atlasVersion,
          defender: ctx.defender.atlasVersion,
        },
        allowancesRemaining: persisted.allowancesRemaining,
        utcDay: ctx.utcDay,
        persistence: persisted.repeated ? 'repeated' : 'persisted',
        repeated: persisted.repeated,
        service: 'combat-v1',
        ...coinFields,
      },
      200,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: message, code: 'combat_failed' }, 500);
  }
}
