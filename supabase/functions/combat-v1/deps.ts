/**
 * combat-v1 Edge Function dependency wiring (F2 auth + F3 persist).
 *
 * Auth is fail-closed: only Auth `getUser(jwt)` success authenticates.
 * No HS256 fallback and no publicly known local JWT-secret default.
 * Persist RPCs use the service-role admin client only.
 */
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import type {
  CoinAwardInfo,
  CombatDeps,
  FightContext,
  IdempotentFightLookup,
  PersistFightArgs,
  PersistFightResult,
} from './handler.ts';

export type EnvReader = {
  get(key: string): string | undefined;
};

export type AuthUserClient = {
  auth: {
    getUser: (
      jwt: string,
    ) => Promise<{ data: { user: { id: string } | null }; error: { message: string } | null }>;
  };
};

export type AdminClient = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message: string } | null }>;
  from: (table: string) => {
    select: (cols: string) => {
      eq: (
        col: string,
        val: string,
      ) => {
        maybeSingle: () => Promise<{
          data: { payload?: unknown } | null;
          error: { message: string } | null;
        }>;
      };
    };
  };
};

export type CombatClientFactories = {
  /** User-scoped client used only for `auth.getUser(jwt)`. */
  createUserClient?: (url: string, key: string) => AuthUserClient;
  /** Service-role client used for fight RPCs / replay reads. */
  createAdminClient?: (url: string, key: string) => AdminClient;
};

function defaultUserClient(url: string, key: string): AuthUserClient {
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  }) as unknown as AuthUserClient;
}

function defaultAdminClient(url: string, key: string): AdminClient {
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  }) as SupabaseClient;
  return {
    async rpc(fn, args) {
      const { data, error } = await client.rpc(fn, args);
      return { data, error: error ? { message: error.message } : null };
    },
    from(table) {
      return {
        select(cols) {
          return {
            eq(col, val) {
              return {
                async maybeSingle() {
                  const { data, error } = await client
                    .from(table)
                    .select(cols)
                    .eq(col, val)
                    .maybeSingle();
                  return {
                    data: data as { payload?: unknown } | null,
                    error: error ? { message: error.message } : null,
                  };
                },
              };
            },
          };
        },
      };
    },
  };
}

/**
 * Build injectable combat deps from environment.
 *
 * Missing anon/service keys → getUserId always fails closed (null).
 * Auth rejection → null. No local JWT-secret fallback.
 */
export function createCombatDeps(
  env: EnvReader = Deno.env,
  factories: CombatClientFactories = {},
): CombatDeps {
  const supabaseUrl = env.get('SUPABASE_URL') ?? 'http://127.0.0.1:54321';
  const anonKey = env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceKey = env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const createUserClient = factories.createUserClient ?? defaultUserClient;
  const createAdminClient = factories.createAdminClient ?? defaultAdminClient;

  function requireAdmin(): AdminClient {
    const adminKey = serviceKey || anonKey;
    if (!adminKey) {
      throw new Error('missing SUPABASE_SERVICE_ROLE_KEY / SUPABASE_ANON_KEY');
    }
    return createAdminClient(supabaseUrl, adminKey);
  }

  return {
    async getUserId(authHeader: string) {
      const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
      if (!jwt) return null;

      const apiKey = anonKey || serviceKey;
      // Fail closed when Edge has no Auth client credentials configured.
      if (!apiKey) return null;

      const userClient = createUserClient(supabaseUrl, apiKey);
      const { data: userData, error: userError } = await userClient.auth.getUser(jwt);
      if (userError || !userData.user?.id) return null;
      return userData.user.id;
    },
    async lookupFightByIdempotency(accountId: string, idempotencyKey: string) {
      const admin = requireAdmin();
      const { data, error } = await admin.rpc('lookup_fight_by_idempotency', {
        p_account_id: accountId,
        p_idempotency_key: idempotencyKey,
      });
      if (error) {
        throw new Error(error.message);
      }
      return data as IdempotentFightLookup;
    },
    async prepareFightContext(accountId: string, opponentId: string) {
      const admin = requireAdmin();
      const { data: ctxRaw, error: ctxError } = await admin.rpc('prepare_fight_context', {
        p_account_id: accountId,
        p_opponent_id: opponentId,
      });
      if (ctxError) {
        throw new Error(ctxError.message);
      }
      return ctxRaw as FightContext;
    },
    async persistFightResult(args: PersistFightArgs) {
      const admin = requireAdmin();
      const { data, error } = await admin.rpc('persist_fight_result', {
        p_account_id: args.accountId,
        p_idempotency_key: args.idempotencyKey,
        p_opponent_id: args.opponentId,
        p_battle_id: args.battleId,
        p_seed: args.seed,
        p_rules_version: args.rulesVersion,
        p_replay: args.replay,
        p_attacker: args.attacker,
        p_defender: args.defender,
        p_utc_day: args.utcDay,
      });
      if (error) {
        throw new Error(error.message);
      }
      return data as PersistFightResult;
    },
    async loadPersistedReplay(battleId: string) {
      const admin = requireAdmin();
      const { data, error } = await admin
        .from('battle_replays')
        .select('payload')
        .eq('battle_id', battleId)
        .maybeSingle();
      if (error) {
        throw new Error(error.message);
      }
      return data?.payload ?? null;
    },
    async loadCoinAward(accountId: string, battleId: string): Promise<CoinAwardInfo | null> {
      const admin = requireAdmin();
      const { data, error } = await admin.rpc('get_battle_coin_award', {
        p_account_id: accountId,
        p_battle_id: battleId,
      });
      if (error) {
        throw new Error(error.message);
      }
      if (!data || typeof data !== 'object') return null;
      const row = data as Record<string, unknown>;
      if (row.ok !== true) return null;
      if (typeof row.coinsAwarded !== 'number' || typeof row.coinBalance !== 'number') {
        return null;
      }
      return { coinsAwarded: row.coinsAwarded, coinBalance: row.coinBalance };
    },
  };
}
