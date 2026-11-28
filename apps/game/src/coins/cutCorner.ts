/**
 * 4 pt cut-corner language (spec) — chamfered corners, not soft rounds.
 * Web uses clip-path; native approximates with a tight borderRadius.
 */
import { Platform, type ViewStyle } from 'react-native';

/** Spec cut size for CoinBalance / CoinPrice tiles. */
export const COIN_CUT_CORNER_PT = 4;

/** Chamfer polygon for a `cut` pt cut on each corner. */
export function coinCutCornerClipPath(cut: number = COIN_CUT_CORNER_PT): string {
  return [
    `${cut}px 0`,
    `calc(100% - ${cut}px) 0`,
    `100% ${cut}px`,
    `100% calc(100% - ${cut}px)`,
    `calc(100% - ${cut}px) 100%`,
    `${cut}px 100%`,
    `0 calc(100% - ${cut}px)`,
    `0 ${cut}px`,
  ].join(', ');
}

/** Style fragment for a cut-corner pill / price tag. */
export function coinCutCornerStyle(cut: number = COIN_CUT_CORNER_PT): ViewStyle {
  if (Platform.OS === 'web') {
    return {
      borderRadius: 0,
      // RN-web accepts clipPath; typed as ViewStyle via cast at call sites when needed.
      ...({ clipPath: `polygon(${coinCutCornerClipPath(cut)})` } as ViewStyle),
    };
  }
  // Native: same family as buttons (borderRadius token), scaled to 4 pt.
  return { borderRadius: cut };
}
