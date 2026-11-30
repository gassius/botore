/**
 * Create Bot UX acceptance floors (1amjtrf0x3k).
 * Gates numeric/token contract; UI assembly remains 1amjtrf0x3m (#122).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FREE_POINTS_TOTAL } from '@botore/domain';
import { BUILD_PRESETS } from '../src/attributes/buildPresets';
import { BOT_DISPLAY_NAME_MAX_LEN } from '../src/garage/customise/botNameInput';
import {
  CREATE_BOT_CONTRAST_AA_FLOOR,
  CREATE_BOT_CONTRAST_SIGNOFF_FLOOR,
  CREATE_BOT_COPY,
  CREATE_BOT_CREAM,
  CREATE_BOT_FREE_POINTS_TOTAL,
  CREATE_BOT_LABEL_INK,
  CREATE_BOT_MIN_TEXT_SP,
  CREATE_BOT_NAME_MAX_LEN,
  CREATE_BOT_PAPER,
  CREATE_BOT_PHONE_HEIGHT,
  CREATE_BOT_PHONE_WIDTH,
  CREATE_BOT_PRESET_FREE,
  CREATE_BOT_PROGRESS,
  CREATE_BOT_SEC_LABEL_SP,
  CREATE_BOT_SEC_VALUE_SP,
  CREATE_BOT_SPRITE_VISIBLE_FLOOR,
  CREATE_BOT_STEEL_CHROME,
  CREATE_BOT_STEP1_LAYOUT,
  CREATE_BOT_STEP1_SPRITE_BOX,
  CREATE_BOT_STEP1_SPRITE_VISIBLE_TARGET,
  CREATE_BOT_STEP2_SPRITE_VISIBLE_FLOOR,
  contrastRatio,
} from '../src/garage/create-bot/createBotAcceptance';
import { garageTag } from '../src/garage-tag/tokens';

const ROOT = process.cwd();

function readRepo(rel: string): string {
  return readFileSync(join(ROOT, rel), 'utf8');
}

describe('Create Bot flow AC floors (1amjtrf0x3k)', () => {
  it('locks the 390×844 phone and sprite visible floors', () => {
    expect(CREATE_BOT_PHONE_WIDTH).toBe(390);
    expect(CREATE_BOT_PHONE_HEIGHT).toBe(844);
    expect(CREATE_BOT_SPRITE_VISIBLE_FLOOR).toBe(Math.max(140, Math.ceil(0.28 * 390)));
    expect(CREATE_BOT_SPRITE_VISIBLE_FLOOR).toBe(140);
    expect(CREATE_BOT_STEP1_SPRITE_VISIBLE_TARGET).toBeGreaterThanOrEqual(
      CREATE_BOT_SPRITE_VISIBLE_FLOOR,
    );
    expect(CREATE_BOT_STEP1_SPRITE_VISIBLE_TARGET).toBe(148);
    expect(CREATE_BOT_STEP1_SPRITE_BOX).toBe(218);
    expect(CREATE_BOT_STEP2_SPRITE_VISIBLE_FLOOR).toBeGreaterThanOrEqual(160);
  });

  it('locks Step 1 type floors and layout measures from sign-off', () => {
    expect(CREATE_BOT_MIN_TEXT_SP).toBe(12);
    expect(CREATE_BOT_SEC_LABEL_SP).toBeGreaterThanOrEqual(CREATE_BOT_MIN_TEXT_SP);
    expect(CREATE_BOT_SEC_VALUE_SP).toBeGreaterThanOrEqual(CREATE_BOT_MIN_TEXT_SP);
    expect(CREATE_BOT_SEC_LABEL_SP).toBe(12);
    expect(CREATE_BOT_SEC_VALUE_SP).toBe(16);

    expect(CREATE_BOT_STEP1_LAYOUT.heroWidth).toBe(334);
    expect(CREATE_BOT_STEP1_LAYOUT.heroHeight).toBe(168);
    expect(CREATE_BOT_STEP1_LAYOUT.nameInputWidth).toBe(152);
    expect(CREATE_BOT_STEP1_LAYOUT.nameInputHeight).toBe(48);
    expect(CREATE_BOT_STEP1_LAYOUT.presetWidth).toBe(62);
    expect(CREATE_BOT_STEP1_LAYOUT.presetHeight).toBe(36);
    expect(CREATE_BOT_STEP1_LAYOUT.presetCount).toBe(5);
    expect(CREATE_BOT_STEP1_LAYOUT.stepperPitch).toBe(50);
    expect(CREATE_BOT_STEP1_LAYOUT.stepBtn).toBe(44);
    expect(CREATE_BOT_STEP1_LAYOUT.secCellWidth).toBe(107);
    expect(CREATE_BOT_STEP1_LAYOUT.secCellHeight).toBe(44);
    expect(CREATE_BOT_STEP1_LAYOUT.primaryWidth).toBe(334);
    expect(CREATE_BOT_STEP1_LAYOUT.primaryHeight).toBe(52);

    expect(CREATE_BOT_PROGRESS.width).toBe(163);
    expect(CREATE_BOT_PROGRESS.height).toBe(24);
    expect(CREATE_BOT_PROGRESS.gap).toBe(8);
  });

  it('requires labelInk #5E574C AA on cream/paper and rejects steel for text', () => {
    expect(CREATE_BOT_LABEL_INK).toBe('#5E574C');
    expect(CREATE_BOT_STEEL_CHROME).toBe('#938A7C');
    expect(CREATE_BOT_CREAM.toUpperCase()).toBe(garageTag.cream.toUpperCase());
    expect(CREATE_BOT_PAPER.toUpperCase()).toBe(garageTag.paper.toUpperCase());

    const onCream = contrastRatio(CREATE_BOT_LABEL_INK, CREATE_BOT_CREAM);
    const onPaper = contrastRatio(CREATE_BOT_LABEL_INK, CREATE_BOT_PAPER);
    expect(onCream).toBeGreaterThanOrEqual(CREATE_BOT_CONTRAST_AA_FLOOR);
    expect(onPaper).toBeGreaterThanOrEqual(CREATE_BOT_CONTRAST_AA_FLOOR);
    // Sign-off reports 4.68:1 at two decimal places (raw ≈ 4.675 on paper).
    const lowestRounded = Math.round(Math.min(onCream, onPaper) * 100) / 100;
    expect(lowestRounded).toBeGreaterThanOrEqual(CREATE_BOT_CONTRAST_SIGNOFF_FLOOR);

    const steelOnCream = contrastRatio(CREATE_BOT_STEEL_CHROME, CREATE_BOT_CREAM);
    expect(steelOnCream).toBeLessThan(CREATE_BOT_CONTRAST_AA_FLOOR);
  });

  it('matches signed-off free-point presets and name max length', () => {
    expect(CREATE_BOT_FREE_POINTS_TOTAL).toBe(6);
    expect(FREE_POINTS_TOTAL).toBe(CREATE_BOT_FREE_POINTS_TOTAL);
    expect(CREATE_BOT_NAME_MAX_LEN).toBe(12);
    expect(BOT_DISPLAY_NAME_MAX_LEN).toBe(CREATE_BOT_NAME_MAX_LEN);

    for (const [id, free] of Object.entries(CREATE_BOT_PRESET_FREE)) {
      const sum = free.str + free.spd + free.agi + free.sta;
      expect(sum, id).toBe(CREATE_BOT_FREE_POINTS_TOTAL);
      const preset = BUILD_PRESETS.find((p) => p.id === id);
      expect(preset, id).toBeTruthy();
      expect(preset!.free).toEqual(free);
    }

    expect(CREATE_BOT_PRESET_FREE.balanced).toEqual({ str: 2, spd: 1, agi: 1, sta: 2 });
    expect(CREATE_BOT_PRESET_FREE.brute).toEqual({ str: 6, spd: 0, agi: 0, sta: 0 });
    expect(CREATE_BOT_PRESET_FREE.striker).toEqual({ str: 1, spd: 5, agi: 0, sta: 0 });
    expect(CREATE_BOT_PRESET_FREE.evader).toEqual({ str: 0, spd: 1, agi: 5, sta: 0 });
    expect(CREATE_BOT_PRESET_FREE.tank).toEqual({ str: 2, spd: 0, agi: 0, sta: 4 });
  });

  it('pins validation / CTA copy strings for the signed-off flow', () => {
    expect(CREATE_BOT_COPY.nextLook).toBe('NEXT: LOOK →');
    expect(CREATE_BOT_COPY.spendAllPoints).toBe('SPEND ALL 6 POINTS');
    expect(CREATE_BOT_COPY.nameYourBot).toBe('NAME YOUR BOT');
    expect(CREATE_BOT_COPY.nameHelperEmpty).toBe('Name your bot');
    expect(CREATE_BOT_COPY.pickAnotherName).toBe('Pick another name');
    expect(CREATE_BOT_COPY.headerCreateBot).toBe('CREATE BOT');
    expect(CREATE_BOT_COPY.footerCreateBot).toBe('CREATE BOT');
    expect(CREATE_BOT_COPY.footerBack).toBe('BACK');
  });

  it('documents ownership: UI assembly is 1amjtrf0x3m, floors are 1amjtrf0x3k', () => {
    const acDoc = readRepo('../../docs/architecture/create-bot-flow-ac.md');
    expect(acDoc).toContain('1amjtrf0x3k');
    expect(acDoc).toContain('1amjtrf0x3m');
    expect(acDoc).toContain('mode="create"');
    expect(acDoc).toContain('#5E574C');
    expect(acDoc).toContain('CREATE BOT');
    expect(acDoc).toContain('Tale of the Tape');
  });
});
