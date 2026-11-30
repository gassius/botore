/**
 * UX-2 / 1amjtrf0x3f StatChip — signed delta pill (card / modal sizes).
 * Card: 20 pt pill, 13 pt type; gains/losses always carry arrow + sign.
 */
import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import type { CoreKey, SecKey } from '@botore/domain';
import { garageTag } from '../garage-tag/tokens';
import { formatStatDelta } from './formatStatDelta';

export type StatChipProps = {
  readonly id: CoreKey | SecKey;
  readonly delta: number;
  readonly variant?: 'card' | 'modal';
  readonly style?: StyleProp<ViewStyle>;
  readonly testID?: string;
};

export function StatChip({
  id,
  delta,
  variant = 'card',
  style,
  testID,
}: StatChipProps): React.ReactElement | null {
  if (delta === 0) return null;
  const formatted = formatStatDelta({ id, delta, variant });
  const positive = formatted.positive;
  const card = variant === 'card';

  return (
    <View
      style={[
        styles.chip,
        card ? styles.chipCard : styles.chipModal,
        {
          backgroundColor: positive ? garageTag.gainBg : garageTag.lossBg,
          borderColor: positive ? garageTag.gain : garageTag.loss,
        },
        style,
      ]}
      accessibilityLabel={formatted.accessibilityLabel}
      testID={testID ?? `stat-chip-${id}`}
    >
      <Text
        style={[
          styles.text,
          card ? styles.textCard : styles.textModal,
          { color: positive ? garageTag.gain : garageTag.loss },
        ]}
        allowFontScaling={false}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.72}
      >
        {formatted.text}
      </Text>
    </View>
  );
}

export function NoStatChangeLabel({
  testID,
  style,
}: {
  readonly testID?: string;
  readonly style?: StyleProp<TextStyle>;
}): React.ReactElement {
  return (
    <Text
      style={[styles.noChange, style]}
      allowFontScaling
      maxFontSizeMultiplier={1.2}
      numberOfLines={2}
      testID={testID}
    >
      No stat change
    </Text>
  );
}

const styles = StyleSheet.create({
  chip: {
    borderWidth: 1,
    justifyContent: 'center',
  },
  chipCard: {
    // Stretch to card width so ▼ −7 REFLEX is not clipped (B2).
    alignSelf: 'stretch',
    width: '100%',
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 3,
  },
  chipModal: {
    alignSelf: 'flex-start',
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 8,
  },
  text: {
    fontWeight: '700',
    letterSpacing: 0,
    textAlign: 'center',
  },
  textCard: {
    fontSize: garageTag.type.chip,
  },
  textModal: {
    fontSize: garageTag.type.chip,
  },
  noChange: {
    fontWeight: '700',
    fontSize: garageTag.type.label,
    color: garageTag.labelInk,
    lineHeight: 16,
  },
});
