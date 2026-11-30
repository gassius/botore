/**
 * Customise equipped / preview stats panel (100 pt) under the stage.
 * Absolute values come from the server snapshot (get_fighter_attributes).
 * Only the preview delta vs the equipped part is computed locally.
 *
 * 1amjtrf0x3f: labels 13 / values 17 / +N Sword note 13; labelInk; arrow+sign.
 * Font scale capped at ×1.2 with lineHeight 16 / 22 so two rows fit (M1).
 */
import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { CoreAttributes, CoreKey, SecondaryAttributes, SecKey } from '@botore/domain';
import { garageTag } from '../garage-tag/tokens';
import { equipmentSecProfile, frameCoreProfile, previewAfterPartSwap } from './derivePreview';
import { ATTR_FACEOFF, CORE_ORDER, SEC_ORDER } from './statLabels';

export type CustomiseStatsPanelMode = 'secondaries' | 'core';

export type CustomiseStatsPanelProps = {
  readonly mode: CustomiseStatsPanelMode;
  /** Server snapshot for the currently equipped loadout (includes free + quirk). */
  readonly baseCore: CoreAttributes;
  readonly baseSec: SecondaryAttributes;
  /** Confirmed (equipped) part id for the active slot. */
  readonly equippedPartId: string;
  /** Pending selection for the active slot. */
  readonly pendingPartId: string;
  /** Equipped contribution source label (e.g. Sword) when non-zero. */
  readonly equippedPartLabel: string;
  readonly slotKind: 'weapon' | 'arms' | 'head' | 'body' | 'legs' | 'paint';
  readonly testID?: string;
};

const UP = '\u25B2';
const DOWN = '\u25BC';
const MINUS = '\u2212';
const FONT_CAP = 1.2;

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

function previewLine(before: number, after: number): string {
  const arrow = after > before ? UP : DOWN;
  return `${before} \u2192 ${arrow} ${after}`;
}

export function CustomiseStatsPanel({
  mode,
  baseCore,
  baseSec,
  equippedPartId,
  pendingPartId,
  equippedPartLabel,
  slotKind,
  testID = 'customise-stats-panel',
}: CustomiseStatsPanelProps): React.ReactElement {
  const previewing = pendingPartId !== equippedPartId;
  const previewCore = useMemo(
    () =>
      previewAfterPartSwap(
        baseCore,
        CORE_ORDER,
        slotKind,
        equippedPartId,
        pendingPartId,
      ) as CoreAttributes,
    [baseCore, slotKind, equippedPartId, pendingPartId],
  );
  const previewSec = useMemo(
    () =>
      previewAfterPartSwap(
        baseSec,
        SEC_ORDER,
        slotKind,
        equippedPartId,
        pendingPartId,
      ) as SecondaryAttributes,
    [baseSec, slotKind, equippedPartId, pendingPartId],
  );

  if (mode === 'core') {
    const before = baseCore;
    const after = previewCore;
    return (
      <View style={styles.panel} testID={testID}>
        <View style={styles.coreHeader}>
          <Text style={styles.coreLabel} allowFontScaling maxFontSizeMultiplier={FONT_CAP}>
            CORE
          </Text>
          <Text
            style={styles.coreTotal}
            allowFontScaling
            maxFontSizeMultiplier={FONT_CAP}
            testID={`${testID}-total`}
          >
            Total {CORE_ORDER.reduce((s, k) => s + after[k], 0)}
          </Text>
        </View>
        <View style={styles.coreGrid}>
          {CORE_ORDER.map((id) => {
            const b = before[id];
            const a = after[id];
            const delta = a - b;
            return (
              <View key={id} style={styles.coreCell} testID={`${testID}-core-${id}`}>
                <Text style={styles.attrLabel} allowFontScaling maxFontSizeMultiplier={FONT_CAP}>
                  {ATTR_FACEOFF[id]}
                </Text>
                {previewing && delta !== 0 ? (
                  <Text
                    style={[styles.value, delta > 0 ? styles.gain : styles.loss]}
                    allowFontScaling
                    maxFontSizeMultiplier={FONT_CAP}
                  >
                    {previewLine(b, a)}
                  </Text>
                ) : (
                  <Text style={styles.value} allowFontScaling maxFontSizeMultiplier={FONT_CAP}>
                    {a}
                  </Text>
                )}
              </View>
            );
          })}
        </View>
      </View>
    );
  }

  const before = baseSec;
  const after = previewSec;
  return (
    <View style={styles.panel} testID={testID}>
      <View style={styles.secGrid}>
        {SEC_ORDER.map((id) => {
          const b = before[id];
          const a = after[id];
          const contrib = contributionFromPart(slotKind, equippedPartId, id);
          return (
            <View key={id} style={styles.secCell} testID={`${testID}-sec-${id}`}>
              <Text style={styles.attrLabel} allowFontScaling maxFontSizeMultiplier={FONT_CAP}>
                {ATTR_FACEOFF[id]}
              </Text>
              {previewing && a !== b ? (
                <Text
                  style={[styles.value, a > b ? styles.gain : styles.loss]}
                  allowFontScaling
                  maxFontSizeMultiplier={FONT_CAP}
                  testID={`${testID}-sec-${id}-preview`}
                >
                  {previewLine(b, a)}
                </Text>
              ) : (
                <View style={styles.equippedRow}>
                  <Text style={styles.value} allowFontScaling maxFontSizeMultiplier={FONT_CAP}>
                    {b}
                  </Text>
                  {contrib !== 0 && !previewing ? (
                    <Text
                      style={[styles.fromPart, contrib > 0 ? styles.gain : styles.loss]}
                      allowFontScaling
                      maxFontSizeMultiplier={FONT_CAP}
                    >
                      {contrib > 0 ? `+${contrib}` : `${MINUS}${Math.abs(contrib)}`}{' '}
                      {equippedPartLabel}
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
      <Text style={styles.beforeAfterTitle} allowFontScaling maxFontSizeMultiplier={FONT_CAP}>
        YOUR SECONDARIES
      </Text>
      {SEC_ORDER.map((id) => {
        const b = before[id];
        const a = after[id];
        const changed = a !== b;
        return (
          <View key={id} style={styles.beforeAfterRow} testID={`${testID}-${id}`}>
            <Text style={styles.attrLabel} allowFontScaling maxFontSizeMultiplier={FONT_CAP}>
              {ATTR_FACEOFF[id]}
            </Text>
            <Text
              style={[styles.value, changed ? (a > b ? styles.gain : styles.loss) : null]}
              allowFontScaling
              maxFontSizeMultiplier={FONT_CAP}
            >
              {changed ? previewLine(b, a) : String(b)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    height: 100,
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
    rowGap: 4,
  },
  secCell: {
    width: '31%',
    gap: 0,
  },
  equippedRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: 4,
  },
  coreHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  coreLabel: {
    fontWeight: '800',
    fontSize: garageTag.type.label,
    lineHeight: 16,
    color: garageTag.graphite,
    letterSpacing: 0.8,
  },
  coreTotal: {
    fontWeight: '700',
    fontSize: garageTag.type.label,
    lineHeight: 16,
    color: garageTag.labelInk,
  },
  coreGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 10,
    rowGap: 4,
  },
  coreCell: {
    width: '46%',
    gap: 0,
  },
  attrLabel: {
    fontWeight: '700',
    fontSize: garageTag.type.label,
    lineHeight: 16,
    color: garageTag.labelInk,
    minWidth: 36,
  },
  value: {
    fontWeight: '800',
    fontSize: garageTag.type.value,
    lineHeight: 22,
    color: garageTag.graphite,
    fontVariant: ['tabular-nums'],
  },
  fromPart: {
    fontWeight: '700',
    fontSize: garageTag.type.label,
    lineHeight: 16,
  },
  gain: {
    color: garageTag.gain,
  },
  loss: {
    color: garageTag.loss,
  },
  beforeAfter: {
    marginTop: 10,
    marginBottom: 6,
    gap: 3,
  },
  beforeAfterTitle: {
    fontWeight: '800',
    fontSize: garageTag.type.section,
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
