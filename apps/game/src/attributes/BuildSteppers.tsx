/**
 * UX-3 Build / Retune steppers: presets, free-point −/+, live secondaries.
 */
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { CoreAttributes, CoreKey, SecondaryAttributes } from '@botore/domain';
import { garageTag } from '../garage-tag/tokens';
import {
  BUILD_PRESETS,
  budgetStepperState,
  matchPreset,
  pointsLeft,
  type BuildPresetId,
} from './buildPresets';
import {
  frameCoreLean,
  previewFighterV2,
  STOCK_FRAME_LEAN_COPY,
  type FramePartIds,
} from './derivePreview';
import { PROOF_WEAPONS } from '../garage/loadout/proofCatalogue';
import { ATTR_FACEOFF, ATTR_FULL, CORE_ORDER, SEC_ORDER } from './statLabels';

export type BuildSteppersProps = {
  readonly free: CoreAttributes;
  readonly onChangeFree: (next: CoreAttributes) => void;
  readonly frame?: FramePartIds;
  readonly frameLeanCopy?: string;
  readonly weaponId?: string;
  readonly previousSec?: SecondaryAttributes | null;
  readonly mode: 'create' | 'retune';
  readonly testID?: string;
};

function SplitBar({
  frame,
  free,
  total,
}: {
  readonly frame: number;
  readonly free: number;
  readonly total: number;
}): React.ReactElement {
  const framePct = Math.max(0, Math.min(100, (frame / 10) * 100));
  const freePct = Math.max(0, Math.min(100 - framePct, (free / 10) * 100));
  return (
    <View style={styles.barTrack} accessibilityLabel={`Total ${total} of 10`}>
      <View style={[styles.barFrame, { width: `${framePct}%` }]} />
      <View style={[styles.barFree, { width: `${freePct}%` }]} />
    </View>
  );
}

export function BuildSteppers({
  free,
  onChangeFree,
  frame,
  frameLeanCopy = STOCK_FRAME_LEAN_COPY,
  weaponId = 'weapon-sword',
  previousSec = null,
  mode,
  testID = 'build-steppers',
}: BuildSteppersProps): React.ReactElement {
  const left = pointsLeft(free);
  const activePreset = matchPreset(free);
  const frameLean = useMemo(() => frameCoreLean(frame), [frame]);
  const snap = useMemo(
    () =>
      previewFighterV2({
        free,
        ...(frame ? { frame } : {}),
        equipment: { weapon: weaponId, arms: 'arms-stock' },
      }),
    [free, frame, weaponId],
  );

  const adjust = (key: CoreKey, delta: number) => {
    const gate = budgetStepperState({ free, frame: frameLean, key });
    if (delta < 0 && !gate.canDecrement) return;
    if (delta > 0 && !gate.canIncrement) return;
    onChangeFree({ ...free, [key]: free[key] + delta });
  };

  const create = mode === 'create';
  const weaponLabel = PROOF_WEAPONS.find((w) => w.partId === weaponId)?.label ?? 'Sword';

  return (
    <View style={[styles.root, create ? styles.rootCreate : null]} testID={testID}>
      <View style={styles.stepHeader}>
        <Text style={styles.stepLabel} allowFontScaling>
          {mode === 'retune' ? 'RETUNE' : 'BUILD'}
        </Text>
        <View
          style={[styles.counter, left === 0 ? styles.counterDone : null]}
          accessibilityLabel={`${left} points left`}
          testID={`${testID}-points-left`}
        >
          <Text style={styles.counterText} allowFontScaling maxFontSizeMultiplier={1.2}>
            {left} left
          </Text>
        </View>
      </View>

      {create ? null : (
        <Text style={styles.leanCopy} allowFontScaling numberOfLines={1}>
          {frameLeanCopy}
        </Text>
      )}

      <View
        style={[styles.presets, create ? styles.presetsCreate : null]}
        testID={`${testID}-presets`}
      >
        {BUILD_PRESETS.map((p) => {
          const selected = activePreset === p.id;
          return (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={p.label}
              onPress={() => onChangeFree({ ...p.free })}
              style={[
                styles.preset,
                create ? styles.presetCreate : null,
                selected ? styles.presetOn : null,
              ]}
              testID={`${testID}-preset-${p.id}`}
            >
              <Text
                style={[
                  styles.presetText,
                  create ? styles.presetTextCreate : null,
                  selected ? styles.presetTextOn : null,
                ]}
                allowFontScaling
                maxFontSizeMultiplier={1.2}
                numberOfLines={1}
              >
                {p.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.steppers, create ? styles.steppersCreate : null]}>
        {CORE_ORDER.map((key) => {
          const gate = budgetStepperState({ free, frame: frameLean, key });
          return (
            <View
              key={key}
              style={[styles.stepperRow, create ? styles.stepperRowCreate : null]}
              accessibilityLabel={`${ATTR_FULL[key]}, ${gate.total} of 10, ${gate.free} free points, ${gate.frame} from frame. Decrement button ${gate.canDecrement ? 'enabled' : 'disabled'}. Increment button ${gate.canIncrement ? 'enabled' : 'disabled'}.`}
              testID={`${testID}-row-${key}`}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Decrease ${ATTR_FULL[key]}`}
                disabled={!gate.canDecrement}
                onPress={() => adjust(key, -1)}
                style={[
                  styles.stepBtn,
                  create ? styles.stepBtnCreate : null,
                  !gate.canDecrement ? styles.stepBtnOff : null,
                ]}
                testID={`${testID}-dec-${key}`}
              >
                <Text
                  style={[styles.stepBtnMark, !gate.canDecrement ? styles.stepBtnMarkOff : null]}
                  allowFontScaling={false}
                >
                  −
                </Text>
              </Pressable>
              <View style={styles.stepMid}>
                <Text style={styles.stepName} allowFontScaling={false}>
                  {ATTR_FACEOFF[key]} {ATTR_FULL[key].toUpperCase()}
                </Text>
                <Text style={styles.stepTotal} allowFontScaling={false}>
                  {gate.total}
                </Text>
                <SplitBar frame={gate.frame} free={gate.free} total={gate.total} />
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Increase ${ATTR_FULL[key]}`}
                disabled={!gate.canIncrement}
                onPress={() => adjust(key, 1)}
                style={[
                  styles.stepBtn,
                  create ? styles.stepBtnCreate : null,
                  !gate.canIncrement ? styles.stepBtnOff : null,
                ]}
                testID={`${testID}-inc-${key}`}
              >
                <Text
                  style={[styles.stepBtnMark, !gate.canIncrement ? styles.stepBtnMarkOff : null]}
                  allowFontScaling={false}
                >
                  +
                </Text>
              </Pressable>
            </View>
          );
        })}
      </View>

      <Text style={[styles.secTitle, create ? styles.secTitleCreate : null]} allowFontScaling>
        {create ? `SECONDARIES · ${weaponLabel}` : 'SECONDARIES'}
      </Text>
      <View style={styles.secGrid} testID={`${testID}-secondaries`}>
        {SEC_ORDER.map((id) => {
          const value = snap.sec[id];
          const prev = previousSec?.[id];
          const changed = typeof prev === 'number' && prev !== value;
          const up = changed && value > (prev as number);
          return (
            <View
              key={id}
              style={[styles.secCell, create ? styles.secCellCreate : null]}
              testID={`${testID}-sec-${id}`}
            >
              <Text
                style={[styles.secLabel, create ? styles.secLabelCreate : null]}
                allowFontScaling
                maxFontSizeMultiplier={1.2}
              >
                {ATTR_FACEOFF[id]}
              </Text>
              {changed ? (
                <Text
                  style={[
                    styles.secDelta,
                    create ? styles.secDeltaCreate : null,
                    { color: up ? garageTag.gain : garageTag.loss },
                  ]}
                  allowFontScaling
                  maxFontSizeMultiplier={1.2}
                >
                  {prev} → {value}
                </Text>
              ) : (
                <Text
                  style={[styles.secValue, create ? styles.secValueCreate : null]}
                  allowFontScaling
                  maxFontSizeMultiplier={1.2}
                >
                  {value}
                </Text>
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}

export function applyPreset(id: BuildPresetId): CoreAttributes {
  const preset = BUILD_PRESETS.find((p) => p.id === id) ?? BUILD_PRESETS[0]!;
  return { ...preset.free };
}

const styles = StyleSheet.create({
  root: {
    width: '100%',
    gap: 8,
  },
  /** 1amjtrf0x3m D1: compress so name+build+secondaries fit 390×844 without scroll. */
  rootCreate: {
    gap: 4,
    // Do not shrink — helper must sit below secondaries, not draw through them.
    flexShrink: 0,
  },
  stepHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  stepLabel: {
    fontWeight: '800',
    fontSize: 12,
    letterSpacing: 1,
    color: garageTag.graphite,
  },
  counter: {
    minWidth: 70,
    height: 24,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: garageTag.graphite,
    backgroundColor: garageTag.white,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  counterDone: {
    backgroundColor: garageTag.mustard,
  },
  counterText: {
    fontWeight: '800',
    fontSize: garageTag.type.label,
    color: garageTag.graphite,
  },
  leanCopy: {
    fontWeight: '600',
    fontSize: garageTag.type.label,
    color: garageTag.labelInk,
  },
  presets: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  /**
   * One row, 36 pt tall, 6 pt gaps. Equal flex so “Balanced” fits at ≥13 pt
   * without ellipsis (fixed 62 was clipping Balan…).
   */
  presetsCreate: {
    flexWrap: 'nowrap',
    width: '100%',
    alignSelf: 'stretch',
    gap: 4,
  },
  preset: {
    minWidth: 62,
    minHeight: 36,
    paddingHorizontal: 8,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: garageTag.graphite,
    backgroundColor: garageTag.white,
    justifyContent: 'center',
    alignItems: 'center',
  },
  presetCreate: {
    flexGrow: 1,
    flexShrink: 0,
    flexBasis: 0,
    height: 36,
    minHeight: 36,
    // 0 pad + tracking pulls “Balanced” into the equal column at 13 pt.
    paddingHorizontal: 0,
  },
  presetOn: {
    backgroundColor: garageTag.mustard,
  },
  presetText: {
    fontWeight: '700',
    fontSize: garageTag.type.label,
    color: garageTag.graphite,
  },
  /** Keep ≥13 pt; never shrink-to-fit below the type floor. */
  presetTextCreate: {
    fontSize: garageTag.type.label,
    letterSpacing: -0.6,
  },
  presetTextOn: {
    color: garageTag.graphite,
  },
  steppers: {
    gap: 6,
  },
  steppersCreate: {
    gap: 1,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    gap: 8,
  },
  stepperRowCreate: {
    minHeight: 32,
    gap: 4,
  },
  stepBtn: {
    width: 44,
    height: 44,
    borderWidth: 2,
    borderColor: garageTag.graphite,
    borderRadius: 6,
    backgroundColor: garageTag.mustard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** Create: 32 pt ± so Step 1 clears the footer helper. */
  stepBtnCreate: {
    width: 32,
    height: 32,
  },
  stepBtnOff: {
    backgroundColor: garageTag.paper,
  },
  stepBtnMark: {
    fontWeight: '800',
    fontSize: 22,
    color: garageTag.graphite,
  },
  stepBtnMarkOff: {
    color: garageTag.labelInk,
  },
  stepMid: {
    flex: 1,
    gap: 2,
  },
  stepName: {
    fontWeight: '700',
    fontSize: garageTag.type.label,
    letterSpacing: 0.4,
    color: garageTag.graphite,
  },
  stepTotal: {
    fontWeight: '800',
    fontSize: garageTag.type.value,
    fontVariant: ['tabular-nums'],
    color: garageTag.graphite,
  },
  barTrack: {
    height: 10,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: garageTag.graphite,
    backgroundColor: garageTag.paper,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  barFrame: {
    height: '100%',
    backgroundColor: garageTag.steel,
  },
  barFree: {
    height: '100%',
    backgroundColor: garageTag.mustard,
  },
  secTitle: {
    marginTop: 4,
    fontWeight: '800',
    fontSize: garageTag.type.label,
    letterSpacing: 0.4,
    color: garageTag.labelInk,
  },
  secTitleCreate: {
    marginTop: 2,
    fontSize: 12,
  },
  secGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  secCell: {
    width: '31%',
    minWidth: 100,
    minHeight: 44,
    borderWidth: 1,
    borderColor: garageTag.paper,
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 4,
    justifyContent: 'center',
  },
  secCellCreate: {
    minHeight: 30,
    paddingVertical: 0,
  },
  secLabel: {
    fontWeight: '800',
    fontSize: garageTag.type.label,
    color: garageTag.labelInk,
  },
  /** Create-bot sign-off floors (12/16); labelInk for AA. */
  secLabelCreate: {
    fontSize: 12,
  },
  secValue: {
    fontWeight: '800',
    fontSize: garageTag.type.value,
    fontVariant: ['tabular-nums'],
    color: garageTag.graphite,
  },
  secValueCreate: {
    fontSize: 16,
  },
  secDelta: {
    fontWeight: '700',
    fontSize: garageTag.type.label,
    fontVariant: ['tabular-nums'],
  },
  secDeltaCreate: {
    fontSize: 12,
  },
});
