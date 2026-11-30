/** Headless-safe replay helpers. UI player: `./CanonicalReplayPlayer`. */
export {
  confirmedResultFromDevReplay,
  confirmedResultFromFightResponse,
  confirmedResultFromFightSuccess,
  ConfirmedResultIntegrityError,
  fighterDisplayName,
  formatOutcomeLine,
  resolvePlaybackMedia,
  validateSealedReplay,
} from './confirmedResult';
export type {
  ConfirmedFightResult,
  HistoricalMediaVersions,
  PlaybackMediaResolution,
  ResultSource,
} from './confirmedResult';
export { loadDevGoldenConfirmedResult, replayIdentityFingerprint } from './loadDevReplay';
export { applyAnimationCommand, initialPresentationState, normalizeHpAfter } from './playbackState';
export type { ReplayPresentationState } from './playbackState';
export {
  assemblerLoadoutFromBuild,
  loadoutFromFighter,
  sealedBuildsForDevReplay,
  weaponIdFromKind,
} from './fighterLoadout';
export type { SealedBotBuild, SealedFightBuilds } from './fighterLoadout';
export {
  isServerPlaybackReady,
  resolveFirstRunConfirmedResult,
  resolveSessionConfirmedResult,
  tryConfirmedResultFromFight,
} from './resolveSessionResult';
export type { FirstRunResultBlockReason, FirstRunResultResolution } from './serverPlayback';
export {
  emitPlaybackUi,
  initialPlaybackUi,
  pauseState,
  playbackUiAfterAdvance,
  playbackUiAfterCommandTick,
  progressFromPosition,
  restartState,
  resumeState,
  shouldContinuePlaybackLoopAfterTick,
  togglePlayState,
} from './playbackControl';
export type { PlaybackLoopTickDecision, PlaybackUiState } from './playbackControl';
export {
  DEFAULT_REPLAY_CHROME,
  replayContentFits,
  reservedReplayChromeHeight,
  stageViewportFromPlayer,
} from './replayLayout';
export {
  FX_CAPTURE_FAMILIES,
  FX_CAPTURE_HOLD_MS,
  FX_CAPTURE_HOLD_SETTLE_MS,
  FX_CAPTURE_IDLE_BEFORE_PLAY_MS,
  completeFxCaptureHold,
  countFxEvents,
  countFxEventsFromReplay,
  eventsFromFightReplay,
  formatArenaReadyLog,
  formatFxCaptureLog,
  formatReplayIdleLog,
  formatReplayPlayLog,
  fxFamilyFromAnimationCommand,
  initialFxCaptureHoldState,
  noteFxCaptureCue,
} from './fxCaptureHold';
export type { FxCaptureFamily, FxCaptureHoldState } from './fxCaptureHold';
// UI: import FightResultContent / CanonicalReplayPlayer from their files (RN).
