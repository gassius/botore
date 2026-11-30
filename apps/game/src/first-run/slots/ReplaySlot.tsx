import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  PrimaryButton,
  ScreenChrome,
  ScreenHeader,
  StatusErrorBanner,
  garageTag,
  uiKitAssets,
  GlyphButton,
} from '../../garage-tag';
import { useFightSession } from '../../fight';
import type { ArenaFxFamily } from '../../arena/environmentPin';
import {
  advanceCalloutQueue,
  arenaLocationTagLeft,
  ArenaLocationTag,
  arenaFloatFromCommand,
  calloutFromCommand,
  createOnceHandoff,
  enqueueCallout,
  FightViewArenaFloats,
  FightViewBottomBand,
  type ArenaFloatCue,
  FightViewHud,
  FightViewMuteControl,
  FIGHT_VIEW_HUD_BELOW_INSET,
  FIGHT_VIEW_HUD_BELOW_INSET_V2,
  FIGHT_VIEW_KO_HOLD_MS,
  FIGHT_VIEW_REWATCH_FAST_SPEED,
  initialCalloutQueueState,
  msUntilCalloutAdvance,
  resetCalloutQueue,
  shouldScheduleKoHandoff,
  updateCalloutAttackContext,
  type FightViewCallout,
} from '../../fight-view';
import {
  CanonicalReplayPlayer,
  type CanonicalReplayPlayerHandle,
} from '../../replay/CanonicalReplayPlayer';
import {
  FX_CAPTURE_HOLD_MS,
  FX_CAPTURE_HOLD_SETTLE_MS,
  FX_CAPTURE_IDLE_BEFORE_PLAY_MS,
  completeFxCaptureHold,
  formatFxCaptureLog,
  formatReplayIdleLog,
  formatReplayPlayLog,
  initialFxCaptureHoldState,
  noteFxCaptureCue,
  type FxCaptureHoldState,
} from '../../replay/fxCaptureHold';
import { fighterDisplayName } from '../../replay/confirmedResult';
import { selectedBotFightHeaderName } from '../../fight/selectedBotFightIdentity';
import type { AnimationCommand } from '../../replay-playback';
import type { ReplayPresentationState } from '../../replay/playbackState';
import type { PlaybackUiState } from '../../replay/playbackControl';
import { isDesignCaptureEnabled, isLiveFightCaptureEnabled } from '../../design-capture';
import { peekCaptureIntent } from '../../design-capture/captureIntentState';
import { resolveFirstRunConfirmedResult } from '../../replay/resolveSessionResult';
import { useGarageSession } from '../../garage/LoadoutSessionContext';
import { readSupabasePublicConfig } from '../../garage/auth/supabasePublicConfig';
import {
  combatV2ShieldBlockSeekProgress,
  confirmedResultForResultCapture,
  fetchCurrentBotFightRecord,
  ResultOverlay,
  ResultOverlayBand,
  type BotFightRecordSnapshot,
} from '../../result-overlay';
import { useFirstRun } from '../FirstRunContext';

/**
 * D1 Fight View — arena-first shell.
 * First watch: no back / transport / Continue; KO hold → D2 Result overlay.
 * Rewatch: back re-opens Result overlay; band keeps hit call-outs above replay
 * controls (play/pause, scrub, 2×); mute stays in-arena.
 * Remounting with the overlay already open (back from Ranking) lands on the
 * final frame under a settled Result — no replay from frame 0, no re-run intro.
 */
export function ReplaySlot(): React.ReactElement {
  const {
    goBack,
    goTo,
    muted,
    toggleMute,
    musicEnabled,
    effectsEnabled,
    reducedMotion,
    fightViewMode,
    setFightViewMode,
    showResultOverlay,
    setShowResultOverlay,
    resultCaptureScenario,
  } = useFirstRun();
  const insets = useSafeAreaInsets();
  const { lastFight } = useFightSession();
  const { session, loadout, refreshOwnedBots } = useGarageSession();
  const [botRecord, setBotRecord] = useState<BotFightRecordSnapshot | null>(null);
  const playerRef = useRef<CanonicalReplayPlayerHandle>(null);
  const fxHoldRef = useRef<FxCaptureHoldState>(initialFxCaptureHoldState());
  const fxHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const idlePlayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const koHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const calloutDwellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const calloutQueueRef = useRef(initialCalloutQueueState());
  const attackCtxRef = useRef<{ lastAttackerId: string | null; wasHeavy: boolean }>({
    lastAttackerId: null,
    wasHeavy: false,
  });
  const [arenaFloatCues, setArenaFloatCues] = useState<readonly ArenaFloatCue[]>([]);
  const [callout, setCallout] = useState<FightViewCallout | null>(null);
  const [calloutCount, setCalloutCount] = useState(1);
  const [pendingCount, setPendingCount] = useState(0);
  const [dwellKey, setDwellKey] = useState<number | null>(null);
  const [hp, setHp] = useState({ near: 1, far: 1 });
  const [hudV2, setHudV2] = useState({
    near: { energy: 0, maxEnergy: 0, shaken: 0, tired: false },
    far: { energy: 0, maxEnergy: 0, shaken: 0, tired: false },
  });
  const [mountedOnResult] = useState(() => showResultOverlay);
  const [transport, setTransport] = useState({ playing: false, progress: 0 });
  const [speed, setSpeed] = useState(1);
  const handOffOnceRef = useRef(
    createOnceHandoff(() => {
      setShowResultOverlay(true);
    }),
  );
  const liveCapture = isLiveFightCaptureEnabled();
  const shieldBlockCapture =
    isDesignCaptureEnabled() && resultCaptureScenario === 'combat-v2-shield-block';
  const isRewatch = fightViewMode === 'rewatch';
  const topInset = insets.top;

  const publishCalloutQueue = useCallback(() => {
    const q = calloutQueueRef.current;
    setCallout(q.current?.callout ?? null);
    setCalloutCount(q.current?.count ?? 1);
    setPendingCount(q.pending.length);
    setDwellKey(q.shownAtMs);
  }, []);

  const clearCalloutDwellTimer = useCallback(() => {
    if (calloutDwellTimerRef.current) {
      clearTimeout(calloutDwellTimerRef.current);
      calloutDwellTimerRef.current = null;
    }
  }, []);

  const scheduleCalloutAdvance = useCallback(() => {
    clearCalloutDwellTimer();
    const delay = msUntilCalloutAdvance(calloutQueueRef.current, Date.now());
    if (delay === null) return;
    calloutDwellTimerRef.current = setTimeout(() => {
      calloutDwellTimerRef.current = null;
      const next = advanceCalloutQueue(calloutQueueRef.current, Date.now());
      calloutQueueRef.current = next;
      publishCalloutQueue();
      scheduleCalloutAdvance();
    }, delay);
  }, [clearCalloutDwellTimer, publishCalloutQueue]);

  const resetVisibleCallout = useCallback(() => {
    clearCalloutDwellTimer();
    calloutQueueRef.current = resetCalloutQueue();
    publishCalloutQueue();
  }, [clearCalloutDwellTimer, publishCalloutQueue]);

  // Refresh the once-handoff when overlay setter identity changes.
  useEffect(() => {
    handOffOnceRef.current = createOnceHandoff(() => {
      setShowResultOverlay(true);
    });
  }, [setShowResultOverlay]);

  // Web/native design-capture: `?result=victory|defeat` seeds the same golden
  // sealed replay FightResult uses, so Replay stills are not the guard banner.
  const resolution = useMemo(() => {
    if (isDesignCaptureEnabled() && resultCaptureScenario) {
      return {
        status: 'confirmed' as const,
        confirmed: confirmedResultForResultCapture(resultCaptureScenario),
      };
    }
    return resolveFirstRunConfirmedResult(lastFight);
  }, [lastFight, resultCaptureScenario]);
  const replayChecksum =
    resolution.status === 'confirmed' ? resolution.confirmed.replay.checksum : null;

  useEffect(() => {
    return () => {
      if (fxHoldTimerRef.current) clearTimeout(fxHoldTimerRef.current);
      if (idlePlayTimerRef.current) clearTimeout(idlePlayTimerRef.current);
      if (koHoldTimerRef.current) clearTimeout(koHoldTimerRef.current);
      if (calloutDwellTimerRef.current) clearTimeout(calloutDwellTimerRef.current);
    };
  }, []);

  // First watch: ignore Android hardware back (no leave / confirm).
  // Rewatch: hardware Back re-opens the Result overlay (same as glyph Back).
  useEffect(() => {
    if (!isRewatch) {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
      return () => sub.remove();
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      goBack();
      return true;
    });
    return () => sub.remove();
  }, [isRewatch, goBack]);

  // Rewatch overlay: pause combat audio/playback under the Result card.
  useEffect(() => {
    if (!showResultOverlay) return;
    playerRef.current?.pause();
  }, [showResultOverlay]);

  // Live capture: start paused so CI can still replay-start / arena at idle,
  // then auto-play after a short window (avoids start≡first-hit-hold).
  useEffect(() => {
    if (!liveCapture || !replayChecksum || mountedOnResult) return;
    console.log(formatReplayIdleLog());
    if (idlePlayTimerRef.current) clearTimeout(idlePlayTimerRef.current);
    idlePlayTimerRef.current = setTimeout(() => {
      console.log(formatReplayPlayLog());
      playerRef.current?.play();
    }, FX_CAPTURE_IDLE_BEFORE_PLAY_MS);
    return () => {
      if (idlePlayTimerRef.current) clearTimeout(idlePlayTimerRef.current);
    };
  }, [liveCapture, replayChecksum, mountedOnResult]);

  const onFxCue = useCallback(
    (family: ArenaFxFamily) => {
      if (!liveCapture) return;
      console.log(formatFxCaptureLog(family, 'fire'));
      const { next, shouldHold } = noteFxCaptureCue(fxHoldRef.current, family);
      fxHoldRef.current = next;
      if (!shouldHold) return;
      playerRef.current?.pause();
      if (fxHoldTimerRef.current) clearTimeout(fxHoldTimerRef.current);
      fxHoldTimerRef.current = setTimeout(() => {
        console.log(formatFxCaptureLog(family, 'hold'));
        fxHoldTimerRef.current = setTimeout(() => {
          fxHoldRef.current = completeFxCaptureHold(fxHoldRef.current);
          console.log(formatFxCaptureLog(family, 'resume'));
          playerRef.current?.play();
        }, FX_CAPTURE_HOLD_MS);
      }, FX_CAPTURE_HOLD_SETTLE_MS);
    },
    [liveCapture],
  );

  const onCommandApplied = useCallback(
    (cmd: AnimationCommand, presentation: ReplayPresentationState) => {
      attackCtxRef.current = updateCalloutAttackContext(cmd, attackCtxRef.current);
      const fighters =
        resolution.status === 'confirmed' ? resolution.confirmed.replay.fighters : [];
      // Queue non-null plates with min dwell; KO preempts; null keeps the plate.
      const mapped = calloutFromCommand(cmd, fighters, {
        lastAttackerId: attackCtxRef.current.lastAttackerId,
        wasHeavy: attackCtxRef.current.wasHeavy,
      });
      if (mapped) {
        const next = enqueueCallout(calloutQueueRef.current, mapped, Date.now());
        calloutQueueRef.current = next;
        publishCalloutQueue();
        scheduleCalloutAdvance();
      }
      if (
        resolution.status === 'confirmed' &&
        resolution.confirmed.replay.rulesVersion === 'combat-v2'
      ) {
        const nearId = resolution.confirmed.replay.fighters[0]!.characterId;
        const farId = resolution.confirmed.replay.fighters[1]!.characterId;
        const float = arenaFloatFromCommand(cmd, { nearId, farId });
        if (float) setArenaFloatCues((prev) => [...prev, float]);
      }
      setHp({ near: presentation.hp.near, far: presentation.hp.far });
      if (
        resolution.status === 'confirmed' &&
        resolution.confirmed.replay.rulesVersion === 'combat-v2'
      ) {
        setHudV2({
          near: presentation.hud.near,
          far: presentation.hud.far,
        });
      }
    },
    [resolution, publishCalloutQueue, scheduleCalloutAdvance],
  );

  // Scrub / start-at-end: drop stale plates; HP + attacker context follow the jump.
  const onSeeked = useCallback(
    (presentation: ReplayPresentationState, skipped: readonly AnimationCommand[]) => {
      resetVisibleCallout();
      let ctx: { lastAttackerId: string | null; wasHeavy: boolean } = {
        lastAttackerId: null,
        wasHeavy: false,
      };
      let floats: ArenaFloatCue[] = [];
      if (
        resolution.status === 'confirmed' &&
        resolution.confirmed.replay.rulesVersion === 'combat-v2'
      ) {
        const nearId = resolution.confirmed.replay.fighters[0]!.characterId;
        const farId = resolution.confirmed.replay.fighters[1]!.characterId;
        for (const cmd of skipped) {
          ctx = updateCalloutAttackContext(cmd, ctx);
          const float = arenaFloatFromCommand(cmd, { nearId, farId });
          if (float) floats = [...floats, float];
        }
      } else {
        for (const cmd of skipped) ctx = updateCalloutAttackContext(cmd, ctx);
      }
      attackCtxRef.current = ctx;
      setArenaFloatCues(floats);
      setHp({ near: presentation.hp.near, far: presentation.hp.far });
      setHudV2({
        near: presentation.hud.near,
        far: presentation.hud.far,
      });
    },
    [resetVisibleCallout, resolution],
  );

  const onPlaybackChange = useCallback((state: PlaybackUiState) => {
    setTransport((prev) =>
      prev.playing === state.playing && prev.progress === state.progress
        ? prev
        : { playing: state.playing, progress: state.progress },
    );
  }, []);

  const restartReplay = useCallback(() => {
    playerRef.current?.replay();
    resetVisibleCallout();
    setArenaFloatCues([]);
    setHp({ near: 1, far: 1 });
    attackCtxRef.current = { lastAttackerId: null, wasHeavy: false };
  }, [resetVisibleCallout]);

  const playerInitialSeek = shieldBlockCapture
    ? { initialSeekProgress: combatV2ShieldBlockSeekProgress() }
    : {};

  // E2: when the Result overlay opens, refresh W–L from list_bot_ranking (no invent).
  useEffect(() => {
    if (!showResultOverlay) return;
    const config = readSupabasePublicConfig();
    const token = session?.accessToken;
    if (!config || !token) {
      setBotRecord(null);
      return;
    }
    let cancelled = false;
    void fetchCurrentBotFightRecord({ config, accessToken: token }).then((record) => {
      if (!cancelled) setBotRecord(record);
    });
    return () => {
      cancelled = true;
    };
  }, [showResultOverlay, session?.accessToken]);

  /**
   * D2 — after KO hold on first watch, show Result overlay over the dimmed arena.
   * Rewatch never auto-opens the overlay.
   */
  const onFinished = useCallback(() => {
    if (!shouldScheduleKoHandoff(fightViewMode)) return;
    if (koHoldTimerRef.current) clearTimeout(koHoldTimerRef.current);
    koHoldTimerRef.current = setTimeout(() => {
      handOffOnceRef.current();
    }, FIGHT_VIEW_KO_HOLD_MS);
  }, [fightViewMode]);

  if (resolution.status === 'blocked') {
    return (
      <ScreenChrome
        testID="slot-replay"
        footer={
          <PrimaryButton label="Back to confirm" onPress={goBack} testID="replay-back-blocked" />
        }
      >
        <ScreenHeader title="Fight View" onBack={goBack} />
        <StatusErrorBanner
          title="Server fight required"
          detail={resolution.message}
          testID="replay-blocked"
        />
      </ScreenChrome>
    );
  }

  const confirmed = resolution.confirmed;
  const fighters = confirmed.replay.fighters;
  // BT-272 / PRR M2: near header prefers sealed replay attacker, falls back to Ludus name.
  const nearName = selectedBotFightHeaderName({
    selectedDisplayName: loadout.displayName,
    fighters,
  });
  const farName = fighterDisplayName(fighters[1]?.characterId, fighters);
  // Design-capture `home=hud-v2`: force combat-v2 HUD chrome + fixture energy.
  // Real combat-v2 replays reserve the inset but do not invent energy/TIRED/SHAKEN
  // until ENG-5 feeds event fields.
  const forceHudV2 = isDesignCaptureEnabled() && peekCaptureIntent().homeScenario === 'hud-v2';
  const showCombatV2Hud = forceHudV2 || confirmed.replay.rulesVersion === 'combat-v2';
  const hudBelowInset = showCombatV2Hud
    ? FIGHT_VIEW_HUD_BELOW_INSET_V2
    : FIGHT_VIEW_HUD_BELOW_INSET;
  const captureHudFixture = forceHudV2
    ? {
        near: { energy: 18, maxEnergy: 100, tired: true, shaken: 1 },
        far: { energy: 72, maxEnergy: 100, tired: false, shaken: 0 },
      }
    : null;

  const arenaOverlay = (
    <>
      {!showResultOverlay ? (
        <FightViewHud
          topInset={topInset}
          combatV2={showCombatV2Hud}
          reducedMotion={reducedMotion}
          near={{
            botName: nearName,
            ownerLabel: 'You',
            hp: hp.near,
            fillColor: garageTag.oxide,
            ...(captureHudFixture
              ? captureHudFixture.near
              : showCombatV2Hud
                ? {
                    energy: hudV2.near.energy,
                    maxEnergy: hudV2.near.maxEnergy,
                    shaken: hudV2.near.shaken,
                    tired: hudV2.near.tired,
                  }
                : {}),
          }}
          far={{
            botName: farName,
            hp: hp.far,
            fillColor: garageTag.petrol,
            ...(captureHudFixture
              ? captureHudFixture.far
              : showCombatV2Hud
                ? {
                    energy: hudV2.far.energy,
                    maxEnergy: hudV2.far.maxEnergy,
                    shaken: hudV2.far.shaken,
                    tired: hudV2.far.tired,
                  }
                : {}),
          }}
        />
      ) : null}
      {isRewatch && !showResultOverlay ? (
        <View
          style={[styles.backWrap, { top: topInset + hudBelowInset + 4 }]}
          testID="fight-view-back-wrap"
        >
          <GlyphButton
            source={uiKitAssets.glyphBack}
            accessibilityLabel="Back"
            onPress={() => {
              playerRef.current?.pause();
              setShowResultOverlay(true);
            }}
            testID="fight-view-back"
          />
        </View>
      ) : null}
      {!showResultOverlay ? (
        <FightViewMuteControl
          muted={muted}
          onToggle={() => {
            playerRef.current?.playUiTap();
            toggleMute();
          }}
          testID="fight-view-mute"
        />
      ) : null}
      {!showResultOverlay ? (
        <ArenaLocationTag
          top={topInset + hudBelowInset + 6}
          left={arenaLocationTagLeft(isRewatch)}
        />
      ) : null}
      {!showResultOverlay && showCombatV2Hud ? (
        <FightViewArenaFloats
          cues={arenaFloatCues}
          reducedMotion={reducedMotion || shieldBlockCapture}
          testID="fight-view-arena-floats"
        />
      ) : null}
      {showResultOverlay ? (
        <ResultOverlay
          confirmed={confirmed}
          record={botRecord}
          muted={muted}
          musicEnabled={musicEnabled}
          effectsEnabled={effectsEnabled}
          reducedMotion={reducedMotion}
          skipIntro={mountedOnResult}
          topInset={topInset}
          testID="result-overlay"
        />
      ) : null}
    </>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['left', 'right', 'bottom']} testID="slot-replay">
      <View style={styles.root}>
        <View style={styles.arena} testID="fight-view-arena">
          <CanonicalReplayPlayer
            ref={playerRef}
            result={confirmed}
            muted={muted}
            musicEnabled={musicEnabled}
            effectsEnabled={effectsEnabled}
            reducedMotion={liveCapture ? false : reducedMotion}
            autoPlay={!liveCapture && !shieldBlockCapture}
            initialPosition={mountedOnResult ? 'end' : 'start'}
            {...playerInitialSeek}
            showLocalControls={false}
            layoutMode="arenaFirst"
            arenaOverlay={arenaOverlay}
            onCommandApplied={onCommandApplied}
            onSeeked={onSeeked}
            onPlaybackChange={onPlaybackChange}
            onFinished={onFinished}
            onFxCue={onFxCue}
            testID="slot-replay-player"
          />
        </View>
        <View style={styles.band}>
          {showResultOverlay ? (
            <ResultOverlayBand
              onBackToStable={() => {
                playerRef.current?.playCue('uiConfirm');
                // Ludus W–L lives in ownedBots; refresh after fight so record updates
                // without app restart (PRR M2: no Stable mount refetch).
                void refreshOwnedBots();
                goTo('Stable');
              }}
              onWatchAgain={() => {
                setShowResultOverlay(false);
                setFightViewMode('rewatch');
                playerRef.current?.playUiTap();
                playerRef.current?.setSpeed(1);
                setSpeed(1);
                restartReplay();
              }}
              onRanking={() => {
                playerRef.current?.playUiTap();
                goTo('Ranking');
              }}
              testID="result-overlay-band"
            />
          ) : (
            <FightViewBottomBand
              mode={fightViewMode}
              callout={callout}
              calloutCount={calloutCount}
              pendingCount={pendingCount}
              dwellKey={dwellKey}
              reducedMotion={reducedMotion}
              transport={{
                playing: transport.playing,
                progress: transport.progress,
                speed,
                onTogglePlay: () => {
                  playerRef.current?.playUiTap();
                  if (!transport.playing && transport.progress >= 1) {
                    restartReplay();
                    return;
                  }
                  playerRef.current?.togglePlay();
                },
                onToggleSpeed: () => {
                  playerRef.current?.playUiTap();
                  const next = speed > 1 ? 1 : FIGHT_VIEW_REWATCH_FAST_SPEED;
                  playerRef.current?.setSpeed(next);
                  setSpeed(next);
                },
                onSeek: (progress) => {
                  playerRef.current?.seekToProgress(progress);
                },
              }}
              testID="fight-view-band"
            />
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: garageTag.cream,
  },
  root: {
    flex: 1,
    backgroundColor: garageTag.cream,
  },
  arena: {
    // Takes every pixel above the fixed call-out band (~75%+ on 390×844).
    flex: 1,
    minHeight: 0,
    backgroundColor: garageTag.graphite,
  },
  band: {
    // FightViewBottomBand locks height to FIGHT_VIEW_BAND_CONTENT_HEIGHT;
    // ResultOverlayBand sizes to its actions (E1). No flexGrow cream gap.
    // zIndex/elevation above arena overlay so Back to Ludus / Watch again stay
    // tappable on Android when absolute siblings overlap hit-testing.
    flexGrow: 0,
    flexShrink: 0,
    zIndex: 10,
    elevation: 10,
  },
  backWrap: {
    position: 'absolute',
    left: 10,
    zIndex: 8,
  },
});
