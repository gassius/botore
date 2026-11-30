/**
 * Confirm Fight face-off — layout contract (1amjtrf0x3g sign-off).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolvePaintVisual } from '../src/assembler/paints';
import { paintDisplayLabel, PROOF_PAINTS } from '../src/garage/loadout/proofCatalogue';
import {
  CONFIRM_FACE_OFF,
  confirmFaceOffKitTop,
  confirmFaceOffScale,
  confirmFaceOffVisibleBodyHeight,
  faceOffBandHeight,
  faceOffGroundY,
  faceOffLayout,
  faceOffVsCenterY,
  FACE_OFF_REF_WIDTH,
} from '../src/fight/confirmFaceOff';

function readSource(relative: string): string {
  return readFileSync(join(process.cwd(), relative), 'utf8');
}

describe('Confirm Fight face-off layout (sign-off)', () => {
  it('band, kit, VS gutter, and body floors match the sign-off', () => {
    expect(CONFIRM_FACE_OFF.bandHeight).toBe(247);
    expect(CONFIRM_FACE_OFF.bandHeightMin).toBe(220);
    expect(CONFIRM_FACE_OFF.vsGutter).toBe(76);
    expect(CONFIRM_FACE_OFF.vsFontSize).toBe(30);
    expect(CONFIRM_FACE_OFF.vsCenterY).toBe(120);
    expect(CONFIRM_FACE_OFF.kitSize).toBe(212);
    expect(CONFIRM_FACE_OFF.bodySize).toBe(212);
    expect(CONFIRM_FACE_OFF.groundY).toBe(229);
    expect(CONFIRM_FACE_OFF.startFightHeight).toBe(56);
    expect(CONFIRM_FACE_OFF.startFightFontSize).toBe(18);
    expect(CONFIRM_FACE_OFF.coreHeight).toBe(48);
    expect(CONFIRM_FACE_OFF.fightsHeight).toBe(60);
    expect(CONFIRM_FACE_OFF.cardPaddingV).toBe(8);
    expect(CONFIRM_FACE_OFF.cardDivider).toBe(9);
    expect(CONFIRM_FACE_OFF.footerInsetGap).toBe(12);
    expect(CONFIRM_FACE_OFF.maxFontSizeMultiplier).toBe(1.2);
    expect(CONFIRM_FACE_OFF.plateWidth).toBe(175);
    expect(confirmFaceOffVisibleBodyHeight()).toBeGreaterThanOrEqual(
      CONFIRM_FACE_OFF.bodyHeightMin,
    );
  });

  it('shrinks the band to 220 when mid banners are present and scales ground/VS', () => {
    expect(faceOffBandHeight(false)).toBe(247);
    expect(faceOffBandHeight(true)).toBe(220);
    expect(faceOffGroundY(247)).toBeCloseTo(229, 5);
    expect(faceOffGroundY(220)).toBeCloseTo(229 * (220 / 247), 5);
    expect(faceOffVsCenterY(247)).toBeCloseTo(120, 5);
    const kitTop = confirmFaceOffKitTop(220);
    const soleY = kitTop + CONFIRM_FACE_OFF.kitGroundY * confirmFaceOffScale();
    expect(soleY).toBeCloseTo(faceOffGroundY(220), 5);
    expect(soleY).toBeLessThanOrEqual(220);
  });

  it('mirrors kit canvases about W/2 with a 76 pt VS gutter (390 and 411)', () => {
    for (const w of [FACE_OFF_REF_WIDTH, 411]) {
      const layout = faceOffLayout(w);
      expect(layout.gutterRight - layout.gutterLeft).toBe(76);
      expect(layout.leftCanvasX + layout.kitSize).toBeCloseTo(layout.gutterLeft, 5);
      expect(layout.rightCanvasX).toBeCloseTo(layout.gutterRight, 5);
      // A2: left canvas x == W - (right canvas x + K) within 1 pt
      expect(layout.leftCanvasX).toBeCloseTo(w - (layout.rightCanvasX + layout.kitSize), 0);
      const vsCenter = w / 2;
      const leftClear = vsCenter - CONFIRM_FACE_OFF.vsGlyphBoxMax / 2 - layout.gutterLeft;
      expect(CONFIRM_FACE_OFF.vsGutter - CONFIRM_FACE_OFF.vsGlyphBoxMax).toBeGreaterThanOrEqual(32);
      expect(leftClear).toBeGreaterThanOrEqual(0);
    }
  });

  it('plants kit ground_y on the shared ground line', () => {
    const scale = confirmFaceOffScale();
    const kitTop = confirmFaceOffKitTop();
    const soleY = kitTop + CONFIRM_FACE_OFF.kitGroundY * scale;
    expect(soleY).toBeCloseTo(CONFIRM_FACE_OFF.groundY, 5);
    const src = readSource('src/fight/screens/ConfirmFightScreen.tsx');
    expect(src).toContain('confirmFaceOffKitTop');
    expect(src).toContain('faceOffLayout');
    expect(src).toContain('faceOffBandHeight');
    expect(src).toContain('kitGroundY');
  });

  it('pins footer: midColumn flexes and scrolls; no allowFontScaling={false}', () => {
    const src = readSource('src/fight/screens/ConfirmFightScreen.tsx');
    expect(src).toMatch(/midColumn:\s*\{[\s\S]*?flex:\s*1[\s\S]*?minHeight:\s*0/);
    expect(src).toContain('midScroll');
    expect(src).toContain('footerInsetGap');
    expect(src).toContain('density="faceOff"');
    expect(src).toContain('startFightFontSize');
    expect(src).toContain('maxFontSizeMultiplier');
    expect(src).not.toMatch(/allowFontScaling=\{false\}/);
    expect(src).not.toMatch(/title=["']Tale of the Tape["']/);
    expect(src).not.toMatch(/>\s*Tale of the Tape\s*</);
    expect(src).not.toMatch(/TALE OF THE TAPE/);
    expect(src).not.toMatch(/tapeHeadYou|tapeHeadThem/);
    expect(src).toContain('confirm-back-fab');
    expect(src).toContain('confirm-nameplate-you');
    expect(src).toContain('oxideRim');
    expect(src).toContain('faceOff.kitSize');
    expect(src).toContain('confirm-mid-scroll');
    expect(src).toContain('ScrollView');
    expect(src).toContain('confirm-no-allowance');
    expect(src).toContain('statsCard');
    expect(src).toContain('cardDivider');
    expect(src).toContain('startFight');
  });

  it('SecondaryComparePanel centres the lane via flex tracks; 30/17/13 + mustard pills', () => {
    const src = readSource('src/attributes/SecondaryComparePanel.tsx');
    expect(src).toMatch(/height:\s*30/);
    expect(src).toMatch(/fontSize:\s*17/);
    expect(src).toMatch(/fontSize:\s*13/);
    expect(src).toContain('valuePillLead');
    expect(src).toContain('#5E574C');
    expect(src).toMatch(/track:\s*\{[\s\S]*?flex:\s*1/);
    expect(src).toContain('maxFontSizeMultiplier');
    expect(src).not.toMatch(/allowFontScaling=\{false\}/);
    expect(src).not.toMatch(/color:\s*garageTag\.mustard/);
  });

  it('seed does not mask migration 0042 with trailing paint display_name updates', () => {
    const seed = readFileSync(join(process.cwd(), '../../supabase/seed.sql'), 'utf8');
    expect(seed).toContain("'paint-navy', 'paint', 'Cobalt'");
    expect(seed).not.toMatch(
      /update public\.parts_catalogue set display_name = 'Cobalt' where part_id = 'paint-navy'/i,
    );
    expect(seed).not.toMatch(
      /update public\.parts_catalogue set display_name = 'Petrol' where part_id = 'paint-cobalt'/i,
    );
    expect(seed).not.toMatch(
      /update public\.parts_catalogue set display_name = 'Oxide' where part_id = 'paint-crimson'/i,
    );
  });

  it('paint-navy displays Cobalt; no Navy / Crimson / Cobalt-for-Petrol labels', () => {
    expect(resolvePaintVisual('paint-navy').label).toBe('Cobalt');
    expect(resolvePaintVisual('paint-cobalt').label).toBe('Petrol');
    expect(resolvePaintVisual('paint-crimson').label).toBe('Oxide');
    expect(paintDisplayLabel('paint-navy')).toBe('Cobalt');
    expect(paintDisplayLabel('paint-cobalt')).toBe('Petrol');
    expect(paintDisplayLabel('paint-crimson')).toBe('Oxide');
    const labels = PROOF_PAINTS.map((p) => p.label);
    expect(labels).toContain('Cobalt');
    expect(labels).toContain('Petrol');
    expect(labels).toContain('Oxide');
    expect(labels).not.toContain('Navy');
    expect(labels).not.toContain('Crimson');
    const petrol = PROOF_PAINTS.find((p) => p.partId === 'paint-cobalt');
    expect(petrol?.label).toBe('Petrol');
    const cobalt = PROOF_PAINTS.find((p) => p.partId === 'paint-navy');
    expect(cobalt?.label).toBe('Cobalt');
  });
});
