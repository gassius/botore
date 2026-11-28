/**
 * Price tag for buyable unowned tiles / confirm modal.
 * Error colours when balance < price; pill itself is never restyled.
 */
import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { garageTag } from '../garage-tag/tokens';
import { coinIconSource, type CoinIconSize } from './coinArt';
import { coinCutCornerStyle } from './cutCorner';
import { formatCoins } from './formatCoins';

export type CoinPriceProps = {
  price: number;
  balance: number;
  /** Default 16/13; modal uses 24/18. */
  size?: 'tile' | 'modal';
  testID?: string;
};

export function CoinPrice({
  price,
  balance,
  size = 'tile',
  testID = 'coin-price',
}: CoinPriceProps): React.ReactElement {
  const unaffordable = balance < price;
  const iconSize: CoinIconSize = size === 'modal' ? 24 : 16;
  const numberSize = size === 'modal' ? 18 : 13;

  return (
    <View
      style={[
        styles.base,
        size === 'modal' ? styles.modal : styles.tile,
        unaffordable ? styles.error : styles.ok,
      ]}
      testID={testID}
      accessibilityLabel={`${formatCoins(price)} coins`}
    >
      <Image
        source={coinIconSource(iconSize)}
        style={{ width: iconSize, height: iconSize }}
        accessibilityIgnoresInvertColors
      />
      <Text
        style={[
          styles.number,
          { fontSize: numberSize },
          unaffordable ? styles.numberError : styles.numberOk,
        ]}
        allowFontScaling
        testID={`${testID}-value`}
      >
        {formatCoins(price)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 2,
    borderColor: garageTag.graphite,
    paddingHorizontal: 6,
    overflow: 'hidden',
    ...coinCutCornerStyle(),
  },
  tile: {
    height: 20,
  },
  modal: {
    height: 32,
    paddingHorizontal: 10,
  },
  ok: {
    backgroundColor: garageTag.white,
  },
  error: {
    backgroundColor: '#F8E4D8',
  },
  number: {
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  numberOk: {
    color: garageTag.graphite,
  },
  numberError: {
    color: garageTag.error,
  },
});
