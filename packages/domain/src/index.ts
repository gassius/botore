/**
 * Domain entities and policies for the vertical slice.
 *
 * PURE PACKAGE — entities are immutable snapshots; progression is an
 * append-only policy. No IO of any kind.
 */

/** Weapon kinds available in combat v1. Exactly one per character. */
export type WeaponKind = 'sword' | 'axe' | 'dagger';

export interface Weapon {
  readonly kind: WeaponKind;
  /** Flat integer damage contribution. */
  readonly power: number;
}

export interface CharacterStats {
  readonly hp: number;
  readonly strength: number;
  readonly agility: number;
  readonly speed: number;
}

/**
 * Immutable combat build: everything the engine needs about one fighter.
 * `characterId`/`displayName` identify; stats decide.
 */
export interface CharacterBuild {
  readonly characterId: string;
  readonly displayName: string;
  readonly stats: CharacterStats;
  readonly weapon: Weapon;
}

export const XP_FOR_WIN = 2;
export const XP_FOR_LOSS = 1;

/** Daily fight allowance per account (UTC day). */
export const DAILY_FIGHT_ALLOWANCE = 3;

export function totalXp(levelXpEntries: readonly number[]): number {
  return levelXpEntries.reduce((sum, xp) => sum + xp, 0);
}

export {
  REQUIRED_LOADOUT_SLOTS,
  EXTENSION_LOADOUT_SLOTS,
  MAX_DECALS,
  SHAPE_LOADOUT_SLOTS,
  STOCK_SHAPE_PART_IDS,
  validateBotLoadout,
  loadoutWeaponFromCatalogue,
  fighterSnapshotFromBuildAndLoadout,
  type PartSlotKind,
  type RequiredLoadoutSlot,
  type ShapeLoadoutSlot,
  type LoadoutWeaponKind,
  type BotLoadout,
  type CataloguePart,
  type CatalogueStatProfile,
  type CombatBuildStats,
  type LoadoutValidationErrorCode,
  type LoadoutValidationError,
  type LoadoutValidationResult,
  type ValidateLoadoutInput,
} from './loadout.js';

export {
  FRAME_POINTS,
  FREE_POINTS_TOTAL,
  CORE_POINTS_TOTAL,
  CORE_MAX,
  EQUIPMENT_CAP,
  BALANCED_FREE_POINTS,
  STOCK_FRAME_CORE,
  DERIVED_V2,
  SECONDARY_WEIGHTS,
  SEC_BASE,
  FRAME_PROFILES,
  EQUIPMENT_PROFILES,
  type CoreKey,
  type SecKey,
  type ProfileTableEntry,
} from './attribute-profiles.js';

export {
  quirkFor,
  deriveCore,
  validateBuildBudget,
  deriveFighterV2,
  FIGHTER_RULES_V1,
  FIGHTER_RULES_V2,
  type CoreAttributes,
  type SecondaryAttributes,
  type StatProfile,
  type RulesVersion,
  type FighterSnapshotV2,
  type BuildBudgetErrorCode,
  type BuildBudgetError,
  type BuildBudgetResult,
  type ValidateBuildBudgetInput,
  type DeriveFighterV2Input,
} from './attributes.js';
