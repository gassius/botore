/**
 * Create Bot flow — measurable acceptance floors (1amjtrf0x3k).
 *
 * UI assembly lives in 1amjtrf0x3m (#122). This module is the numeric/token
 * contract those screens must meet; keep Step 1 values isolated from Customise
 * readability (1amjtrf0x3f / #121), which wins on shared Step 2 sizes.
 *
 * @see docs/architecture/create-bot-flow-ac.md
 */

/** Design-review phone width (pt). */
export const CREATE_BOT_PHONE_WIDTH = 390;

/** Design-review phone height (pt). */
export const CREATE_BOT_PHONE_HEIGHT = 844;

/** Ticket AC: max(140, 28% of phone width). */
export const CREATE_BOT_SPRITE_VISIBLE_FLOOR = Math.max(
  140,
  Math.ceil(0.28 * CREATE_BOT_PHONE_WIDTH),
);

/**
 * Sign-off Step 1 visible sprite (exceeds floor). Implementation box ≈ 218
 * with the current atlas so ~148 dp of art remains visible.
 */
export const CREATE_BOT_STEP1_SPRITE_VISIBLE_TARGET = 148;

/** Assembler `size` that yields ~148 visible with the current atlas (~68%). */
export const CREATE_BOT_STEP1_SPRITE_BOX = 218;

/**
 * Step 2 visible-sprite floor until Customise readability (3f) lands.
 * When 3f merges, CUSTOMISE_BOT_SIZE / shared tokens win.
 */
export const CREATE_BOT_STEP2_SPRITE_VISIBLE_FLOOR = 160;

/** No player-facing text below this (sp). */
export const CREATE_BOT_MIN_TEXT_SP = 12;

/** Secondaries label size (sp / weight 800). */
export const CREATE_BOT_SEC_LABEL_SP = 12;

/** Secondaries value size (sp / weight 800). */
export const CREATE_BOT_SEC_VALUE_SP = 16;

/**
 * Readable secondary text on cream/paper (WCAG 2.2 AA).
 * Replaces steel `#938A7C` for labels (steel fails AA on cream).
 */
export const CREATE_BOT_LABEL_INK = '#5E574C';

/** Decorative / disabled chrome only — never readable body text. */
export const CREATE_BOT_STEEL_CHROME = '#938A7C';

/** Garage Tag cream fill (contrast pair background). */
export const CREATE_BOT_CREAM = '#F4E4C8';

/** Garage Tag paper fill. */
export const CREATE_BOT_PAPER = '#E2CFAD';

/** WCAG AA normal-text contrast floor. */
export const CREATE_BOT_CONTRAST_AA_FLOOR = 4.5;

/** Sign-off reported lowest text pair. */
export const CREATE_BOT_CONTRAST_SIGNOFF_FLOOR = 4.68;

/** Progress segment size (two segments). */
export const CREATE_BOT_PROGRESS = {
  width: 163,
  height: 24,
  gap: 8,
} as const;

/** Step 1 layout measures from sign-off (pt). */
export const CREATE_BOT_STEP1_LAYOUT = {
  heroWidth: 334,
  heroHeight: 168,
  nameInputWidth: 152,
  nameInputHeight: 48,
  presetWidth: 62,
  presetHeight: 36,
  presetCount: 5,
  stepperPitch: 50,
  stepBtn: 44,
  secCellWidth: 107,
  secCellHeight: 44,
  primaryWidth: 334,
  primaryHeight: 52,
} as const;

/** Free-point presets (str/spd/agi/sta); each sums to 6. */
export const CREATE_BOT_PRESET_FREE = {
  balanced: { str: 2, spd: 1, agi: 1, sta: 2 },
  brute: { str: 6, spd: 0, agi: 0, sta: 0 },
  striker: { str: 1, spd: 5, agi: 0, sta: 0 },
  evader: { str: 0, spd: 1, agi: 5, sta: 0 },
  tank: { str: 2, spd: 0, agi: 0, sta: 4 },
} as const;

export const CREATE_BOT_FREE_POINTS_TOTAL = 6;

export const CREATE_BOT_NAME_MAX_LEN = 12;

export const CREATE_BOT_COPY = {
  nextLook: 'NEXT: LOOK →',
  spendAllPoints: 'SPEND ALL 6 POINTS',
  nameYourBot: 'NAME YOUR BOT',
  nameHelperEmpty: 'Name your bot',
  pickAnotherName: 'Pick another name',
  headerCreateBot: 'CREATE BOT',
  footerCreateBot: 'CREATE BOT',
  footerBack: 'BACK',
} as const;

function srgbChannelToLinear(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** Parse `#RRGGBB` → 0–255 channels. */
export function parseHexRgb(hex: string): { r: number; g: number; b: number } {
  const raw = hex.replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(raw)) {
    throw new Error(`expected #RRGGBB, got ${hex}`);
  }
  return {
    r: Number.parseInt(raw.slice(0, 2), 16),
    g: Number.parseInt(raw.slice(2, 4), 16),
    b: Number.parseInt(raw.slice(4, 6), 16),
  };
}

/** Relative luminance (WCAG 2.x). */
export function relativeLuminance(hex: string): number {
  const { r, g, b } = parseHexRgb(hex);
  return (
    0.2126 * srgbChannelToLinear(r) +
    0.7152 * srgbChannelToLinear(g) +
    0.0722 * srgbChannelToLinear(b)
  );
}

/** Contrast ratio of two `#RRGGBB` colours (WCAG 2.x), ≥ 1. */
export function contrastRatio(foreground: string, background: string): number {
  const l1 = relativeLuminance(foreground);
  const l2 = relativeLuminance(background);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}
