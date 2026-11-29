/**
 * ART-2 combat-v2 baked clips (combat-v2-fx-v1.1).
 * Schema matches kit-v003.3 `animation/clips.json`.
 */
import clipsJson from '../../assets/combat-v2-fx-v1.1/animation/clips-combat-v2.json';
import type { KitPoseEntry, KitWeaponKind } from './workshopFrameTypes';
import type { WorkshopFrameClip } from './workshopFrameClips';

export const COMBAT_V2_FX_VERSION = 'combat-v2-fx-v1.1' as const;

export type CombatV2ClipName =
  'block' | 'avoid_dodge' | 'avoid_reflex' | 'tired_idle' | 'tired_in' | 'tired_out' | 'shaken';

type ClipsRoot = {
  readonly version: string;
  readonly fps: number;
  readonly clips: Readonly<
    Record<KitWeaponKind, Readonly<Partial<Record<CombatV2ClipName, WorkshopFrameClip>>>>
  >;
};

export const COMBAT_V2_CLIPS = clipsJson as unknown as ClipsRoot;

export function hasCombatV2Clips(): boolean {
  return (
    COMBAT_V2_CLIPS.version === COMBAT_V2_FX_VERSION &&
    Boolean(COMBAT_V2_CLIPS.clips.sword?.block?.frames?.length)
  );
}

export function combatV2Clip(
  weapon: KitWeaponKind,
  name: CombatV2ClipName,
): WorkshopFrameClip | null {
  return COMBAT_V2_CLIPS.clips[weapon]?.[name] ?? null;
}

export function combatV2ReducedMotionFrame(
  weapon: KitWeaponKind,
  name: CombatV2ClipName,
): KitPoseEntry | null {
  const clip = combatV2Clip(weapon, name);
  if (!clip?.frames?.length) return null;
  const idx = clip.meta.findIndex((m) => m.label.includes('impact') || m.label.includes('snap'));
  const pick = idx >= 0 ? idx : Math.min(1, clip.frames.length - 1);
  return clip.frames[pick] ?? clip.frames[0] ?? null;
}
