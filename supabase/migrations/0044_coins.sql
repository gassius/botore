-- 0044: player coins (ClickUp 1amjtrf0qq5)
--
-- Player-owned balance (never per-bot). Config-driven awards via coin_rules.
-- Fight awards wire through an AFTER INSERT trigger on progression_ledger so this
-- migration never create-or-replaces persist_fight_result / prepare_fight_context /
-- get_fight_allowance_summary (owned by #112 / 0043).
--
-- No spend_coins helper ships here — ledger/config support spends later without
-- unused callable surface.
-- Carlos yes required before merge (new migration).

-- Drop any leftover spend helper from earlier drafts (name may be absent).
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as sig
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname = 'spend_coins'
  loop
    execute format('drop function %s', r.sig);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Config (award/spend amounts — no literals in app or award SQL)
-- ---------------------------------------------------------------------------
create table if not exists public.coin_rules (
    rule_key text primary key
        check (rule_key ~ '^[a-z][a-z0-9_]*$'),
    kind text not null
        check (kind in ('award', 'spend')),
    amount integer not null
        check (amount >= 0 and amount <= 1000000),
    updated_at timestamptz not null default now()
);

comment on table public.coin_rules is
  'Coins: configurable award/spend amounts. Client never reads this table; SQL reads amounts.';

insert into public.coin_rules (rule_key, kind, amount) values
    ('start_grant', 'award', 200),
    ('fight_win', 'award', 20),
    ('fight_loss', 'award', 10)
on conflict (rule_key) do nothing;

alter table public.coin_rules enable row level security;

revoke all on table public.coin_rules from public;
revoke all on table public.coin_rules from anon;
revoke all on table public.coin_rules from authenticated;

-- ---------------------------------------------------------------------------
-- Balance (account / player scoped)
-- ---------------------------------------------------------------------------
create table if not exists public.player_coins (
    account_id uuid primary key references public.accounts (id) on delete cascade,
    balance bigint not null default 0
        check (balance >= 0),
    updated_at timestamptz not null default now()
);

comment on table public.player_coins is
  'Coins: per-player (account) balance. Client reads via get_coin_balance only.';

alter table public.player_coins enable row level security;

revoke all on table public.player_coins from public;
revoke all on table public.player_coins from anon;
revoke all on table public.player_coins from authenticated;

-- ---------------------------------------------------------------------------
-- Append-only ledger (idempotent via unique(account_id, ref_key))
-- ---------------------------------------------------------------------------
create table if not exists public.coin_ledger (
    entry_id uuid primary key default gen_random_uuid(),
    account_id uuid not null references public.accounts (id),
    delta integer not null
        check (delta <> 0),
    balance_after bigint not null
        check (balance_after >= 0),
    reason text not null
        check (reason in ('start_grant', 'migration_grant', 'fight_win', 'fight_loss', 'spend')),
    ref_key text not null,
    battle_id uuid references public.battles (battle_id),
    created_at timestamptz not null default now(),
    unique (account_id, ref_key)
);

comment on table public.coin_ledger is
  'Coins: append-only award/spend ledger. unique(account_id, ref_key) is the idempotency guard.';

-- Append-only via BEFORE triggers that RAISE (not RULES).
-- CREATE RULE … ON UPDATE/DELETE makes INSERT … ON CONFLICT illegal (0A000),
-- which breaks seed when coin_start_grant_on_account → coin_apply runs.
drop rule if exists coin_ledger_no_update on public.coin_ledger;
drop rule if exists coin_ledger_no_delete on public.coin_ledger;

create or replace function public.coin_ledger_append_only()
returns trigger
language plpgsql
as $$
begin
  raise exception 'coin_ledger is append-only'
    using errcode = 'P0001';
end;
$$;

comment on function public.coin_ledger_append_only() is
  'Coins: reject UPDATE/DELETE on coin_ledger (append-only).';

drop trigger if exists coin_ledger_no_update on public.coin_ledger;
drop trigger if exists coin_ledger_no_delete on public.coin_ledger;

create trigger coin_ledger_no_update
  before update on public.coin_ledger
  for each row
  execute function public.coin_ledger_append_only();

create trigger coin_ledger_no_delete
  before delete on public.coin_ledger
  for each row
  execute function public.coin_ledger_append_only();

revoke all on function public.coin_ledger_append_only() from public;
revoke all on function public.coin_ledger_append_only() from anon;
revoke all on function public.coin_ledger_append_only() from authenticated;

alter table public.coin_ledger enable row level security;

revoke all on table public.coin_ledger from public;
revoke all on table public.coin_ledger from anon;
revoke all on table public.coin_ledger from authenticated;

-- ---------------------------------------------------------------------------
-- Internal apply helper (service_role only)
-- ---------------------------------------------------------------------------
create or replace function public.coin_apply(
    p_account_id uuid,
    p_delta integer,
    p_reason text,
    p_ref_key text,
    p_battle_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_balance bigint;
    v_new_balance bigint;
    v_inserted uuid;
begin
    if p_account_id is null then
        raise exception 'coin_apply: account_id required'
            using errcode = '22023';
    end if;
    if p_delta is null or p_delta = 0 then
        raise exception 'coin_apply: delta must be non-zero'
            using errcode = '22023';
    end if;
    if p_ref_key is null or length(trim(p_ref_key)) = 0 then
        raise exception 'coin_apply: ref_key required'
            using errcode = '22023';
    end if;
    if p_reason is null or p_reason not in (
        'start_grant', 'migration_grant', 'fight_win', 'fight_loss', 'spend'
    ) then
        raise exception 'coin_apply: invalid reason %', p_reason
            using errcode = '22023';
    end if;

    -- Lock (or create) the balance row before deciding idempotency / balance_after.
    insert into public.player_coins (account_id, balance)
    values (p_account_id, 0)
    on conflict (account_id) do nothing;

    select balance into v_balance
      from public.player_coins
     where account_id = p_account_id
     for update;

    if exists (
        select 1 from public.coin_ledger
         where account_id = p_account_id and ref_key = p_ref_key
    ) then
        return jsonb_build_object(
            'ok', true,
            'applied', false,
            'balance', v_balance
        );
    end if;

    v_new_balance := v_balance + p_delta;
    if v_new_balance < 0 then
        raise exception 'coin_apply: balance would go negative (balance=%, delta=%)',
            v_balance, p_delta
            using errcode = '23514';
    end if;

    insert into public.coin_ledger (
        account_id, delta, balance_after, reason, ref_key, battle_id
    ) values (
        p_account_id, p_delta, v_new_balance, p_reason, p_ref_key, p_battle_id
    )
    on conflict (account_id, ref_key) do nothing
    returning entry_id into v_inserted;

    if v_inserted is null then
        -- Concurrent insert of the same ref_key won the race.
        select balance into v_balance
          from public.player_coins
         where account_id = p_account_id;
        return jsonb_build_object(
            'ok', true,
            'applied', false,
            'balance', v_balance
        );
    end if;

    update public.player_coins
       set balance = v_new_balance,
           updated_at = now()
     where account_id = p_account_id;

    return jsonb_build_object(
        'ok', true,
        'applied', true,
        'balance', v_new_balance,
        'delta', p_delta
    );
end;
$$;

comment on function public.coin_apply(uuid, integer, text, text, uuid) is
  'Coins: idempotent ledger append + balance update. service_role only.';

revoke all on function public.coin_apply(uuid, integer, text, text, uuid) from public;
revoke all on function public.coin_apply(uuid, integer, text, text, uuid) from anon;
revoke all on function public.coin_apply(uuid, integer, text, text, uuid) from authenticated;
grant execute on function public.coin_apply(uuid, integer, text, text, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Backfill existing non-NPC accounts (before accounts start-grant trigger)
-- ---------------------------------------------------------------------------
do $$
declare
    v_amount integer;
    r record;
begin
    select amount into v_amount
      from public.coin_rules
     where rule_key = 'start_grant' and kind = 'award';

    if v_amount is null or v_amount <= 0 then
        raise exception '0044 coins: missing coin_rules.start_grant';
    end if;

    for r in
        select a.id
          from public.accounts a
         where coalesce(a.is_npc, false) = false
    loop
        perform public.coin_apply(
            r.id,
            v_amount,
            'migration_grant',
            'migration-0044',
            null
        );
    end loop;
end $$;

-- ---------------------------------------------------------------------------
-- New-player start grant (non-NPC only)
-- ---------------------------------------------------------------------------
create or replace function public.coin_start_grant_on_account()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_amount integer;
begin
    if coalesce(new.is_npc, false) then
        return new;
    end if;

    select amount into v_amount
      from public.coin_rules
     where rule_key = 'start_grant' and kind = 'award';

    if v_amount is null or v_amount <= 0 then
        return new;
    end if;

    perform public.coin_apply(
        new.id,
        v_amount,
        'start_grant',
        'start',
        null
    );
    return new;
end;
$$;

drop trigger if exists coin_start_grant_on_account on public.accounts;
create trigger coin_start_grant_on_account
    after insert on public.accounts
    for each row
    execute function public.coin_start_grant_on_account();

comment on function public.coin_start_grant_on_account() is
  'Coins: grant start_grant from coin_rules to new non-NPC accounts.';

revoke all on function public.coin_start_grant_on_account() from public;
revoke all on function public.coin_start_grant_on_account() from anon;
revoke all on function public.coin_start_grant_on_account() from authenticated;

-- ---------------------------------------------------------------------------
-- Fight award via progression_ledger (no persist_fight_result edits)
-- ---------------------------------------------------------------------------
create or replace function public.coin_award_on_battle_ledger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_rule text;
    v_reason text;
    v_amount integer;
    v_is_npc boolean;
begin
    if new.reason is distinct from 'battle' or new.battle_id is null then
        return new;
    end if;

    -- Attacker-only awards: never grant coins to NPC / defender accounts.
    select coalesce(is_npc, false) into v_is_npc
      from public.accounts
     where id = new.account_id;
    if coalesce(v_is_npc, false) then
        return new;
    end if;

    if new.delta_xp = 2 then
        v_rule := 'fight_win';
        v_reason := 'fight_win';
    else
        v_rule := 'fight_loss';
        v_reason := 'fight_loss';
    end if;

    select amount into v_amount
      from public.coin_rules
     where rule_key = v_rule and kind = 'award';

    if v_amount is null or v_amount <= 0 then
        return new;
    end if;

    perform public.coin_apply(
        new.account_id,
        v_amount,
        v_reason,
        'battle:' || new.battle_id::text,
        new.battle_id
    );
    return new;
end;
$$;

drop trigger if exists coin_award_on_battle_ledger on public.progression_ledger;
create trigger coin_award_on_battle_ledger
    after insert on public.progression_ledger
    for each row
    when (new.reason = 'battle' and new.battle_id is not null)
    execute function public.coin_award_on_battle_ledger();

comment on function public.coin_award_on_battle_ledger() is
  'Coins: award fight_win/fight_loss from coin_rules when progression_ledger battle XP is inserted.';

revoke all on function public.coin_award_on_battle_ledger() from public;
revoke all on function public.coin_award_on_battle_ledger() from anon;
revoke all on function public.coin_award_on_battle_ledger() from authenticated;

-- ---------------------------------------------------------------------------
-- Authenticated read: get_coin_balance()
-- ---------------------------------------------------------------------------
create or replace function public.get_coin_balance()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
    v_caller uuid := auth.uid();
    v_jwt_role text := coalesce(auth.role(), '');
    v_balance bigint;
begin
    if v_jwt_role is distinct from 'authenticated' or v_caller is null then
        raise exception 'forbidden: get_coin_balance requires authenticated auth.uid()'
            using errcode = '42501';
    end if;

    select balance into v_balance
      from public.player_coins
     where account_id = v_caller;

    return jsonb_build_object(
        'ok', true,
        'balance', coalesce(v_balance, 0)
    );
end;
$$;

comment on function public.get_coin_balance() is
  'Sanctioned client read: {ok, balance} for auth.uid() only. EXECUTE authenticated only. No table GRANT.';

revoke all on function public.get_coin_balance() from public;
revoke all on function public.get_coin_balance() from anon;
revoke all on function public.get_coin_balance() from service_role;
grant execute on function public.get_coin_balance() to authenticated;

-- ---------------------------------------------------------------------------
-- Edge helper: get_battle_coin_award (service_role)
-- ---------------------------------------------------------------------------
create or replace function public.get_battle_coin_award(
    p_account_id uuid,
    p_battle_id uuid
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_delta integer := 0;
    v_balance bigint := 0;
begin
    if p_account_id is null or p_battle_id is null then
        raise exception 'get_battle_coin_award: account_id and battle_id required'
            using errcode = '22023';
    end if;

    select coalesce(cl.delta, 0) into v_delta
      from public.coin_ledger cl
     where cl.account_id = p_account_id
       and cl.ref_key = 'battle:' || p_battle_id::text
     limit 1;

    if v_delta is null then
        v_delta := 0;
    end if;

    select coalesce(pc.balance, 0) into v_balance
      from public.player_coins pc
     where pc.account_id = p_account_id;

    return jsonb_build_object(
        'ok', true,
        'coinsAwarded', coalesce(v_delta, 0),
        'coinBalance', coalesce(v_balance, 0)
    );
end;
$$;

comment on function public.get_battle_coin_award(uuid, uuid) is
  'Coins: edge helper returning coinsAwarded + coinBalance for a battle. service_role only.';

revoke all on function public.get_battle_coin_award(uuid, uuid) from public;
revoke all on function public.get_battle_coin_award(uuid, uuid) from anon;
revoke all on function public.get_battle_coin_award(uuid, uuid) from authenticated;
grant execute on function public.get_battle_coin_award(uuid, uuid) to service_role;
