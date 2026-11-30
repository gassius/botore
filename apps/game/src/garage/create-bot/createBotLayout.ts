/**
 * Create Bot Step 1 layout tokens (1amjtrf0x3m).
 * Isolated from Customise readability tokens so Step 2 can switch to 3f sizes
 * without rewriting Step 1. Step 2 / shared Customise chrome uses customiseSlots.
 */
import { garageTag } from '../../garage-tag/tokens';

export const CREATE_BOT_LAYOUT = {
  /**
   * Hero panel (pt). Spec 334×168 cannot hold spriteBox 218 without clipping;
   * height = spriteBox + 2×8 padding so overflow:hidden keeps thighs + New name.
   */
  heroWidth: 334,
  heroHeight: 234,
  /**
   * BotAssembler `size` so ~148 dp of art is visible (~68% of the box).
   * Floor: max(140, 0.28×390) = 140; sign-off exceeds at 148.
   */
  spriteBox: 218,
  nameInputWidth: 152,
  nameInputHeight: 48,
  /** Progress segments (two × 163×24). */
  progressWidth: 163,
  progressHeight: 24,
  progressGap: 8,
  /** Presets 5×62×36. */
  presetWidth: 62,
  presetHeight: 36,
  /** Stepper pitch and ± buttons. */
  stepperPitch: 50,
  stepBtn: 44,
  /** Secondaries 3×2 of 107×44. */
  secCellWidth: 107,
  secCellHeight: 44,
  primaryHeight: 52,
  /** Step 1 secondary type — create-bot sign-off (floors; ≥12, AA via labelInk). */
  secLabelSp: 12,
  secValueSp: 16,
  labelInk: garageTag.labelInk,
} as const;

export type CreateBotLayout = typeof CREATE_BOT_LAYOUT;
