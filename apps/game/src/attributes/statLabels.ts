/**
 * Attribute copy deck (UX-1 / UX-2 / UX-3). Short labels for cards; full names
 * for a11y and confirm modals. Never invent player-facing IDs.
 */
import type { CoreKey, SecKey } from '@botore/domain';

export type AttrId = CoreKey | SecKey | 'hp' | 'energy';

export const CORE_ORDER: readonly CoreKey[] = ['str', 'spd', 'agi', 'sta'] as const;
export const SEC_ORDER: readonly SecKey[] = ['qa', 'ha', 'ap', 'bd', 'dd', 'rd'] as const;

export const ATTR_FULL: Readonly<Record<AttrId, string>> = {
  str: 'Strength',
  spd: 'Speed',
  agi: 'Agility',
  sta: 'Stamina',
  qa: 'Quick Attack',
  ha: 'Hard Attack',
  ap: 'Precision',
  bd: 'Block',
  dd: 'Dodge',
  rd: 'Reflex',
  hp: 'HP',
  energy: 'Energy',
};

/** Face-off / CORE strip short labels. */
export const ATTR_FACEOFF: Readonly<Record<CoreKey | SecKey | 'hp' | 'energy', string>> = {
  str: 'STR',
  spd: 'SPD',
  agi: 'AGI',
  sta: 'STA',
  qa: 'QUICK',
  ha: 'HARD',
  ap: 'AIM',
  bd: 'BLOCK',
  dd: 'DODGE',
  rd: 'REFLEX',
  hp: 'HP',
  energy: 'ENERGY',
};

/** Chip short labels — Precision is AIM on cards, PRECISION in modal. */
export const ATTR_CHIP_SHORT: Readonly<Record<CoreKey | SecKey, string>> = {
  str: 'STR',
  spd: 'SPD',
  agi: 'AGI',
  sta: 'STA',
  qa: 'QUICK',
  ha: 'HARD',
  ap: 'AIM',
  bd: 'BLOCK',
  dd: 'DODGE',
  rd: 'REFLEX',
};

export const ATTR_CHIP_MODAL: Readonly<Record<CoreKey | SecKey, string>> = {
  ...ATTR_CHIP_SHORT,
  ap: 'PRECISION',
};

export function isCoreKey(id: string): id is CoreKey {
  return (CORE_ORDER as readonly string[]).includes(id);
}

export function isSecKey(id: string): id is SecKey {
  return (SEC_ORDER as readonly string[]).includes(id);
}
