/**
 * UX-2 equipped / preview stats panel (86 pt) under the Customise stage.
 * Numbers only via deriveFighterV2 — no client formula copies.
 */
import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { CoreAttributes, CoreKey, SecondaryAttributes, SecKey } from '@botore/domain';
import { garageTag } from '../garage-tag/tokens';
import { DEFAULT_FREE_POINTS } from './buildPresets';
import {
  equipmentSecProfile,
  frameCoreProfile,
  previewFighterV2,
  type FramePartIds,
} from './derivePreview';
import { ATTR_FACEOFF, CORE_ORDER, SEC_ORDER } from './statLabels';

export type CustomiseStatsPanelMode = 'secondaries' | 'core';

export type CustomiseStatsPanelProps = {
  readonly mode: CustomiseStatsPanelMode;
  readonly free?: CoreAttributes;
  readonly frame: FramePartIds;
  readonly weaponId: string;
  readonly armsId: string;
  /** Confirmed (equipped) part id for the active slot. */
  readonly equippedPartId: string;
  /** Pending selection for the active slot. */
  readonly pendingPartId: string;
  /** Equipped contribution source label (e.g. Sword) when non-zero. */
  readonly equippedPartLabel: string;
  readonly slotKind: 'weapon' | 'arms' | 'head' | 'body' | 'legs' | 'paint';
  readonly testID?: string;
};

function contributionFromPart(
  slotKind: CustomiseStatsPanelProps['slotKind'],
  partId: string,
  key: SecKey | CoreKey,
): number {
  if (slotKind === 'weapon' || slotKind === 'arms') {
    const sec = equipmentSecProfile(partId);
    return (sec as Partial<Record<SecKey, number>>)[key as SecKey] ?? 0;
  }
  if (slotKind === 'head' || slotKind === 'body' || slotKind === 'legs') {
    const core = frameCoreProfile(partId);
    return (core as Partial<Record<CoreKey, number>>)[key as CoreKey] ?? 0;
  }
  return 0;
}

function withPartOverride(
  base: {
    free: CoreAttributes;
    frame: FramePartIds;
    weaponId: string;
    armsId: string;
  },
  slotKind: CustomiseStatsPanelProps['slotKind'],
  partId: string,
) {
  if (slotKind === 'weapon') {
    return previewFighterV2({
      free: base.free,
      frame: base.frame,
      equipment: { weapon: partId, arms: base.armsId },
    });
  }
  if (slotKind === 'arms') {
    return previewFighterV2({
      free: base.free,
      frame: base.frame,
      equipment: { weapon: base.weaponId, arms: partId },
    });
  }
  if (slotKind === 'head' || slotKind === 'body' || slotKind === 'legs') {
    return previewFighterV2({
      free: base.free,
      frame: { ...base.frame, [slotKind]: partId },
      equipment: { weapon: base.weaponId, arms: base.armsId },
    });
  }
  return previewFighterV2({
    free: base.free,
    frame: base.frame,
    equipment: { weapon: base.weaponId, arms: base.armsId },
  });
}

export function CustomiseStatsPanel({
  mode,
  free = DEFAULT_FREE_POINTS,
  frame,
  weaponId,
  armsId,
  equippedPartId,
  pendingPartId,
  equippedPartLabel,
  slotKind,
  testID = 'customise-stats-panel',
}: CustomiseStatsPanelProps): React.ReactElement {
  const base = useMemo(() => ({ free, frame, weaponId, armsId }), [free, frame, weaponId, armsId]);
  const equipped = useMemo(
    () => withPartOverride(base, slotKind, equippedPartId),
    [base, slotKind, equippedPartId],
  );
  const pending = useMemo(
    () => withPartOverride(base, slotKind, pendingPartId),
    [base, slotKind, pendingPartId],
  );
  const previewing = pendingPartId !== equippedPartId;

  if (mode === 'core') {
    const before = equipped.core;
    const after = pending.core;
    return (
      <View style={styles.panel} testID={testID}>
        <View style={styles.coreHeader}>
          <Text style={styles.coreLabel} allowFontScaling>
            CORE
          </Text>
          <Text style={styles.coreTotal} allowFontScaling testID={`${testID}-total`}>
            Total {CORE_ORDER.reduce((s, k) => s + after[k], 0)}
          </Text>
        </View>
        <View style={styles.coreGrid}>
          {CORE_ORDER.map((id) => {
            const b = before[id];
            const a = after[id];
            const delta = a - b;
            return (
              <View key={id} style={styles.coreRow} testID={`${testID}-core-${id}`}>
                <Text style={styles.attrLabel} allowFontScaling>
                  {ATTR_FACEOFF[id]}
                </Text>
                {previewing && delta !== 0 ? (
                  <Text
                    style={[styles.value, delta > 0 ? styles.gain : styles.loss]}
                    allowFontScaling
                  >
                    {b} → {a}
                  </Text>
                ) : (
                  <Text style={styles.value} allowFontScaling>
                    {a}
                  </Text>
                )}
                {previewing && delta !== 0 ? (
                  <Text
                    style={[styles.delta, delta > 0 ? styles.gain : styles.loss]}
                    allowFontScaling
                  >
                    {delta > 0 ? `+${delta}` : `\u2212${Math.abs(delta)}`}
                  </Text>
                ) : (
                  <Text style={styles.deltaMuted} allowFontScaling>
                    {' '}
                  </Text>
                )}
              </View>
            );
          })}
        </View>
      </View>
    );
  }

  const before = equipped.sec;
  const after = pending.sec as SecondaryAttributes;
  return (
    <View style={styles.panel} testID={testID}>
      <View style={styles.secGrid}>
        {SEC_ORDER.map((id) => {
          const b = before[id];
          const a = after[id];
          const contrib = contributionFromPart(slotKind, equippedPartId, id);
          return (
            <View key={id} style={styles.secRow} testID={`${testID}-sec-${id}`}>
              <Text style={styles.attrLabel} allowFontScaling>
                {ATTR_FACEOFF[id]}
              </Text>
              {previewing && a !== b ? (
                <Text
                  style={[styles.value, a > b ? styles.gain : styles.loss]}
                  allowFontScaling
                  testID={`${testID}-sec-${id}-preview`}
                >
                  {b} → {a}
                </Text>
              ) : (
                <View style={styles.equippedCol}>
                  <Text style={styles.value} allowFontScaling>
                    {b}
                  </Text>
                  {contrib !== 0 && !previewing ? (
                    <Text style={styles.fromPart} allowFontScaling>
                      ({contrib > 0 ? `+${contrib}` : `\u2212${Math.abs(contrib)}`} from{' '}
                      {equippedPartLabel})
                    </Text>
                  ) : null}
                </View>
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** Six-row before → after block for CONFIRM PURCHASE (UX-2 §6). */
export function SecondaryBeforeAfter({
  before,
  after,
  testID = 'secondary-before-after',
}: {
  readonly before: SecondaryAttributes;
  readonly after: SecondaryAttributes;
  readonly testID?: string;
}): React.ReactElement {
  return (
    <View style={styles.beforeAfter} testID={testID}>
      <Text style={styles.beforeAfterTitle} allowFontScaling>
        YOUR SECONDARIES
      </Text>
      {SEC_ORDER.map((id) => {
        const b = before[id];
        const a = after[id];
        return (
          <View key={id} style={styles.beforeAfterRow} testID={`${testID}-${id}`}>
            <Text style={styles.attrLabel} allowFontScaling>
              {ATTR_FACEOFF[id]}
            </Text>
            <Text style={styles.value} allowFontScaling>
              {b === a ? String(b) : `${b}  →  ${a}`}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    height: 86,
    borderWidth: 2,
    borderColor: garageTag.graphite,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 6,
    justifyContent: 'center',
  },
  secGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 8,
    rowGap: 2,
  },
  secRow: {
    width: '31%',
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  equippedCol: {
    flexShrink: 1,
  },
  coreHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  coreLabel: {
    fontWeight: '800',
    fontSize: 10,
    color: garageTag.graphite,
    letterSpacing: 0.8,
  },
  coreTotal: {
    fontWeight: '700',
    fontSize: 10,
    color: garageTag.graphite,
  },
  coreGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 10,
    rowGap: 2,
  },
  coreRow: {
    width: '46%',
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  attrLabel: {
    fontWeight: '800',
    fontSize: 9,
    color: garageTag.steel,
    minWidth: 36,
  },
  value: {
    fontWeight: '700',
    fontSize: 11,
    color: garageTag.graphite,
    fontVariant: ['tabular-nums'],
  },
  fromPart: {
    fontWeight: '600',
    fontSize: 8,
    color: garageTag.steel,
  },
  delta: {
    fontWeight: '700',
    fontSize: 10,
    marginLeft: 'auto',
  },
  deltaMuted: {
    width: 18,
  },
  gain: {
    color: '#1F6B3A',
  },
  loss: {
    color: '#8C372C',
  },
  beforeAfter: {
    marginTop: 10,
    marginBottom: 6,
    gap: 3,
  },
  beforeAfterTitle: {
    fontWeight: '800',
    fontSize: 10,
    letterSpacing: 0.8,
    color: garageTag.graphite,
    marginBottom: 4,
  },
  beforeAfterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});
