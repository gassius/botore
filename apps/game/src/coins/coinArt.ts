/**
 * Sole importer of coin art (variant A — riveted bolt-head, FINAL).
 * Swap SVG + three PNGs and change only this file to change the icon.
 *
 * Static imports (not require) so the module stays loadable under vitest —
 * same pattern as `shapeThumbnails.ts`.
 */
import type { ImageSourcePropType } from 'react-native';
// Import base names — Metro treats `@3x` as a density suffix and resolves
// `coin-16pt@3x.png` to a missing `coin-16pt.png` (same pattern as frost-kit).
import coin16 from '../../assets/coins/coin-16pt.png';
import coin20 from '../../assets/coins/coin-20pt.png';
import coin24 from '../../assets/coins/coin-24pt.png';

export type CoinIconSize = 16 | 20 | 24;

const SOURCES: Record<CoinIconSize, ImageSourcePropType> = {
  16: coin16 as ImageSourcePropType,
  20: coin20 as ImageSourcePropType,
  24: coin24 as ImageSourcePropType,
};

/** PNG source for the requested icon size (pt @ 3×). */
export function coinIconSource(size: CoinIconSize = 20): ImageSourcePropType {
  return SOURCES[size];
}

export const coinArt = {
  source16: SOURCES[16],
  source20: SOURCES[20],
  source24: SOURCES[24],
} as const;
