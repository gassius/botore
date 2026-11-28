-- 0043: 30-minute fight quota recharge (ClickUp 1amjtrf0qq3)
--
-- Server-authoritative lazy recharge for rolling_per_fight. Remaining is
-- computed from fight_quota_state timestamps (no recharge cron). Live config
-- switches to rolling_per_fight / 1800s. daily_utc_midnight remains available
-- for fixtures. Clients never SELECT/INSERT this table — RPC only.
--
-- Carlos yes required before merge (new migration).

-- ---------------------------------------------------------------------------
-- State table (source of truth for rolling policy)
-- ---------------------------------------------------------------------------
create table if not exists public.fight_quota_state (
    account_id uuid primary key
        references public.accounts (id) on delete cascade,
    stored_count integer not null
        check (stored_count >= 0),
    recharge_anchor_at timestamptz,
    updated_at timestamptz not null default now()
);

comment on table public.fight_quota_state is
  'Lazy rolling fight quota: settled stored_count + recharge_anchor_at. RPC-only; no client grants.';

comment on column public.fight_quota_state.stored_count is
  'Last settled available count (before further accrual from now()).';

comment on column public.fight_quota_state.recharge_anchor_at is
  'Timer start for +1 every rolling_refill_seconds; null when at max (timer stopped).';

alter table public.fight_quota_state enable row level security;

revoke all on table public.fight_quota_state from public;
revoke all on table public.fight_quota_state from anon;
revoke all on table public.fight_quota_state from authenticated;
-- service_role / postgres retain access for fixtures + admin.

-- Live config: rolling 30-minute recharge.
update public.fight_quota_config
   set refill_policy = 'rolling_per_fight',
       rolling_refill_seconds = 1800,
       fight_limit = 3,
       scope = 'player',
       updated_at = now()
 where id = true;

-- Backfill: unused today slots (or full if no today rows). No instant accrued refills.
insert into public.fight_quota_state (
    account_id,
    stored_count,
    recharge_anchor_at,
    updated_at
)
select
    a.id,
    least(
        coalesce(cfg.fight_limit, 3),
        case
            when not exists (
                select 1
                  from public.fight_allowances fa
                 where fa.account_id = a.id
                   and fa.utc_day = (now() at time zone 'utc')::date
            ) then coalesce(cfg.fight_limit, 3)
            else (
                select count(*)::integer
                  from public.fight_allowances fa
                 where fa.account_id = a.id
                   and fa.utc_day = (now() at time zone 'utc')::date
                   and fa.used_at is null
            )
        end
    ) as stored_count,
    case
        when least(
            coalesce(cfg.fight_limit, 3),
            case
                when not exists (
                    select 1
                      from public.fight_allowances fa
                     where fa.account_id = a.id
                       and fa.utc_day = (now() at time zone 'utc')::date
                ) then coalesce(cfg.fight_limit, 3)
                else (
                    select count(*)::integer
                      from public.fight_allowances fa
                     where fa.account_id = a.id
                       and fa.utc_day = (now() at time zone 'utc')::date
                       and fa.used_at is null
                )
            end
        ) < coalesce(cfg.fight_limit, 3)
        then now()
        else null
    end as recharge_anchor_at,
    now()
  from public.accounts a
  cross join lateral (
      select c.fight_limit
        from public.fight_quota_config c
       where c.id = true
  ) cfg
on conflict (account_id) do nothing;

-- ---------------------------------------------------------------------------
-- Pure compute helper (used by summary / prepare / persist / tests)
-- ---------------------------------------------------------------------------
create or replace function public.fight_quota_compute(
    p_stored integer,
    p_anchor timestamptz,
    p_limit integer,
    p_interval_seconds integer,
    p_now timestamptz
)
returns table (
    available integer,
    accrued integer,
    next_recharge_at timestamptz,
    settled_stored integer,
    settled_anchor timestamptz
)
language plpgsql
immutable
set search_path = public
as $$
declare
    v_limit integer := greatest(coalesce(p_limit, 1), 1);
    v_interval integer := greatest(coalesce(p_interval_seconds, 60), 60);
    v_stored integer := greatest(coalesce(p_stored, 0), 0);
    -- Immutable: callers must pass p_now (SQL now() only at RPC boundaries).
    v_now timestamptz := p_now;
    v_anchor timestamptz := p_anchor;
    v_accrued integer := 0;
    v_available integer;
    v_settled_stored integer;
    v_settled_anchor timestamptz;
    v_next timestamptz;
begin
    if v_now is null then
        raise exception 'fight_quota_compute requires p_now'
            using errcode = '22023';
    end if;

    if v_anchor is null then
        v_available := least(v_stored, v_limit);
        if v_available >= v_limit then
            available := v_available;
            accrued := 0;
            next_recharge_at := null;
            settled_stored := v_limit;
            settled_anchor := null;
            return next;
            return; -- RETURN NEXT does not exit set-returning functions
        end if;
        -- Inconsistent: below max with null anchor → treat anchor as now (no instant refill).
        v_anchor := v_now;
    end if;

    v_accrued := greatest(
        0,
        floor(extract(epoch from (v_now - v_anchor)) / v_interval)::integer
    );
    v_available := least(v_limit, v_stored + v_accrued);

    if v_available >= v_limit then
        v_settled_stored := v_limit;
        v_settled_anchor := null;
        v_next := null;
    else
        v_settled_stored := v_stored + v_accrued;
        v_settled_anchor := v_anchor + make_interval(secs => v_accrued * v_interval);
        v_next := v_settled_anchor + make_interval(secs => v_interval);
    end if;

    available := v_available;
    accrued := v_accrued;
    next_recharge_at := v_next;
    settled_stored := v_settled_stored;
    settled_anchor := v_settled_anchor;
    return next;
end;
$$;

comment on function public.fight_quota_compute(integer, timestamptz, integer, integer, timestamptz) is
  'Lazy rolling quota math: available/accrued/next + settled stored/anchor. Pure relative to p_now.';

revoke all on function public.fight_quota_compute(integer, timestamptz, integer, integer, timestamptz) from public;
revoke all on function public.fight_quota_compute(integer, timestamptz, integer, integer, timestamptz) from anon;
revoke all on function public.fight_quota_compute(integer, timestamptz, integer, integer, timestamptz) from authenticated;
grant execute on function public.fight_quota_compute(integer, timestamptz, integer, integer, timestamptz) to service_role;

-- ---------------------------------------------------------------------------
-- Read helpers: load config + compute available for an account
-- ---------------------------------------------------------------------------
create or replace function public.fight_quota_rolling_snapshot(
    p_account_id uuid,
    p_now timestamptz default now()
)
returns table (
    available integer,
    limit_count integer,
    next_recharge_at timestamptz,
    settled_stored integer,
    settled_anchor timestamptz,
    interval_seconds integer
)
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
    v_limit integer;
    v_interval integer;
    v_stored integer;
    v_anchor timestamptz;
    v_row record;
begin
    select c.fight_limit, c.rolling_refill_seconds
      into v_limit, v_interval
      from public.fight_quota_config c
     where c.id = true;

    if v_limit is null then
        v_limit := 3;
        v_interval := 1800;
    end if;

    select s.stored_count, s.recharge_anchor_at
      into v_stored, v_anchor
      from public.fight_quota_state s
     where s.account_id = p_account_id;

    if not found then
        -- Lazy create: missing row = full.
        v_stored := v_limit;
        v_anchor := null;
    end if;

    select * into v_row
      from public.fight_quota_compute(
          v_stored,
          v_anchor,
          v_limit,
          v_interval,
          p_now
      );

    available := v_row.available;
    limit_count := v_limit;
    next_recharge_at := v_row.next_recharge_at;
    settled_stored := v_row.settled_stored;
    settled_anchor := v_row.settled_anchor;
    interval_seconds := greatest(coalesce(v_interval, 1800), 60);
    return next;
end;
$$;

comment on function public.fight_quota_rolling_snapshot(uuid, timestamptz) is
  'Internal: rolling available + settled fields for one account at p_now.';

revoke all on function public.fight_quota_rolling_snapshot(uuid, timestamptz) from public;
revoke all on function public.fight_quota_rolling_snapshot(uuid, timestamptz) from anon;
revoke all on function public.fight_quota_rolling_snapshot(uuid, timestamptz) from authenticated;
grant execute on function public.fight_quota_rolling_snapshot(uuid, timestamptz) to service_role;

-- Materialize settled state (consume path). Locks the row.
create or replace function public.fight_quota_materialize(
    p_account_id uuid,
    p_now timestamptz default now()
)
returns table (
    available integer,
    limit_count integer,
    next_recharge_at timestamptz
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
    v_limit integer;
    v_interval integer;
    v_stored integer;
    v_anchor timestamptz;
    v_row record;
begin
    select c.fight_limit, c.rolling_refill_seconds
      into v_limit, v_interval
      from public.fight_quota_config c
     where c.id = true;

    if v_limit is null then
        v_limit := 3;
        v_interval := 1800;
    end if;

    -- Ensure row exists, then lock.
    insert into public.fight_quota_state (account_id, stored_count, recharge_anchor_at, updated_at)
    values (p_account_id, v_limit, null, p_now)
    on conflict (account_id) do nothing;

    select s.stored_count, s.recharge_anchor_at
      into v_stored, v_anchor
      from public.fight_quota_state s
     where s.account_id = p_account_id
     for update;

    select * into v_row
      from public.fight_quota_compute(
          v_stored,
          v_anchor,
          v_limit,
          v_interval,
          p_now
      );

    update public.fight_quota_state
       set stored_count = v_row.settled_stored,
           recharge_anchor_at = v_row.settled_anchor,
           updated_at = p_now
     where account_id = p_account_id;

    available := v_row.available;
    limit_count := v_limit;
    next_recharge_at := v_row.next_recharge_at;
    return next;
end;
$$;

revoke all on function public.fight_quota_materialize(uuid, timestamptz) from public;
revoke all on function public.fight_quota_materialize(uuid, timestamptz) from anon;
revoke all on function public.fight_quota_materialize(uuid, timestamptz) from authenticated;
grant execute on function public.fight_quota_materialize(uuid, timestamptz) to service_role;

-- Consume one fight under rolling policy (after materialize).
-- Note: avoid SELECT * INTO record from RETURNS TABLE helpers whose column
-- names overlap this function's OUT params (PL/pgSQL assignment collision).
create or replace function public.fight_quota_consume_one(
    p_account_id uuid,
    p_now timestamptz default now()
)
returns table (
    ok boolean,
    available_after integer,
    limit_count integer,
    next_recharge_at timestamptz,
    code text,
    message text
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
    v_available integer;
    v_limit integer;
    v_next timestamptz;
    v_stored integer;
    v_anchor timestamptz;
    v_interval integer;
    v_after_available integer;
    v_after_next timestamptz;
begin
    select m.available, m.limit_count, m.next_recharge_at
      into v_available, v_limit, v_next
      from public.fight_quota_materialize(p_account_id, p_now) as m;

    if coalesce(v_available, 0) < 1 then
        ok := false;
        available_after := 0;
        limit_count := coalesce(v_limit, 3);
        next_recharge_at := v_next;
        code := 'allowance_exhausted';
        message := 'fight allowance exhausted';
        return next;
        return; -- RETURN NEXT does not exit set-returning functions
    end if;

    select s.stored_count, s.recharge_anchor_at
      into v_stored, v_anchor
      from public.fight_quota_state s
     where s.account_id = p_account_id
     for update;

    if coalesce(v_stored, 0) < 1 then
        ok := false;
        available_after := 0;
        limit_count := coalesce(v_limit, 3);
        next_recharge_at := v_next;
        code := 'allowance_exhausted';
        message := 'fight allowance exhausted';
        return next;
        return; -- RETURN NEXT does not exit set-returning functions
    end if;

    if v_stored = v_limit then
        -- First spend from full starts the timer.
        update public.fight_quota_state
           set stored_count = v_stored - 1,
               recharge_anchor_at = p_now,
               updated_at = p_now
         where account_id = p_account_id;
    else
        -- Later spends do not reset the anchor.
        update public.fight_quota_state
           set stored_count = v_stored - 1,
               updated_at = p_now
         where account_id = p_account_id;
    end if;

    select c.rolling_refill_seconds into v_interval
      from public.fight_quota_config c
     where c.id = true;
    if v_interval is null then
        v_interval := 1800;
    end if;

    select s.stored_count, s.recharge_anchor_at
      into v_stored, v_anchor
      from public.fight_quota_state s
     where s.account_id = p_account_id;

    select c.available, c.next_recharge_at
      into v_after_available, v_after_next
      from public.fight_quota_compute(
          v_stored,
          v_anchor,
          v_limit,
          v_interval,
          p_now
      ) as c;

    ok := true;
    available_after := v_after_available;
    limit_count := v_limit;
    next_recharge_at := v_after_next;
    code := null;
    message := null;
    return next;
end;
$$;

revoke all on function public.fight_quota_consume_one(uuid, timestamptz) from public;
revoke all on function public.fight_quota_consume_one(uuid, timestamptz) from anon;
revoke all on function public.fight_quota_consume_one(uuid, timestamptz) from authenticated;
grant execute on function public.fight_quota_consume_one(uuid, timestamptz) to service_role;

-- ---------------------------------------------------------------------------
-- get_fight_allowance_summary — rolling uses state; daily keeps slots
-- ---------------------------------------------------------------------------
create or replace function public.get_fight_allowance_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
    v_caller uuid := auth.uid();
    v_jwt_role text := coalesce(auth.role(), '');
    v_now timestamptz := now();
    v_utc_day date := (v_now at time zone 'utc')::date;
    v_remaining integer;
    v_limit integer;
    v_scope text;
    v_policy text;
    v_rolling integer;
    v_earliest_used timestamptz;
    v_next_refill timestamptz;
    v_snap record;
begin
    if v_jwt_role is distinct from 'authenticated' or v_caller is null then
        raise exception 'forbidden: get_fight_allowance_summary requires authenticated auth.uid()'
            using errcode = '42501';
    end if;

    select c.fight_limit, c.scope, c.refill_policy, c.rolling_refill_seconds
      into v_limit, v_scope, v_policy, v_rolling
      from public.fight_quota_config c
     where c.id = true;

    if v_limit is null then
        v_limit := 3;
        v_scope := 'player';
        v_policy := 'rolling_per_fight';
        v_rolling := 1800;
    end if;

    if v_policy = 'rolling_per_fight' then
        select * into v_snap
          from public.fight_quota_rolling_snapshot(v_caller, v_now);
        v_remaining := v_snap.available;
        v_limit := v_snap.limit_count;
        v_next_refill := v_snap.next_recharge_at;
    else
        -- daily_utc_midnight: unused slots for the current UTC day.
        select count(*)::integer
          into v_remaining
          from public.fight_allowances fa
         where fa.account_id = v_caller
           and fa.utc_day = v_utc_day
           and fa.used_at is null;

        v_remaining := least(coalesce(v_remaining, 0), v_limit);
        v_earliest_used := null;
        v_next_refill := public.fight_quota_next_refill_at(
            v_policy,
            v_rolling,
            v_now,
            v_earliest_used
        );
    end if;

    return jsonb_build_object(
        'ok', true,
        'fightsRemaining', v_remaining,
        'limit', v_limit,
        'scope', v_scope,
        'refillPolicy', v_policy,
        'nextRefillAt', case
            when v_next_refill is null then null
            else to_char(v_next_refill at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
        end,
        'utcDay', v_utc_day,
        'allowancesRemaining', v_remaining
    );
end;
$$;

comment on function public.get_fight_allowance_summary() is
  'Sanctioned client read: fightsRemaining/limit/scope/refillPolicy/nextRefillAt (null when rolling full). EXECUTE authenticated only.';

revoke all on function public.get_fight_allowance_summary() from public;
revoke all on function public.get_fight_allowance_summary() from anon;
revoke all on function public.get_fight_allowance_summary() from service_role;
grant execute on function public.get_fight_allowance_summary() to authenticated;

-- ---------------------------------------------------------------------------
-- prepare_fight_context — rolling uses computed available (no daily slot gate)
-- ---------------------------------------------------------------------------
create or replace function public.prepare_fight_context(
    p_account_id uuid,
    p_opponent_id text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
    v_attacker_id text;
    v_attacker_name text;
    v_defender_name text;
    v_attacker_is_opponent boolean;
    v_defender_is_opponent boolean;
    v_attacker_build public.current_character_builds%rowtype;
    v_defender_build public.current_character_builds%rowtype;
    v_attacker_loadout public.current_bot_loadouts%rowtype;
    v_defender_loadout public.current_bot_loadouts%rowtype;
    v_attacker_weapon_kind text;
    v_attacker_weapon_power integer;
    v_defender_weapon_kind text;
    v_defender_weapon_power integer;
    v_weapon_part_id text;
    v_owned integer;
    v_allowances_remaining integer;
    v_utc_day date := (now() at time zone 'utc')::date;
    v_active text;
    v_caller uuid := auth.uid();
    v_jwt_role text := coalesce(auth.role(), '');
    v_policy text;
    v_snap record;
begin
    if v_jwt_role = 'service_role' then
        null;
    elsif v_jwt_role = 'authenticated' then
        if v_caller is null or v_caller is distinct from p_account_id then
            raise exception 'forbidden: prepare_fight_context requires matching auth.uid()'
                using errcode = '42501';
        end if;
    else
        raise exception 'forbidden: prepare_fight_context requires authenticated or service_role'
            using errcode = '42501';
    end if;

    if p_account_id is null then
        return jsonb_build_object(
            'ok', false,
            'code', 'unauthenticated',
            'message', 'account required'
        );
    end if;

    if p_opponent_id is null or length(trim(p_opponent_id)) = 0 then
        return jsonb_build_object(
            'ok', false,
            'code', 'invalid_opponent',
            'message', 'opponentId required'
        );
    end if;

    select a.active_character_id into v_active
      from public.accounts a
     where a.id = p_account_id;

    if v_active is not null then
      select c.character_id, c.display_name, c.is_opponent
        into v_attacker_id, v_attacker_name, v_attacker_is_opponent
        from public.characters c
       where c.character_id = v_active
         and c.account_id = p_account_id
         and c.is_opponent = false
         and coalesce(c.owner_is_npc, false) = false;
    end if;

    if v_attacker_id is null then
      select c.character_id, c.display_name, c.is_opponent
        into v_attacker_id, v_attacker_name, v_attacker_is_opponent
        from public.characters c
       where c.account_id = p_account_id
         and c.is_opponent = false
         and coalesce(c.owner_is_npc, false) = false
       order by c.created_at asc nulls last, c.character_id asc
       limit 1;
    end if;

    if v_attacker_id is null then
        return jsonb_build_object(
            'ok', false,
            'code', 'no_character',
            'message', 'account has no player character'
        );
    end if;

    if v_attacker_is_opponent then
        return jsonb_build_object(
            'ok', false,
            'code', 'invalid_attacker',
            'message', 'attacker must be a player character'
        );
    end if;

    select c.display_name, c.is_opponent
      into v_defender_name, v_defender_is_opponent
      from public.characters c
     where c.character_id = p_opponent_id;

    if not found then
        return jsonb_build_object(
            'ok', false,
            'code', 'unknown_opponent',
            'message', format('unknown opponent: %s', p_opponent_id)
        );
    end if;

    if not v_defender_is_opponent then
        return jsonb_build_object(
            'ok', false,
            'code', 'invalid_opponent',
            'message', 'opponent must be a system opponent'
        );
    end if;

    if p_opponent_id = v_attacker_id then
        return jsonb_build_object(
            'ok', false,
            'code', 'invalid_opponent',
            'message', 'cannot fight self'
        );
    end if;

    select * into v_attacker_build
      from public.current_character_builds
     where character_id = v_attacker_id;
    if not found then
        return jsonb_build_object(
            'ok', false,
            'code', 'missing_build',
            'message', 'attacker has no combat build'
        );
    end if;

    select * into v_defender_build
      from public.current_character_builds
     where character_id = p_opponent_id;
    if not found then
        return jsonb_build_object(
            'ok', false,
            'code', 'missing_build',
            'message', 'defender has no combat build'
        );
    end if;

    select * into v_attacker_loadout
      from public.current_bot_loadouts
     where character_id = v_attacker_id;
    if not found then
        return jsonb_build_object(
            'ok', false,
            'code', 'missing_loadout',
            'message', 'attacker has no confirmed loadout'
        );
    end if;

    select * into v_defender_loadout
      from public.current_bot_loadouts
     where character_id = p_opponent_id;
    if not found then
        return jsonb_build_object(
            'ok', false,
            'code', 'missing_loadout',
            'message', 'defender has no confirmed loadout'
        );
    end if;

    v_weapon_part_id := v_attacker_loadout.loadout->>'weapon';
    select pc.weapon_kind, pc.weapon_power
      into v_attacker_weapon_kind, v_attacker_weapon_power
      from public.parts_catalogue pc
     where pc.part_id = v_weapon_part_id
       and pc.slot_kind = 'weapon'
       and pc.is_active;
    if v_attacker_weapon_kind is null or v_attacker_weapon_power is null then
        return jsonb_build_object(
            'ok', false,
            'code', 'invalid_weapon',
            'message', 'attacker loadout weapon missing from catalogue'
        );
    end if;

    select public.owned_part_quantity(p_account_id, v_weapon_part_id) into v_owned;
    if coalesce(v_owned, 0) < 1 then
        return jsonb_build_object(
            'ok', false,
            'code', 'unowned_part',
            'message', format('attacker does not own weapon %s', v_weapon_part_id)
        );
    end if;

    v_weapon_part_id := v_defender_loadout.loadout->>'weapon';
    select pc.weapon_kind, pc.weapon_power
      into v_defender_weapon_kind, v_defender_weapon_power
      from public.parts_catalogue pc
     where pc.part_id = v_weapon_part_id
       and pc.slot_kind = 'weapon'
       and pc.is_active;
    if v_defender_weapon_kind is null or v_defender_weapon_power is null then
        return jsonb_build_object(
            'ok', false,
            'code', 'invalid_weapon',
            'message', 'defender loadout weapon missing from catalogue'
        );
    end if;

    select c.refill_policy into v_policy
      from public.fight_quota_config c
     where c.id = true;
    if v_policy is null then
        v_policy := 'rolling_per_fight';
    end if;

    if v_policy = 'rolling_per_fight' then
        select * into v_snap
          from public.fight_quota_rolling_snapshot(p_account_id, now());
        v_allowances_remaining := v_snap.available;
    else
        select count(*)::integer into v_allowances_remaining
          from public.fight_allowances fa
         where fa.account_id = p_account_id
           and fa.utc_day = v_utc_day
           and fa.used_at is null;
    end if;

    if v_allowances_remaining < 1 then
        return jsonb_build_object(
            'ok', false,
            'code', 'allowance_exhausted',
            'message', 'fight allowance exhausted',
            'allowancesRemaining', 0,
            'utcDay', v_utc_day
        );
    end if;

    return jsonb_build_object(
        'ok', true,
        'code', 'eligible',
        'utcDay', v_utc_day,
        'allowancesRemaining', v_allowances_remaining,
        'rulesVersion', 'combat-v1',
        'attacker', jsonb_build_object(
            'characterId', v_attacker_id,
            'displayName', v_attacker_name,
            'hp', v_attacker_build.hp,
            'strength', v_attacker_build.strength,
            'agility', v_attacker_build.agility,
            'speed', v_attacker_build.speed,
            'weaponKind', v_attacker_weapon_kind,
            'weaponPower', v_attacker_weapon_power,
            'loadoutVersionId', v_attacker_loadout.loadout_version_id,
            'atlasVersion', v_attacker_loadout.atlas_version
        ),
        'defender', jsonb_build_object(
            'characterId', p_opponent_id,
            'displayName', v_defender_name,
            'hp', v_defender_build.hp,
            'strength', v_defender_build.strength,
            'agility', v_defender_build.agility,
            'speed', v_defender_build.speed,
            'weaponKind', v_defender_weapon_kind,
            'weaponPower', v_defender_weapon_power,
            'loadoutVersionId', v_defender_loadout.loadout_version_id,
            'atlasVersion', v_defender_loadout.atlas_version
        )
    );
end;
$$;

comment on function public.prepare_fight_context(uuid, text) is
  'F2 eligibility + immutable fighter snapshots. Rolling quota uses fight_quota_state; daily uses slots. Does not consume.';

-- ---------------------------------------------------------------------------
-- persist_fight_result — rolling consume via state; daily via slots
-- ---------------------------------------------------------------------------
create or replace function public.persist_fight_result(
    p_account_id uuid,
    p_idempotency_key text,
    p_opponent_id text,
    p_battle_id uuid,
    p_seed text,
    p_rules_version text,
    p_replay jsonb,
    p_attacker jsonb,
    p_defender jsonb,
    p_utc_day date default (now() at time zone 'utc')::date
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
    v_jwt_role text := coalesce(auth.role(), '');
    v_existing record;
    v_xp_awarded integer;
    v_allowance_id uuid;
    v_attacker_id text;
    v_defender_id text;
    v_attacker_loadout uuid;
    v_defender_loadout uuid;
    v_reason text;
    v_winner_id text;
    v_won boolean;
    v_xp integer;
    v_checksum text;
    v_input_hash text;
    v_replay_version integer;
    v_allowances_remaining integer;
    v_defender_is_opponent boolean;
    v_atk_hp_before integer;
    v_def_hp_before integer;
    v_atk_weapon_kind text;
    v_atk_weapon_power integer;
    v_def_weapon_kind text;
    v_def_weapon_power integer;
    v_utc_day date := (now() at time zone 'utc')::date;
    v_now timestamptz := now();
    v_policy text;
    v_consume record;
    v_snap record;
begin
    if v_jwt_role is distinct from 'service_role' then
        return jsonb_build_object(
            'ok', false,
            'code', 'forbidden',
            'message', 'persist_fight_result requires service_role'
        );
    end if;

    if p_account_id is null then
        return jsonb_build_object(
            'ok', false,
            'code', 'unauthenticated',
            'message', 'account required'
        );
    end if;

    if p_idempotency_key is null
       or char_length(p_idempotency_key) < 8
       or char_length(p_idempotency_key) > 128 then
        return jsonb_build_object(
            'ok', false,
            'code', 'invalid_idempotency_key',
            'message', 'Idempotency-Key required (8..128 chars)'
        );
    end if;

    if p_battle_id is null then
        return jsonb_build_object(
            'ok', false,
            'code', 'invalid_battle',
            'message', 'battleId required'
        );
    end if;

    if p_rules_version is distinct from 'combat-v1' then
        return jsonb_build_object(
            'ok', false,
            'code', 'invalid_rules_version',
            'message', 'rulesVersion must be combat-v1'
        );
    end if;

    if p_replay is null or jsonb_typeof(p_replay) <> 'object' then
        return jsonb_build_object(
            'ok', false,
            'code', 'invalid_replay',
            'message', 'replay must be a JSON object'
        );
    end if;

    if p_attacker is null or jsonb_typeof(p_attacker) <> 'object'
       or p_defender is null or jsonb_typeof(p_defender) <> 'object' then
        return jsonb_build_object(
            'ok', false,
            'code', 'invalid_fighters',
            'message', 'attacker and defender snapshots required'
        );
    end if;

    perform pg_advisory_xact_lock(
        hashtextextended(p_account_id::text || chr(31) || p_idempotency_key, 0)
    );

    select c.refill_policy into v_policy
      from public.fight_quota_config c
     where c.id = true;
    if v_policy is null then
        v_policy := 'rolling_per_fight';
    end if;

    -- 1) Idempotency lookup first.
    select
        b.battle_id,
        b.winner_id,
        b.end_reason,
        r.checksum
      into v_existing
      from public.battle_commands c
      join public.battles b using (battle_id)
      left join public.battle_replays r using (battle_id)
     where c.account_id = p_account_id
       and c.idempotency_key = p_idempotency_key;

    if found then
        select coalesce(sum(delta_xp), 0)::integer into v_xp_awarded
          from public.progression_ledger
         where account_id = p_account_id
           and battle_id = v_existing.battle_id;

        if v_policy = 'rolling_per_fight' then
            select * into v_snap
              from public.fight_quota_rolling_snapshot(p_account_id, v_now);
            v_allowances_remaining := v_snap.available;
        else
            select count(*)::integer into v_allowances_remaining
              from public.fight_allowances
             where account_id = p_account_id
               and utc_day = v_utc_day
               and used_at is null;
        end if;

        return jsonb_build_object(
            'ok', true,
            'repeated', true,
            'battleId', v_existing.battle_id,
            'xpAwarded', v_xp_awarded,
            'replayChecksum', coalesce(v_existing.checksum, ''),
            'winnerId', to_jsonb(v_existing.winner_id),
            'reason', v_existing.end_reason,
            'allowancesRemaining', v_allowances_remaining
        );
    end if;

    -- 2) Validate fighters / opponent.
    v_attacker_id := p_attacker->>'characterId';
    v_defender_id := coalesce(p_defender->>'characterId', p_opponent_id);
    v_attacker_loadout := nullif(p_attacker->>'loadoutVersionId', '')::uuid;
    v_defender_loadout := nullif(p_defender->>'loadoutVersionId', '')::uuid;
    v_atk_hp_before := coalesce((p_attacker->>'hp')::integer, 0);
    v_def_hp_before := coalesce((p_defender->>'hp')::integer, 0);
    v_atk_weapon_kind := p_attacker->>'weaponKind';
    v_atk_weapon_power := coalesce((p_attacker->>'weaponPower')::integer, 0);
    v_def_weapon_kind := p_defender->>'weaponKind';
    v_def_weapon_power := coalesce((p_defender->>'weaponPower')::integer, 0);

    if v_attacker_id is null or v_defender_id is null
       or v_atk_weapon_kind is null or v_def_weapon_kind is null then
        return jsonb_build_object(
            'ok', false,
            'code', 'invalid_fighters',
            'message', 'fighter snapshots incomplete'
        );
    end if;

    if not exists (
        select 1 from public.characters c
         where c.character_id = v_attacker_id
           and c.account_id = p_account_id
           and c.is_opponent = false
    ) then
        return jsonb_build_object(
            'ok', false,
            'code', 'invalid_attacker',
            'message', 'attacker must be the account player character'
        );
    end if;

    select c.is_opponent into v_defender_is_opponent
      from public.characters c
     where c.character_id = v_defender_id;

    if not found or not v_defender_is_opponent or v_defender_id is distinct from p_opponent_id then
        return jsonb_build_object(
            'ok', false,
            'code', 'unknown_opponent',
            'message', format('unknown opponent: %s', p_opponent_id)
        );
    end if;

    v_checksum := p_replay->>'checksum';
    v_input_hash := p_replay->>'inputHash';
    v_replay_version := coalesce((p_replay->>'replayVersion')::integer, 1);
    v_reason := p_replay->'outcome'->>'reason';

    if v_checksum is null or v_checksum !~ '^[0-9a-f]{64}$'
       or v_input_hash is null or v_input_hash !~ '^[0-9a-f]{64}$' then
        return jsonb_build_object(
            'ok', false,
            'code', 'invalid_replay',
            'message', 'replay checksum/inputHash must be 64 hex chars'
        );
    end if;

    if v_reason is null or v_reason not in ('defeat', 'action_limit_tiebreak') then
        return jsonb_build_object(
            'ok', false,
            'code', 'invalid_replay',
            'message', 'replay outcome.reason invalid'
        );
    end if;

    if coalesce(p_replay->>'battleId', '') is distinct from p_battle_id::text then
        return jsonb_build_object(
            'ok', false,
            'code', 'invalid_replay',
            'message', 'replay.battleId must match battleId'
        );
    end if;

    if coalesce(p_replay->>'seed', '') is distinct from p_seed then
        return jsonb_build_object(
            'ok', false,
            'code', 'invalid_replay',
            'message', 'replay.seed must match seed'
        );
    end if;

    if coalesce(p_replay->>'rulesVersion', '') is distinct from p_rules_version then
        return jsonb_build_object(
            'ok', false,
            'code', 'invalid_replay',
            'message', 'replay.rulesVersion must match rulesVersion'
        );
    end if;

    if v_reason = 'defeat' then
        v_winner_id := p_replay->'outcome'->>'winner';
        v_won := (v_winner_id = v_attacker_id);
    else
        v_winner_id := null;
        v_won := (p_replay->'outcome'->>'winnerByTiebreak' = v_attacker_id);
    end if;

    v_xp := case when v_won then 2 else 1 end;

    -- 3) Consume one allowance atomically (attacker only).
    if v_policy = 'rolling_per_fight' then
        select * into v_consume
          from public.fight_quota_consume_one(p_account_id, v_now);
        if not v_consume.ok then
            return jsonb_build_object(
                'ok', false,
                'code', coalesce(v_consume.code, 'allowance_exhausted'),
                'message', coalesce(v_consume.message, 'fight allowance exhausted'),
                'allowancesRemaining', 0,
                'utcDay', v_utc_day
            );
        end if;
        v_allowances_remaining := v_consume.available_after;
    else
        update public.fight_allowances
           set used_at = now()
         where fight_allowance_id = (
            select fa.fight_allowance_id
              from public.fight_allowances fa
             where fa.account_id = p_account_id
               and fa.utc_day = v_utc_day
               and fa.used_at is null
             order by fa.slot_index
             for update skip locked
             limit 1
         )
         returning fight_allowance_id into v_allowance_id;

        if v_allowance_id is null then
            return jsonb_build_object(
                'ok', false,
                'code', 'allowance_exhausted',
                'message', 'fight allowance exhausted',
                'allowancesRemaining', 0,
                'utcDay', v_utc_day
            );
        end if;

        select count(*)::integer into v_allowances_remaining
          from public.fight_allowances
         where account_id = p_account_id
           and utc_day = v_utc_day
           and used_at is null;
    end if;

    -- 4) Persist battle + participants + replay + attacker ledger + outbox.
    insert into public.battles (
        battle_id,
        rules_version,
        seed,
        started_at,
        ended_at,
        initiator_account_id,
        initiator_account_character,
        winner_id,
        end_reason,
        utc_day
    ) values (
        p_battle_id,
        p_rules_version,
        p_seed,
        now(),
        now(),
        p_account_id,
        v_attacker_id,
        v_winner_id,
        v_reason,
        v_utc_day
    );

    insert into public.battle_participants (
        battle_id, character_id, side, hp_before, hp_after,
        weapon_kind, weapon_power, loadout_version_id
    ) values
        (
            p_battle_id, v_attacker_id, 'attacker',
            v_atk_hp_before,
            public._final_hp_from_replay(p_replay, v_attacker_id, v_atk_hp_before),
            v_atk_weapon_kind, v_atk_weapon_power, v_attacker_loadout
        ),
        (
            p_battle_id, v_defender_id, 'defender',
            v_def_hp_before,
            public._final_hp_from_replay(p_replay, v_defender_id, v_def_hp_before),
            v_def_weapon_kind, v_def_weapon_power, v_defender_loadout
        );

    insert into public.battle_replays (
        battle_id, replay_version, payload, input_hash, checksum
    ) values (
        p_battle_id, v_replay_version, p_replay, v_input_hash, v_checksum
    );

    insert into public.progression_ledger (
        entry_id, account_id, character_id, battle_id, delta_xp, reason
    ) values (
        gen_random_uuid(), p_account_id, v_attacker_id, p_battle_id, v_xp, 'battle'
    );

    insert into public.analytics_outbox (
        event_id, event_name, schema_version, context, payload
    ) values (
        gen_random_uuid(),
        'battle_completed',
        1,
        jsonb_build_object('accountId', p_account_id),
        jsonb_build_object(
            'battleId', p_battle_id,
            'won', v_won,
            'xpAwarded', v_xp
        )
    );

    -- 5) Idempotency row LAST so the unique constraint guards the write set.
    begin
        insert into public.battle_commands (account_id, idempotency_key, battle_id)
        values (p_account_id, p_idempotency_key, p_battle_id);
    exception
        when unique_violation then
            select
                b.battle_id,
                b.winner_id,
                b.end_reason,
                r.checksum
              into v_existing
              from public.battle_commands c
              join public.battles b using (battle_id)
              left join public.battle_replays r using (battle_id)
             where c.account_id = p_account_id
               and c.idempotency_key = p_idempotency_key;

            select coalesce(sum(delta_xp), 0)::integer into v_xp_awarded
              from public.progression_ledger
             where account_id = p_account_id
               and battle_id = v_existing.battle_id;

            if v_policy = 'rolling_per_fight' then
                select * into v_snap
                  from public.fight_quota_rolling_snapshot(p_account_id, v_now);
                v_allowances_remaining := v_snap.available;
            else
                select count(*)::integer into v_allowances_remaining
                  from public.fight_allowances
                 where account_id = p_account_id
                   and utc_day = v_utc_day
                   and used_at is null;
            end if;

            raise exception 'BOTORE_IDEMPOTENT_RACE'
                using errcode = 'PT401';
    end;

    if v_policy = 'rolling_per_fight' then
        -- Already set from consume; recompute in case of clock skew edge.
        select * into v_snap
          from public.fight_quota_rolling_snapshot(p_account_id, v_now);
        v_allowances_remaining := v_snap.available;
    end if;

    return jsonb_build_object(
        'ok', true,
        'repeated', false,
        'battleId', p_battle_id,
        'xpAwarded', v_xp,
        'replayChecksum', v_checksum,
        'winnerId', to_jsonb(v_winner_id),
        'reason', v_reason,
        'allowancesRemaining', v_allowances_remaining
    );

exception
    when sqlstate 'PT401' then
        select coalesce(sum(delta_xp), 0)::integer into v_xp_awarded
          from public.progression_ledger
         where account_id = p_account_id
           and battle_id = v_existing.battle_id;

        select c.refill_policy into v_policy
          from public.fight_quota_config c
         where c.id = true;
        if v_policy = 'rolling_per_fight' then
            select * into v_snap
              from public.fight_quota_rolling_snapshot(p_account_id, now());
            v_allowances_remaining := v_snap.available;
        else
            select count(*)::integer into v_allowances_remaining
              from public.fight_allowances
             where account_id = p_account_id
               and utc_day = v_utc_day
               and used_at is null;
        end if;

        return jsonb_build_object(
            'ok', true,
            'repeated', true,
            'battleId', v_existing.battle_id,
            'xpAwarded', v_xp_awarded,
            'replayChecksum', coalesce(v_existing.checksum, ''),
            'winnerId', to_jsonb(v_existing.winner_id),
            'reason', v_existing.end_reason,
            'allowancesRemaining', v_allowances_remaining
        );
end;
$$;

comment on function public.persist_fight_result(
    uuid, text, text, uuid, text, text, jsonb, jsonb, jsonb, date
) is
  'F3 Edge-only atomic fight persist. Rolling consumes fight_quota_state; daily consumes slots.';
