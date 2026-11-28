/**
 * CoinBalance pill — 28 pt cut-corner, 20 pt icon, 15 pt bold tabular number.
 * Not a button. Insufficient funds never restyles this pill.
 *
 * Balance-change flash uses a plain opacity state (no Animated) so behavioural
 * vitest mocks of react-native stay sufficient.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { garageTag } from '../garage-tag/tokens';
import { coinIconSource } from './coinArt';
import { coinCopy } from './coinCopy';
import { coinCutCornerStyle } from './cutCorner';
import { formatCoins } from './formatCoins';
import { useCoinBalance } from './useCoinBalance';

export type CoinBalanceProps = {
  /** Override balance (e.g. modal preview). Defaults to context. */
  balance?: number;
  /** Override loading opacity from context. */
  loading?: boolean;
  /** Skip the brief opacity pulse on balance change. */
  reducedMotion?: boolean;
  testID?: string;
};

export function CoinBalance({
  balance: balanceProp,
  loading: loadingProp,
  reducedMotion = false,
  testID = 'coin-balance',
}: CoinBalanceProps): React.ReactElement {
  const ctx = useCoinBalance();
  const balance = typeof balanceProp === 'number' ? balanceProp : ctx.balance;
  const loading = typeof loadingProp === 'boolean' ? loadingProp : ctx.status === 'loading';
  const [display, setDisplay] = useState(balance);
  const [chip, setChip] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);
  const prevRef = useRef(balance);

  useEffect(() => {
    const prev = prevRef.current;
    if (prev === balance) {
      setDisplay(balance);
      return;
    }
    const delta = balance - prev;
    prevRef.current = balance;
    setDisplay(balance);

    if (delta === 0) return;

    setChip(delta > 0 ? coinCopy.chipGain(delta) : coinCopy.chipSpend(Math.abs(delta)));
    const chipTimer = setTimeout(() => setChip(null), 800);

    if (!reducedMotion) {
      setFlash(true);
      const flashTimer = setTimeout(() => setFlash(false), 400);
      return () => {
        clearTimeout(chipTimer);
        clearTimeout(flashTimer);
      };
    }

    return () => clearTimeout(chipTimer);
  }, [balance, reducedMotion]);

  return (
    <View style={styles.wrap} testID={testID}>
      <View
        style={[
          styles.pill,
          loading ? styles.loading : null,
          flash && !loading ? styles.flash : null,
        ]}
        accessibilityRole="text"
        accessibilityLabel={coinCopy.a11yBalance(display)}
        testID={`${testID}-pill`}
      >
        <View style={styles.highlight} accessibilityElementsHidden />
        <Image source={coinIconSource(20)} style={styles.icon} accessibilityIgnoresInvertColors />
        <Text style={styles.number} allowFontScaling testID={`${testID}-value`}>
          {formatCoins(display)}
        </Text>
      </View>
      {chip ? (
        <Text
          style={[styles.chip, chip.startsWith('+') ? styles.chipGain : styles.chipSpend]}
          testID={`${testID}-chip`}
          allowFontScaling
        >
          {chip}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  pill: {
    height: 28,
    minWidth: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: garageTag.white,
    borderColor: garageTag.graphite,
    borderWidth: 2,
    overflow: 'hidden',
    ...coinCutCornerStyle(),
  },
  loading: {
    opacity: 0.5,
  },
  flash: {
    opacity: 0.55,
  },
  highlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: garageTag.cream,
  },
  icon: {
    width: 20,
    height: 20,
  },
  number: {
    color: garageTag.graphite,
    fontWeight: '700',
    fontSize: 15,
    fontVariant: ['tabular-nums'],
    letterSpacing: 0,
  },
  chip: {
    fontWeight: '700',
    fontSize: 12,
  },
  chipGain: {
    color: garageTag.mustard,
  },
  chipSpend: {
    color: garageTag.error,
  },
});
