/**
 * Create Bot two-segment progress (1amjtrf0x3m).
 * Current mustard; done white with ✓ (tap to go back); upcoming paper.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { garageTag } from '../../garage-tag/tokens';
import { CREATE_BOT_LAYOUT } from './createBotLayout';

export type CreateBotStepId = 'nameBuild' | 'look';

export type CreateBotProgressProps = {
  readonly step: CreateBotStepId;
  readonly onSelectStep: (step: CreateBotStepId) => void;
  readonly testID?: string;
};

const SEGMENTS: readonly { id: CreateBotStepId; label: string }[] = [
  { id: 'nameBuild', label: '1  NAME & BUILD' },
  { id: 'look', label: '2  LOOK' },
] as const;

export function CreateBotProgress({
  step,
  onSelectStep,
  testID = 'create-bot-progress',
}: CreateBotProgressProps): React.ReactElement {
  const currentIdx = step === 'nameBuild' ? 0 : 1;
  return (
    <View style={styles.row} testID={testID} accessibilityRole="tablist">
      {SEGMENTS.map((seg, idx) => {
        const done = idx < currentIdx;
        const current = idx === currentIdx;
        const upcoming = idx > currentIdx;
        const label = done ? `✓ ${seg.label}` : seg.label;
        return (
          <Pressable
            key={seg.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: current }}
            accessibilityLabel={label}
            disabled={upcoming}
            onPress={() => {
              if (done) onSelectStep(seg.id);
            }}
            style={[
              styles.seg,
              current ? styles.segCurrent : null,
              done ? styles.segDone : null,
              upcoming ? styles.segUpcoming : null,
            ]}
            testID={`${testID}-${seg.id}`}
          >
            <Text
              style={[styles.label, current || done ? styles.labelOn : styles.labelUpcoming]}
              numberOfLines={1}
              allowFontScaling
              maxFontSizeMultiplier={1.2}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: CREATE_BOT_LAYOUT.progressGap,
    justifyContent: 'center',
  },
  seg: {
    width: CREATE_BOT_LAYOUT.progressWidth,
    height: CREATE_BOT_LAYOUT.progressHeight,
    borderWidth: 2,
    borderColor: garageTag.graphite,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  segCurrent: {
    backgroundColor: garageTag.mustard,
  },
  segDone: {
    backgroundColor: garageTag.white,
  },
  /** Spec: upcoming = paper fill, no border (M1). */
  segUpcoming: {
    backgroundColor: garageTag.paper,
    borderWidth: 0,
  },
  label: {
    fontWeight: '800',
    fontSize: garageTag.type.label,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  labelOn: {
    color: garageTag.graphite,
  },
  labelUpcoming: {
    color: garageTag.labelInk,
  },
});
