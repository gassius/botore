import React from 'react';
import {
  Image,
  type ImageSourcePropType,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { CoreKey, SecKey } from '@botore/domain';
import { NoStatChangeLabel, StatChip } from '../attributes/StatChip';
import { garageTag } from './tokens';
import { paintSwatchSource, weaponGlyphSource, type WeaponGlyphId } from './assets';
import { SelectionCheck } from './SelectionCheck';
import { SnapCarousel } from './snap/SnapCarousel';
import { CUSTOMISE_CAROUSEL } from './snap/snapMetrics';

export type PartPickerStatChip = {
  readonly id: CoreKey | SecKey;
  readonly delta: number;
};

export type PartPickerCard = {
  readonly id: string;
  readonly label: string;
  readonly selected: boolean;
  readonly locked?: boolean;
  readonly paintColor?: string;
  readonly weaponGlyph?: WeaponGlyphId;
  /** Show PATTERN tag on hazard/racing cards. */
  readonly patternTag?: boolean;
  /** Paint visual alias for A6 tile / swatch lookup (oxide, hazard, …). */
  readonly paintAlias?: string;
  /** A4 shape signature tile (head / chest / forearm / shin). */
  readonly shapeThumbnail?: ImageSourcePropType;
  /**
   * Buyable unowned tile: caller-supplied CoinPrice (top-left). Owned tiles
   * omit this and keep the selection check. Capture-only / future shop.
   */
  readonly priceNode?: React.ReactNode;
  /** UX-2: up to 3 ranked chips; remaining as +n more. */
  readonly statChips?: readonly PartPickerStatChip[];
  readonly statChipsMore?: number;
  readonly noStatChange?: boolean;
};

export type PartPickerStripProps = {
  readonly cards: readonly PartPickerCard[];
  readonly onSelect: (id: string) => void;
  readonly disabled?: boolean;
  readonly initialIndex?: number;
  readonly onSnapIndexChange?: ((index: number) => void) | undefined;
  readonly style?: StyleProp<ViewStyle>;
  readonly testID?: string | undefined;
};

const CARD_W = CUSTOMISE_CAROUSEL.tileWidth;
const CARD_H = CUSTOMISE_CAROUSEL.tileHeight;

/**
 * D7 horizontal part/weapon snap strip (E6 shared carousel).
 * At rest: exactly whole tiles — never a cut option (first / middle / last).
 */
export function PartPickerStrip({
  cards,
  onSelect,
  disabled = false,
  initialIndex = 0,
  onSnapIndexChange,
  style,
  testID,
}: PartPickerStripProps): React.ReactElement {
  return (
    <SnapCarousel
      data={cards}
      itemSize={CARD_W}
      gap={CUSTOMISE_CAROUSEL.gap}
      clipWidth={CUSTOMISE_CAROUSEL.viewportClip}
      sidePadding={0}
      designVisibleCount={CUSTOMISE_CAROUSEL.visibleCount}
      initialIndex={initialIndex}
      onSnapIndexChange={onSnapIndexChange}
      keyExtractor={(card) => card.id}
      style={[styles.strip, style]}
      contentContainerStyle={styles.stripContent}
      testID={testID}
      renderItem={({ item: card }) => {
        const locked = card.locked === true;
        const priced = !locked && card.priceNode != null;
        const selected = card.selected && !locked && !priced;
        const paintAlias = card.paintAlias;
        const paintTile = paintAlias && !card.weaponGlyph ? paintSwatchSource(paintAlias) : null;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected, disabled: locked || disabled }}
            accessibilityLabel={[
              card.label,
              selected ? 'selected' : null,
              locked ? 'coming soon' : null,
              priced ? 'priced' : null,
              card.patternTag ? 'pattern' : null,
            ]
              .filter(Boolean)
              .join(', ')}
            disabled={locked || disabled}
            onPress={() => {
              if (!locked && !disabled) onSelect(card.id);
            }}
            style={[
              styles.card,
              selected ? styles.cardSelected : null,
              locked ? styles.cardLocked : null,
            ]}
            testID={testID ? `${testID}-card-${card.id}` : `part-card-${card.id}`}
          >
            {locked ? (
              <View style={styles.soonBadge} testID={`part-card-soon-${card.id}`}>
                <Text style={styles.soonText} allowFontScaling>
                  Coming soon
                </Text>
              </View>
            ) : null}
            {priced ? (
              <View style={styles.priceTag} testID={`part-card-price-${card.id}`}>
                {card.priceNode}
              </View>
            ) : null}
            {card.patternTag && !locked ? (
              <View style={styles.patternBadge} testID={`part-card-pattern-${card.id}`}>
                <Text style={styles.patternText} allowFontScaling>
                  Pattern
                </Text>
              </View>
            ) : null}
            <View style={styles.art}>
              {locked ? (
                <View style={styles.ghost}>
                  <Text style={styles.ghostMark} allowFontScaling>
                    ?
                  </Text>
                </View>
              ) : card.shapeThumbnail ? (
                <Image
                  source={card.shapeThumbnail}
                  style={styles.shapeImage}
                  resizeMode="contain"
                  accessibilityIgnoresInvertColors
                  testID={`part-card-shape-${card.id}`}
                />
              ) : card.weaponGlyph ? (
                <Image
                  source={weaponGlyphSource(card.weaponGlyph)}
                  style={styles.glyph}
                  resizeMode="contain"
                  accessibilityIgnoresInvertColors
                />
              ) : paintTile ? (
                <Image
                  source={paintTile}
                  style={styles.swatchImage}
                  resizeMode="contain"
                  accessibilityIgnoresInvertColors
                />
              ) : (
                <View
                  style={[
                    styles.paintChip,
                    { backgroundColor: card.paintColor ?? garageTag.steel },
                  ]}
                />
              )}
            </View>
            {/* D1: name + chips reserved below art so nothing clips at 390×844. */}
            <View style={styles.meta}>
              <Text
                style={[styles.name, locked ? styles.nameLocked : null]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                allowFontScaling={false}
              >
                {card.label}
              </Text>
              {card.noStatChange ? (
                <NoStatChangeLabel testID={`part-card-no-stat-${card.id}`} />
              ) : card.statChips && card.statChips.length > 0 ? (
                <View style={styles.chipStack} testID={`part-card-chips-${card.id}`}>
                  {card.statChips.slice(0, 3).map((chip) => (
                    <StatChip
                      key={chip.id}
                      id={chip.id}
                      delta={chip.delta}
                      variant="card"
                      testID={`part-card-chip-${card.id}-${chip.id}`}
                    />
                  ))}
                  {typeof card.statChipsMore === 'number' && card.statChipsMore > 0 ? (
                    <Text style={styles.moreChips} allowFontScaling={false}>
                      +{card.statChipsMore} more
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </View>
            {/* Owned tiles keep the check and drop the price (spec). */}
            {!priced ? <SelectionCheck selected={selected} style={styles.check} /> : null}
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  strip: {
    flexGrow: 0,
    flexShrink: 0,
    height: CARD_H + 12,
  },
  stripContent: {
    paddingVertical: 6,
  },
  card: {
    width: CARD_W,
    height: CARD_H,
    borderWidth: garageTag.outline,
    borderColor: garageTag.graphite,
    borderRadius: 9,
    backgroundColor: garageTag.white,
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 6,
    paddingHorizontal: 5,
    overflow: 'hidden',
    shadowColor: garageTag.graphite,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 3,
  },
  meta: {
    width: '100%',
    flexGrow: 1,
    flexShrink: 0,
    justifyContent: 'flex-start',
    alignItems: 'stretch',
    gap: 2,
    paddingTop: 2,
  },
  chipStack: {
    width: '100%',
    gap: 1,
    alignItems: 'stretch',
  },
  moreChips: {
    fontWeight: '700',
    fontSize: 8,
    lineHeight: 10,
    color: garageTag.steel,
  },
  cardSelected: {
    backgroundColor: garageTag.mustard,
  },
  cardLocked: {
    borderStyle: 'dashed',
    borderColor: garageTag.steel,
    backgroundColor: 'transparent',
    shadowOpacity: 0,
    elevation: 0,
  },
  priceTag: {
    position: 'absolute',
    top: 8,
    left: 8,
    zIndex: 2,
  },
  art: {
    height: 68,
    width: '100%',
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  glyph: {
    width: 52,
    height: 52,
    transform: [{ rotate: '35deg' }],
  },
  swatchImage: {
    width: 52,
    height: 52,
  },
  shapeImage: {
    width: 58,
    height: 58,
  },
  paintChip: {
    width: 44,
    height: 44,
    borderRadius: 8,
    borderWidth: 2.5,
    borderColor: garageTag.graphite,
  },
  ghost: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2.5,
    borderStyle: 'dashed',
    borderColor: garageTag.steel,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostMark: {
    color: garageTag.steel,
    fontWeight: '900',
    fontSize: 22,
  },
  name: {
    width: '100%',
    fontSize: 11,
    lineHeight: 13,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    textAlign: 'center',
    color: garageTag.graphite,
  },
  nameLocked: {
    color: garageTag.steel,
  },
  check: {
    position: 'absolute',
    right: -9,
    top: -9,
  },
  soonBadge: {
    position: 'absolute',
    top: 8,
    zIndex: 1,
    backgroundColor: garageTag.steel,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 3,
  },
  soonText: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: garageTag.cream,
  },
  patternBadge: {
    position: 'absolute',
    top: 8,
    left: 6,
    zIndex: 1,
    backgroundColor: garageTag.graphite,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 3,
  },
  patternText: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: garageTag.cream,
  },
});
