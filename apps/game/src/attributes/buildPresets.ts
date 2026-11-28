/**
 * UX-3 free-point presets (DATA). Sum always 6. Live totals = frame + free.
 */
import {
  BALANCED_FREE_POINTS,
  FREE_POINTS_TOTAL,
  type CoreAttributes,
  type CoreKey,
} from '@botore/domain';
import { CORE_ORDER } from './statLabels';

export type BuildPresetId = 'balanced' | 'brute' | 'striker' | 'evader' | 'tank';

export type BuildPreset = {
  readonly id: BuildPresetId;
  readonly label: string;
  readonly free: CoreAttributes;
};

export const BUILD_PRESETS: readonly BuildPreset[] = [
  { id: 'balanced', label: 'Balanced', free: { ...BALANCED_FREE_POINTS } },
  { id: 'brute', label: 'Brute', free: { str: 6, spd: 0, agi: 0, sta: 0 } },
  { id: 'striker', label: 'Striker', free: { str: 1, spd: 5, agi: 0, sta: 0 } },
  { id: 'evader', label: 'Evader', free: { str: 0, spd: 1, agi: 5, sta: 0 } },
  { id: 'tank', label: 'Tank', free: { str: 2, spd: 0, agi: 0, sta: 4 } },
] as const;

export const DEFAULT_FREE_POINTS: CoreAttributes = { ...BALANCED_FREE_POINTS };

export function freePointsSum(free: CoreAttributes): number {
  return CORE_ORDER.reduce((s, k) => s + free[k], 0);
}

export function pointsLeft(free: CoreAttributes): number {
  return FREE_POINTS_TOTAL - freePointsSum(free);
}

export function isValidFreePoints(free: CoreAttributes): boolean {
  if (freePointsSum(free) !== FREE_POINTS_TOTAL) return false;
  return CORE_ORDER.every((k) => Number.isInteger(free[k]) && free[k] >= 0);
}

export function matchPreset(free: CoreAttributes): BuildPresetId | null {
  for (const preset of BUILD_PRESETS) {
    if (CORE_ORDER.every((k) => preset.free[k] === free[k])) return preset.id;
  }
  return null;
}

export function freePointsToRpcJson(free: CoreAttributes): {
  str: number;
  spd: number;
  agi: number;
  sta: number;
} {
  return { str: free.str, spd: free.spd, agi: free.agi, sta: free.sta };
}

export type BudgetStepperState = {
  readonly free: number;
  readonly frame: number;
  readonly total: number;
  readonly canDecrement: boolean;
  readonly canIncrement: boolean;
};

/**
 * Pure budget UI logic for steppers (cap 10, 6 free points).
 */
export function budgetStepperState(input: {
  readonly free: CoreAttributes;
  readonly frame: CoreAttributes;
  readonly key: CoreKey;
  readonly coreMax?: number;
}): BudgetStepperState {
  const coreMax = input.coreMax ?? 10;
  const free = input.free[input.key];
  const frame = input.frame[input.key];
  const total = free + frame;
  const left = pointsLeft(input.free);
  return {
    free,
    frame,
    total,
    canDecrement: free > 0,
    canIncrement: left > 0 && total < coreMax,
  };
}
