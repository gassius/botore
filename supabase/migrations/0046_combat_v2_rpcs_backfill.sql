-- 0046: combat-v2 RPCs + backfill (ENG-3 / ClickUp 1amjtrf0qt6)
--
-- Depends on 0045. DROP 3-arg create_owned_character before 4-arg.
-- Legacy build columns on new v2 rows are copied forward (not re-derived)
-- so flag=combat-v1 remains a byte-identical rollback for existing bots.
-- Flag ships combat-v1; hosted flip via set_active_rules_version needs Carlos.



-- ---------------------------------------------------------------------------
-- Budget helpers
-- ---------------------------------------------------------------------------
create or replace function public._balanced_free_points()
returns jsonb
language sql
immutable
set search_path = public
as $$
  select '{"str":2,"spd":1,"agi":1,"sta":2}'::jsonb;
$$;

revoke all on function public._balanced_free_points() from public;
revoke all on function public._balanced_free_points() from anon;
revoke all on function public._balanced_free_points() from authenticated;
grant execute on function public._balanced_free_points() to service_role;

create or replace function public._validate_build_budget_v2(
  p_frame_core jsonb,
  p_free jsonb
)
returns jsonb
language plpgsql
immutable
set search_path = public, extensions
as $$
declare
  v_fs integer;
  v_fd integer;
  v_fa integer;
  v_ft integer;
  v_str integer;
  v_spd integer;
  v_agi integer;
  v_sta integer;
  v_core_sum integer;
begin
  if p_free is null or jsonb_typeof(p_free) <> 'object' then
    return jsonb_build_object(
      'ok', false,
      'code', 'free_points_sum',
      'message', 'free points must sum to 6, got invalid object'
    );
  end if;

  -- M1 / ENG-1 parity: each free value must be a non-negative integer (else free_points_sum).
  if not public._valid_free_points(p_free) then
    begin
      -- Fractional or non-numeric → free_points_sum (same as domain).
      if exists (
        select 1
          from jsonb_each(p_free) e
         where jsonb_typeof(e.value) = 'number'
           and (e.value::text) ~ '\.'
      ) then
        return jsonb_build_object(
          'ok', false,
          'code', 'free_points_sum',
          'message', 'free points must be non-negative integers summing to 6'
        );
      end if;
      v_fs := (p_free #>> '{str}')::integer;
      v_fd := (p_free #>> '{spd}')::integer;
      v_fa := (p_free #>> '{agi}')::integer;
      v_ft := (p_free #>> '{sta}')::integer;
      if v_fs is not null and v_fd is not null and v_fa is not null and v_ft is not null
         and (v_fs < 0 or v_fd < 0 or v_fa < 0 or v_ft < 0) then
        return jsonb_build_object(
          'ok', false,
          'code', 'free_points_sum',
          'message', 'free points must be non-negative integers summing to 6'
        );
      end if;
      if v_fs is not null and v_fd is not null and v_fa is not null and v_ft is not null
         and v_fs >= 0 and v_fd >= 0 and v_fa >= 0 and v_ft >= 0
         and (select count(*) from jsonb_object_keys(p_free)) = 4 then
        return jsonb_build_object(
          'ok', false,
          'code', 'free_points_sum',
          'message', format('free points must sum to 6, got %s', v_fs + v_fd + v_fa + v_ft)
        );
      end if;
    exception when others then
      null;
    end;
    return jsonb_build_object(
      'ok', false,
      'code', 'free_points_sum',
      'message', 'free points must be non-negative integers summing to 6'
    );
  end if;

  v_fs := (p_free #>> '{str}')::integer;
  v_fd := (p_free #>> '{spd}')::integer;
  v_fa := (p_free #>> '{agi}')::integer;
  v_ft := (p_free #>> '{sta}')::integer;

  v_str := coalesce((p_frame_core #>> '{str}')::integer, 0) + v_fs;
  v_spd := coalesce((p_frame_core #>> '{spd}')::integer, 0) + v_fd;
  v_agi := coalesce((p_frame_core #>> '{agi}')::integer, 0) + v_fa;
  v_sta := coalesce((p_frame_core #>> '{sta}')::integer, 0) + v_ft;
  v_core_sum := v_str + v_spd + v_agi + v_sta;

  if v_core_sum <> 12 then
    return jsonb_build_object(
      'ok', false,
      'code', 'budget_sum',
      'message', format('core points must sum to 12, got %s', v_core_sum)
    );
  end if;

  if v_str < 0 or v_str > 10 then
    return jsonb_build_object('ok', false, 'code', 'core_cap',
      'message', format('core.str must be 0..10, got %s', v_str));
  end if;
  if v_spd < 0 or v_spd > 10 then
    return jsonb_build_object('ok', false, 'code', 'core_cap',
      'message', format('core.spd must be 0..10, got %s', v_spd));
  end if;
  if v_agi < 0 or v_agi > 10 then
    return jsonb_build_object('ok', false, 'code', 'core_cap',
      'message', format('core.agi must be 0..10, got %s', v_agi));
  end if;
  if v_sta < 0 or v_sta > 10 then
    return jsonb_build_object('ok', false, 'code', 'core_cap',
      'message', format('core.sta must be 0..10, got %s', v_sta));
  end if;

  return jsonb_build_object(
    'ok', true,
    'core', jsonb_build_object('str', v_str, 'spd', v_spd, 'agi', v_agi, 'sta', v_sta)
  );
end;
$$;

revoke all on function public._validate_build_budget_v2(jsonb, jsonb) from public;
revoke all on function public._validate_build_budget_v2(jsonb, jsonb) from anon;
revoke all on function public._validate_build_budget_v2(jsonb, jsonb) from authenticated;
grant execute on function public._validate_build_budget_v2(jsonb, jsonb) to service_role;


-- ---------------------------------------------------------------------------
-- create_owned_character: drop 3-arg overload before 4-arg (PostgREST ambiguity)
-- ---------------------------------------------------------------------------
drop function if exists public.create_owned_character(text, text, text);


create or replace function public.create_owned_character(
  p_display_name text,
  p_paint text default 'paint-crimson',
  p_weapon text default 'weapon-sword',
  p_free_points jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_caller uuid := auth.uid();
  v_jwt_role text := coalesce(auth.role(), '');
  v_deleted_at timestamptz;
  v_name_check jsonb;
  v_name text;
  v_count integer;
  v_cap integer;
  v_paint text;
  v_weapon text;
  v_character_id text;
  v_suffix text;
  v_loadout_version_id uuid;
  v_sound_tags jsonb;
  v_normalized jsonb;
  v_owned_parts boolean;
  v_free jsonb;
  v_core jsonb;
  v_budget jsonb;
  v_head text := 'head-visor';
  v_body text := 'body-chassis';
  v_legs text := 'legs-stock';
begin
  if v_jwt_role is distinct from 'authenticated' or v_caller is null then
    raise exception 'forbidden: create_owned_character requires authenticated auth.uid()'
      using errcode = '42501';
  end if;

  -- Lock the account row before ensure / name / cap checks so concurrent
  -- creates cannot race past the cap or duplicate-name guard (TOCTOU).
  select a.deleted_at into v_deleted_at
    from public.accounts a
   where a.id = v_caller
   for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'code', 'not_found',
      'message', 'account not found'
    );
  end if;

  if v_deleted_at is not null then
    return jsonb_build_object(
      'ok', false,
      'code', 'account_deleted',
      'message', 'account has been deleted'
    );
  end if;

  -- Ensure first bot / inventory grants exist before counting.
  if not exists (
    select 1 from public.characters c
     where c.account_id = v_caller
       and c.is_opponent = false
       and coalesce(c.owner_is_npc, false) = false
  ) then
    perform public.ensure_player_character(v_caller);
  end if;

  v_name_check := public._validate_bot_display_name(p_display_name);
  if coalesce((v_name_check->>'ok')::boolean, false) is not true then
    return v_name_check;
  end if;
  v_name := v_name_check->>'displayName';

  if exists (
    select 1 from public.characters c
     where c.account_id = v_caller
       and c.is_opponent = false
       and lower(c.display_name) = lower(v_name)
  ) then
    return jsonb_build_object(
      'ok', false,
      'code', 'name_taken',
      'message', 'You already have a bot with that name'
    );
  end if;

  v_cap := public._player_bot_limit();
  select count(*)::integer into v_count
    from public.characters c
   where c.account_id = v_caller
     and c.is_opponent = false
     and coalesce(c.owner_is_npc, false) = false;

  if v_count >= v_cap then
    return jsonb_build_object(
      'ok', false,
      'code', 'bot_cap_reached',
      'message', 'Your Ludus is full'
    );
  end if;

  v_paint := coalesce(nullif(trim(both from p_paint), ''), 'paint-crimson');
  v_weapon := coalesce(nullif(trim(both from p_weapon), ''), 'weapon-sword');

  if not exists (
    select 1 from public.parts_catalogue
     where part_id = 'chassis-basic' and is_active
  ) or not exists (
    select 1 from public.parts_catalogue
     where part_id = v_paint and slot_kind = 'paint' and is_active
  ) or not exists (
    select 1 from public.parts_catalogue
     where part_id = v_weapon and slot_kind = 'weapon' and is_active
  ) then
    return jsonb_build_object(
      'ok', false,
      'code', 'catalogue_incomplete',
      'message', 'That paint or weapon is not available'
    );
  end if;

  -- Net ownership (includes revokes), same as save_bot_loadout.
  v_owned_parts :=
    public.owned_part_quantity(v_caller, v_paint) > 0
    and public.owned_part_quantity(v_caller, v_weapon) > 0;

  if not v_owned_parts then
    return jsonb_build_object(
      'ok', false,
      'code', 'not_owned',
      'message', 'That paint or weapon is not unlocked yet'
    );
  end if;

  -- Validate free points before derive_core_v2 (casts would throw on fractions).
  v_free := coalesce(p_free_points, '{"str":2,"spd":1,"agi":1,"sta":2}'::jsonb);
  v_budget := public._validate_build_budget_v2(
    public.derive_core_v2(v_head, v_body, v_legs, '{}'::jsonb),
    v_free
  );
  if coalesce((v_budget->>'ok')::boolean, false) is not true then
    return jsonb_build_object(
      'ok', false,
      'code', v_budget->>'code',
      'message', v_budget->>'message'
    );
  end if;
  v_core := v_budget->'core';

  v_suffix := substr(encode(gen_random_bytes(6), 'hex'), 1, 10);
  v_character_id := 'player-' || replace(v_caller::text, '-', '') || '-' || v_suffix;

  begin
    insert into public.characters (
      character_id, account_id, display_name, is_opponent, owner_is_npc
    ) values (
      v_character_id, v_caller, v_name, false, false
    );
  exception
    when raise_exception then
      if sqlerrm like 'bot_cap_reached%' then
        return jsonb_build_object(
          'ok', false,
          'code', 'bot_cap_reached',
          'message', 'Your Ludus is full'
        );
      end if;
      raise;
  end;

  insert into public.character_build_versions (
    character_id, hp, strength, agility, speed, weapon_kind, weapon_power,
    core_str, core_spd, core_agi, core_sta, free_points, quirk, rules_version
  )
  select
    v_character_id,
    30,
    5,
    5,
    6,
    coalesce(pc.weapon_kind, 'sword'),
    coalesce(pc.weapon_power, 3),
    (v_core->>'str')::smallint,
    (v_core->>'spd')::smallint,
    (v_core->>'agi')::smallint,
    (v_core->>'sta')::smallint,
    v_free,
    public._quirk_v2(v_character_id),
    'combat-v2'
  from public.parts_catalogue pc
  where pc.part_id = v_weapon
    and pc.slot_kind = 'weapon'
    and pc.is_active;

  select coalesce(jsonb_agg(tag order by tag), '[]'::jsonb)
    into v_sound_tags
    from (
      select distinct jsonb_array_elements_text(pc.sound_tags) as tag
        from public.parts_catalogue pc
       where pc.part_id in ('chassis-basic', v_weapon)
    ) t
   where tag is not null and tag <> '';

  v_normalized :=
    jsonb_build_object(
      'chassis', 'chassis-basic',
      'paint', v_paint,
      'weapon', v_weapon,
      'decals', '[]'::jsonb,
      'soundTags', coalesce(v_sound_tags, '[]'::jsonb)
    )
    || jsonb_build_object('shield', 'null'::jsonb)
    || jsonb_build_object('drone', 'null'::jsonb);

  insert into public.bot_loadout_versions (character_id, loadout, atlas_version)
  values (v_character_id, v_normalized, 'v1')
  returning loadout_version_id into v_loadout_version_id;

  update public.accounts
     set active_character_id = v_character_id
   where id = v_caller;

  return jsonb_build_object(
    'ok', true,
    'characterId', v_character_id,
    'displayName', v_name,
    'loadoutVersionId', v_loadout_version_id,
    'cap', v_cap,
    'ownedCount', v_count + 1
  );
end;
$$;

revoke all on function public.create_owned_character(text, text, text, jsonb) from public;
revoke all on function public.create_owned_character(text, text, text, jsonb) from anon;
revoke all on function public.create_owned_character(text, text, text, jsonb) from service_role;
grant execute on function public.create_owned_character(text, text, text, jsonb) to authenticated;

comment on function public.create_owned_character(text, text, text, jsonb) is
  'E4+ENG-3: create owned bot with optional free_points (null=Balanced). One overload only.';

create or replace function public.ensure_player_character(
    p_account_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
    v_role text := coalesce(auth.role(), '');
    v_caller uuid := auth.uid();
    v_deleted_at timestamptz;
    v_character_id text;
    v_display_name text;
    v_botore_id text;
    v_created boolean := false;
    v_loadout_created boolean := false;
    v_loadout_version_id uuid;
    v_build_count integer;
    v_part_id text;
    v_today date := (now() at time zone 'utc')::date;
    v_normalized jsonb;
    v_sound_tags jsonb;
begin
    if v_role = 'service_role' then
        null;
    elsif v_role = 'authenticated'
          and v_caller is not null
          and v_caller = p_account_id then
        null;
    else
        raise exception 'forbidden: ensure_player_character requires service_role or owning authenticated'
            using errcode = '42501';
    end if;

    if p_account_id is null then
        raise exception 'invalid_account: p_account_id is required'
            using errcode = '22023';
    end if;

    begin
        insert into public.accounts (id) values (p_account_id)
        on conflict (id) do nothing;
    exception
        when foreign_key_violation then
            return jsonb_build_object(
                'ok', false,
                'code', 'unknown_account',
                'message', 'auth.users row missing for account id'
            );
    end;

    select a.deleted_at
      into v_deleted_at
      from public.accounts a
     where a.id = p_account_id;

    if not found then
        return jsonb_build_object(
            'ok', false,
            'code', 'unknown_account',
            'message', 'account row missing'
        );
    end if;

    if v_deleted_at is not null then
        return jsonb_build_object(
            'ok', false,
            'code', 'account_deleted',
            'message', 'deleted accounts cannot receive a player character'
        );
    end if;

    if not exists (
        select 1 from public.parts_catalogue
         where part_id = 'chassis-basic' and is_active
    ) or not exists (
        select 1 from public.parts_catalogue
         where part_id = 'paint-crimson' and is_active
    ) or not exists (
        select 1 from public.parts_catalogue
         where part_id = 'weapon-sword' and is_active
    ) then
        return jsonb_build_object(
            'ok', false,
            'code', 'catalogue_incomplete',
            'message', 'starter catalogue parts missing (chassis-basic / paint-crimson / weapon-sword)'
        );
    end if;

    select c.character_id, c.display_name
      into v_character_id, v_display_name
      from public.characters c
     where c.account_id = p_account_id
       and c.is_opponent = false
     order by c.character_id asc
     limit 1;

    if v_character_id is null then
        v_character_id := 'player-' || replace(p_account_id::text, '-', '');
        v_display_name := 'Pilot';
        v_botore_id := 'garage-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);

        insert into public.profiles (account_id, display_name, botore_id, emblem_id)
        values (p_account_id, v_display_name, v_botore_id, 'emblem-default')
        on conflict (account_id) do update
          set botore_id = coalesce(public.profiles.botore_id, excluded.botore_id),
              emblem_id = coalesce(nullif(public.profiles.emblem_id, ''), excluded.emblem_id);

        begin
            insert into public.characters (
                character_id, account_id, display_name, is_opponent, owner_is_npc
            ) values (
                v_character_id, p_account_id, v_display_name, false, false
            );
            v_created := true;
        exception
            when unique_violation then
                select c.character_id, c.display_name
                  into v_character_id, v_display_name
                  from public.characters c
                 where c.account_id = p_account_id
                   and c.is_opponent = false
                 order by c.character_id asc
                 limit 1;
                v_created := false;
        end;
    else
        update public.profiles
           set botore_id = coalesce(
                 botore_id,
                 'garage-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)
               ),
               emblem_id = coalesce(nullif(emblem_id, ''), 'emblem-default')
         where account_id = p_account_id;
    end if;

    select count(*)::integer
      into v_build_count
      from public.character_build_versions
     where character_id = v_character_id;

    if v_build_count = 0 then
        insert into public.character_build_versions (
            character_id, hp, strength, agility, speed, weapon_kind, weapon_power,
            core_str, core_spd, core_agi, core_sta, free_points, quirk, rules_version
        ) values (
            v_character_id, 30, 5, 5, 6, 'sword', 3,
            3, 3, 3, 3,
            '{"str":2,"spd":1,"agi":1,"sta":2}'::jsonb,
            public._quirk_v2(v_character_id),
            'combat-v2'
        );
    end if;

    foreach v_part_id in array array[
        'chassis-basic',
        'paint-crimson',
        'paint-cobalt',
        'paint-primer',
        'paint-ink',
        'paint-drab',
        'paint-navy',
        'paint-frost',
        'paint-cinder',
        'paint-hazard',
        'paint-racing',
        'weapon-sword',
        'weapon-axe',
        'weapon-dagger',
        'weapon-mace',
        'weapon-hammer',
        'weapon-spear',
        'weapon-shield',
        'head-visor',
        'head-welder',
        'head-can',
        'body-chassis',
        'body-boiler',
        'body-slab',
        'arms-stock',
        'arms-heavy',
        'legs-stock',
        'legs-piston'
    ]
    loop
        -- 0035 revoke-safe predicate: grant only when no positive
        -- grant/seed/admin/purchase row exists (a prior revoke stays effective).
        if exists (
            select 1 from public.parts_catalogue pc
             where pc.part_id = v_part_id and pc.is_active
        ) and not exists (
            select 1 from public.inventory_ledger il
             where il.account_id = p_account_id
               and il.part_id = v_part_id
               and il.reason in ('grant', 'seed', 'admin', 'purchase')
               and il.delta > 0
        ) then
            insert into public.inventory_ledger (account_id, part_id, delta, reason)
            values (p_account_id, v_part_id, 1, 'grant');
        end if;
    end loop;

    select cl.loadout_version_id
      into v_loadout_version_id
      from public.current_bot_loadouts cl
     where cl.character_id = v_character_id;

    if v_loadout_version_id is null then
        select coalesce(jsonb_agg(tag order by tag), '[]'::jsonb)
          into v_sound_tags
          from (
            select distinct jsonb_array_elements_text(pc.sound_tags) as tag
              from public.parts_catalogue pc
             where pc.part_id in ('chassis-basic', 'weapon-sword')
          ) t
         where tag is not null and tag <> '';

        v_normalized :=
            jsonb_build_object(
                'chassis', 'chassis-basic',
                'paint', 'paint-crimson',
                'weapon', 'weapon-sword',
                'decals', '[]'::jsonb,
                'soundTags', coalesce(v_sound_tags, '[]'::jsonb),
                'head', 'head-visor',
                'body', 'body-chassis',
                'arms', 'arms-stock',
                'legs', 'legs-stock'
            )
            || jsonb_build_object('shield', 'null'::jsonb)
            || jsonb_build_object('drone', 'null'::jsonb);

        insert into public.bot_loadout_versions (
            character_id, loadout, atlas_version, created_at
        ) values (
            v_character_id, v_normalized, 'v1', clock_timestamp()
        )
        returning loadout_version_id into v_loadout_version_id;

        v_loadout_created := true;
    end if;

    insert into public.fight_allowances (account_id, utc_day, slot_index)
    select p_account_id, d::date, s.slot_index
      from generate_series(v_today, v_today + 1, interval '1 day') as d
      cross join (values (1), (2), (3)) as s(slot_index)
    on conflict (account_id, utc_day, slot_index) do nothing;

    return jsonb_build_object(
        'ok', true,
        'created', v_created,
        'characterId', v_character_id,
        'displayName', v_display_name,
        'loadoutVersionId', v_loadout_version_id,
        'loadoutCreated', v_loadout_created
    );
end;
$$;

revoke all on function public.ensure_player_character(uuid) from public;
revoke all on function public.ensure_player_character(uuid) from anon;
grant execute on function public.ensure_player_character(uuid)
    to service_role, authenticated;

comment on function public.ensure_player_character(uuid) is
  'B5+E2+E7+0038+0039: idempotent player character + starter loadout (stock shapes); A6 + A4 shape grants use 0035 not-exists predicate (revoke-safe). service_role or owning authenticated.';

create or replace function public.save_bot_loadout(
    p_character_id text,
    p_loadout jsonb,
    p_atlas_version text default 'v1'
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    v_character public.characters%rowtype;
    v_caller uuid := auth.uid();
    v_jwt_role text := coalesce(auth.role(), '');
    v_chassis text;
    v_paint text;
    v_weapon text;
    v_shield text;
    v_drone text;
    v_head text;
    v_body text;
    v_arms text;
    v_legs text;
    v_decals jsonb;
    v_sound_tags jsonb;
    v_part_id text;
    v_version_id uuid;
    v_required text[] := array['chassis', 'paint', 'weapon'];
    v_key text;
    v_normalized jsonb;
    v_tag_elem jsonb;
    v_atlas_status text;
    v_current_atlas text;
    v_ensure jsonb;
    v_prev_loadout jsonb;
    v_latest public.current_character_builds%rowtype;
    v_new_core jsonb;
    v_frame_changed boolean := false;
begin
    if p_loadout is null or jsonb_typeof(p_loadout) <> 'object' then
        raise exception 'invalid_loadout: loadout must be a JSON object'
            using errcode = '22023';
    end if;

    if p_atlas_version is null or p_atlas_version !~ '^v[0-9]+$' then
        raise exception 'invalid_atlas_version: expected vN (e.g. v1)'
            using errcode = '22023';
    end if;

    select status into v_atlas_status
      from public.atlas_versions
     where version = p_atlas_version;
    if not found then
        raise exception 'unknown_atlas_version: %', p_atlas_version
            using errcode = 'P0002';
    end if;

    select * into v_character
    from public.characters
    where character_id = p_character_id;

    if not found then
        raise exception 'unknown_character: %', p_character_id
            using errcode = 'P0002';
    end if;

    select cl.atlas_version
      into v_current_atlas
      from public.current_bot_loadouts cl
     where cl.character_id = p_character_id;

    -- Explicit role gate: never treat "no JWT" as a privileged bypass.
    -- Contract (F5/F6): authenticated clients may pin a published pack, or
    -- re-pin the character's already-confirmed atlas (E1 / B5 first-run).
    -- service_role may pin draft during seed (before Storage bootstrap publishes).
    if v_jwt_role = 'service_role' then
        null; -- system path: seeds / Edge Functions may confirm any character
    elsif v_jwt_role = 'authenticated' then
        if v_atlas_status is distinct from 'published'
           and (v_current_atlas is null
                or v_current_atlas is distinct from p_atlas_version) then
            raise exception 'unpublished_atlas_version: %', p_atlas_version
                using errcode = '22023';
        end if;
        if v_caller is null
           or v_character.is_opponent
           or v_character.account_id is distinct from v_caller then
            raise exception 'forbidden: loadout save requires character ownership'
                using errcode = '42501';
        end if;
        -- 0038/0039: sync starter/A6/A4 shape grants before ownership asserts so Equip of
        -- newly unlocked catalogue parts succeeds for returning players.
        v_ensure := public.ensure_player_character(v_caller);
        if coalesce((v_ensure->>'ok')::boolean, false) is not true then
            raise exception 'ensure_player_character_failed: %',
                coalesce(v_ensure->>'message', v_ensure->>'code', 'unknown')
                using errcode = 'P0001';
        end if;
    else
        raise exception 'forbidden: save_bot_loadout requires authenticated or service_role'
            using errcode = '42501';
    end if;

    for v_key in select unnest(v_required) loop
        if not (p_loadout ? v_key)
           or jsonb_typeof(p_loadout -> v_key) <> 'string'
           or nullif(p_loadout ->> v_key, '') is null then
            raise exception 'invalid_loadout: missing required slot %', v_key
                using errcode = '22023';
        end if;
    end loop;

    v_chassis := p_loadout ->> 'chassis';
    v_paint := p_loadout ->> 'paint';
    v_weapon := p_loadout ->> 'weapon';

    -- Optional extension slots: null / missing / empty string => unequipped.
    v_shield := nullif(p_loadout ->> 'shield', '');
    v_drone := nullif(p_loadout ->> 'drone', '');

    -- 0039 A4 shapes: null / missing / empty string => stock (pre-A4 loadouts).
    foreach v_key in array array['head', 'body', 'arms', 'legs'] loop
        if p_loadout ? v_key
           and jsonb_typeof(p_loadout -> v_key) not in ('string', 'null') then
            raise exception 'invalid_loadout: % must be a string or null', v_key
                using errcode = '22023';
        end if;
    end loop;
    v_head := coalesce(nullif(p_loadout ->> 'head', ''), 'head-visor');
    v_body := coalesce(nullif(p_loadout ->> 'body', ''), 'body-chassis');
    v_arms := coalesce(nullif(p_loadout ->> 'arms', ''), 'arms-stock');
    v_legs := coalesce(nullif(p_loadout ->> 'legs', ''), 'legs-stock');

    if p_loadout ? 'decals' then
        if jsonb_typeof(p_loadout -> 'decals') <> 'array' then
            raise exception 'invalid_loadout: decals must be an array'
                using errcode = '22023';
        end if;
        v_decals := p_loadout -> 'decals';
        if jsonb_array_length(v_decals) > 8 then
            raise exception 'invalid_loadout: at most 8 decals'
                using errcode = '22023';
        end if;
    else
        v_decals := '[]'::jsonb;
    end if;

    -- Validate each equipped part exists, is active, and matches its slot.
    perform public._assert_part_slot(v_chassis, 'chassis', v_character.account_id, v_character.is_opponent);
    perform public._assert_part_slot(v_paint, 'paint', v_character.account_id, v_character.is_opponent);
    perform public._assert_part_slot(v_weapon, 'weapon', v_character.account_id, v_character.is_opponent);
    perform public._assert_part_slot(v_head, 'head', v_character.account_id, v_character.is_opponent);
    perform public._assert_part_slot(v_body, 'body', v_character.account_id, v_character.is_opponent);
    perform public._assert_part_slot(v_arms, 'arms', v_character.account_id, v_character.is_opponent);
    perform public._assert_part_slot(v_legs, 'legs', v_character.account_id, v_character.is_opponent);

    if v_shield is not null then
        perform public._assert_part_slot(v_shield, 'shield', v_character.account_id, v_character.is_opponent);
    end if;
    if v_drone is not null then
        perform public._assert_part_slot(v_drone, 'drone', v_character.account_id, v_character.is_opponent);
    end if;

    for v_part_id in
        select jsonb_array_elements_text(v_decals)
    loop
        perform public._assert_part_slot(v_part_id, 'decal', v_character.account_id, v_character.is_opponent);
    end loop;

    -- Derive sound tags from equipped sounding parts when omitted.
    if p_loadout ? 'soundTags' then
        if jsonb_typeof(p_loadout -> 'soundTags') <> 'array' then
            raise exception 'invalid_loadout: soundTags must be an array'
                using errcode = '22023';
        end if;
        for v_tag_elem in select value from jsonb_array_elements(p_loadout -> 'soundTags')
        loop
            if jsonb_typeof(v_tag_elem) <> 'string' then
                raise exception 'invalid_loadout: soundTags elements must be strings'
                    using errcode = '22023';
            end if;
        end loop;
        v_sound_tags := p_loadout -> 'soundTags';
    else
        select coalesce(jsonb_agg(tag order by tag), '[]'::jsonb)
        into v_sound_tags
        from (
            select distinct jsonb_array_elements_text(pc.sound_tags) as tag
            from public.parts_catalogue pc
            where pc.part_id in (v_chassis, v_weapon)
               or (v_shield is not null and pc.part_id = v_shield)
               or (v_drone is not null and pc.part_id = v_drone)
        ) t
        where tag is not null and tag <> '';
    end if;

    -- jsonb_build_object drops SQL NULL values; coalesce keeps explicit JSON nulls.
    v_normalized :=
        jsonb_build_object(
            'chassis', v_chassis,
            'paint', v_paint,
            'weapon', v_weapon,
            'decals', v_decals,
            'soundTags', v_sound_tags,
            'head', v_head,
            'body', v_body,
            'arms', v_arms,
            'legs', v_legs
        )
        || jsonb_build_object('shield', coalesce(to_jsonb(v_shield), 'null'::jsonb))
        || jsonb_build_object('drone', coalesce(to_jsonb(v_drone), 'null'::jsonb));

    select cl.loadout into v_prev_loadout
      from public.current_bot_loadouts cl
     where cl.character_id = p_character_id;

    insert into public.bot_loadout_versions (
        character_id,
        loadout,
        atlas_version,
        created_at
    ) values (
        p_character_id,
        v_normalized,
        p_atlas_version,
        clock_timestamp()
    )
    returning loadout_version_id into v_version_id;

    -- D1: frame part change on a v2 build with free_points → new build version
    if v_prev_loadout is not null then
      v_frame_changed := (
        coalesce(v_prev_loadout->>'head', 'head-visor') is distinct from v_head
        or coalesce(v_prev_loadout->>'body', 'body-chassis') is distinct from v_body
        or coalesce(v_prev_loadout->>'legs', 'legs-stock') is distinct from v_legs
      );
    end if;

    if v_frame_changed then
      select * into v_latest
        from public.current_character_builds
       where character_id = p_character_id;
      if found
         and v_latest.rules_version = 'combat-v2'
         and v_latest.free_points is not null then
        v_new_core := public.derive_core_v2(v_head, v_body, v_legs, v_latest.free_points);
        insert into public.character_build_versions (
          character_id, hp, strength, agility, speed, weapon_kind, weapon_power,
          core_str, core_spd, core_agi, core_sta, free_points, quirk, rules_version
        ) values (
          p_character_id,
          v_latest.hp, v_latest.strength, v_latest.agility, v_latest.speed,
          v_latest.weapon_kind, v_latest.weapon_power,
          (v_new_core->>'str')::smallint,
          (v_new_core->>'spd')::smallint,
          (v_new_core->>'agi')::smallint,
          (v_new_core->>'sta')::smallint,
          v_latest.free_points,
          v_latest.quirk,
          'combat-v2'
        );
      end if;
    end if;

    return v_version_id;
end;
$$;

revoke all on function public.save_bot_loadout(text, jsonb, text) from public;
revoke all on function public.save_bot_loadout(text, jsonb, text) from anon;
grant execute on function public.save_bot_loadout(text, jsonb, text) to authenticated, service_role;

comment on function public.save_bot_loadout(text, jsonb, text) is
  'Validates ownership + slot compatibility; authenticated re-pins current draft atlas (E1) and ensures inventory grants before asserts (0038); A4 shapes default to stock when omitted (0039); appends immutable loadout version.';

create or replace function public.get_owned_character()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_caller uuid := auth.uid();
  v_jwt_role text := coalesce(auth.role(), '');
  v_character_id text;
  v_display_name text;
  v_botore_name text;
  v_deleted_at timestamptz;
  v_ensure jsonb;
  v_build public.current_character_builds%rowtype;
  v_retune boolean;
begin
  if v_jwt_role is distinct from 'authenticated' or v_caller is null then
    raise exception 'forbidden: get_owned_character requires authenticated auth.uid()'
      using errcode = '42501';
  end if;

  select a.deleted_at into v_deleted_at
    from public.accounts a
   where a.id = v_caller;

  if v_deleted_at is not null then
    return jsonb_build_object(
      'ok', false,
      'code', 'account_deleted',
      'message', 'account has been deleted'
    );
  end if;

  -- Inventory is per-account: always ensure so returning players get A6 grants
  -- without changing which bot is active.
  v_ensure := public.ensure_player_character(v_caller);
  if coalesce((v_ensure->>'ok')::boolean, false) is not true then
    return jsonb_build_object(
      'ok', false,
      'code', coalesce(v_ensure->>'code', 'no_character'),
      'message', coalesce(
        v_ensure->>'message',
        'account has no player character'
      )
    );
  end if;

  select r.character_id, r.display_name
    into v_character_id, v_display_name
    from public._resolve_active_owned_character(v_caller) r;

  if v_character_id is null then
    -- ensure just provisioned the first bot; pin it active (0037 contract).
    v_character_id := v_ensure->>'characterId';
    v_display_name := v_ensure->>'displayName';
    if v_character_id is not null and v_character_id <> '' then
      update public.accounts
         set active_character_id = v_character_id
       where id = v_caller
         and (active_character_id is distinct from v_character_id);
    end if;
  end if;

  if v_character_id is null or v_character_id = '' then
    return jsonb_build_object(
      'ok', false,
      'code', 'no_character',
      'message', 'account has no player character'
    );
  end if;

  -- Prefer live characters.display_name (rename_owned_character) over ensure payload.
  select c.display_name
    into v_display_name
    from public.characters c
   where c.character_id = v_character_id
     and c.account_id = v_caller
     and c.is_opponent = false
     and coalesce(c.owner_is_npc, false) = false;

  select p.display_name
    into v_botore_name
    from public.profiles p
   where p.account_id = v_caller;

  select * into v_build
    from public.current_character_builds
   where character_id = v_character_id;

  select c.retune_available into v_retune
    from public.characters c
   where c.character_id = v_character_id;

  return jsonb_build_object(
    'ok', true,
    'characterId', v_character_id,
    'displayName', coalesce(nullif(v_display_name, ''), 'Pilot'),
    'botoreName', coalesce(nullif(v_botore_name, ''), nullif(v_display_name, ''), 'Pilot'),
    'rulesVersion', coalesce(v_build.rules_version, 'combat-v1'),
    'core', case
      when v_build.rules_version = 'combat-v2' then jsonb_build_object(
        'str', v_build.core_str, 'spd', v_build.core_spd,
        'agi', v_build.core_agi, 'sta', v_build.core_sta
      )
      else null
    end,
    'freePoints', v_build.free_points,
    'retuneAvailable', coalesce(v_retune, false)
  );
end;
$$;

revoke all on function public.get_owned_character() from public;
revoke all on function public.get_owned_character() from anon;
revoke all on function public.get_owned_character() from service_role;
grant execute on function public.get_owned_character() to authenticated;

comment on function public.get_owned_character() is
  'E4+0038+0042: sanctioned owned active character for auth.uid(). Always ensures inventory; resolves active via _resolve_active_owned_character. Returns {ok, characterId, displayName, botoreName}.';

create or replace function public.list_owned_characters()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_caller uuid := auth.uid();
  v_jwt_role text := coalesce(auth.role(), '');
  v_deleted_at timestamptz;
  v_active text;
  v_cap integer;
  v_ensure jsonb;
  v_bots jsonb;
begin
  if v_jwt_role is distinct from 'authenticated' or v_caller is null then
    raise exception 'forbidden: list_owned_characters requires authenticated auth.uid()'
      using errcode = '42501';
  end if;

  select a.deleted_at, a.active_character_id
    into v_deleted_at, v_active
    from public.accounts a
   where a.id = v_caller;

  if v_deleted_at is not null then
    return jsonb_build_object(
      'ok', false,
      'code', 'account_deleted',
      'message', 'account has been deleted'
    );
  end if;

  if not exists (
    select 1 from public.characters c
     where c.account_id = v_caller
       and c.is_opponent = false
       and coalesce(c.owner_is_npc, false) = false
  ) then
    v_ensure := public.ensure_player_character(v_caller);
    if coalesce((v_ensure->>'ok')::boolean, false) is not true then
      return jsonb_build_object(
        'ok', false,
        'code', coalesce(v_ensure->>'code', 'no_character'),
        'message', coalesce(v_ensure->>'message', 'account has no player character')
      );
    end if;
    update public.accounts
       set active_character_id = v_ensure->>'characterId'
     where id = v_caller
       and (active_character_id is distinct from (v_ensure->>'characterId'));
    select a.active_character_id into v_active
      from public.accounts a where a.id = v_caller;
  end if;

  -- Heal stale / missing active pointer.
  perform public._resolve_active_owned_character(v_caller);
  select a.active_character_id into v_active
    from public.accounts a where a.id = v_caller;

  v_cap := public._player_bot_limit();

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'characterId', c.character_id,
               'displayName', c.display_name,
               'wins', coalesce(rec.wins, 0),
               'losses', coalesce(rec.losses, 0),
               'paint', cl.loadout ->> 'paint',
               'weapon', cl.loadout ->> 'weapon',
               'head', cl.loadout ->> 'head',
               'body', cl.loadout ->> 'body',
               'arms', cl.loadout ->> 'arms',
               'legs', cl.loadout ->> 'legs',
               'atlasVersion', cl.atlas_version,
               'isActive', (c.character_id = v_active),
               'rulesVersion', coalesce(cb.rules_version, 'combat-v1'),
               'core', case
                 when cb.rules_version = 'combat-v2' then jsonb_build_object(
                   'str', cb.core_str, 'spd', cb.core_spd,
                   'agi', cb.core_agi, 'sta', cb.core_sta
                 )
                 else null
               end,
               'freePoints', cb.free_points,
               'retuneAvailable', c.retune_available
             )
             order by c.created_at asc, c.character_id asc
           ),
           '[]'::jsonb
         )
    into v_bots
    from public.characters c
    left join public.bot_fight_records rec on rec.character_id = c.character_id
    left join public.current_bot_loadouts cl on cl.character_id = c.character_id
    left join public.current_character_builds cb on cb.character_id = c.character_id
   where c.account_id = v_caller
     and c.is_opponent = false
     and coalesce(c.owner_is_npc, false) = false;

  return jsonb_build_object(
    'ok', true,
    'bots', v_bots,
    'cap', v_cap,
    'ownedCount', jsonb_array_length(v_bots),
    'activeCharacterId', v_active
  );
end;
$$;

revoke all on function public.list_owned_characters() from public;
revoke all on function public.list_owned_characters() from anon;
revoke all on function public.list_owned_characters() from service_role;
grant execute on function public.list_owned_characters() to authenticated;

comment on function public.list_owned_characters() is
  'E4+A4: list owned player bots + cap + active + shape slots for auth.uid(). Returns {ok, bots, cap, ownedCount, activeCharacterId}. EXECUTE authenticated only.';


-- ---------------------------------------------------------------------------
-- get_fighter_attributes (authenticated Tale of the Tape)
-- ---------------------------------------------------------------------------
create or replace function public.get_fighter_attributes(p_character_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_caller uuid := auth.uid();
  v_jwt_role text := coalesce(auth.role(), '');
  v_char public.characters%rowtype;
  v_snap jsonb;
  v_flag text;
begin
  if v_jwt_role is distinct from 'authenticated' or v_caller is null then
    raise exception 'forbidden: get_fighter_attributes requires authenticated auth.uid()'
      using errcode = '42501';
  end if;

  if p_character_id is null or length(trim(p_character_id)) = 0 then
    return jsonb_build_object('ok', false, 'code', 'invalid_character', 'message', 'characterId required');
  end if;

  select * into v_char from public.characters c where c.character_id = p_character_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found', 'message', 'character not found');
  end if;

  if not (
    v_char.is_opponent
    or (v_char.account_id is not distinct from v_caller and coalesce(v_char.owner_is_npc, false) = false)
  ) then
    return jsonb_build_object('ok', false, 'code', 'forbidden', 'message', 'not allowed to read fighter attributes');
  end if;

  v_snap := public.derive_fighter_snapshot_v2(p_character_id);
  if v_snap is null then
    return jsonb_build_object('ok', false, 'code', 'no_v2_build', 'message', 'character has no combat-v2 build');
  end if;

  select c.active_rules_version into v_flag
    from public.combat_rules_config c where c.id = true;

  return jsonb_build_object(
    'ok', true,
    'characterId', p_character_id,
    'rulesVersion', 'combat-v2',
    'fightRulesVersion', coalesce(v_flag, 'combat-v1'),
    'core', v_snap->'core',
    'sec', v_snap->'sec',
    'hp', v_snap->'hp',
    'energy', v_snap->'energy'
  );
end;
$$;

revoke all on function public.get_fighter_attributes(text) from public;
revoke all on function public.get_fighter_attributes(text) from anon;
revoke all on function public.get_fighter_attributes(text) from service_role;
grant execute on function public.get_fighter_attributes(text) to authenticated;

comment on function public.get_fighter_attributes(text) is
  'ENG-3: Tale of the Tape. Own bot or is_opponent only. Returns core/sec/hp/energy.';

-- ---------------------------------------------------------------------------
-- retune_owned_character (D2 one-shot)
-- ---------------------------------------------------------------------------
create or replace function public.retune_owned_character(
  p_character_id text,
  p_free_points jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_caller uuid := auth.uid();
  v_jwt_role text := coalesce(auth.role(), '');
  v_char public.characters%rowtype;
  v_latest public.current_character_builds%rowtype;
  v_loadout public.current_bot_loadouts%rowtype;
  v_free jsonb;
  v_frame jsonb;
  v_budget jsonb;
  v_core jsonb;
  v_head text;
  v_body text;
  v_legs text;
begin
  if v_jwt_role is distinct from 'authenticated' or v_caller is null then
    raise exception 'forbidden: retune_owned_character requires authenticated auth.uid()'
      using errcode = '42501';
  end if;

  -- Lock the character row before reading retune_available so concurrent
  -- callers cannot both consume the one free retune.
  select * into v_char
    from public.characters c
   where c.character_id = p_character_id
   for update;
  if not found
     or v_char.account_id is distinct from v_caller
     or v_char.is_opponent
     or coalesce(v_char.owner_is_npc, false) then
    return jsonb_build_object('ok', false, 'code', 'forbidden', 'message', 'not your character');
  end if;

  if not v_char.retune_available then
    return jsonb_build_object('ok', false, 'code', 'retune_used', 'message', 'retune already used');
  end if;

  select * into v_latest from public.current_character_builds where character_id = p_character_id;
  if not found or v_latest.rules_version is distinct from 'combat-v2' then
    return jsonb_build_object('ok', false, 'code', 'no_v2_build', 'message', 'character has no combat-v2 build');
  end if;

  select * into v_loadout from public.current_bot_loadouts where character_id = p_character_id;
  v_head := coalesce(nullif(v_loadout.loadout->>'head', ''), 'head-visor');
  v_body := coalesce(nullif(v_loadout.loadout->>'body', ''), 'body-chassis');
  v_legs := coalesce(nullif(v_loadout.loadout->>'legs', ''), 'legs-stock');

  v_free := coalesce(p_free_points, coalesce(v_latest.free_points, public._balanced_free_points()));
  v_frame := public.derive_core_v2(v_head, v_body, v_legs, '{}'::jsonb);
  v_budget := public._validate_build_budget_v2(v_frame, v_free);
  if coalesce((v_budget->>'ok')::boolean, false) is not true then
    return jsonb_build_object(
      'ok', false,
      'code', v_budget->>'code',
      'message', v_budget->>'message'
    );
  end if;
  v_core := v_budget->'core';

  insert into public.character_build_versions (
    character_id, hp, strength, agility, speed, weapon_kind, weapon_power,
    core_str, core_spd, core_agi, core_sta, free_points, quirk, rules_version
  ) values (
    p_character_id,
    v_latest.hp, v_latest.strength, v_latest.agility, v_latest.speed,
    v_latest.weapon_kind, v_latest.weapon_power,
    (v_core->>'str')::smallint,
    (v_core->>'spd')::smallint,
    (v_core->>'agi')::smallint,
    (v_core->>'sta')::smallint,
    v_free,
    v_latest.quirk,
    'combat-v2'
  );

  update public.characters
     set retune_available = false
   where character_id = p_character_id;

  return jsonb_build_object(
    'ok', true,
    'characterId', p_character_id,
    'core', v_core,
    'freePoints', v_free,
    'retuneAvailable', false
  );
end;
$$;

revoke all on function public.retune_owned_character(text, jsonb) from public;
revoke all on function public.retune_owned_character(text, jsonb) from anon;
revoke all on function public.retune_owned_character(text, jsonb) from service_role;
grant execute on function public.retune_owned_character(text, jsonb) to authenticated;

comment on function public.retune_owned_character(text, jsonb) is
  'ENG-3 D2: one-shot free retune of free_points. null keeps current (Balanced).';

-- ---------------------------------------------------------------------------
-- set_active_rules_version (service_role only; hosted flip)
-- ---------------------------------------------------------------------------
create or replace function public.set_active_rules_version(p_version text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_jwt_role text := coalesce(auth.role(), '');
  v_missing integer;
begin
  if v_jwt_role is distinct from 'service_role' then
    return jsonb_build_object('ok', false, 'code', 'forbidden', 'message', 'service_role required');
  end if;

  if p_version is distinct from 'combat-v1' and p_version is distinct from 'combat-v2' then
    return jsonb_build_object('ok', false, 'code', 'invalid_rules_version', 'message', 'must be combat-v1 or combat-v2');
  end if;

  if p_version = 'combat-v2' then
    select count(*)::integer into v_missing
      from public.characters c
      left join public.current_character_builds b on b.character_id = c.character_id
     where coalesce(b.rules_version, 'combat-v1') is distinct from 'combat-v2';
    if v_missing > 0 then
      return jsonb_build_object(
        'ok', false,
        'code', 'v2_not_ready',
        'message', format('%s characters lack a combat-v2 build', v_missing)
      );
    end if;
  end if;

  insert into public.combat_rules_config (id, active_rules_version, updated_at)
  values (true, p_version, now())
  on conflict (id) do update
    set active_rules_version = excluded.active_rules_version,
        updated_at = now();

  return jsonb_build_object('ok', true, 'activeRulesVersion', p_version);
end;
$$;

revoke all on function public.set_active_rules_version(text) from public;
revoke all on function public.set_active_rules_version(text) from anon;
revoke all on function public.set_active_rules_version(text) from authenticated;
grant execute on function public.set_active_rules_version(text) to service_role;

comment on function public.set_active_rules_version(text) is
  'ENG-3: flip combat_rules_config. Refuses combat-v2 while any character lacks a v2 build.';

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
    v_flag text;
    v_attacker_v2 jsonb;
    v_defender_v2 jsonb;
    v_use_v2 boolean := false;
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

    select c.active_rules_version into v_flag
      from public.combat_rules_config c
     where c.id = true;
    if v_flag is null then
        v_flag := 'combat-v1';
    end if;

    v_use_v2 := (
      v_flag = 'combat-v2'
      and coalesce(v_attacker_build.rules_version, 'combat-v1') = 'combat-v2'
      and coalesce(v_defender_build.rules_version, 'combat-v1') = 'combat-v2'
    );

    if v_use_v2 then
        v_attacker_v2 := public.derive_fighter_snapshot_v2(v_attacker_id);
        v_defender_v2 := public.derive_fighter_snapshot_v2(p_opponent_id);
        if v_attacker_v2 is null or v_defender_v2 is null then
            v_use_v2 := false;
        end if;
    end if;

    if v_use_v2 then
        return jsonb_build_object(
            'ok', true,
            'code', 'eligible',
            'utcDay', v_utc_day,
            'allowancesRemaining', v_allowances_remaining,
            'rulesVersion', 'combat-v2',
            'attacker', v_attacker_v2 || jsonb_build_object(
                'loadoutVersionId', v_attacker_loadout.loadout_version_id,
                'atlasVersion', v_attacker_loadout.atlas_version,
                'weaponPower', v_attacker_weapon_power
            ),
            'defender', v_defender_v2 || jsonb_build_object(
                'loadoutVersionId', v_defender_loadout.loadout_version_id,
                'atlasVersion', v_defender_loadout.atlas_version,
                'weaponPower', v_defender_weapon_power
            )
        );
    end if;

    -- combat-v1 path: byte-identical shape/values to pre-ENG-3 output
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


revoke all on function public.prepare_fight_context(uuid, text) from public;
revoke all on function public.prepare_fight_context(uuid, text) from anon;
grant execute on function public.prepare_fight_context(uuid, text)
  to authenticated, service_role;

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

    if p_rules_version is distinct from 'combat-v1'
       and p_rules_version is distinct from 'combat-v2' then
        return jsonb_build_object(
            'ok', false,
            'code', 'invalid_rules_version',
            'message', 'rulesVersion must be combat-v1 or combat-v2'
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
  'F3+ENG-3: Edge-only atomic fight persist. Accepts combat-v1|combat-v2. Rolling/daily consume unchanged.';


revoke all on function public.persist_fight_result(uuid, text, text, uuid, text, text, jsonb, jsonb, jsonb, date) from public;
revoke all on function public.persist_fight_result(uuid, text, text, uuid, text, text, jsonb, jsonb, jsonb, date) from anon;
revoke all on function public.persist_fight_result(uuid, text, text, uuid, text, text, jsonb, jsonb, jsonb, date) from authenticated;
grant execute on function public.persist_fight_result(uuid, text, text, uuid, text, text, jsonb, jsonb, jsonb, date) to service_role;


-- ---------------------------------------------------------------------------
-- backfill_combat_v2_builds (idempotent; also called from seed.sql)
-- ---------------------------------------------------------------------------
create or replace function public.backfill_combat_v2_builds()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_rec record;
  v_inserted integer := 0;
  v_npc_core record;
  v_free jsonb;
  v_core jsonb;
  v_head text;
  v_body text;
  v_legs text;
  v_loadout jsonb;
  v_is_npc_path boolean;
  v_created_at timestamptz;
begin
  -- Prefer lateral latest-by-(created_at, build_version_id) so we see the true
  -- tip even when seed/backfill share a transaction timestamp.
  for v_rec in
    select c.character_id, c.is_opponent, coalesce(c.owner_is_npc, false) as owner_is_npc,
           b.hp, b.strength, b.agility, b.speed, b.weapon_kind, b.weapon_power,
           b.rules_version, b.created_at as prev_created_at
      from public.characters c
      join lateral (
        select cbv.hp, cbv.strength, cbv.agility, cbv.speed,
               cbv.weapon_kind, cbv.weapon_power, cbv.rules_version, cbv.created_at
          from public.character_build_versions cbv
         where cbv.character_id = c.character_id
         order by cbv.created_at desc, cbv.build_version_id desc
         limit 1
      ) b on true
     where coalesce(b.rules_version, 'combat-v1') = 'combat-v1'
  loop
    v_is_npc_path := v_rec.is_opponent or v_rec.owner_is_npc;
    -- seed.sql is one transaction: now() is frozen, so default created_at ties
    -- with the v1 row. Force a strictly later wall-clock tip.
    v_created_at := greatest(
      clock_timestamp(),
      v_rec.prev_created_at + interval '1 microsecond'
    );

    if v_is_npc_path then
      select * into v_npc_core
        from (values
    ('player-hero', 3, 3, 3, 3),
    ('opp-sir-bot', 4, 3, 2, 3),
    ('opp-dex-bot', 2, 4, 3, 3),
    ('opp-hp-bot', 6, 2, 1, 3),
    ('npc-bot-rivet', 4, 3, 2, 3),
    ('npc-bot-brace', 4, 3, 2, 3),
    ('npc-bot-girder', 2, 4, 3, 3),
    ('npc-bot-keel', 3, 3, 3, 3),
    ('npc-bot-barnacle', 2, 3, 4, 3),
    ('npc-bot-helix', 2, 4, 3, 3),
    ('npc-bot-spool', 4, 3, 2, 3),
    ('npc-bot-arc', 4, 3, 2, 3),
    ('npc-bot-cog', 4, 3, 3, 2),
    ('npc-bot-sprocket', 2, 3, 4, 3),
    ('npc-bot-ratchet', 3, 3, 3, 3),
    ('npc-bot-forge', 5, 2, 2, 3),
    ('npc-bot-hammer', 4, 2, 2, 4),
    ('npc-bot-current', 2, 4, 3, 3),
    ('npc-bot-junk', 3, 3, 3, 3),
    ('npc-bot-shard', 2, 4, 4, 2),
    ('npc-bot-tangle', 4, 3, 2, 3),
    ('npc-bot-surge', 3, 3, 3, 3),
    ('npc-bot-zap', 2, 3, 3, 4),
    ('npc-bot-patina', 3, 3, 3, 3),
    ('npc-bot-stroke', 4, 3, 2, 3),
    ('npc-bot-cam', 3, 3, 3, 3),
    ('npc-bot-cinder', 3, 3, 3, 3),
    ('npc-bot-flare', 2, 3, 3, 4)
        ) as n(character_id, core_str, core_spd, core_agi, core_sta)
       where n.character_id = v_rec.character_id;
      if not found then
        continue; -- stay v1
      end if;
      insert into public.character_build_versions (
        character_id, hp, strength, agility, speed, weapon_kind, weapon_power,
        core_str, core_spd, core_agi, core_sta, free_points, quirk, rules_version,
        created_at
      ) values (
        v_rec.character_id,
        v_rec.hp, v_rec.strength, v_rec.agility, v_rec.speed,
        v_rec.weapon_kind, v_rec.weapon_power,
        v_npc_core.core_str, v_npc_core.core_spd, v_npc_core.core_agi, v_npc_core.core_sta,
        null,
        public._quirk_v2(v_rec.character_id),
        'combat-v2',
        v_created_at
      );
      v_inserted := v_inserted + 1;
    else
      select cl.loadout into v_loadout
        from public.current_bot_loadouts cl
       where cl.character_id = v_rec.character_id;
      v_head := coalesce(nullif(v_loadout->>'head', ''), 'head-visor');
      v_body := coalesce(nullif(v_loadout->>'body', ''), 'body-chassis');
      v_legs := coalesce(nullif(v_loadout->>'legs', ''), 'legs-stock');
      v_free := public._balanced_free_points();
      v_core := public.derive_core_v2(v_head, v_body, v_legs, v_free);
      insert into public.character_build_versions (
        character_id, hp, strength, agility, speed, weapon_kind, weapon_power,
        core_str, core_spd, core_agi, core_sta, free_points, quirk, rules_version,
        created_at
      ) values (
        v_rec.character_id,
        v_rec.hp, v_rec.strength, v_rec.agility, v_rec.speed,
        v_rec.weapon_kind, v_rec.weapon_power,
        (v_core->>'str')::smallint,
        (v_core->>'spd')::smallint,
        (v_core->>'agi')::smallint,
        (v_core->>'sta')::smallint,
        v_free,
        public._quirk_v2(v_rec.character_id),
        'combat-v2',
        v_created_at
      );
      update public.characters
         set retune_available = true
       where character_id = v_rec.character_id
         and coalesce(owner_is_npc, false) = false
         and is_opponent = false;
      v_inserted := v_inserted + 1;
    end if;
  end loop;

  return jsonb_build_object('ok', true, 'inserted', v_inserted);
end;
$$;

revoke all on function public.backfill_combat_v2_builds() from public;
revoke all on function public.backfill_combat_v2_builds() from anon;
revoke all on function public.backfill_combat_v2_builds() from authenticated;
grant execute on function public.backfill_combat_v2_builds() to service_role;

comment on function public.backfill_combat_v2_builds() is
  'ENG-3: idempotent v2 build backfill. Players: frame+Balanced; NPCs: CSV cores. Never deletes.';


-- Run backfill for any characters already present (seed runs again after).
select public.backfill_combat_v2_builds();
