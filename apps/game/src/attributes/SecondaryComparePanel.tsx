/**
 * Confirm Fight secondaries — UI/UX sign-off 30 Nov 2026.
 * Six 30 pt rows; 17 pt lead values on mustard pills; 13 pt labels.
 * Tracks flex equally so the label lane stays on W/2 at 390 and 411.
 */
import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import type { SecondaryAttributes, SecKey } from '@botore/domain';
import { garageTag } from '../garage-tag/tokens';
import { CONFIRM_FACE_OFF } from '../fight/confirmFaceOff';
import { attrIconSource } from './attrIcons';
import { ATTR_FACEOFF, ATTR_FULL, SEC_ORDER } from './statLabels';

/** Sign-off secondary ink (WCAG AA on white). */
export const FACE_OFF_SECONDARY_INK = '#5E574C';

export type SecondaryComparePanelProps = {
  readonly you: SecondaryAttributes;
  readonly them: SecondaryAttributes;
  readonly testID?: string;
};

function lead(you: number, them: number): 'you' | 'them' | 'tie' {
  if (you > them) return 'you';
  if (them > you) return 'them';
  return 'tie';
}

function ValueCell({
  value,
  isLead,
  align,
}: {
  readonly value: number;
  readonly isLead: boolean;
  readonly align: 'left' | 'right';
}): React.ReactElement {
  return (
    <View
      style={[styles.valueSlot, align === 'right' ? styles.valueSlotYou : styles.valueSlotThem]}
    >
      <View style={[styles.valuePill, isLead ? styles.valuePillLead : null]}>
        <Text
          style={[styles.value, isLead ? styles.valueLead : styles.valueIdle]}
          allowFontScaling
          maxFontSizeMultiplier={CONFIRM_FACE_OFF.maxFontSizeMultiplier}
        >
          {value}
        </Text>
      </View>
    </View>
  );
}

function SecondaryRow({
  id,
  you,
  them,
}: {
  readonly id: SecKey;
  readonly you: number;
  readonly them: number;
}): React.ReactElement {
  const winner = lead(you, them);
  const youLead = winner === 'you';
  const themLead = winner === 'them';
  const youPct = Math.max(0, Math.min(100, you));
  const themPct = Math.max(0, Math.min(100, them));
  const a11y = winner === 'you' ? 'you lead' : winner === 'them' ? 'they lead' : 'tied';

  return (
    <View
      style={styles.row}
      accessibilityLabel={`${ATTR_FULL[id]}, you ${you}, them ${them}, ${a11y}`}
      testID={`confirm-sec-${id}`}
    >
      <ValueCell value={you} isLead={youLead} align="right" />
      <View style={styles.gap6} />
      <View style={[styles.track, styles.trackYou]}>
        <View
          style={[
            styles.fill,
            styles.fillYou,
            {
              width: `${youPct}%`,
              backgroundColor: youLead ? garageTag.mustard : garageTag.steel,
            },
          ]}
        />
      </View>
      <View style={styles.gap4} />
      <View style={styles.lane}>
        <Image source={attrIconSource(id)} style={styles.icon} accessibilityIgnoresInvertColors />
        <Text
          style={styles.label}
          allowFontScaling
          maxFontSizeMultiplier={CONFIRM_FACE_OFF.maxFontSizeMultiplier}
          numberOfLines={1}
        >
          {ATTR_FACEOFF[id]}
        </Text>
      </View>
      <View style={styles.gap4} />
      <View style={[styles.track, styles.trackThem]}>
        <View
          style={[
            styles.fill,
            styles.fillThem,
            {
              width: `${themPct}%`,
              backgroundColor: themLead ? garageTag.mustard : garageTag.steel,
            },
          ]}
        />
      </View>
      <View style={styles.gap6} />
      <ValueCell value={them} isLead={themLead} align="left" />
    </View>
  );
}

export function SecondaryComparePanel({
  you,
  them,
  testID = 'confirm-secondaries',
}: SecondaryComparePanelProps): React.ReactElement {
  return (
    <View style={styles.panel} testID={testID}>
      {SEC_ORDER.map((id) => (
        <SecondaryRow key={id} id={id} you={you[id]} them={them[id]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    width: '100%',
    gap: 0,
  },
  row: {
    height: 30,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 0,
  },
  valueSlot: {
    width: 36,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  valueSlotYou: {
    alignItems: 'flex-end',
  },
  valueSlotThem: {
    alignItems: 'flex-start',
  },
  valuePill: {
    minWidth: 32,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  valuePillLead: {
    backgroundColor: garageTag.mustard,
  },
  value: {
    fontWeight: '800',
    fontSize: 17,
    fontVariant: ['tabular-nums'],
  },
  valueLead: {
    color: garageTag.graphite,
  },
  valueIdle: {
    color: FACE_OFF_SECONDARY_INK,
  },
  gap6: { width: 6, flexShrink: 0 },
  gap4: { width: 4, flexShrink: 0 },
  track: {
    flex: 1,
    minWidth: 0,
    height: 8,
    borderRadius: 2,
    backgroundColor: garageTag.paper,
    overflow: 'hidden',
  },
  trackYou: {},
  trackThem: {},
  fill: {
    height: 8,
    borderRadius: 2,
  },
  fillYou: {
    alignSelf: 'flex-end',
  },
  fillThem: {
    alignSelf: 'flex-start',
  },
  lane: {
    width: 96,
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  icon: {
    width: 20,
    height: 20,
  },
  label: {
    flexShrink: 1,
    textAlign: 'center',
    fontWeight: '800',
    fontSize: 13,
    letterSpacing: 0.3,
    color: FACE_OFF_SECONDARY_INK,
  },
});
