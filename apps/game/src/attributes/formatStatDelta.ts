/**
 * Shared formatStatDelta — chips and a11y never invent numbers.
 */
import type { CoreKey, SecKey } from '@botore/domain';
import { ATTR_CHIP_MODAL, ATTR_CHIP_SHORT, ATTR_FULL } from './statLabels';

export type StatDeltaKind = 'core' | 'sec';

export type FormatStatDeltaInput = {
  readonly id: CoreKey | SecKey;
  readonly delta: number;
  /** Card chips use short labels; modal/a11y use longer names. */
  readonly variant?: 'card' | 'modal' | 'a11y';
};

export type FormatStatDeltaResult = {
  readonly text: string;
  readonly accessibilityLabel: string;
  readonly positive: boolean;
  readonly zero: boolean;
};

const MINUS = '\u2212'; // U+2212
const UP = '\u25B2'; // ▲
const DOWN = '\u25BC'; // ▼

function chipLabel(id: CoreKey | SecKey, variant: 'card' | 'modal'): string {
  return variant === 'modal' ? ATTR_CHIP_MODAL[id] : ATTR_CHIP_SHORT[id];
}

/**
 * Format a single signed delta for StatChip.
 * Zero deltas are flagged so callers can hide the chip.
 */
export function formatStatDelta(input: FormatStatDeltaInput): FormatStatDeltaResult {
  const variant = input.variant ?? 'card';
  const delta = input.delta;
  const zero = delta === 0;
  const positive = delta > 0;
  const abs = Math.abs(delta);
  const signed = positive ? `+${abs}` : `${MINUS}${abs}`;
  const arrow = positive ? UP : DOWN;
  const short = chipLabel(input.id, variant === 'a11y' ? 'modal' : variant);
  const full = ATTR_FULL[input.id];

  if (variant === 'a11y') {
    const word = positive ? 'Plus' : 'Minus';
    return {
      text: `${arrow} ${signed} ${short}`,
      accessibilityLabel: `${word} ${abs} ${full}`,
      positive,
      zero,
    };
  }

  // Card: `▲ +16 HARD` / Modal: `▲ +16 HARD ATTACK` style via short/modal label
  const label =
    variant === 'modal' && input.id === 'ha'
      ? 'HARD ATTACK'
      : variant === 'modal' && input.id === 'qa'
        ? 'QUICK ATTACK'
        : short;

  // Hair space after the arrow keeps ▼ −7 REFLEX inside a 110 pt card at 13 pt.
  return {
    text: `${arrow}\u200A${signed} ${label}`,
    accessibilityLabel: `${positive ? 'Plus' : 'Minus'} ${abs} ${full}`,
    positive,
    zero,
  };
}

/**
 * Rank non-zero deltas by |delta| desc, then catalogue order (QA…RD or STR…STA).
 */
export function rankStatDeltas<T extends CoreKey | SecKey>(
  deltas: Readonly<Partial<Record<T, number>>>,
  order: readonly T[],
): readonly { readonly id: T; readonly delta: number }[] {
  const rows: { id: T; delta: number }[] = [];
  for (const id of order) {
    const delta = deltas[id];
    if (typeof delta === 'number' && delta !== 0) {
      rows.push({ id, delta });
    }
  }
  rows.sort((a, b) => {
    const byAbs = Math.abs(b.delta) - Math.abs(a.delta);
    if (byAbs !== 0) return byAbs;
    return order.indexOf(a.id) - order.indexOf(b.id);
  });
  return rows;
}
