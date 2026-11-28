/**
 * UX-2 StatChip — short signed delta pill (card / modal sizes).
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

const GAIN_FG = '#1F6B3A';
const GAIN_BG = '#E8F0E6';
const LOSS_FG = garageTag.error;
const LOSS_BG = '#F8E4D8';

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
          backgroundColor: positive ? GAIN_BG : LOSS_BG,
          borderColor: positive ? GAIN_FG : LOSS_FG,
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
          { color: positive ? GAIN_FG : LOSS_FG },
        ]}
        allowFontScaling={false}
        numberOfLines={1}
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
    <Text style={[styles.noChange, style]} allowFontScaling numberOfLines={2} testID={testID}>
      No stat change
    </Text>
  );
}

const styles = StyleSheet.create({
  chip: {
    borderWidth: 0.8,
    alignSelf: 'flex-start',
    justifyContent: 'center',
  },
  chipCard: {
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
  },
  chipModal: {
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 8,
  },
  text: {
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  textCard: {
    fontSize: 8,
  },
  textModal: {
    fontSize: 12,
  },
  noChange: {
    fontWeight: '700',
    fontSize: 8,
    color: garageTag.steel,
    lineHeight: 10,
  },
});
