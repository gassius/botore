-- 0045: combat-v2 schema (ENG-3 / ClickUp 1amjtrf0qt6)
--
-- Adds core/free_points/quirk/rules_version on character_build_versions,
-- retune_available on characters, parts_catalogue.stat_profile, combat_rules_config
-- singleton (ships active_rules_version = combat-v1), and pure derivation helpers.
-- RPCs + backfill land in 0046. Carlos yes required before merge / hosted db push.
-- Flag flip is NOT part of this migration.

-- ---------------------------------------------------------------------------
-- Validation helpers (IMMUTABLE; usable from CHECKs)
-- ---------------------------------------------------------------------------
create or replace function public._valid_quirk(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = public, extensions
as $$
declare
  v_key text;
  v_val jsonb;
  v_n integer;
  v_keys text[] := array['qa', 'ha', 'ap', 'bd', 'dd', 'rd'];
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    return false;
  end if;
  if (select count(*) from jsonb_object_keys(p)) <> 6 then
    return false;
  end if;
  foreach v_key in array v_keys loop
    if not (p ? v_key) then
      return false;
    end if;
    v_val := p -> v_key;
    if jsonb_typeof(v_val) <> 'number' then
      return false;
    end if;
    if (v_val::text) ~ '\.' then
      return false;
    end if;
    v_n := (v_val #>> '{}')::integer;
    if v_n < -3 or v_n > 3 then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

comment on function public._valid_quirk(jsonb) is
  'combat-v2: quirk must be {qa,ha,ap,bd,dd,rd} each integer -3..3.';

revoke all on function public._valid_quirk(jsonb) from public;
revoke all on function public._valid_quirk(jsonb) from anon;
revoke all on function public._valid_quirk(jsonb) from authenticated;
grant execute on function public._valid_quirk(jsonb) to service_role;

create or replace function public._valid_free_points(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = public, extensions
as $$
declare
  v_key text;
  v_val jsonb;
  v_n integer;
  v_sum integer := 0;
  v_keys text[] := array['str', 'spd', 'agi', 'sta'];
begin
  if p is null then
    return true;
  end if;
  if jsonb_typeof(p) <> 'object' then
    return false;
  end if;
  if (select count(*) from jsonb_object_keys(p)) <> 4 then
    return false;
  end if;
  foreach v_key in array v_keys loop
    if not (p ? v_key) then
      return false;
    end if;
    v_val := p -> v_key;
    if jsonb_typeof(v_val) <> 'number' then
      return false;
    end if;
    if (v_val::text) ~ '\.' then
      return false;
    end if;
    v_n := (v_val #>> '{}')::integer;
    if v_n < 0 then
      return false;
    end if;
    v_sum := v_sum + v_n;
  end loop;
  return v_sum = 6;
end;
$$;

comment on function public._valid_free_points(jsonb) is
  'combat-v2: free_points null or {str,spd,agi,sta} ints >= 0 summing to 6.';

revoke all on function public._valid_free_points(jsonb) from public;
revoke all on function public._valid_free_points(jsonb) from anon;
revoke all on function public._valid_free_points(jsonb) from authenticated;
grant execute on function public._valid_free_points(jsonb) to service_role;

create or replace function public._valid_stat_profile(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = public, extensions
as $$
declare
  v_top text;
  v_key text;
  v_val jsonb;
  v_sub jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    return false;
  end if;

  for v_top in select jsonb_object_keys(p) loop
    if v_top not in ('core', 'sec') then
      return false;
    end if;
    v_sub := p -> v_top;
    if jsonb_typeof(v_sub) <> 'object' then
      return false;
    end if;
    for v_key in select jsonb_object_keys(v_sub) loop
      if v_top = 'core' and v_key not in ('str', 'spd', 'agi', 'sta') then
        return false;
      end if;
      if v_top = 'sec' and v_key not in ('qa', 'ha', 'ap', 'bd', 'dd', 'rd') then
        return false;
      end if;
      v_val := v_sub -> v_key;
      if jsonb_typeof(v_val) <> 'number' then
        return false;
      end if;
      if (v_val::text) ~ '\.' then
        return false;
      end if;
    end loop;
  end loop;
  return true;
end;
$$;

comment on function public._valid_stat_profile(jsonb) is
  'combat-v2: stat_profile object with optional core/sec; lowercase keys only; integer values.';

revoke all on function public._valid_stat_profile(jsonb) from public;
revoke all on function public._valid_stat_profile(jsonb) from anon;
revoke all on function public._valid_stat_profile(jsonb) from authenticated;
grant execute on function public._valid_stat_profile(jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- character_build_versions: additive combat-v2 columns
-- ---------------------------------------------------------------------------
alter table public.character_build_versions
  add column if not exists core_str smallint,
  add column if not exists core_spd smallint,
  add column if not exists core_agi smallint,
  add column if not exists core_sta smallint,
  add column if not exists free_points jsonb,
  add column if not exists quirk jsonb,
  add column if not exists rules_version text not null default 'combat-v1';

alter table public.character_build_versions
  drop constraint if exists character_build_versions_rules_version_check;

alter table public.character_build_versions
  add constraint character_build_versions_rules_version_check
  check (rules_version in ('combat-v1', 'combat-v2'));

alter table public.character_build_versions
  drop constraint if exists character_build_versions_v2_shape_check;

alter table public.character_build_versions
  add constraint character_build_versions_v2_shape_check
  check (
    (
      rules_version = 'combat-v1'
      and core_str is null
      and core_spd is null
      and core_agi is null
      and core_sta is null
      and free_points is null
      and quirk is null
    )
    or (
      rules_version = 'combat-v2'
      and core_str is not null
      and core_spd is not null
      and core_agi is not null
      and core_sta is not null
      and core_str between 0 and 10
      and core_spd between 0 and 10
      and core_agi between 0 and 10
      and core_sta between 0 and 10
      and (core_str + core_spd + core_agi + core_sta) = 12
      and public._valid_quirk(quirk)
      and public._valid_free_points(free_points)
    )
  );

comment on column public.character_build_versions.core_str is
  'combat-v2 core STR (null on combat-v1 rows).';
comment on column public.character_build_versions.core_spd is
  'combat-v2 core SPD (null on combat-v1 rows).';
comment on column public.character_build_versions.core_agi is
  'combat-v2 core AGI (null on combat-v1 rows).';
comment on column public.character_build_versions.core_sta is
  'combat-v2 core STA (null on combat-v1 rows).';
comment on column public.character_build_versions.free_points is
  'combat-v2 free allocation {str,spd,agi,sta} sum 6; null for NPCs.';
comment on column public.character_build_versions.quirk is
  'combat-v2 quirk {qa,ha,ap,bd,dd,rd} each -3..3.';
comment on column public.character_build_versions.rules_version is
  'combat-v1 (legacy columns) or combat-v2 (core/free/quirk). Default combat-v1.';

-- Recreate view with new columns APPENDED (preserve %rowtype / select order).
-- CASCADE drops admin_fight_readiness / admin_bots_overview; recreate below.
drop view if exists public.current_character_builds cascade;

create view public.current_character_builds
with (security_invoker = true) as
select distinct on (character_id)
  character_id,
  hp,
  strength,
  agility,
  speed,
  weapon_kind,
  weapon_power,
  core_str,
  core_spd,
  core_agi,
  core_sta,
  free_points,
  quirk,
  rules_version
from public.character_build_versions
order by character_id, created_at desc, build_version_id desc;

grant select on public.current_character_builds to authenticated, anon;

-- Recreate dependent admin views (bodies from 0014 / 0018).
create or replace view public.admin_fight_readiness
with (security_invoker = true) as
select
    c.character_id,
    c.display_name,
    c.is_opponent,
    c.account_id,
    (cb.character_id is not null) as has_combat_build,
    (cl.character_id is not null) as has_confirmed_loadout,
    cl.loadout_version_id,
    cl.atlas_version,
    coalesce(fa.remaining, 0) as allowances_remaining_today,
    case
        when c.is_opponent then
            case when cb.character_id is not null and cl.character_id is not null
                 then 'ready_as_opponent' else 'incomplete' end
        when cb.character_id is not null
             and cl.character_id is not null
             and coalesce(fa.remaining, 0) > 0
            then 'ready_to_fight'
        when cb.character_id is not null and cl.character_id is not null
            then 'no_allowance'
        else 'incomplete'
    end as readiness
from public.characters c
left join public.current_character_builds cb using (character_id)
left join public.current_bot_loadouts cl using (character_id)
left join lateral (
    select count(*)::integer as remaining
      from public.fight_allowances a
     where a.account_id = c.account_id
       and a.utc_day = (now() at time zone 'utc')::date
       and a.used_at is null
) fa on true
order by c.is_opponent, c.character_id;

revoke all on table public.admin_fight_readiness from public;
revoke all on table public.admin_fight_readiness from anon;
revoke all on table public.admin_fight_readiness from authenticated;
grant select on public.admin_fight_readiness to service_role;

create or replace view public.admin_bots_overview
with (security_invoker = true) as
select
    c.character_id,
    c.display_name,
    c.is_opponent,
    c.account_id,
    p.display_name as account_display_name,
    c.created_at as character_created_at,
    cb.hp,
    cb.strength,
    cb.agility,
    cb.speed,
    cb.weapon_kind as build_weapon_kind,
    cb.weapon_power as build_weapon_power,
    cl.loadout_version_id,
    cl.atlas_version,
    cl.loadout,
    cl.created_at as loadout_confirmed_at,
    fr.readiness,
    fr.allowances_remaining_today
from public.characters c
left join public.profiles p on p.account_id = c.account_id
left join public.current_character_builds cb using (character_id)
left join public.current_bot_loadouts cl using (character_id)
left join public.admin_fight_readiness fr using (character_id)
order by c.is_opponent, c.character_id;

revoke all on table public.admin_bots_overview from public;
revoke all on table public.admin_bots_overview from anon;
revoke all on table public.admin_bots_overview from authenticated;
grant select on public.admin_bots_overview to service_role;

-- ---------------------------------------------------------------------------
-- characters.retune_available (D2 one-shot free retune)
-- ---------------------------------------------------------------------------
alter table public.characters
  add column if not exists retune_available boolean not null default false;

comment on column public.characters.retune_available is
  'D2: one-shot free retune after combat-v2 backfill; false for NPCs / after use.';

-- ---------------------------------------------------------------------------
-- parts_catalogue.stat_profile
-- ---------------------------------------------------------------------------
alter table public.parts_catalogue
  add column if not exists stat_profile jsonb not null default '{}'::jsonb;

alter table public.parts_catalogue
  drop constraint if exists parts_catalogue_stat_profile_check;

alter table public.parts_catalogue
  add constraint parts_catalogue_stat_profile_check
  check (public._valid_stat_profile(stat_profile));

comment on column public.parts_catalogue.stat_profile is
  'combat-v2 frame core lean and/or equipment secondary modifiers (lowercase keys).';

-- Seed frame + equipment profiles (idempotent; ENG-1 FRAME_PROFILES / EQUIPMENT_PROFILES).
update public.parts_catalogue set stat_profile = '{"core":{"str":1,"spd":1,"agi":0,"sta":1}}'::jsonb
 where part_id = 'body-chassis';
update public.parts_catalogue set stat_profile = '{"core":{"str":1,"spd":0,"agi":0,"sta":2}}'::jsonb
 where part_id = 'body-boiler';
update public.parts_catalogue set stat_profile = '{"core":{"str":2,"spd":0,"agi":0,"sta":1}}'::jsonb
 where part_id = 'body-slab';
update public.parts_catalogue set stat_profile = '{"core":{"str":0,"spd":1,"agi":1,"sta":0}}'::jsonb
 where part_id = 'legs-stock';
update public.parts_catalogue set stat_profile = '{"core":{"str":0,"spd":2,"agi":0,"sta":0}}'::jsonb
 where part_id = 'legs-piston';
update public.parts_catalogue set stat_profile = '{"core":{"str":0,"spd":0,"agi":1,"sta":0}}'::jsonb
 where part_id = 'head-visor';
update public.parts_catalogue set stat_profile = '{"core":{"str":1,"spd":0,"agi":0,"sta":0}}'::jsonb
 where part_id = 'head-welder';
update public.parts_catalogue set stat_profile = '{"core":{"str":0,"spd":1,"agi":0,"sta":0}}'::jsonb
 where part_id = 'head-can';

update public.parts_catalogue set stat_profile = '{"sec":{"qa":3,"ha":3}}'::jsonb
 where part_id = 'weapon-sword';
update public.parts_catalogue set stat_profile = '{"sec":{"qa":-5,"ha":16,"ap":-7,"rd":-7}}'::jsonb
 where part_id = 'weapon-axe';
update public.parts_catalogue set stat_profile = '{"sec":{"ha":10,"ap":-6,"bd":4,"rd":-6}}'::jsonb
 where part_id = 'weapon-mace';
update public.parts_catalogue set stat_profile = '{"sec":{"qa":11,"ha":-8,"ap":5,"bd":-4}}'::jsonb
 where part_id = 'weapon-dagger';
update public.parts_catalogue set stat_profile = '{"sec":{"qa":-8,"ha":20,"ap":-8,"rd":-8}}'::jsonb
 where part_id = 'weapon-hammer';
update public.parts_catalogue set stat_profile = '{"sec":{"qa":2,"ap":10,"dd":-4}}'::jsonb
 where part_id = 'weapon-spear';
update public.parts_catalogue set stat_profile = '{"sec":{"ha":-8,"bd":16,"dd":-4}}'::jsonb
 where part_id = 'weapon-shield';
update public.parts_catalogue set stat_profile = '{"sec":{}}'::jsonb
 where part_id = 'arms-stock';
update public.parts_catalogue set stat_profile = '{"sec":{"qa":-6,"ha":6,"bd":6,"rd":-8}}'::jsonb
 where part_id = 'arms-heavy';

-- ---------------------------------------------------------------------------
-- combat_rules_config singleton (ships combat-v1; flip via set_active_rules_version)
-- ---------------------------------------------------------------------------
create table if not exists public.combat_rules_config (
  id boolean primary key default true check (id),
  active_rules_version text not null default 'combat-v1'
    check (active_rules_version in ('combat-v1', 'combat-v2')),
  updated_at timestamptz not null default now()
);

comment on table public.combat_rules_config is
  'ENG-3: singleton active fight rules version. Client never SELECTs; flip via set_active_rules_version (service_role).';

insert into public.combat_rules_config (id, active_rules_version)
values (true, 'combat-v1')
on conflict (id) do nothing;

alter table public.combat_rules_config enable row level security;

revoke all on table public.combat_rules_config from public;
revoke all on table public.combat_rules_config from anon;
revoke all on table public.combat_rules_config from authenticated;

-- ---------------------------------------------------------------------------
-- Derivation helpers
-- ---------------------------------------------------------------------------
create or replace function public._quirk_v2(p_character_id text)
returns jsonb
language plpgsql
immutable
set search_path = public, extensions
as $$
declare
  v_attr text;
  v_digest bytea;
  v_n bigint;
  v_out jsonb := '{}'::jsonb;
begin
  if p_character_id is null then
    raise exception 'invalid_character_id: required' using errcode = '22023';
  end if;
  foreach v_attr in array array['qa', 'ha', 'ap', 'bd', 'dd', 'rd'] loop
    v_digest := digest(convert_to(p_character_id || '|quirk|' || v_attr, 'UTF8'), 'sha256');
    v_n :=
      ((get_byte(v_digest, 0)::bigint << 24)
       | (get_byte(v_digest, 1)::bigint << 16)
       | (get_byte(v_digest, 2)::bigint << 8)
       | get_byte(v_digest, 3)::bigint);
    v_out := v_out || jsonb_build_object(v_attr, (v_n % 7) - 3);
  end loop;
  return v_out;
end;
$$;

comment on function public._quirk_v2(text) is
  'combat-v2: deterministic quirk from sha256(characterId|quirk|attr); matches ENG-1 quirkFor().';

revoke all on function public._quirk_v2(text) from public;
revoke all on function public._quirk_v2(text) from anon;
revoke all on function public._quirk_v2(text) from authenticated;
grant execute on function public._quirk_v2(text) to service_role;

create or replace function public.derive_core_v2(
  p_head text,
  p_body text,
  p_legs text,
  p_free jsonb
)
returns jsonb
language plpgsql
stable
set search_path = public, extensions
as $$
declare
  v_head text := coalesce(nullif(p_head, ''), 'head-visor');
  v_body text := coalesce(nullif(p_body, ''), 'body-chassis');
  v_legs text := coalesce(nullif(p_legs, ''), 'legs-stock');
  v_str integer := 0;
  v_spd integer := 0;
  v_agi integer := 0;
  v_sta integer := 0;
  v_part text;
  v_add_str integer;
  v_add_spd integer;
  v_add_agi integer;
  v_add_sta integer;
begin
  foreach v_part in array array[v_head, v_body, v_legs] loop
    select
      coalesce((pc.stat_profile #>> '{core,str}')::integer, 0),
      coalesce((pc.stat_profile #>> '{core,spd}')::integer, 0),
      coalesce((pc.stat_profile #>> '{core,agi}')::integer, 0),
      coalesce((pc.stat_profile #>> '{core,sta}')::integer, 0)
      into v_add_str, v_add_spd, v_add_agi, v_add_sta
      from public.parts_catalogue pc
     where pc.part_id = v_part;
    if found then
      v_str := v_str + v_add_str;
      v_spd := v_spd + v_add_spd;
      v_agi := v_agi + v_add_agi;
      v_sta := v_sta + v_add_sta;
    end if;
  end loop;

  if p_free is not null then
    v_str := v_str + coalesce((p_free #>> '{str}')::integer, 0);
    v_spd := v_spd + coalesce((p_free #>> '{spd}')::integer, 0);
    v_agi := v_agi + coalesce((p_free #>> '{agi}')::integer, 0);
    v_sta := v_sta + coalesce((p_free #>> '{sta}')::integer, 0);
  end if;

  return jsonb_build_object(
    'str', v_str,
    'spd', v_spd,
    'agi', v_agi,
    'sta', v_sta
  );
end;
$$;

comment on function public.derive_core_v2(text, text, text, jsonb) is
  'combat-v2: sum frame core profiles (stock fallbacks) + free points. Caller validates budget.';

revoke all on function public.derive_core_v2(text, text, text, jsonb) from public;
revoke all on function public.derive_core_v2(text, text, text, jsonb) from anon;
revoke all on function public.derive_core_v2(text, text, text, jsonb) from authenticated;
grant execute on function public.derive_core_v2(text, text, text, jsonb) to service_role;

create or replace function public.derive_secondaries_v2(
  p_core jsonb,
  p_quirk jsonb,
  p_equip_sec jsonb
)
returns jsonb
language plpgsql
immutable
set search_path = public, extensions
as $$
declare
  v_str integer := coalesce((p_core #>> '{str}')::integer, 0);
  v_spd integer := coalesce((p_core #>> '{spd}')::integer, 0);
  v_agi integer := coalesce((p_core #>> '{agi}')::integer, 0);
  v_sta integer := coalesce((p_core #>> '{sta}')::integer, 0);
  v_key text;
  v_weighted integer;
  v_equip integer;
  v_quirk integer;
  v_out jsonb := '{}'::jsonb;
begin
  -- weights from ENG-1 SECONDARY_WEIGHTS / spec §5
  foreach v_key in array array['qa', 'ha', 'ap', 'bd', 'dd', 'rd'] loop
    case v_key
      when 'qa' then v_weighted := 20 + (0 * v_str) + (5 * v_spd) + (3 * v_agi) + (1 * v_sta);
      when 'ha' then v_weighted := 20 + (8 * v_str) + (-2 * v_spd) + (0 * v_agi) + (1 * v_sta);
      when 'ap' then v_weighted := 20 + (-2 * v_str) + (1 * v_spd) + (5 * v_agi) + (0 * v_sta);
      when 'bd' then v_weighted := 20 + (5 * v_str) + (-1 * v_spd) + (0 * v_agi) + (4 * v_sta);
      when 'dd' then v_weighted := 20 + (-1 * v_str) + (0 * v_spd) + (5 * v_agi) + (0 * v_sta);
      when 'rd' then v_weighted := 20 + (-1 * v_str) + (5 * v_spd) + (3 * v_agi) + (1 * v_sta);
    end case;
    v_equip := coalesce((p_equip_sec #>> array[v_key])::integer, 0);
    if v_equip < -25 then v_equip := -25; end if;
    if v_equip > 25 then v_equip := 25; end if;
    v_quirk := coalesce((p_quirk #>> array[v_key])::integer, 0);
    v_weighted := v_weighted + v_quirk + v_equip;
    if v_weighted < 0 then v_weighted := 0; end if;
    if v_weighted > 100 then v_weighted := 100; end if;
    v_out := v_out || jsonb_build_object(v_key, v_weighted);
  end loop;
  return v_out;
end;
$$;

comment on function public.derive_secondaries_v2(jsonb, jsonb, jsonb) is
  'combat-v2: sec_k = clamp(0,100, 20 + Σw·core + quirk_k + clamp(-25,25,equip_k)).';

revoke all on function public.derive_secondaries_v2(jsonb, jsonb, jsonb) from public;
revoke all on function public.derive_secondaries_v2(jsonb, jsonb, jsonb) from anon;
revoke all on function public.derive_secondaries_v2(jsonb, jsonb, jsonb) from authenticated;
grant execute on function public.derive_secondaries_v2(jsonb, jsonb, jsonb) to service_role;

create or replace function public.derive_fighter_snapshot_v2(p_character_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_build public.current_character_builds%rowtype;
  v_loadout public.current_bot_loadouts%rowtype;
  v_name text;
  v_weapon text;
  v_arms text;
  v_weapon_kind text;
  v_core jsonb;
  v_quirk jsonb;
  v_equip jsonb := '{"qa":0,"ha":0,"ap":0,"bd":0,"dd":0,"rd":0}'::jsonb;
  v_sec_part jsonb;
  v_sec jsonb;
  v_sta integer;
  v_spd integer;
  v_key text;
  v_n integer;
begin
  if p_character_id is null or length(trim(p_character_id)) = 0 then
    return null;
  end if;

  select * into v_build
    from public.current_character_builds
   where character_id = p_character_id;
  if not found or v_build.rules_version is distinct from 'combat-v2' then
    return null;
  end if;

  select c.display_name into v_name
    from public.characters c
   where c.character_id = p_character_id;
  if not found then
    return null;
  end if;

  select * into v_loadout
    from public.current_bot_loadouts
   where character_id = p_character_id;

  v_weapon := coalesce(v_loadout.loadout->>'weapon', 'weapon-sword');
  v_arms := coalesce(nullif(v_loadout.loadout->>'arms', ''), 'arms-stock');

  select pc.weapon_kind into v_weapon_kind
    from public.parts_catalogue pc
   where pc.part_id = v_weapon
     and pc.slot_kind = 'weapon'
     and pc.is_active;
  if v_weapon_kind is null then
    v_weapon_kind := coalesce(v_build.weapon_kind, 'sword');
  end if;

  v_core := jsonb_build_object(
    'str', v_build.core_str,
    'spd', v_build.core_spd,
    'agi', v_build.core_agi,
    'sta', v_build.core_sta
  );
  v_quirk := coalesce(v_build.quirk, public._quirk_v2(p_character_id));

  -- Sum equipment sec from weapon + arms catalogue profiles.
  for v_sec_part in
    select coalesce(pc.stat_profile -> 'sec', '{}'::jsonb)
      from public.parts_catalogue pc
     where pc.part_id in (v_weapon, v_arms)
  loop
    for v_key in select jsonb_object_keys(v_sec_part) loop
      v_n := coalesce((v_equip #>> array[v_key])::integer, 0)
           + coalesce((v_sec_part #>> array[v_key])::integer, 0);
      v_equip := v_equip || jsonb_build_object(v_key, v_n);
    end loop;
  end loop;

  v_sec := public.derive_secondaries_v2(v_core, v_quirk, v_equip);
  v_sta := v_build.core_sta;
  v_spd := v_build.core_spd;

  return jsonb_build_object(
    'characterId', p_character_id,
    'displayName', v_name,
    'rulesVersion', 'combat-v2',
    'core', v_core,
    'sec', v_sec,
    'hp', 40 + v_sta,
    'energy', 32 + 8 * v_sta,
    'tempo', 100 + 3 * v_spd + 2 * v_sta,
    'weaponKind', v_weapon_kind
  );
end;
$$;

comment on function public.derive_fighter_snapshot_v2(text) is
  'combat-v2: FighterSnapshotV2 from latest v2 build + loadout equipment. Null if no v2 build. service_role.';

revoke all on function public.derive_fighter_snapshot_v2(text) from public;
revoke all on function public.derive_fighter_snapshot_v2(text) from anon;
revoke all on function public.derive_fighter_snapshot_v2(text) from authenticated;
grant execute on function public.derive_fighter_snapshot_v2(text) to service_role;
