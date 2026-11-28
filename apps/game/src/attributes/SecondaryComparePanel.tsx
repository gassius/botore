/**
 * UX-1 Confirm Fight secondaries (6 compact rows) + highlight rules.
 * Tightened for 390×844: six rows + CORE + fights + START with no scroll.
 */
import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import type { SecondaryAttributes, SecKey } from '@botore/domain';
import { garageTag } from '../garage-tag/tokens';
import { attrIconSource, ATTR_ICON_SIZE_PT } from './attrIcons';
import { ATTR_FACEOFF, ATTR_FULL, SEC_ORDER } from './statLabels';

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
      <Text
        style={[styles.value, styles.valueYou, youLead ? styles.valueLead : null]}
        allowFontScaling={false}
      >
        {you}
      </Text>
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
      <Image source={attrIconSource(id)} style={styles.icon} accessibilityIgnoresInvertColors />
      <Text style={styles.label} allowFontScaling={false} numberOfLines={1}>
        {ATTR_FACEOFF[id]}
      </Text>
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
      <Text
        style={[styles.value, styles.valueThem, themLead ? styles.valueLead : null]}
        allowFontScaling={false}
      >
        {them}
      </Text>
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
    height: 22,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 0,
  },
  value: {
    width: 26,
    fontWeight: '700',
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    color: garageTag.graphite,
  },
  valueYou: {
    textAlign: 'right',
    marginRight: 3,
  },
  valueThem: {
    textAlign: 'left',
    marginLeft: 3,
  },
  valueLead: {
    color: garageTag.mustard,
  },
  track: {
    width: 88,
    height: 7,
    borderRadius: 2,
    backgroundColor: garageTag.paper,
    overflow: 'hidden',
  },
  trackYou: {
    marginRight: 4,
  },
  trackThem: {
    marginLeft: 4,
  },
  fill: {
    height: 7,
    borderRadius: 2,
  },
  fillYou: {
    alignSelf: 'flex-end',
  },
  fillThem: {
    alignSelf: 'flex-start',
  },
  icon: {
    width: ATTR_ICON_SIZE_PT,
    height: ATTR_ICON_SIZE_PT,
    marginHorizontal: 3,
  },
  label: {
    width: 50,
    textAlign: 'center',
    fontWeight: '700',
    fontSize: 10,
    letterSpacing: 0.3,
    color: garageTag.graphite,
  },
});
