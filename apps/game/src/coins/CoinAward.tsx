/**
 * Fight Result coin award — `+{n} COINS`, 16 pt bold, 20 pt icon, static.
 */
import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { garageTag } from '../garage-tag/tokens';
import { coinIconSource } from './coinArt';
import { coinCopy } from './coinCopy';

export type CoinAwardProps = {
  amount: number;
  testID?: string;
};

export function CoinAward({ amount, testID = 'coin-award' }: CoinAwardProps): React.ReactElement {
  return (
    <View style={styles.row} testID={testID} accessibilityLabel={coinCopy.award(amount)}>
      <Image source={coinIconSource(20)} style={styles.icon} accessibilityIgnoresInvertColors />
      <Text style={styles.label} allowFontScaling testID={`${testID}-label`}>
        {coinCopy.award(amount)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  icon: {
    width: 20,
    height: 20,
  },
  label: {
    color: garageTag.graphite,
    fontWeight: '700',
    fontSize: 16,
    fontVariant: ['tabular-nums'],
  },
});
