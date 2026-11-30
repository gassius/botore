/**
 * Canonical phone replay player: layered Repair Yard + F7 BotAssembler + event FX.
 * Outcome / XP never come from art — only from ConfirmedFightResult.
 * Shell owns Garage Tag chrome; this player drives stage + optional local controls.
 */
import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useTrialReplayAudio } from '../audio/useTrialReplayAudio';
import type { PlayCueOptions } from '../audio/TrialAudioSession';
import type { TrialAudioUiCueId } from '../audio/trialAudioPin';
import { BotAssembler } from '../assembler';
import {
  coverSceneToViewport,
  ENVIRONMENT_LAYER_Z,
  fitSceneToViewport,
  provisionalContactPoint,
  startPlacement,
} from '../arena';
import type { ActiveFxCue } from '../arena/EventFxLayer';
import { EventFxLayer } from '../arena/EventFxLayer';
import { RepairYardArena } from '../arena/RepairYardArena';
import type { ArenaFxFamily } from '../arena/environmentPin';
import { garageTag } from '../garage-tag';
import {
  compileAnimationQueue,
  commandDuration,
  PlaybackController,
  type AnimationCommand,
} from '../replay-playback';
import type { ConfirmedFightResult } from './confirmedResult';
import { fighterDisplayName, formatOutcomeLine, resolvePlaybackMedia } from './confirmedResult';
import { assemblerLoadoutFromBuild } from './fighterLoadout';
import { formatArenaReadyLog, fxFamilyFromAnimationCommand } from './fxCaptureHold';
import {
  applyAnimationCommand,
  commandIndexForProgress,
  initialPresentationState,
  presentationAtIndex,
  type ReplayPresentationState,
} from './playbackState';
import {
  emitPlaybackUi,
  initialPlaybackUi,
  pauseState,
  playbackUiAfterAdvance,
  playbackUiAfterCommandTick,
  shouldContinuePlaybackLoopAfterTick,
  restartState,
  resumeState,
  togglePlayState,
  type PlaybackUiState,
} from './playbackControl';
import { DEFAULT_REPLAY_CHROME, reservedReplayChromeHeight } from './replayLayout';
import {
  createFrameTimeSampler,
  formatPerfSummaryLog,
  isPerfSampleEnabled,
  readPerfLoadKind,
  summarizeFrameSample,
  type FrameSampleSummary,
} from '../perf';

function perfNowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export interface CanonicalReplayPlayerProps {
  readonly result: ConfirmedFightResult;
  readonly autoPlay?: boolean;
  readonly muted?: boolean;
  /** Independent music channel (default true). Master mute still wins. */
  readonly musicEnabled?: boolean;
  /** Independent effects channel (default true). Master mute still wins. */
  readonly effectsEnabled?: boolean;
  /** Effective reduced-motion preference from shell (force ∪ OS). */
  readonly reducedMotion?: boolean;
  /** When false, hide local Play/Replay buttons (shell owns transport). */
  readonly showLocalControls?: boolean;
  /**
   * `arenaFirst` (D1): full-bleed stage, no below-stage HP/progress/result chrome.
   * Shell overlays HUD / mute / bottom band. `classic` keeps legacy chrome.
   */
  readonly layoutMode?: 'classic' | 'arenaFirst';
  readonly onFinished?: () => void;
  readonly onPlaybackChange?: (state: PlaybackUiState) => void;
  /**
   * Fired when an FX family cue is spawned from a recorded animation command.
   * Design-capture uses this for per-family still holds — never invents FX.
   */
  readonly onFxCue?: (family: ArenaFxFamily) => void;
  /** Fired after each applied animation command (Fight View call-outs). */
  readonly onCommandApplied?: (
    cmd: AnimationCommand,
    presentation: ReplayPresentationState,
  ) => void;
  /**
   * Fired after a seek (or start-at-end mount) jumps the presentation without
   * playing the skipped commands. `skipped` is the queue prefix now applied.
   */
  readonly onSeeked?: (
    presentation: ReplayPresentationState,
    skipped: readonly AnimationCommand[],
  ) => void;
  /**
   * `end` mounts on the final frame, paused (e.g. returning to the Result
   * overlay from Ranking). Read once per replay load; `autoPlay` is ignored.
   */
  readonly initialPosition?: 'start' | 'end';
  /**
   * Design-capture: seek once after load to this queue fraction (0–1), paused.
   * Ignored when `initialPosition` is `end`.
   */
  readonly initialSeekProgress?: number;
  /** Optional overlay rendered above the arena (HUD / mute / back). */
  readonly arenaOverlay?: React.ReactNode;
  readonly testID?: string;
}

export type CanonicalReplayPlayerHandle = {
  togglePlay: () => void;
  play: () => void;
  pause: () => void;
  replay: () => void;
  /** Jump to a fraction (0–1) of the command queue; keeps play/pause state. */
  seekToProgress: (progress: number) => void;
  /** Playback rate multiplier for command dwell (1 = recorded timing). */
  setSpeed: (speed: number) => void;
  playUiTap: () => void;
  /** Result/Customise UI cues (newRecord / xpTick / equip / select). */
  playCue: (id: TrialAudioUiCueId, options?: PlayCueOptions) => void;
  getPlaybackState: () => PlaybackUiState;
  /** Present only when `EXPO_PUBLIC_PERF_SAMPLE=1`; otherwise returns null. */
  getPerfSummary: () => FrameSampleSummary | null;
};

export const CanonicalReplayPlayer = forwardRef<
  CanonicalReplayPlayerHandle,
  CanonicalReplayPlayerProps
>(function CanonicalReplayPlayer(
  {
    result,
    autoPlay = true,
    muted = false,
    musicEnabled = true,
    effectsEnabled = true,
    reducedMotion: reducedMotionProp,
    showLocalControls = true,
    layoutMode = 'classic',
    onFinished,
    onPlaybackChange,
    onFxCue,
    onCommandApplied,
    onSeeked,
    initialPosition = 'start',
    initialSeekProgress,
    arenaOverlay,
    testID = 'canonical-replay-player',
  },
  ref,
) {
  const arenaFirst = layoutMode === 'arenaFirst';
  const placement = useMemo(() => startPlacement(), []);
  // Start at 0×0 so Play-ready waits for a real onLayout, not a placeholder box.
  const [stageBox, setStageBox] = useState({ width: 0, height: 0 });
  const fit = useMemo(() => {
    const w = Math.max(stageBox.width, 1);
    const h = Math.max(stageBox.height, 1);
    // D1 Fight View: cover so backdrop/floor fill the stage with no graphite strips.
    return arenaFirst ? coverSceneToViewport(w, h) : fitSceneToViewport(w, h);
  }, [arenaFirst, stageBox.height, stageBox.width]);

  const nearFighter = result.replay.fighters[0];
  const farFighter = result.replay.fighters[1];
  // Stored sealed builds drive assembler — never scene paintAlias.
  const nearLoadout = useMemo(
    () => assemblerLoadoutFromBuild(result.builds.attacker),
    [result.builds.attacker],
  );
  const farLoadout = useMemo(
    () => assemblerLoadoutFromBuild(result.builds.defender),
    [result.builds.defender],
  );

  const maxHp = useMemo(
    () => ({ near: nearFighter.hp, far: farFighter.hp }),
    [farFighter.hp, nearFighter.hp],
  );

  const media = useMemo(() => resolvePlaybackMedia(result), [result]);

  const [presentation, setPresentation] = useState<ReplayPresentationState>(() =>
    initialPresentationState(nearFighter.characterId, farFighter.characterId),
  );
  const [fxCues, setFxCues] = useState<ActiveFxCue[]>([]);
  const [osReducedMotion, setOsReducedMotion] = useState(false);
  const playbackRef = useRef<PlaybackController | null>(null);
  const waitUntilRef = useRef(0);
  const cueSeqRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const speedRef = useRef(1);
  const initialPositionRef = useRef(initialPosition);
  const initialSeekProgressRef = useRef(initialSeekProgress);
  const presentationRef = useRef(presentation);
  presentationRef.current = presentation;
  const perfEnabled = isPerfSampleEnabled();
  const perfLoadKind = readPerfLoadKind();
  const perfSamplerRef = useRef(perfEnabled ? createFrameTimeSampler() : null);
  const perfSummaryRef = useRef<FrameSampleSummary | null>(null);
  const perfPlayReadyMarkedRef = useRef(false);

  const reducedMotion = reducedMotionProp ?? osReducedMotion;
  const queue = useMemo(
    () => compileAnimationQueue(result.replay, { reducedMotion }),
    [reducedMotion, result.replay],
  );
  const [playbackUi, setPlaybackUi] = useState<PlaybackUiState>(() =>
    initialPlaybackUi(queue.length),
  );
  const playbackUiRef = useRef(playbackUi);
  playbackUiRef.current = playbackUi;

  useEffect(() => {
    if (!perfEnabled || !perfSamplerRef.current) return;
    perfSamplerRef.current.markLoadStart(perfNowMs());
    perfPlayReadyMarkedRef.current = false;
  }, [perfEnabled, result.replay.checksum]);

  useEffect(() => {
    if (!perfEnabled || !perfSamplerRef.current || perfPlayReadyMarkedRef.current) return;
    // Require a measured layout (positive box from onLayout) + assets, re-armed per checksum.
    if (!media.assetsAvailable || stageBox.width <= 0 || stageBox.height <= 0) return;
    perfSamplerRef.current.markPlayReady(perfNowMs());
    perfPlayReadyMarkedRef.current = true;
  }, [perfEnabled, media.assetsAvailable, result.replay.checksum, stageBox.height, stageBox.width]);

  // C4 capture: layered Repair Yard is ready once assets + measured stage exist.
  const arenaReadyLoggedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!media.assetsAvailable || stageBox.width <= 0 || stageBox.height <= 0) return;
    const key = result.replay.checksum;
    if (arenaReadyLoggedRef.current === key) return;
    arenaReadyLoggedRef.current = key;
    console.log(formatArenaReadyLog());
  }, [media.assetsAvailable, result.replay.checksum, stageBox.height, stageBox.width]);

  const trialAudio = useTrialReplayAudio({
    muted,
    musicEnabled,
    effectsEnabled,
    playing: playbackUi.playing,
    enabled: media.assetsAvailable,
    attackerId: nearFighter.characterId,
    defenderId: farFighter.characterId,
    builds: result.builds,
  });

  const emitPlayback = useCallback(
    (next: PlaybackUiState) => {
      // Sync the ref immediately so same-tick pause/resume (e.g. FX capture hold)
      // is visible before the next emitPlayback in this rAF tick.
      const { state } = emitPlaybackUi(playbackUiRef, next);
      setPlaybackUi(state);
      onPlaybackChange?.(state);
    },
    [onPlaybackChange],
  );

  useEffect(() => {
    if (reducedMotionProp !== undefined) return;
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => {
        if (mounted) setOsReducedMotion(Boolean(v));
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v: boolean) => {
      setOsReducedMotion(Boolean(v));
    });
    return () => {
      mounted = false;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (sub as any)?.remove?.();
    };
  }, [reducedMotionProp]);

  const resetPlayback = useCallback(
    (startPlaying: boolean) => {
      playbackRef.current = new PlaybackController(queue);
      cueSeqRef.current = 0;
      waitUntilRef.current = 0;
      const initial = initialPresentationState(nearFighter.characterId, farFighter.characterId);
      presentationRef.current = initial;
      setPresentation(initial);
      setFxCues([]);
      try {
        trialAudio.reset();
      } catch {
        // Audio must never block replay reset.
      }
      // Mid-play Replay must start a fresh sample — do not merge partial runs.
      if (perfSamplerRef.current) {
        perfSummaryRef.current = null;
        if (startPlaying) {
          perfSamplerRef.current.markPlaybackStart(perfNowMs());
        } else {
          perfSamplerRef.current.pauseSampling();
        }
      }
      const next = startPlaying ? restartState(queue.length) : initialPlaybackUi(queue.length);
      emitPlayback(next);
    },
    [emitPlayback, farFighter.characterId, nearFighter.characterId, queue, trialAudio.reset],
  );

  const seekTo = useCallback(
    (index: number, playing: boolean) => {
      const { presentation: jumped, cueSeq } = presentationAtIndex(
        queue,
        index,
        { nearId: nearFighter.characterId, farId: farFighter.characterId },
        maxHp,
      );
      const pb = new PlaybackController(queue);
      while (pb.position < cueSeq) pb.advance();
      playbackRef.current = pb;
      cueSeqRef.current = cueSeq;
      waitUntilRef.current = 0;
      presentationRef.current = jumped;
      setPresentation(jumped);
      setFxCues([]);
      emitPlayback({
        ...playbackUiAfterAdvance(playbackUiRef.current, cueSeq),
        playing: playing && cueSeq < queue.length,
      });
      try {
        onSeeked?.(jumped, queue.slice(0, cueSeq));
      } catch {
        // Shell hooks must never break playback.
      }
    },
    [emitPlayback, farFighter.characterId, maxHp, nearFighter.characterId, onSeeked, queue],
  );

  useEffect(() => {
    if (initialPositionRef.current === 'end') {
      seekTo(queue.length, false);
      return;
    }
    const seekProgress = initialSeekProgressRef.current;
    if (typeof seekProgress === 'number' && Number.isFinite(seekProgress)) {
      resetPlayback(false);
      seekTo(commandIndexForProgress(seekProgress, queue.length), false);
      return;
    }
    resetPlayback(autoPlay);
    // seekTo is omitted: its identity tracks onSeeked, and only a new replay / queue may reload.
  }, [autoPlay, resetPlayback, result.replay.checksum, seekTo]);

  const contact = provisionalContactPoint(placement.near, placement.far);

  const pushFxFromState = useCallback(
    (state: ReplayPresentationState) => {
      const next: ActiveFxCue[] = state.activeFx.map((fx) => {
        if (fx.targetSlot === 'contact') {
          return { id: fx.cueKey, family: fx.family, x: contact.x, y: contact.y };
        }
        const actor = fx.targetSlot === 'near' ? placement.near : placement.far;
        const mirrorX = fx.family === 'dodge' && actor.facing === 'right';
        return {
          id: fx.cueKey,
          family: fx.family,
          x: actor.groundAnchor.x,
          y: actor.groundAnchor.y - 8,
          mirrorX,
        };
      });
      if (next.length > 0) {
        setFxCues((prev) => [...prev.filter((c) => next.every((n) => n.id !== c.id)), ...next]);
      }
    },
    [contact.x, contact.y, placement.far, placement.near],
  );

  const finishPerfSample = useCallback(
    (now: number) => {
      const sampler = perfSamplerRef.current;
      if (!sampler) return;
      sampler.markPlaybackEnd(now);
      const summary = summarizeFrameSample(sampler.snapshot(), undefined, {
        loadKind: perfLoadKind,
      });
      perfSummaryRef.current = summary;
      const envelope = result.label === 'CONFIRMED' ? 'live_sealed' : 'dev_fixture';
      console.log(
        formatPerfSummaryLog(summary, {
          envelope,
          muted,
          reducedMotion,
        }),
      );
    },
    [muted, perfLoadKind, reducedMotion, result.label],
  );

  useEffect(() => {
    if (!playbackUi.playing || !media.assetsAvailable) return;

    const sampler = perfSamplerRef.current;
    if (sampler) {
      const snap = sampler.snapshot();
      // Fresh Play→END or post-END Replay: start a new sample.
      // Pause→resume keeps the in-flight sample; pauseSampling cleared the baseline.
      if (snap.startedAtMs === null || snap.endedAtMs !== null) {
        sampler.markPlaybackStart(perfNowMs());
      }
    }

    const tick = (now: number) => {
      sampler?.recordFrame(now);
      const pb = playbackRef.current;
      if (!pb) {
        emitPlayback(
          playbackUiAfterAdvance(
            { ...playbackUiRef.current, playing: false },
            playbackUiRef.current.totalCommands,
          ),
        );
        finishPerfSample(now);
        onFinished?.();
        return;
      }
      // Honor last-command dwell (victory_screen) before onFinished — check wait
      // before finished so the loop is not torn down at KO (APK P0).
      const loopDecision = shouldContinuePlaybackLoopAfterTick({
        finished: pb.finished,
        playing: playbackUiRef.current.playing,
        nowMs: now,
        waitUntilMs: waitUntilRef.current,
      });
      if (loopDecision === 'wait') {
        rafRef.current = requestAnimationFrame(tick);
        return;
      }
      if (loopDecision === 'finish' || loopDecision === 'stop') {
        if (loopDecision === 'finish' || pb.finished) {
          emitPlayback(
            playbackUiAfterAdvance({ ...playbackUiRef.current, playing: false }, pb.total),
          );
          finishPerfSample(now);
          onFinished?.();
        }
        return;
      }
      const cmd = pb.advance();
      if (!cmd) {
        emitPlayback(
          playbackUiAfterAdvance({ ...playbackUiRef.current, playing: false }, pb.total),
        );
        finishPerfSample(now);
        onFinished?.();
        return;
      }
      cueSeqRef.current += 1;
      try {
        trialAudio.onCommand(cmd);
      } catch {
        // Missing/failed audio never desyncs the fight clock.
      }
      const fxFamily = fxFamilyFromAnimationCommand(cmd);
      // Apply presentation + FX cues before onFxCue pause so the frozen peak
      // frame is committed for capture stills (not pose-only / idle).
      const nextPresentation = applyAnimationCommand(
        presentationRef.current,
        cmd,
        cueSeqRef.current,
        maxHp,
      );
      presentationRef.current = nextPresentation;
      setPresentation(nextPresentation);
      pushFxFromState(nextPresentation);
      try {
        onCommandApplied?.(cmd, nextPresentation);
      } catch {
        // Call-out hooks must never break playback.
      }
      // Keep playing true through final-command dwell so this effect is not
      // cleaned up before onFinished (playbackUiAfterAdvance clears playing).
      emitPlayback(playbackUiAfterCommandTick(playbackUiRef.current, pb.position));
      if (fxFamily) {
        try {
          onFxCue?.(fxFamily);
        } catch {
          // Capture hooks must never break playback.
        }
      }
      waitUntilRef.current = now + commandDuration(cmd) / speedRef.current;
      const afterCmd = shouldContinuePlaybackLoopAfterTick({
        finished: pb.finished,
        playing: playbackUiRef.current.playing,
        nowMs: now,
        waitUntilMs: waitUntilRef.current,
      });
      if (afterCmd === 'stop') {
        // FX capture hold (or external pause) mid-fight — do not schedule.
        return;
      }
      if (afterCmd === 'finish') {
        // Zero-duration final command — finish on this tick.
        emitPlayback(
          playbackUiAfterAdvance({ ...playbackUiRef.current, playing: false }, pb.total),
        );
        finishPerfSample(now);
        onFinished?.();
        return;
      }
      // 'wait' (final dwell) or 'advance' — keep the loop alive.
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      // Pausing cancels rAF — drop baseline so resume does not count the pause as a spike.
      sampler?.pauseSampling();
    };
  }, [
    emitPlayback,
    finishPerfSample,
    maxHp,
    media.assetsAvailable,
    onCommandApplied,
    onFinished,
    onFxCue,
    playbackUi.playing,
    pushFxFromState,
    trialAudio.onCommand,
  ]);

  useImperativeHandle(
    ref,
    () => ({
      togglePlay: () => {
        const cur = playbackUiRef.current;
        if (cur.commandIndex >= cur.totalCommands) {
          resetPlayback(true);
          return;
        }
        emitPlayback(togglePlayState(cur));
      },
      play: () => emitPlayback(resumeState(playbackUiRef.current)),
      pause: () => emitPlayback(pauseState(playbackUiRef.current)),
      replay: () => resetPlayback(true),
      seekToProgress: (progress) => {
        const cur = playbackUiRef.current;
        seekTo(commandIndexForProgress(progress, cur.totalCommands), cur.playing);
      },
      setSpeed: (speed) => {
        speedRef.current = Number.isFinite(speed) && speed > 0 ? speed : 1;
      },
      playUiTap: () => {
        try {
          trialAudio.playUiTap();
        } catch {
          // ignore
        }
      },
      playCue: (id, options) => {
        try {
          trialAudio.playCue(id, options);
        } catch {
          // ignore
        }
      },
      getPlaybackState: () => playbackUiRef.current,
      getPerfSummary: () => {
        if (!perfSamplerRef.current) return null;
        return (
          perfSummaryRef.current ??
          summarizeFrameSample(perfSamplerRef.current.snapshot(), undefined, {
            loadKind: perfLoadKind,
          })
        );
      },
    }),
    [emitPlayback, perfLoadKind, resetPlayback, seekTo, trialAudio.playCue, trialAudio.playUiTap],
  );

  const onStageLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) setStageBox({ width, height });
  };

  const sceneScale = fit.scale;
  const playing = playbackUi.playing;

  if (!media.assetsAvailable) {
    return (
      <View testID={testID} style={styles.root}>
        <View style={styles.unavailable} testID={`${testID}-media-unavailable`}>
          <Text style={styles.unavailableTitle}>Historical media unavailable</Text>
          <Text style={styles.unavailableBody}>{media.unavailableReason}</Text>
          <Text style={styles.metaMuted}>
            Stored arena media for this fight is not available in this build.
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View testID={testID} style={[styles.root, arenaFirst ? styles.rootArenaFirst : null]}>
      {/* Flexible stage viewport — measured after chrome reservation via flex. */}
      <View
        style={[styles.stageSlot, arenaFirst ? styles.stageSlotArenaFirst : null]}
        onLayout={onStageLayout}
        testID={`${testID}-stage-slot`}
      >
        <View
          style={[
            styles.stageFrame,
            arenaFirst ? styles.stageFrameArenaFirst : null,
            arenaFirst
              ? { width: '100%', height: '100%' }
              : { width: fit.width, height: fit.height },
          ]}
        >
          <View
            style={
              arenaFirst
                ? {
                    position: 'absolute',
                    left: fit.offsetX,
                    top: fit.offsetY,
                    width: fit.width,
                    height: fit.height,
                  }
                : undefined
            }
          >
            <RepairYardArena
              near={placement.near}
              far={placement.far}
              sceneScale={sceneScale}
              testID={`${testID}-arena`}
            >
              {/*
              overflow visible: whole-hierarchy scaleX:-1 clipped far kit Images on Expo web.
              Facing:'left' uses BotAssembler per-layer mirror (absorbed from F9 1f25ea0).
            */}
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: placement.far.origin.x,
                  top: placement.far.origin.y,
                  width: placement.far.size,
                  height: placement.far.size,
                  overflow: 'visible',
                  zIndex: ENVIRONMENT_LAYER_Z.farActor,
                }}
              >
                <BotAssembler
                  loadout={farLoadout}
                  facing={placement.far.facing}
                  size={placement.far.size}
                  motionPose={presentation.far.motionPose}
                  {...(presentation.far.poseOverride
                    ? { poseOverride: presentation.far.poseOverride }
                    : {})}
                  {...(presentation.far.smearOverlay
                    ? { smearOverlay: presentation.far.smearOverlay }
                    : {})}
                  reducedMotion={reducedMotion}
                  placeholder={false}
                  testID={`${testID}-far`}
                />
              </View>
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: placement.near.origin.x,
                  top: placement.near.origin.y,
                  width: placement.near.size,
                  height: placement.near.size,
                  overflow: 'visible',
                  zIndex: ENVIRONMENT_LAYER_Z.nearActor,
                }}
              >
                <BotAssembler
                  loadout={nearLoadout}
                  facing={placement.near.facing}
                  size={placement.near.size}
                  motionPose={presentation.near.motionPose}
                  {...(presentation.near.poseOverride
                    ? { poseOverride: presentation.near.poseOverride }
                    : {})}
                  {...(presentation.near.smearOverlay
                    ? { smearOverlay: presentation.near.smearOverlay }
                    : {})}
                  reducedMotion={reducedMotion}
                  placeholder={false}
                  testID={`${testID}-near`}
                />
              </View>
              <EventFxLayer
                cues={fxCues}
                reducedMotion={reducedMotion}
                // Freeze peak FX frame for the whole pause / C4 capture hold so
                // stills are not taken after the ~270ms strip has already hidden.
                paused={!playbackUi.playing}
              />
              {!arenaFirst && presentation.banner ? (
                <Text style={styles.banner} testID={`${testID}-banner`}>
                  {presentation.banner === nearFighter.characterId
                    ? fighterDisplayName(nearFighter.characterId, result.replay.fighters)
                    : presentation.banner === farFighter.characterId
                      ? fighterDisplayName(farFighter.characterId, result.replay.fighters)
                      : fighterDisplayName(presentation.banner, result.replay.fighters)}
                </Text>
              ) : null}
            </RepairYardArena>
          </View>
          {arenaOverlay}
        </View>
      </View>

      {!arenaFirst ? (
        <View style={styles.hpRow} testID={`${testID}-hp`}>
          <View style={styles.hpBlock}>
            <Text style={styles.hpLabel}>
              {fighterDisplayName(nearFighter.characterId, result.replay.fighters)}
            </Text>
            <View style={styles.hpTrack}>
              <View style={[styles.hpFillNear, { width: `${presentation.hp.near * 100}%` }]} />
            </View>
          </View>
          <View style={styles.hpBlock}>
            <Text style={styles.hpLabel}>
              {fighterDisplayName(farFighter.characterId, result.replay.fighters)}
            </Text>
            <View style={styles.hpTrack}>
              <View style={[styles.hpFillFar, { width: `${presentation.hp.far * 100}%` }]} />
            </View>
          </View>
        </View>
      ) : null}

      {!arenaFirst && showLocalControls ? (
        <View style={styles.controls} testID={`${testID}-controls`}>
          <Pressable
            testID={`${testID}-replay`}
            style={styles.btn}
            onPress={() => resetPlayback(true)}
          >
            <Text style={styles.btnText}>Replay same</Text>
          </Pressable>
          <Pressable
            testID={`${testID}-play`}
            style={styles.btn}
            onPress={() => {
              const cur = playbackUiRef.current;
              if (cur.commandIndex >= cur.totalCommands) {
                resetPlayback(true);
                return;
              }
              emitPlayback(togglePlayState(cur));
            }}
          >
            <Text style={styles.btnText}>{playing ? 'Pause' : 'Play'}</Text>
          </Pressable>
        </View>
      ) : null}

      {!arenaFirst && !showLocalControls ? (
        <View
          style={styles.progressOnly}
          testID={`${testID}-progress`}
          accessibilityValue={{
            now: Math.round(playbackUi.progress * 100),
            min: 0,
            max: 100,
          }}
        >
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${playbackUi.progress * 100}%` }]} />
          </View>
        </View>
      ) : null}

      {!arenaFirst && presentation.showResult ? (
        <View style={styles.resultStrip} testID={`${testID}-inline-result`}>
          <Text style={styles.resultText}>
            {formatOutcomeLine(result.outcome, result.replay.fighters)}
          </Text>
        </View>
      ) : null}
    </View>
  );
});

/** Exported for layout tests — reserved chrome for a typical player composition. */
export function canonicalReplayReservedHeight(showResult: boolean): number {
  return reservedReplayChromeHeight(DEFAULT_REPLAY_CHROME, { showResult });
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: garageTag.graphite,
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingBottom: 8,
    minHeight: 0,
  },
  rootArenaFirst: {
    paddingHorizontal: 0,
    paddingBottom: 0,
    alignItems: 'stretch',
  },
  metaMuted: {
    color: garageTag.steel,
    fontSize: 11,
  },
  stageSlot: {
    flex: 1,
    width: '100%',
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageSlotArenaFirst: {
    alignItems: 'stretch',
    justifyContent: 'flex-start',
  },
  stageFrame: {
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: garageTag.graphite,
  },
  stageFrameArenaFirst: {
    borderWidth: 0,
    flex: 1,
  },
  banner: {
    position: 'absolute',
    top: 24,
    left: 0,
    right: 0,
    textAlign: 'center',
    color: garageTag.cream,
    fontWeight: '800',
    fontSize: 18,
    zIndex: 90,
  },
  hpRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
    flexShrink: 0,
  },
  hpBlock: {
    flex: 1,
    gap: 4,
  },
  hpLabel: {
    color: garageTag.cream,
    fontSize: 12,
    fontWeight: '700',
  },
  hpTrack: {
    height: 10,
    backgroundColor: '#3A4148',
    overflow: 'hidden',
  },
  hpFillNear: {
    height: '100%',
    backgroundColor: garageTag.oxide,
  },
  hpFillFar: {
    height: '100%',
    backgroundColor: garageTag.petrol,
  },
  controls: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
    width: '100%',
    flexShrink: 0,
  },
  progressOnly: {
    width: '100%',
    marginTop: 8,
    flexShrink: 0,
    height: 12,
    justifyContent: 'center',
  },
  progressTrack: {
    height: 8,
    backgroundColor: '#3A4148',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: garageTag.mustard,
  },
  btn: {
    flex: 1,
    paddingVertical: 10,
    backgroundColor: garageTag.mustard,
    borderWidth: 2,
    borderColor: garageTag.graphite,
    alignItems: 'center',
  },
  btnText: {
    fontWeight: '800',
    color: garageTag.graphite,
    fontSize: 13,
  },
  resultStrip: {
    marginTop: 8,
    width: '100%',
    padding: 10,
    backgroundColor: garageTag.paper,
    borderWidth: garageTag.outline,
    borderColor: garageTag.graphite,
    borderRadius: garageTag.cutCorner,
    gap: 4,
    flexShrink: 0,
  },
  resultText: {
    color: garageTag.graphite,
    fontWeight: '800',
    fontSize: 16,
  },
  unavailable: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    padding: 16,
    gap: 8,
    backgroundColor: garageTag.paper,
    borderWidth: garageTag.outline,
    borderColor: garageTag.graphite,
    borderRadius: garageTag.cutCorner,
  },
  unavailableTitle: {
    color: garageTag.error,
    fontWeight: '900',
    fontSize: 16,
  },
  unavailableBody: {
    color: garageTag.graphite,
    fontWeight: '700',
    fontSize: 13,
    lineHeight: 18,
  },
});
