/**
 * CONFIRM PURCHASE pattern — props only, no network call inside.
 */
import React from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import type { SecondaryAttributes } from '@botore/domain';
import { SecondaryBeforeAfter } from '../attributes/CustomiseStatsPanel';
import { NoStatChangeLabel, StatChip } from '../attributes/StatChip';
import { GaragePanel } from '../garage-tag/GaragePanel';
import { PrimaryButton } from '../garage-tag/PrimaryButton';
import { SecondaryButton } from '../garage-tag/SecondaryButton';
import { garageTag } from '../garage-tag/tokens';
import { CoinBalance } from './CoinBalance';
import { CoinPrice } from './CoinPrice';
import { coinCopy } from './coinCopy';

export type ConfirmPurchaseModalProps = {
  visible: boolean;
  price: number;
  balance: number;
  itemName: string;
  category: string;
  onConfirm: () => void;
  onCancel: () => void;
  testID?: string;
  /** UX-2: full-name chips for the part (up to 4). */
  readonly statChips?: readonly { id: string; delta: number }[];
  /** Paint / cosmetic: no attribute delta (D3). */
  readonly noStatChange?: boolean;
  /** UX-2: six secondaries before → after. */
  readonly secondaryBefore?: SecondaryAttributes;
  readonly secondaryAfter?: SecondaryAttributes;
};

export function ConfirmPurchaseModal({
  visible,
  price,
  balance,
  itemName,
  category,
  onConfirm,
  onCancel,
  testID = 'confirm-purchase',
  statChips,
  noStatChange = false,
  secondaryBefore,
  secondaryAfter,
}: ConfirmPurchaseModalProps): React.ReactElement | null {
  if (!visible) return null;

  const unaffordable = balance < price;
  const after = Math.max(0, balance - price);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.dim} testID={`${testID}-dim`}>
        <GaragePanel style={styles.panel} rivets testID={testID}>
          <Text
            style={styles.title}
            allowFontScaling={false}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
            testID={`${testID}-title`}
          >
            {coinCopy.confirmTitle}
          </Text>
          <View style={styles.header}>
            <CoinBalance balance={balance} testID={`${testID}-balance`} />
          </View>

          <Text style={styles.itemName} allowFontScaling testID={`${testID}-item`}>
            {itemName}
          </Text>
          <Text style={styles.subtitle} allowFontScaling testID={`${testID}-subtitle`}>
            {coinCopy.unlocksForPlayer(category)}
          </Text>

          <CoinPrice price={price} balance={balance} size="modal" testID={`${testID}-price`} />

          {noStatChange ? (
            <View style={styles.noStat} testID={`${testID}-no-stat`}>
              <NoStatChangeLabel style={styles.noStatLabel} testID={`${testID}-no-stat-label`} />
            </View>
          ) : null}

          {!noStatChange && statChips && statChips.length > 0 ? (
            <View style={styles.chips} testID={`${testID}-chips`}>
              {statChips.slice(0, 4).map((c) => (
                <StatChip key={c.id} id={c.id as never} delta={c.delta} variant="modal" />
              ))}
            </View>
          ) : null}

          {!noStatChange && secondaryBefore && secondaryAfter ? (
            <SecondaryBeforeAfter
              before={secondaryBefore}
              after={secondaryAfter}
              testID={`${testID}-secondaries`}
            />
          ) : null}

          <Text style={styles.after} allowFontScaling testID={`${testID}-after`}>
            {coinCopy.balanceAfter(after)}
          </Text>

          <View style={styles.actions}>
            <SecondaryButton
              label={coinCopy.cancel}
              onPress={onCancel}
              style={styles.btn}
              testID={`${testID}-cancel`}
            />
            <PrimaryButton
              label={coinCopy.buy}
              onPress={onConfirm}
              disabled={unaffordable}
              style={styles.btn}
              testID={`${testID}-buy`}
            />
          </View>
        </GaragePanel>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  dim: {
    flex: 1,
    backgroundColor: 'rgba(48, 45, 39, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  panel: {
    width: 310,
    minHeight: 360,
    borderRadius: 10,
    borderWidth: 3,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    marginBottom: 12,
  },
  title: {
    width: '100%',
    color: garageTag.graphite,
    fontWeight: '800',
    fontSize: 14,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    textAlign: 'center',
    marginBottom: 8,
  },
  noStat: {
    marginTop: 12,
    alignItems: 'center',
  },
  noStatLabel: {
    fontSize: 14,
    lineHeight: 18,
  },
  itemName: {
    color: garageTag.graphite,
    fontWeight: '800',
    fontSize: 22,
    marginBottom: 6,
  },
  subtitle: {
    color: garageTag.steel,
    fontSize: 14,
    marginBottom: 16,
  },
  after: {
    color: garageTag.graphite,
    fontSize: 14,
    marginTop: 14,
    marginBottom: 20,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 12,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 24,
  },
  btn: {
    flex: 1,
  },
});
