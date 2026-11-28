# Sanctioned client read RPCs

Authenticated game-client reads for first-run (garage → confirm → fight)
**without** table `GRANT SELECT` on `characters` / `fight_allowances` /
`profiles`. Migration `0020_client_read_rpcs.sql`. ClickUp:
[B: Authenticated client read RPCs](https://app.clickup.com/t/1amjtrey2yc).

C3 adapters call these names directly (`apps/game/src/supabase/clientReadRpcs.ts`).

## Contract

| RPC                                                           | Args                | Success body                                                                                                                                                     |
| ------------------------------------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get_owned_character()`                                       | none (`auth.uid()`) | `{ ok: true, characterId, displayName, …, rulesVersion?, retuneAvailable? }` — **active** bot (E4 `0037`; auto-provisions first; ENG-3 additive keys)            |
| `list_owned_characters()`                                     | none (`auth.uid()`) | E4: `{ ok, bots:[{characterId,displayName,wins,losses,paint,weapon,atlasVersion,isActive,rulesVersion?,retuneAvailable?}], cap, ownedCount, activeCharacterId }` |
| `suggest_bot_name()`                                          | none (`auth.uid()`) | E4: `{ ok, displayName }` — random fitting name ≤12                                                                                                              |
| `create_owned_character(name, paint?, weapon?, free_points?)` | auth.uid()          | E4/ENG-3 write: 3-arg Balanced default or 4-arg free points. `{ ok, characterId, … }` or `{ ok:false, code: bot_cap_reached\|name_taken\|free_points_sum\|… }`   |
| `retune_owned_character(character_id, free_points?)`          | auth.uid()          | ENG-3: one-shot retune of free points on a combat-v2 build (`retune_used` / `free_points_sum` / `forbidden`)                                                     |
| `get_fighter_attributes(character_id)`                        | auth.uid()          | ENG-3 Tale of the Tape: `{ ok, core, sec, hp, energy, … }` for own bot or listed opponent; `forbidden` for unrelated non-opponent bots                           |
| `select_active_character(id)`                                 | auth.uid()          | E4 write: `{ ok, characterId, displayName }`                                                                                                                     |
| `list_opponent_roster()`                                      | none                | `{ ok: true, opponents: [{ characterId, displayName, botoreName, wins, losses }] }` (0033)                                                                       |
| `get_fight_allowance_summary()`                               | none (`auth.uid()`) | E3: `{ ok, fightsRemaining, limit, scope, refillPolicy, nextRefillAt, utcDay, allowancesRemaining }` — see below                                                 |
| `get_coin_balance()`                                          | none (`auth.uid()`) | Coins: `{ ok: true, balance }` — player (account) balance; `0` if no row yet (0044)                                                                              |
| `list_ranking()`                                              | none (`auth.uid()`) | `{ ok: true, rows: [{ rank, characterId, displayName, isCurrentBot, totalXp }] }`                                                                                |
| `list_bot_ranking()`                                          | none (`auth.uid()`) | `{ ok: true, tab: "bots", rows: [...] }` — see `docs/backend/ranking.md` (E2)                                                                                    |
| `list_botore_ranking()`                                       | none (`auth.uid()`) | `{ ok: true, tab: "botores", rows: [...] }` — see `docs/backend/ranking.md` (E2)                                                                                 |

### Coins (`get_coin_balance`)

Migration `0044_coins.sql`. Player (account) balance — never per-bot.
Client reads `{ ok, balance }` only; no table `GRANT`. Fight awards are
config-driven (`coin_rules`) via an AFTER INSERT trigger on
`progression_ledger` (no edits to `persist_fight_result`). combat-v1 may
also return additive `coinsAwarded` / `coinBalance` from
`get_battle_coin_award` (service_role); omit those fields if the helper
fails. **Carlos yes** required before merge.

### E3 fight quota (`get_fight_allowance_summary`)

Migration `0032_fight_quota_config.sql`. Config singleton
`fight_quota_config` (no `SELECT` for `authenticated`) drives:

| Field             | Now                                   | Later                                         |
| ----------------- | ------------------------------------- | --------------------------------------------- |
| `fightsRemaining` | unused slots today, capped by `limit` | same math under rolling                       |
| `limit`           | `3`                                   | raise without an app ship                     |
| `scope`           | `player`                              | `bot`                                         |
| `refillPolicy`    | `daily_utc_midnight`                  | `rolling_per_fight` (contract + fixtures)     |
| `nextRefillAt`    | next UTC midnight (`…T00:00:00Z`)     | earliest `used_at` + `rolling_refill_seconds` |

Compat: `allowancesRemaining` aliases `fightsRemaining`; `utcDay` remains.
Client UI (Opponents / Confirm) must derive the countdown only from
`nextRefillAt` — never hard-code “3” or “midnight”. **Carlos yes** required
before merging the migration.

### D8 roster enrichment (`list_opponent_roster`)

Migration `0033_list_opponent_roster_botore_record.sql` (**Carlos yes**
2026-11-18 on draft #84; E7/#88 takes **0034** next). Each opponent row
includes:

| Field           | Source                                                             |
| --------------- | ------------------------------------------------------------------ |
| `botoreName`    | `profiles.display_name` via `opponent_lanistas` (not `account_id`) |
| `wins`/`losses` | `bot_fight_records` coalesce 0                                     |

System opponents keep `characters.account_id` null (`opponents_unowned`).
Lanista links live in `opponent_lanistas` — no table `GRANT` to
`authenticated`. Local seed renames opponents to A5 names (Can Hook /
Cobalt Brute / Slab Mick) and seeds lanista mapping + W–L — seed only, not
hosted `db push`.

Failures: `{ ok: false, code?, message? }` or PostgREST HTTP error (`42501`).
After R5 soft-delete, `get_owned_character()` returns
`{ ok: false, code: 'account_deleted' }` when `accounts.deleted_at` is set
(migration `0024_account_deletion.sql`).

After B5 (`0027_ensure_player_character.sql`), `get_owned_character()`
**auto-provisions** a player character + starter loadout via
`ensure_player_character(auth.uid())` when none exists. Atlas Storage publish
is **not** required for that starter row.

After 0038 (Loadout Equip Fix), `get_owned_character()` keeps E4 active-bot
resolution (`_resolve_active_owned_character`) and **always** runs
`ensure_player_character` so A6 catalogue inventory grants sync for returning
players on hydrate without changing which bot is active. Grants keep the 0035
revoke-safe `not exists (positive grant)` predicate. `save_bot_loadout` also
ensures before ownership asserts so Equip self-heals without a remount.
**Carlos yes** required before apply / merge.

`list_ranking` is migration `0022_list_ranking.sql` (C5). Ordering is
server-owned: player characters by `sum(progression_ledger.delta_xp)` desc,
then `character_id` asc; client must not re-sort.

E2 tab boards (`list_bot_ranking` / `list_botore_ranking`) are migration
`0029_ranking_win_loss.sql` (+ NPC seed in `supabase/seed.sql`). Full
field contracts and tie-breaks: `docs/backend/ranking.md`.

All are `SECURITY DEFINER` with `set search_path = public, extensions`.
`EXECUTE` is granted to **`authenticated` only** (revoked from `public`,
`anon`, and `service_role`). Account identity always comes from `auth.uid()` —
there is no account-id argument. No new table grants to `authenticated`.

### ENG-3 combat-v2 (migrations `0045` / `0046`)

Adds build columns (`core_*`, `free_points`, `quirk`, `rules_version`),
`parts_catalogue.stat_profile`, `characters.retune_available`, and
`combat_rules_config.active_rules_version` (ships **`combat-v1`**).

- `create_owned_character` keeps a single 4-arg overload (3-arg callers get
  Balanced free points `{str:2,spd:1,agi:1,sta:2}`). Free values must be
  **non-negative integers** summing to 6 (`free_points_sum`).
- `save_bot_loadout` writes a new `character_build_versions` row when frame
  parts change; paint/weapon-only swaps do not.
- `get_owned_character` / `list_owned_characters` keep prior keys and add
  `rulesVersion` + `retuneAvailable` when present.
- `prepare_fight_context` returns v2 fighter snapshots only when the flag is
  `combat-v2` **and** both fighters have a latest `combat-v2` build; otherwise
  the v1 shape (byte-identical rollback).
- `set_active_rules_version` is **service_role**; refuses `combat-v2` while any
  character lacks a v2 build (`v2_not_ready`). Hosted `db push` and the flag
  flip need **Carlos's yes**; flip only after ENG-4 / ENG-5 ship.
- Edge function name stays `combat-v1`; it dispatches on
  `ctx.rulesVersion` to vendored `v2.js`.

## Already-sanctioned companions

| Surface                                          | Use                                                                                                                                                                                                                                             |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `current_bot_loadouts`                           | Confirmed loadout once `characterId` is known. RLS uses `0021` SECURITY DEFINER helpers (`bot_character_owned_by_caller` / `bot_character_is_system_opponent`) so loadout reads do not need `GRANT SELECT` on `characters`.                     |
| `save_bot_loadout`                               | Persist loadout                                                                                                                                                                                                                                 |
| `rename_owned_character(p_display_name)`         | D7 nameplate rename (migration `0034`). Returns `{ ok, characterId, displayName }`. **EXECUTE:** `authenticated` only. No table GRANT.                                                                                                          |
| `prepare_fight_context(account_id, opponent_id)` | Eligibility + sealed builds (after opponent chosen). **EXECUTE:** `authenticated` (own `auth.uid()`) + `service_role` (`combat-v1`). PUBLIC/anon revoked (B4 / migration `0025`). Kept client-callable for Confirm eligibility — not Edge-only. |
| `combat-v1` Edge                                 | Fight compute + persist (v1/v2 dispatch via `rulesVersion`)                                                                                                                                                                                     |

## Client call sites

- Owned character → garage loadout save / preview
- Opponent roster + allowance summary → Confirm dual-bot chrome; loadouts still
  from `current_bot_loadouts`
- Ranking board → `SupabaseRankingReadAdapter` / `createRankingReadClient`
- Do **not** `SELECT` from `characters` or `fight_allowances` in the game client

## Negative tests (db)

- Cross-account isolation: exhausted caller still sees `allowancesRemaining = 0`
  even when another account has unused slots
- Anon / service_role: no `EXECUTE` on any of the three RPCs
- Missing JWT / empty role: body gate raises `42501`

## Verify

```bash
pnpm db:reset
# SQL suite includes TEST-OK B client-read…
psql "$DATABASE_URL" -c "select public.get_owned_character()
  from (select set_config('request.jwt.claim.role','authenticated',true),
               set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true)) s;"
```

### E4 multi-bot cap (`0037_multi_bot_cap.sql`)

Config singleton `player_bot_config.bot_limit` (default **3**, no client
`SELECT`). Cap is returned on `list_owned_characters` / create responses —
UI must not hard-code “3”.

- Drops `one_character_per_human_player`; trigger enforces the config cap for
  human (`owner_is_npc = false`) player bots.
- `accounts.active_character_id` persists selection; `get_owned_character` and
  `rename_owned_character` act on the active bot.
- First auth still auto-provisions one bot via `ensure_player_character`.
- Display names: ≤12, uniqueness per account, profanity / reserved-shape
  rejection (C17 — never show character ids as labels).
