/**
 * E6 shared snap metrics — A6 TILES-SPEC / D5 / D7 / D8.
 */
import { describe, expect, it } from 'vitest';
import {
  CUSTOMISE_CAROUSEL,
  LUDUS_BOT_CAROUSEL,
  OPPONENTS_LIST,
  customiseCarouselSnapInterval,
  ludusBotCarouselSnapInterval,
  maxSnapIndex,
  offsetForSnapIndex,
  opponentsListSnapInterval,
  snapContentLength,
  snapInterval,
  viewportFitsWholeItems,
  visibleWholeCount,
} from '../src/garage-tag/snap/snapMetrics';

describe('E6 snap metrics (A6 TILES-SPEC / D5 / D7 / D8)', () => {
  it('documents Customise 110×174 tiles, snap 118, clip 346 (1amjtrf0x3f)', () => {
    expect(CUSTOMISE_CAROUSEL.tileWidth).toBe(110);
    expect(CUSTOMISE_CAROUSEL.tileHeight).toBe(174);
    expect(CUSTOMISE_CAROUSEL.gap).toBe(8);
    expect(customiseCarouselSnapInterval()).toBe(118);
    expect(CUSTOMISE_CAROUSEL.viewportClip).toBe(346);
    expect(CUSTOMISE_CAROUSEL.visibleCount).toBe(3);

    expect(3 * 110 + 2 * 8).toBe(346);
    expect(
      viewportFitsWholeItems(
        CUSTOMISE_CAROUSEL.viewportClip,
        CUSTOMISE_CAROUSEL.tileWidth,
        CUSTOMISE_CAROUSEL.gap,
        0,
        CUSTOMISE_CAROUSEL.visibleCount,
      ),
    ).toBe(true);
    expect(
      visibleWholeCount(
        CUSTOMISE_CAROUSEL.viewportClip,
        CUSTOMISE_CAROUSEL.tileWidth,
        CUSTOMISE_CAROUSEL.gap,
        0,
      ),
    ).toBe(3);
  });

  it('paint/weapon last-stop math matches 1amjtrf0x3f carousel', () => {
    const paintContent = 10 * 110 + 9 * 8;
    expect(paintContent).toBe(1172);
    expect(paintContent - 346).toBe(826);
    expect(826 / 118).toBe(7);

    const weaponContent = 7 * 110 + 6 * 8;
    expect(weaponContent).toBe(818);
    expect(weaponContent - 346).toBe(472);
    expect(472 / 118).toBe(4);
  });

  it('documents Ludus one-card carousel interval', () => {
    expect(LUDUS_BOT_CAROUSEL.cardWidth).toBe(358);
    expect(LUDUS_BOT_CAROUSEL.cardHeight).toBe(400);
    expect(ludusBotCarouselSnapInterval()).toBe(358);
    expect(LUDUS_BOT_CAROUSEL.visibleCount).toBe(1);
  });

  it('documents Opponents 175pt cards + 185pt snap (3 cards)', () => {
    expect(OPPONENTS_LIST.cardHeight).toBe(175);
    expect(OPPONENTS_LIST.gap).toBe(10);
    expect(opponentsListSnapInterval()).toBe(185);
    expect(OPPONENTS_LIST.visibleCount).toBe(3);
    expect(OPPONENTS_LIST.robotBodyHeight).toBe(150);
    expect(3 * 175 + 2 * 10).toBe(OPPONENTS_LIST.trackHeight);
  });

  it('clamps first / middle / last snap offsets to whole-item stops', () => {
    const itemCount = 10;
    const visible = 3;
    const itemSize = 110;
    const gap = 8;

    expect(offsetForSnapIndex(0, itemCount, itemSize, gap, visible)).toBe(0);
    expect(offsetForSnapIndex(4, itemCount, itemSize, gap, visible)).toBe(4 * 118);
    expect(maxSnapIndex(itemCount, visible)).toBe(7);
    expect(offsetForSnapIndex(99, itemCount, itemSize, gap, visible)).toBe(7 * 118);

    const content = snapContentLength(itemCount, itemSize, gap, 0);
    expect(7 * 118 + 346).toBe(content);
  });

  it('rejects non-positive item sizes', () => {
    expect(() => snapInterval(0, 0)).toThrow(/itemSize/);
    expect(() => snapInterval(10, -1)).toThrow(/gap/);
  });
});
