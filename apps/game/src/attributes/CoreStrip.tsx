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
  /**
   * Confirm Fight face-off density: 48 pt strip, ≥13 pt labels, lead values
   * graphite on mustard pills (sign-off A4–A8).
   */
  readonly density?: 'default' | 'faceOff';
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
  faceOff,
}: {
  readonly label: string;
  readonly you: number;
  readonly them: number;
  readonly faceOff: boolean;
}): React.ReactElement {
  const winner = lead(you, them);
  const youLead = winner === 'you';
  const themLead = winner === 'them';
  if (faceOff) {
    return (
      <View style={[styles.chip, styles.chipFaceOff]}>
        <Text style={styles.chipLabelFaceOff} allowFontScaling maxFontSizeMultiplier={1.2}>
          {label}
        </Text>
        <View style={styles.chipPairFaceOff}>
          <View style={[styles.chipPill, youLead ? styles.chipPillLead : null]}>
            <Text
              style={[styles.chipNumFaceOff, youLead ? styles.chipNumLeadFaceOff : null]}
              allowFontScaling
              maxFontSizeMultiplier={1.2}
            >
              {you}
            </Text>
          </View>
          <Text style={styles.dotFaceOff} allowFontScaling maxFontSizeMultiplier={1.2}>
            ·
          </Text>
          <View style={[styles.chipPill, themLead ? styles.chipPillLead : null]}>
            <Text
              style={[styles.chipNumFaceOff, themLead ? styles.chipNumLeadFaceOff : null]}
              allowFontScaling
              maxFontSizeMultiplier={1.2}
            >
              {them}
            </Text>
          </View>
        </View>
      </View>
    );
  }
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
  density = 'default',
  style,
  testID = 'confirm-core-strip',
}: CoreStripProps): React.ReactElement {
  const [open, setOpen] = useState(initiallyOpen);
  const faceOff = density === 'faceOff';
  const collapsedA11y = `Core attributes. Strength ${you.str} versus ${them.str}, Speed ${you.spd} versus ${them.spd}, Agility ${you.agi} versus ${them.agi}, Stamina ${you.sta} versus ${them.sta}. Double tap to show HP and Energy.`;
  const expandedA11y = `${collapsedA11y} HP ${youHp} versus ${themHp}. Energy ${youEnergy} versus ${themEnergy}.`;

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={open ? expandedA11y : collapsedA11y}
        onPress={() => setOpen((v) => !v)}
        style={[styles.strip, faceOff ? styles.stripFaceOff : null, style]}
        testID={testID}
      >
        <View style={styles.stripHead}>
          <Text
            style={[styles.stripTitle, faceOff ? styles.stripTitleFaceOff : null]}
            allowFontScaling={!faceOff ? false : true}
            {...(faceOff ? { maxFontSizeMultiplier: 1.2 } : {})}
          >
            CORE
          </Text>
          <Text
            style={[styles.chevron, faceOff ? styles.chevronFaceOff : null]}
            allowFontScaling={!faceOff ? false : true}
            {...(faceOff ? { maxFontSizeMultiplier: 1.2 } : {})}
          >
            {open ? '▾' : '▸'}
          </Text>
        </View>
        <View style={styles.chips}>
          {CORE_ORDER.map((k) => (
            <CoreChip
              key={k}
              label={ATTR_FACEOFF[k]}
              you={you[k]}
              them={them[k]}
              faceOff={faceOff}
            />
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

const FACE_OFF_SECONDARY_INK = '#5E574C';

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
  stripFaceOff: {
    minHeight: 48,
    height: 48,
    paddingVertical: 4,
    paddingHorizontal: 8,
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
  stripTitleFaceOff: {
    fontSize: 13,
  },
  chevron: {
    fontWeight: '800',
    fontSize: 12,
    color: garageTag.steel,
  },
  chevronFaceOff: {
    fontSize: 13,
    color: FACE_OFF_SECONDARY_INK,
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
  chipFaceOff: {
    height: 40,
  },
  chipLabel: {
    fontWeight: '700',
    fontSize: 8,
    letterSpacing: 0.3,
    color: garageTag.steel,
  },
  chipLabelFaceOff: {
    fontWeight: '800',
    fontSize: 13,
    letterSpacing: 0.3,
    color: FACE_OFF_SECONDARY_INK,
  },
  chipPair: {
    fontWeight: '700',
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  chipPairFaceOff: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  chipPill: {
    minWidth: 18,
    paddingHorizontal: 3,
    paddingVertical: 1,
    borderRadius: 3,
    alignItems: 'center',
  },
  chipPillLead: {
    backgroundColor: garageTag.mustard,
  },
  chipNumFaceOff: {
    fontWeight: '800',
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    color: FACE_OFF_SECONDARY_INK,
  },
  chipNumLeadFaceOff: {
    color: garageTag.graphite,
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
  dotFaceOff: {
    color: FACE_OFF_SECONDARY_INK,
    fontWeight: '700',
    fontSize: 13,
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
