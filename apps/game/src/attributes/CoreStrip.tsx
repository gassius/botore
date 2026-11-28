/**
 * UX-1 CORE strip (collapsed chips) + overlay (STR/SPD/AGI/STA/HP/ENERGY).
 */
import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { CoreAttributes } from '@botore/domain';
import { garageTag } from '../garage-tag/tokens';
import { ATTR_FACEOFF, ATTR_FULL, CORE_ORDER } from './statLabels';

export type CoreStripProps = {
  readonly you: CoreAttributes;
  readonly them: CoreAttributes;
  readonly youHp: number;
  readonly themHp: number;
  readonly youEnergy: number;
  readonly themEnergy: number;
  /** Design-capture: start with the HP/Energy overlay open. */
  readonly initiallyOpen?: boolean;
  readonly style?: StyleProp<ViewStyle>;
  readonly testID?: string;
};

function lead(you: number, them: number): 'you' | 'them' | 'tie' {
  if (you > them) return 'you';
  if (them > you) return 'them';
  return 'tie';
}

function CoreChip({
  label,
  you,
  them,
}: {
  readonly label: string;
  readonly you: number;
  readonly them: number;
}): React.ReactElement {
  const winner = lead(you, them);
  return (
    <View style={styles.chip}>
      <Text style={styles.chipLabel} allowFontScaling={false}>
        {label}
      </Text>
      <Text style={styles.chipPair} allowFontScaling={false}>
        <Text style={winner === 'you' ? styles.numLead : styles.num}>{you}</Text>
        <Text style={styles.dot}> · </Text>
        <Text style={winner === 'them' ? styles.numLead : styles.num}>{them}</Text>
      </Text>
    </View>
  );
}

function OverlayRow({
  label,
  you,
  them,
  testID,
}: {
  readonly label: string;
  readonly you: number;
  readonly them: number;
  readonly testID?: string;
}): React.ReactElement {
  const winner = lead(you, them);
  return (
    <View style={styles.overlayRow} testID={testID}>
      <Text
        style={[styles.overlayYou, winner === 'you' ? styles.numLead : styles.num]}
        allowFontScaling={false}
      >
        {you}
      </Text>
      <Text style={styles.overlayLabel} allowFontScaling={false}>
        {label}
      </Text>
      <Text
        style={[styles.overlayThem, winner === 'them' ? styles.numLead : styles.num]}
        allowFontScaling={false}
      >
        {them}
      </Text>
    </View>
  );
}

export function CoreStrip({
  you,
  them,
  youHp,
  themHp,
  youEnergy,
  themEnergy,
  initiallyOpen = false,
  style,
  testID = 'confirm-core-strip',
}: CoreStripProps): React.ReactElement {
  const [open, setOpen] = useState(initiallyOpen);
  const collapsedA11y = `Core attributes. Strength ${you.str} versus ${them.str}, Speed ${you.spd} versus ${them.spd}, Agility ${you.agi} versus ${them.agi}, Stamina ${you.sta} versus ${them.sta}. Double tap to show HP and Energy.`;
  const expandedA11y = `${collapsedA11y} HP ${youHp} versus ${themHp}. Energy ${youEnergy} versus ${themEnergy}.`;

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={open ? expandedA11y : collapsedA11y}
        onPress={() => setOpen((v) => !v)}
        style={[styles.strip, style]}
        testID={testID}
      >
        <View style={styles.stripHead}>
          <Text style={styles.stripTitle} allowFontScaling={false}>
            CORE
          </Text>
          <Text style={styles.chevron} allowFontScaling={false}>
            {open ? '▾' : '▸'}
          </Text>
        </View>
        <View style={styles.chips}>
          {CORE_ORDER.map((k) => (
            <CoreChip key={k} label={ATTR_FACEOFF[k]} you={you[k]} them={them[k]} />
          ))}
        </View>
      </Pressable>

      <Modal visible={open} transparent animationType="none" onRequestClose={() => setOpen(false)}>
        <Pressable
          style={styles.dim}
          onPress={() => setOpen(false)}
          accessibilityLabel="Dismiss core overlay"
          testID={`${testID}-dim`}
        >
          <Pressable
            style={styles.overlay}
            onPress={(e) => e.stopPropagation()}
            testID={`${testID}-overlay`}
          >
            <View style={styles.overlayHead}>
              <Text style={styles.overlayTitle} allowFontScaling={false}>
                CORE
              </Text>
              <Pressable
                onPress={() => setOpen(false)}
                accessibilityLabel="Close"
                hitSlop={12}
                testID={`${testID}-close`}
              >
                <Text style={styles.closeX} allowFontScaling={false}>
                  X
                </Text>
              </Pressable>
            </View>
            {CORE_ORDER.map((k) => (
              <OverlayRow
                key={k}
                label={ATTR_FACEOFF[k]}
                you={you[k]}
                them={them[k]}
                testID={`${testID}-${k}`}
              />
            ))}
            <OverlayRow label={ATTR_FACEOFF.hp} you={youHp} them={themHp} testID={`${testID}-hp`} />
            <OverlayRow
              label={ATTR_FACEOFF.energy}
              you={youEnergy}
              them={themEnergy}
              testID={`${testID}-energy`}
            />
            <Text style={styles.hint} allowFontScaling>
              Tap again to close
            </Text>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

// Keep ATTR_FULL referenced for a11y completeness in future expansions.
void ATTR_FULL;

const styles = StyleSheet.create({
  strip: {
    width: '100%',
    minHeight: 36,
    borderWidth: 2,
    borderColor: garageTag.graphite,
    borderRadius: 6,
    backgroundColor: garageTag.white,
    paddingHorizontal: 6,
    paddingVertical: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  stripHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginRight: 2,
  },
  stripTitle: {
    fontWeight: '800',
    fontSize: 11,
    letterSpacing: 0.6,
    color: garageTag.graphite,
  },
  chevron: {
    fontWeight: '800',
    fontSize: 12,
    color: garageTag.steel,
  },
  chips: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 4,
  },
  chip: {
    flex: 1,
    minWidth: 0,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipLabel: {
    fontWeight: '700',
    fontSize: 8,
    letterSpacing: 0.3,
    color: garageTag.steel,
  },
  chipPair: {
    fontWeight: '700',
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  num: {
    color: garageTag.graphite,
    fontWeight: '700',
  },
  numLead: {
    color: garageTag.mustard,
    fontWeight: '700',
  },
  dot: {
    color: garageTag.steel,
  },
  dim: {
    flex: 1,
    backgroundColor: 'rgba(48,45,39,0.45)',
    justifyContent: 'flex-end',
    paddingHorizontal: 16,
    paddingBottom: 160,
  },
  overlay: {
    width: '100%',
    maxWidth: 358,
    alignSelf: 'center',
    borderWidth: 3,
    borderColor: garageTag.graphite,
    borderRadius: 10,
    backgroundColor: garageTag.white,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 14,
    gap: 4,
  },
  overlayHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  overlayTitle: {
    fontWeight: '800',
    fontSize: 16,
    letterSpacing: 1,
    color: garageTag.graphite,
  },
  closeX: {
    fontWeight: '800',
    fontSize: 16,
    color: garageTag.graphite,
    paddingHorizontal: 8,
  },
  overlayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 28,
  },
  overlayYou: {
    flex: 1,
    textAlign: 'left',
    fontSize: 16,
    fontVariant: ['tabular-nums'],
  },
  overlayThem: {
    flex: 1,
    textAlign: 'right',
    fontSize: 16,
    fontVariant: ['tabular-nums'],
  },
  overlayLabel: {
    width: 80,
    textAlign: 'center',
    fontWeight: '800',
    fontSize: 12,
    letterSpacing: 0.6,
    color: garageTag.steel,
  },
  hint: {
    marginTop: 8,
    textAlign: 'center',
    fontWeight: '600',
    fontSize: 11,
    color: garageTag.steel,
  },
});
