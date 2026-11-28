/**
 * D2 Result overlay — VICTORY/DEFEAT/DRAW + player pose + XP card over dimmed arena.
 * Player POV only; no battle ids, checksums, or server-debug chrome.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import {
  XP_TICK_MIN_INTERVAL_MS,
  createXpTickGate,
  shouldPlayNewRecordCue,
  xpTickVariation,
} from '../audio';
import { useTrialUiAudio } from '../audio/useTrialUiAudio';
import { garageTag } from '../garage-tag';
import { ResultDefeatPose, ResultPlate, ResultVictoryPoseSlot } from '../result-art';
import { assemblerLoadoutFromBuild } from '../replay/fighterLoadout';
import type { ConfirmedFightResult } from '../replay/confirmedResult';
import { BotAssembler } from '../assembler';
import { CoinAward } from '../coins';
import { buildResultCardModel, formatVsParts } from './resultCardModel';
import type { BotFightRecordSnapshot } from './types';
import { RESULT_OVERLAY_DIM_OPACITY, RESULT_PLATE_DROP_MS } from './types';

export type ResultOverlayProps = {
  readonly confirmed: ConfirmedFightResult;
  readonly record?: BotFightRecordSnapshot | null;
  readonly opponentBotoreName?: string | null;
  readonly muted?: boolean;
  readonly musicEnabled?: boolean;
  readonly effectsEnabled?: boolean;
  readonly reducedMotion?: boolean;
  /**
   * Mount settled: no plate drop, XP ticks, or NEW RECORD cue (the player
   * already saw them, e.g. returning from Ranking).
   */
  readonly skipIntro?: boolean;
  /** Safe-area top inset — arena is full-bleed under the status bar / notch. */
  readonly topInset?: number;
  /** Fade HUD under the dim (parent should also hide call-outs). */
  readonly hudOpacity?: number;
  readonly rng01?: () => number;
  readonly nowMs?: () => number;
  readonly testID?: string;
};

export function ResultOverlay({
  confirmed,
  record = null,
  opponentBotoreName = null,
  muted = false,
  musicEnabled = true,
  effectsEnabled = true,
  reducedMotion = false,
  skipIntro = false,
  topInset = 0,
  rng01,
  nowMs,
  testID = 'result-overlay',
}: ResultOverlayProps): React.ReactElement {
  const card = useMemo(
    () => buildResultCardModel(confirmed, { record, opponentBotoreName }),
    [confirmed, record, opponentBotoreName],
  );
  const vsParts = useMemo(
    () => formatVsParts(card.opponentBotName, card.opponentBotoreName),
    [card.opponentBotName, card.opponentBotoreName],
  );
  const loadout = useMemo(
    () => assemblerLoadoutFromBuild(confirmed.builds.attacker),
    [confirmed.builds.attacker],
  );
  const uiAudio = useTrialUiAudio({ muted, musicEnabled, effectsEnabled });
  const settled = reducedMotion || skipIntro;
  const plateDrop = useRef(new Animated.Value(settled ? 1 : 0)).current;
  const [stampVisible, setStampVisible] = useState(settled && card.showNewRecord);
  const [xpDisplay, setXpDisplay] = useState(settled ? card.xpAwarded : 0);
  const [barGainWidth, setBarGainWidth] = useState(
    settled ? Math.max(0, card.xpBarNewRatio - card.xpBarOldRatio) : 0,
  );
  const xpGateRef = useRef(createXpTickGate());
  const audioRef = useRef(uiAudio);
  audioRef.current = uiAudio;
  const rngRef = useRef(rng01 ?? (() => Math.random()));
  rngRef.current = rng01 ?? (() => Math.random());
  const nowRef = useRef(nowMs ?? (() => Date.now()));
  nowRef.current = nowMs ?? (() => Date.now());
  // Fight-only key — never include W–L so a late E2 record fetch cannot
  // restart plate drop / XP ticks / newRecord cue.
  const fightKey = `${confirmed.replay.checksum}|${card.outcomeKind}|${card.xpAwarded}|${card.showNewRecord}`;

  useEffect(() => {
    if (settled) {
      plateDrop.setValue(1);
      return;
    }
    plateDrop.setValue(0);
    const anim = Animated.timing(plateDrop, {
      toValue: 1,
      duration: RESULT_PLATE_DROP_MS,
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [plateDrop, settled, fightKey]);

  useEffect(() => {
    if (!card.showNewRecord) {
      setStampVisible(false);
      return;
    }
    if (skipIntro) {
      setStampVisible(true);
      return;
    }
    if (reducedMotion) {
      setStampVisible(true);
      audioRef.current.playCue('newRecord');
      return;
    }
    const startedAt = nowRef.current();
    const delayMs = 400;
    const timer = setTimeout(() => {
      const elapsed = nowRef.current() - startedAt;
      if (
        !shouldPlayNewRecordCue({
          isNewRecord: true,
          winStarted: true,
          msSinceWinStart: Math.max(elapsed, delayMs),
        })
      ) {
        return;
      }
      setStampVisible(true);
      audioRef.current.playCue('newRecord');
    }, delayMs);
    return () => clearTimeout(timer);
  }, [card.showNewRecord, fightKey, reducedMotion, skipIntro]);

  useEffect(() => {
    xpGateRef.current.reset();
    const target = card.xpAwarded;
    const gainSpan = Math.max(0, card.xpBarNewRatio - card.xpBarOldRatio);
    if (settled || target <= 0) {
      setXpDisplay(target);
      setBarGainWidth(gainSpan);
      return;
    }
    setXpDisplay(0);
    setBarGainWidth(0);
    let step = 0;
    const timer = setInterval(() => {
      const now = nowRef.current();
      if (!xpGateRef.current.shouldPlay(now)) return;
      step += 1;
      setXpDisplay(step);
      setBarGainWidth(gainSpan * (step / target));
      const variation = xpTickVariation(() => rngRef.current());
      audioRef.current.playCue('xpTick', {
        rate: variation.rate,
        volumeScale: variation.volumeScale,
      });
      if (step >= target) clearInterval(timer);
    }, XP_TICK_MIN_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [card.xpAwarded, card.xpBarOldRatio, card.xpBarNewRatio, fightKey, settled]);

  const plateTranslate = plateDrop.interpolate({
    inputRange: [0, 1],
    outputRange: [-48, 0],
  });
  const isVictory = card.outcomeKind === 'victory';
  const isDefeat = card.outcomeKind === 'defeat';
  const isDraw = card.outcomeKind === 'draw';
  const contentPadTop = Math.max(0, topInset) + 12;

  return (
    <View style={styles.root} pointerEvents="box-none" testID={testID}>
      <View
        style={[styles.dim, { opacity: RESULT_OVERLAY_DIM_OPACITY }]}
        testID={`${testID}-dim`}
        pointerEvents="none"
      />
      <View
        style={[styles.content, { paddingTop: contentPadTop }]}
        testID={`${testID}-content`}
        pointerEvents="box-none"
      >
        <Animated.View
          style={[
            styles.plateWrap,
            {
              opacity: plateDrop,
              transform: [
                { translateY: plateTranslate },
                { rotate: isDefeat ? '2deg' : isVictory ? '-2deg' : '0deg' },
              ],
            },
          ]}
          testID={`${testID}-plate-wrap`}
        >
          {isDraw ? (
            <View
              style={styles.drawPlate}
              accessibilityRole="text"
              accessibilityLabel="Draw"
              testID={`${testID}-plate`}
            >
              <Text style={styles.drawPlateText} allowFontScaling>
                DRAW
              </Text>
            </View>
          ) : (
            <ResultPlate
              kind={isDefeat ? 'defeat' : 'victory'}
              widthPt={280}
              testID={`${testID}-plate`}
            />
          )}
        </Animated.View>

        <View style={styles.poseWrap} testID={`${testID}-pose`}>
          {isVictory ? (
            <ResultVictoryPoseSlot
              loadout={loadout}
              size={260}
              reducedMotion={reducedMotion}
              testID={`${testID}-victory-pose`}
            />
          ) : isDefeat ? (
            <ResultDefeatPose
              loadout={loadout}
              size={260}
              reducedMotion={reducedMotion}
              testID={`${testID}-defeat-pose`}
            />
          ) : (
            <View testID={`${testID}-draw-pose`} accessibilityLabel="draw pose">
              <BotAssembler
                loadout={loadout}
                facing="right"
                motionPose="idle"
                reducedMotion={reducedMotion}
                placeholder={false}
                size={260}
                testID={`${testID}-draw-pose-assembler`}
              />
            </View>
          )}
        </View>

        <View style={styles.card} testID={`${testID}-card`}>
          {stampVisible ? (
            <View style={styles.stampSlot} testID={`${testID}-new-record-slot`}>
              <ResultPlate kind="new_record" widthPt={118} testID={`${testID}-new-record`} />
            </View>
          ) : (
            <View style={styles.stampSlot} testID={`${testID}-new-record-slot`} />
          )}
          <View style={styles.row}>
            <Text style={styles.xp} allowFontScaling testID={`${testID}-xp`}>
              +{xpDisplay} XP
            </Text>
            {card.coinsAwarded > 0 ? (
              <CoinAward amount={card.coinsAwarded} testID={`${testID}-coins`} />
            ) : null}
            {card.levelLabel ? (
              <Text style={styles.level} allowFontScaling testID={`${testID}-level`}>
                {card.levelLabel}
              </Text>
            ) : null}
          </View>
          <View
            style={styles.bar}
            testID={`${testID}-xp-bar`}
            accessibilityRole="progressbar"
            accessibilityValue={{
              min: 0,
              max: 100,
              now: Math.round(card.xpBarOldRatio * 100 + barGainWidth * 100),
            }}
          >
            <View
              style={[styles.barOld, { width: `${card.xpBarOldRatio * 100}%` }]}
              testID={`${testID}-xp-bar-old`}
            />
            <View
              style={[
                styles.barGain,
                {
                  left: `${card.xpBarOldRatio * 100}%`,
                  width: `${barGainWidth * 100}%`,
                },
              ]}
              testID={`${testID}-xp-bar-gain`}
            />
          </View>
          {card.wins !== null && card.losses !== null ? (
            <View style={styles.row2}>
              <Text style={styles.record} allowFontScaling testID={`${testID}-record`}>
                Record{' '}
                <Text style={styles.recordBold}>
                  {card.wins}W – {card.losses}L
                </Text>
              </Text>
              {card.contextLine ? (
                <Text style={styles.context} allowFontScaling testID={`${testID}-context`}>
                  {card.contextLine}
                </Text>
              ) : null}
            </View>
          ) : card.contextLine ? (
            // Live fights often have null W–L while E2 ranking RPC is gated off;
            // still show D10 "Fights remaining" from the confirmed fight.
            <Text style={styles.context} allowFontScaling testID={`${testID}-context`}>
              {card.contextLine}
            </Text>
          ) : null}
        </View>

        <Text style={styles.vsLine} allowFontScaling testID={`${testID}-vs`}>
          vs <Text style={styles.vsBot}>{vsParts.bot}</Text>
          {vsParts.botore ? ` · ${vsParts.botore}` : ''}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 8,
  },
  dim: {
    ...StyleSheet.absoluteFillObject,
    // Semi-transparent ink — never an opaque #111 fill that hides the arena.
    backgroundColor: '#1e1c18',
  },
  content: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
  },
  plateWrap: {
    zIndex: 2,
  },
  drawPlate: {
    minWidth: 220,
    paddingVertical: 10,
    paddingHorizontal: 28,
    borderWidth: 4,
    borderColor: garageTag.graphite,
    borderRadius: 9,
    backgroundColor: '#5b554b',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#1e1c18',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 3,
  },
  drawPlateText: {
    fontSize: 44,
    fontWeight: '900',
    letterSpacing: 3.2,
    color: garageTag.cream,
  },
  poseWrap: {
    marginTop: -14,
    zIndex: 1,
  },
  card: {
    width: 318,
    marginTop: 4,
    paddingTop: 14,
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: garageTag.cream,
    borderWidth: 3,
    borderColor: garageTag.graphite,
    borderRadius: 9,
    position: 'relative',
  },
  stampSlot: {
    position: 'absolute',
    right: -14,
    top: -30,
    minWidth: 40,
    minHeight: 40,
    zIndex: 3,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  xp: {
    fontSize: 26,
    fontWeight: '900',
    color: garageTag.graphite,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  level: {
    fontSize: 12,
    fontWeight: '700',
    color: '#6b6356',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  bar: {
    height: 16,
    borderWidth: 3,
    borderColor: garageTag.graphite,
    borderRadius: 5,
    backgroundColor: '#d8c6a4',
    marginTop: 8,
    marginBottom: 10,
    overflow: 'hidden',
    position: 'relative',
  },
  barOld: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    backgroundColor: garageTag.oxide,
  },
  barGain: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    backgroundColor: garageTag.mustard,
  },
  row2: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 8,
  },
  record: {
    fontSize: 13,
    fontWeight: '600',
    color: garageTag.graphite,
  },
  recordBold: {
    fontSize: 17,
    fontWeight: '900',
  },
  context: {
    fontSize: 11,
    fontWeight: '600',
    color: '#6b6356',
    flexShrink: 1,
    textAlign: 'right',
  },
  vsLine: {
    marginTop: 14,
    color: '#e8dac0',
    fontSize: 13,
    fontWeight: '500',
  },
  vsBot: {
    fontWeight: '800',
    textTransform: 'uppercase',
  },
});
