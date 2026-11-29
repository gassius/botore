import type { FightTimelineBeat } from './fight/a2FightTimeline';
import type { AnimationCommand } from './replay-playback';

export function pushMotionBeat(
  queue: AnimationCommand[],
  actor: string,
  beat: FightTimelineBeat,
  extras: {
    readonly victimId?: string;
    readonly victimPoseKey?: string;
    readonly fxFamily?: 'hit' | 'dodge' | 'defeat' | 'crit';
  } = {},
): void {
  const hitContact = beat.hitStop || (beat.markers.includes('hit') && extras.victimId != null);
  const victimId = hitContact ? extras.victimId : undefined;
  const victimPoseKey = hitContact ? extras.victimPoseKey : undefined;
  queue.push({
    kind: 'motion_beat',
    actor,
    poseKey: beat.poseKey,
    frames: beat.frames,
    markers: beat.markers,
    ...(beat.hitStop ? { hitStop: true } : {}),
    ...(beat.pose ? { pose: beat.pose } : {}),
    ...(beat.smear ? { smear: beat.smear } : {}),
    ...(victimId ? { victimId } : {}),
    ...(victimPoseKey ? { victimPoseKey } : {}),
    ...(extras.fxFamily ? { fxFamily: extras.fxFamily } : {}),
  });
}

export function pushBeats(
  queue: AnimationCommand[],
  actor: string,
  beats: readonly FightTimelineBeat[],
  extras: {
    readonly victimId?: string;
    readonly victimPoseKey?: string;
    readonly fxOnFirst?: 'hit' | 'dodge' | 'defeat' | 'crit';
  } = {},
): void {
  beats.forEach((beat, index) => {
    pushMotionBeat(queue, actor, beat, {
      ...(extras.victimId ? { victimId: extras.victimId } : {}),
      ...(extras.victimPoseKey ? { victimPoseKey: extras.victimPoseKey } : {}),
      ...(index === 0 && extras.fxOnFirst ? { fxFamily: extras.fxOnFirst } : {}),
    });
  });
}
