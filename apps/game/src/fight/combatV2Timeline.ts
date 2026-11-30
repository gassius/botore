/**
 * Expand ART-2 combat-v2 clips into frame beats (30 fps, same contract as A2).
 */
import {
  combatV2Clip,
  combatV2ReducedMotionFrame,
  hasCombatV2Clips,
  type CombatV2ClipName,
} from '../assembler/workshopFrameCombatV2Clips';
import type { KitPoseEntry, KitWeaponKind } from '../assembler/workshopFrameTypes';
import type { FightAudioMarker, FightTimelineBeat } from './a2FightTimeline';
import { A2_FPS, framesToMs } from './a2FightTimeline';

export type ExpandCombatV2Options = {
  readonly reducedMotion?: boolean;
  /** Block clip: freeze victim + attacker on attacker's hit-stop at contact. */
  readonly hitStopFrames?: number;
};

function poseKeyFromLabel(label: string, lastKey: string): string {
  if (label.startsWith('key:')) return label.slice(4);
  if (label.startsWith('breakdown:')) return label.slice('breakdown:'.length);
  if (label === 'inbetween' || label === 'hold') return lastKey || 'idle';
  return lastKey || 'idle';
}

export function expandCombatV2Clip(
  weapon: KitWeaponKind,
  name: CombatV2ClipName,
  opts: ExpandCombatV2Options = {},
): FightTimelineBeat[] {
  if (!hasCombatV2Clips()) return [];
  const clip = combatV2Clip(weapon, name);
  if (!clip?.frames?.length) return [];

  const reduced = Boolean(opts.reducedMotion);
  if (reduced) {
    const pose = combatV2ReducedMotionFrame(weapon, name);
    if (pose) {
      return [
        {
          poseKey: name,
          frames: Math.max(1, clip.frames.length),
          ease: 'hold',
          hitStop: false,
          markers: [],
          pose,
        },
      ];
    }
  }

  const beats: FightTimelineBeat[] = [];
  const contactFrame =
    typeof clip.events?.contact_frame === 'number' ? clip.events.contact_frame : -1;
  let lastKey = 'idle';
  let sawDodge = false;

  for (let i = 0; i < clip.meta.length; i += 1) {
    const meta = clip.meta[i]!;
    const poseKey = poseKeyFromLabel(meta.label, lastKey);
    if (meta.label.startsWith('key:')) lastKey = poseKey;

    const markers: FightAudioMarker[] = [];
    if (name === 'avoid_dodge' && poseKey === 'sidestep' && !sawDodge) {
      markers.push('dodge');
      sawDodge = true;
    }
    if (name === 'avoid_reflex' && poseKey === 'snap' && !sawDodge) {
      markers.push('dodge');
      sawDodge = true;
    }

    const hitStop =
      name === 'block' && i === contactFrame && (opts.hitStopFrames ?? 0) > 0
        ? true
        : Boolean(meta.hit_stop);

    beats.push({
      poseKey,
      frames: 1,
      ease: meta.ease_in ?? 'linear',
      hitStop,
      markers,
      ...(clip.frames[i] ? { pose: clip.frames[i] as KitPoseEntry } : {}),
    });
  }

  return beats;
}

export function combatV2ClipDurationMs(
  weapon: KitWeaponKind,
  name: CombatV2ClipName,
  opts: ExpandCombatV2Options = {},
): number {
  const beats = expandCombatV2Clip(weapon, name, opts);
  const frames = beats.reduce((sum, b) => sum + b.frames, 0);
  return framesToMs(frames, A2_FPS);
}

export { A2_FPS, framesToMs };
