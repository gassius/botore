/**
 * Combat-v2 frame and equipment stat profiles (spec §4.1, §5, §6).
 *
 * PURE PACKAGE — data tables only; no IO. Keys are lowercase everywhere.
 */

export type CoreKey = 'str' | 'spd' | 'agi' | 'sta';
export type SecKey = 'qa' | 'ha' | 'ap' | 'bd' | 'dd' | 'rd';

type CorePartial = Partial<Record<CoreKey, number>>;
type SecPartial = Partial<Record<SecKey, number>>;

/** Local table shape (mirrors StatProfile; avoids cycle with attributes.ts). */
export interface ProfileTableEntry {
  readonly core?: CorePartial;
  readonly sec?: SecPartial;
}

export const FRAME_POINTS = { body: 3, legs: 2, head: 1 } as const;

export const FREE_POINTS_TOTAL = 6;
export const CORE_POINTS_TOTAL = 12;
export const CORE_MAX = 10;
export const EQUIPMENT_CAP = 25;

/** D2 skip / Balanced free allocation (+2/+1/+1/+2). */
export const BALANCED_FREE_POINTS = {
  str: 2,
  spd: 1,
  agi: 1,
  sta: 2,
} as const;

/** Stock frame lean: chassis + stock legs + visor. */
export const STOCK_FRAME_CORE = {
  str: 1,
  spd: 2,
  agi: 2,
  sta: 1,
} as const;

export const DERIVED_V2 = {
  hpBase: 40,
  energyBase: 32,
  energyPerSta: 8,
  tempoBase: 100,
  tempoPerSpd: 3,
  tempoPerSta: 2,
} as const;

/** Secondary derivation weights per core point (spec §5). Constant term is 20. */
export const SECONDARY_WEIGHTS: Readonly<Record<SecKey, Readonly<Record<CoreKey, number>>>> = {
  qa: { str: 0, spd: 5, agi: 3, sta: 1 },
  ha: { str: 8, spd: -2, agi: 0, sta: 1 },
  ap: { str: -2, spd: 1, agi: 5, sta: 0 },
  bd: { str: 5, spd: -1, agi: 0, sta: 4 },
  dd: { str: -1, spd: 0, agi: 5, sta: 0 },
  rd: { str: -1, spd: 5, agi: 3, sta: 1 },
};

export const SEC_BASE = 20;

/** Frame part profiles keyed by catalogue part id (spec §4.1). */
export const FRAME_PROFILES: Readonly<Record<string, ProfileTableEntry>> = {
  'body-chassis': { core: { str: 1, spd: 1, agi: 0, sta: 1 } },
  'body-boiler': { core: { str: 1, spd: 0, agi: 0, sta: 2 } },
  'body-slab': { core: { str: 2, spd: 0, agi: 0, sta: 1 } },
  'legs-stock': { core: { str: 0, spd: 1, agi: 1, sta: 0 } },
  'legs-piston': { core: { str: 0, spd: 2, agi: 0, sta: 0 } },
  'head-visor': { core: { str: 0, spd: 0, agi: 1, sta: 0 } },
  'head-welder': { core: { str: 1, spd: 0, agi: 0, sta: 0 } },
  'head-can': { core: { str: 0, spd: 1, agi: 0, sta: 0 } },
};

/** Equipment profiles (weapons + arms) keyed by catalogue part id (spec §6). */
export const EQUIPMENT_PROFILES: Readonly<Record<string, ProfileTableEntry>> = {
  'weapon-sword': { sec: { qa: 3, ha: 3 } },
  'weapon-axe': { sec: { qa: -5, ha: 16, ap: -7, rd: -7 } },
  'weapon-mace': { sec: { ha: 10, ap: -6, bd: 4, rd: -6 } },
  'weapon-dagger': { sec: { qa: 11, ha: -8, ap: 5, bd: -4 } },
  'weapon-hammer': { sec: { qa: -8, ha: 20, ap: -8, rd: -8 } },
  'weapon-spear': { sec: { qa: 2, ap: 10, dd: -4 } },
  'weapon-shield': { sec: { ha: -8, bd: 16, dd: -4 } },
  'arms-stock': { sec: {} },
  'arms-heavy': { sec: { qa: -6, ha: 6, bd: 6, rd: -8 } },
};
