/**
 * 1amjtrf0x3f Customise readability — type floors, chips, sprite size.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { garageTag } from '../src/garage-tag/tokens';
import { CUSTOMISE_CAROUSEL } from '../src/garage-tag/snap/snapMetrics';
import {
  CUSTOMISE_BOT_SIZE,
  CUSTOMISE_STAGE_HEIGHT,
  CUSTOMISE_STAGE_MIN_HEIGHT,
  CUSTOMISE_STATS_PANEL_HEIGHT,
  buildWeaponPickerCards,
} from '../src/garage/customise/customiseSlots';
import { equipmentSecProfile } from '../src/attributes/derivePreview';
import { SEC_ORDER } from '../src/attributes/statLabels';
import { rankStatDeltas } from '../src/attributes/formatStatDelta';

const ROOT = join(__dirname, '..');

function readSource(rel: string): string {
  return readFileSync(join(ROOT, rel), 'utf8');
}

describe('1amjtrf0x3f Customise readability', () => {
  it('adds labelInk and type floor tokens', () => {
    expect(garageTag.labelInk).toBe('#5E574C');
    expect(garageTag.gain).toBe('#1F6B3A');
    expect(garageTag.gainBg).toBe('#E8F0E6');
    expect(garageTag.lossBg).toBe('#F8E4D8');
    expect(garageTag.type.label).toBe(13);
    expect(garageTag.type.chip).toBe(13);
    expect(garageTag.type.value).toBe(17);
    expect(garageTag.type.button).toBe(17);
    expect(garageTag.type.tab).toBe(14);
    expect(garageTag.type.cardName).toBe(15);
    expect(garageTag.bodySp).toBe(17);
  });

  it('retunes stage, stats panel, bot size, and carousel for taller chips', () => {
    expect(CUSTOMISE_STAGE_MIN_HEIGHT).toBe(200);
    expect(CUSTOMISE_STAGE_HEIGHT).toBe(220);
    expect(CUSTOMISE_STATS_PANEL_HEIGHT).toBe(100);
    expect(CUSTOMISE_BOT_SIZE).toBe(240);
    expect(CUSTOMISE_CAROUSEL.tileHeight).toBe(174);
    expect(CUSTOMISE_CAROUSEL.gap).toBe(8);
    expect(CUSTOMISE_CAROUSEL.viewportClip).toBe(331);
    expect(CUSTOMISE_CAROUSEL.snapInterval).toBe(113);
  });

  it('shows every weapon modifier (max 4) with no +n more', () => {
    const axeRanked = rankStatDeltas(equipmentSecProfile('weapon-axe'), SEC_ORDER);
    expect(axeRanked.length).toBeGreaterThanOrEqual(4);

    const cards = buildWeaponPickerCards('sword');
    const axe = cards.find((c) => c.id === 'weapon-axe');
    expect(axe).toBeTruthy();
    expect(axe!.statChips?.length).toBe(Math.min(4, axeRanked.length));
    expect(axe).not.toHaveProperty('statChipsMore');

    const strip = readSource('src/garage-tag/PartPickerStrip.tsx');
    expect(strip).not.toContain('statChipsMore');
    expect(strip).not.toContain('slice(0, 3)');
    expect(strip).not.toMatch(/\+\{[^}]*\} more/);
    expect(strip).toContain('card.statChips.map');
  });

  it('keeps Customise hero top ≥ 0 and uses labelInk on picker hint', () => {
    const screen = readSource('src/garage/screens/CustomiseScreen.tsx');
    expect(screen).toMatch(/top:\s*0/);
    expect(screen).not.toMatch(/top:\s*-8/);
    expect(screen).toContain('garageTag.labelInk');
    expect(screen).toContain('garageTag.type.section');
    expect(screen).toContain('garageTag.type.hint');
    expect(screen).not.toContain('maxHeight: CUSTOMISE_STAGE_HEIGHT');
    // B1: signed-off gap 8; single 12 pt chrome footer pad (no footerCol marginTop).
    expect(screen).toMatch(/gap:\s*8/);
    expect(screen).not.toMatch(/footerCol:[\s\S]*marginTop:\s*12/);

    const tabBar = readSource('src/garage-tag/TabBar.tsx');
    expect(tabBar).toContain('garageTag.touchFloor');
    expect(tabBar).toContain('garageTag.type.tab');
    expect(tabBar).toContain('maxFontSizeMultiplier={1.2}');
    expect(tabBar).not.toContain('allowFontScaling={false}');

    const chip = readSource('src/attributes/StatChip.tsx');
    expect(chip).toContain('height: 20');
    expect(chip).toContain('garageTag.type.chip');
    expect(chip).toContain('maxFontSizeMultiplier={1.2}');
    expect(chip).not.toContain('minimumFontScale');
    expect(chip).not.toContain('allowFontScaling={false}');
    // Longest chip (▼ −7 REFLEX) needs tight horizontal pad, never <13 pt.
    expect(chip).toMatch(/paddingHorizontal:\s*1/);
    expect(chip).toContain('fontSize: garageTag.type.chip');

    const strip = readSource('src/garage-tag/PartPickerStrip.tsx');
    expect(strip).toMatch(/paddingHorizontal:\s*1/);

    const stats = readSource('src/attributes/CustomiseStatsPanel.tsx');
    expect(stats).toContain('maxFontSizeMultiplier={FONT_CAP}');
    expect(stats).toContain('lineHeight: 16');
    expect(stats).toContain('lineHeight: 22');
  });
});
