import type {
  CreateOwnedBotInput,
  CreateOwnedBotResult,
  FetchCurrentLoadoutResult,
  FreePointsPayload,
  ListOwnedBotsResult,
  OwnedCharacterResult,
  RenameCharacterInput,
  RenameCharacterResult,
  RetuneOwnedBotInput,
  RetuneOwnedBotResult,
  SaveLoadoutInput,
  SaveLoadoutResult,
  SelectActiveBotResult,
  SuggestBotNameResult,
} from './loadoutTypes';

export type FighterAttributesResult =
  | {
      readonly ok: true;
      readonly characterId: string;
      readonly core: FreePointsPayload;
      readonly sec: {
        readonly qa: number;
        readonly ha: number;
        readonly ap: number;
        readonly bd: number;
        readonly dd: number;
        readonly rd: number;
      };
      readonly hp: number;
      readonly energy: number;
      /** Server combat_rules_config flag — ToTT / chips only when combat-v2. */
      readonly fightRulesVersion: string;
    }
  | { readonly ok: false; readonly code: string; readonly message: string };

/**
 * Server-confirmed loadout + nameplate + E4 multi-bot persistence.
 * Writes go through save_bot_loadout / rename_owned_character /
 * create_owned_character / select_active_character RPCs only — never direct
 * table inserts. Character ids come from the authenticated ownership boundary.
 */
export interface LoadoutSavePort {
  readonly kind: 'dev' | 'supabase' | 'unavailable';
  /** Resolve the caller's active owned player character (B/E4 RPC / DEV fixture). */
  resolveOwnedCharacter(accessToken: string): Promise<OwnedCharacterResult>;
  fetchCurrent(input: {
    characterId: string;
    accessToken: string;
  }): Promise<FetchCurrentLoadoutResult>;
  save(input: SaveLoadoutInput): Promise<SaveLoadoutResult>;
  /** D7 nameplate — persist display_name via rename_owned_character. */
  renameCharacter(input: RenameCharacterInput): Promise<RenameCharacterResult>;
  /** E4 — list owned bots + cap + active. */
  listOwnedBots(accessToken: string): Promise<ListOwnedBotsResult>;
  /** E4 — server random fitting name. */
  suggestBotName(accessToken: string): Promise<SuggestBotNameResult>;
  /** E4 — create under cap; becomes active. */
  createOwnedBot(input: CreateOwnedBotInput): Promise<CreateOwnedBotResult>;
  /** E4 — persist active bot selection. */
  selectActiveBot(input: {
    characterId: string;
    accessToken: string;
  }): Promise<SelectActiveBotResult>;
  /** ENG-3/4 — one-shot retune of free points. */
  retuneOwnedBot(input: RetuneOwnedBotInput): Promise<RetuneOwnedBotResult>;
  /** ENG-3/4 — Tale of the Tape attributes for own bot or listed opponent. */
  getFighterAttributes(input: {
    characterId: string;
    accessToken: string;
  }): Promise<FighterAttributesResult>;
}
