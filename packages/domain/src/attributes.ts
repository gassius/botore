/**
 * Combat-v2 attribute derivation (spec §4–§6, §8.6).
 *
 * PURE PACKAGE — no IO, no nondeterministic clocks or PRNG. Deterministic quirk via SHA-256.
 */

import { sha256 } from '@noble/hashes/sha2.js';
import type { LoadoutWeaponKind } from './loadout.js';
import {
  CORE_MAX,
  CORE_POINTS_TOTAL,
  DERIVED_V2,
  EQUIPMENT_CAP,
  FREE_POINTS_TOTAL,
  SEC_BASE,
  SECONDARY_WEIGHTS,
  type CoreKey,
  type SecKey,
} from './attribute-profiles.js';

export type { CoreKey, SecKey };

export interface CoreAttributes {
  readonly str: number;
  readonly spd: number;
  readonly agi: number;
  readonly sta: number;
}

export interface SecondaryAttributes {
  readonly qa: number;
  readonly ha: number;
  readonly ap: number;
  readonly bd: number;
  readonly dd: number;
  readonly rd: number;
}

/** Catalogue / seed `stat_profile` shape. All keys lowercase. */
export interface StatProfile {
  readonly core?: Partial<CoreAttributes>;
  readonly sec?: Partial<SecondaryAttributes>;
}

export type RulesVersion = 'combat-v1' | 'combat-v2';
export const FIGHTER_RULES_V1 = 'combat-v1' as const;
export const FIGHTER_RULES_V2 = 'combat-v2' as const;

/**
 * Immutable fighter input for combat-v2. Field-for-field match with
 * `@botore/replay` FighterSnapshotV2 (ENG-2).
 */
export interface FighterSnapshotV2 {
  readonly characterId: string;
  readonly displayName: string;
  readonly rulesVersion: 'combat-v2';
  readonly core: CoreAttributes;
  readonly sec: SecondaryAttributes;
  readonly hp: number;
  readonly energy: number;
  readonly tempo: number;
  /** Animation/audio identity only. */
  readonly weaponKind: LoadoutWeaponKind;
}

export type BuildBudgetErrorCode = 'budget_sum' | 'core_cap' | 'free_points_sum';

export interface BuildBudgetError {
  readonly code: BuildBudgetErrorCode;
  readonly message: string;
}

export type BuildBudgetResult =
  | { readonly ok: true; readonly core: CoreAttributes }
  | { readonly ok: false; readonly errors: readonly BuildBudgetError[] };

export interface ValidateBuildBudgetInput {
  readonly frame: readonly StatProfile[];
  readonly free: CoreAttributes;
}

export interface DeriveFighterV2Input {
  readonly characterId: string;
  readonly displayName: string;
  readonly core: CoreAttributes;
  readonly equipment: readonly StatProfile[];
  readonly weaponKind: LoadoutWeaponKind;
  /** Stored quirk overrides; defaults to quirkFor(characterId). */
  readonly quirk?: SecondaryAttributes;
}

const CORE_KEYS: readonly CoreKey[] = ['str', 'spd', 'agi', 'sta'];
const SEC_KEYS: readonly SecKey[] = ['qa', 'ha', 'ap', 'bd', 'dd', 'rd'];

const utf8 = new TextEncoder();

function clamp(value: number, lo: number, hi: number): number {
  if (value < lo) return lo;
  if (value > hi) return hi;
  return value;
}

function zeroCore(): CoreAttributes {
  return { str: 0, spd: 0, agi: 0, sta: 0 };
}

function addPartialCore(
  into: { str: number; spd: number; agi: number; sta: number },
  partial?: Partial<CoreAttributes>,
): void {
  if (!partial) return;
  for (const key of CORE_KEYS) {
    const v = partial[key];
    if (v !== undefined) into[key] += v;
  }
}

function addPartialSec(
  into: { qa: number; ha: number; ap: number; bd: number; dd: number; rd: number },
  partial?: Partial<SecondaryAttributes>,
): void {
  if (!partial) return;
  for (const key of SEC_KEYS) {
    const v = partial[key];
    if (v !== undefined) into[key] += v;
  }
}

/**
 * Deterministic quirk: six integers in −3…+3.
 * n = uint32_be(sha256(utf8(characterId + '|quirk|' + attr))[0..4]); quirk = n % 7 − 3.
 */
export function quirkFor(characterId: string): SecondaryAttributes {
  const out = { qa: 0, ha: 0, ap: 0, bd: 0, dd: 0, rd: 0 };
  for (const attr of SEC_KEYS) {
    const digest = sha256(utf8.encode(`${characterId}|quirk|${attr}`));
    const n = ((digest[0]! << 24) | (digest[1]! << 16) | (digest[2]! << 8) | digest[3]!) >>> 0;
    out[attr] = (n % 7) - 3;
  }
  return out;
}

/** Frame profiles + free points (D1: re-call with new frame, free unchanged). */
export function deriveCore(frame: readonly StatProfile[], free: CoreAttributes): CoreAttributes {
  const sum = zeroCore() as { str: number; spd: number; agi: number; sta: number };
  for (const profile of frame) {
    addPartialCore(sum, profile.core);
  }
  addPartialCore(sum, free);
  return sum;
}

export function validateBuildBudget(input: ValidateBuildBudgetInput): BuildBudgetResult {
  const freeSum = CORE_KEYS.reduce((s, k) => s + input.free[k], 0);
  const core = deriveCore(input.frame, input.free);
  const coreSum = CORE_KEYS.reduce((s, k) => s + core[k], 0);
  const errors: BuildBudgetError[] = [];

  const freeInvalid = CORE_KEYS.some((k) => {
    const v = input.free[k];
    return typeof v !== 'number' || !Number.isInteger(v) || v < 0;
  });
  if (freeInvalid) {
    errors.push({
      code: 'free_points_sum',
      message: 'free points must be non-negative integers summing to 6',
    });
  } else if (freeSum !== FREE_POINTS_TOTAL) {
    errors.push({
      code: 'free_points_sum',
      message: `free points must sum to ${FREE_POINTS_TOTAL}, got ${freeSum}`,
    });
  }
  if (coreSum !== CORE_POINTS_TOTAL) {
    errors.push({
      code: 'budget_sum',
      message: `core points must sum to ${CORE_POINTS_TOTAL}, got ${coreSum}`,
    });
  }
  for (const key of CORE_KEYS) {
    if (core[key] < 0 || core[key] > CORE_MAX) {
      errors.push({
        code: 'core_cap',
        message: `core.${key} must be 0..${CORE_MAX}, got ${core[key]}`,
      });
      break;
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, core };
}

/**
 * Derive final FighterSnapshotV2 numbers.
 * sec_k = clamp(0,100, 20 + Σ w·core + quirk_k + clamp(−25,25, Σ equipment.sec_k))
 * hp = 40+sta; energy = 32+8·sta; tempo = 100+3·spd+2·sta (untired).
 */
export function deriveFighterV2(input: DeriveFighterV2Input): FighterSnapshotV2 {
  const quirk = input.quirk ?? quirkFor(input.characterId);
  const equipSum = { qa: 0, ha: 0, ap: 0, bd: 0, dd: 0, rd: 0 };
  for (const profile of input.equipment) {
    addPartialSec(equipSum, profile.sec);
  }

  const sec = { qa: 0, ha: 0, ap: 0, bd: 0, dd: 0, rd: 0 };
  const { core } = input;
  for (const key of SEC_KEYS) {
    const weights = SECONDARY_WEIGHTS[key];
    let weighted = SEC_BASE;
    for (const ck of CORE_KEYS) {
      weighted += weights[ck] * core[ck];
    }
    const equipMod = clamp(equipSum[key], -EQUIPMENT_CAP, EQUIPMENT_CAP);
    sec[key] = clamp(weighted + quirk[key] + equipMod, 0, 100);
  }

  const { sta, spd } = core;
  return {
    characterId: input.characterId,
    displayName: input.displayName,
    rulesVersion: FIGHTER_RULES_V2,
    core,
    sec,
    hp: DERIVED_V2.hpBase + sta,
    energy: DERIVED_V2.energyBase + DERIVED_V2.energyPerSta * sta,
    tempo: DERIVED_V2.tempoBase + DERIVED_V2.tempoPerSpd * spd + DERIVED_V2.tempoPerSta * sta,
    weaponKind: input.weaponKind,
  };
}
