/**
 * Pure mapping from animation commands → presentation state.
 * No client combat decisions; FX families bind only to recorded event kinds.
 */
import type { AnimationCommand } from '../replay-playback';
import { motionPoseFromSealedAttack } from '../assembler/motionPoseMapping';
import { motionPoseFromKitKey, type FightTimelineSmear } from '../fight/a2FightTimeline';
import type { MotionPose } from '../assembler/types';
import type { KitPoseEntry } from '../assembler/workshopFrameTypes';
import type { FxFamily } from '../arena';

export interface FighterPresentation {
  readonly characterId: string;
  readonly motionPose: MotionPose;
  /** Baked clip pose for the current tick (kit-v003.3). */
  readonly poseOverride?: KitPoseEntry;
  /** Attack smear overlay for the current tick. */
  readonly smearOverlay?: FightTimelineSmear;
}

export type FighterHudState = {
  readonly energy: number;
  readonly maxEnergy: number;
  readonly shaken: number;
  readonly tired: boolean;
};

export interface ReplayPresentationState {
  readonly near: FighterPresentation;
  readonly far: FighterPresentation;
  readonly banner: string;
  readonly hp: { readonly near: number; readonly far: number };
  readonly hud: { readonly near: FighterHudState; readonly far: FighterHudState };
  readonly activeFx: readonly {
    readonly family: FxFamily;
    readonly targetSlot: 'near' | 'far' | 'contact';
    readonly cueKey: string;
  }[];
  readonly finished: boolean;
  readonly winnerId: string | null;
  readonly showResult: boolean;
}

const EMPTY_HUD: FighterHudState = {
  energy: 0,
  maxEnergy: 0,
  shaken: 0,
  tired: false,
};

export function initialPresentationState(nearId: string, farId: string): ReplayPresentationState {
  return {
    near: { characterId: nearId, motionPose: 'idle' },
    far: { characterId: farId, motionPose: 'idle' },
    banner: '',
    hp: { near: 1, far: 1 },
    hud: { near: { ...EMPTY_HUD }, far: { ...EMPTY_HUD } },
    activeFx: [],
    finished: false,
    winnerId: null,
    showResult: false,
  };
}

function slotFor(characterId: string, _nearId: string, farId: string): 'near' | 'far' {
  return characterId === farId ? 'far' : 'near';
}

function withPose(
  state: ReplayPresentationState,
  characterId: string,
  pose: MotionPose,
  extras: {
    /** Baked pose for this tick; `null` clears a prior override. */
    readonly poseOverride?: KitPoseEntry | null;
    /** Smear for this tick; `null` clears. */
    readonly smearOverlay?: FightTimelineSmear | null;
  } = {},
): ReplayPresentationState {
  const patch = (fighter: FighterPresentation): FighterPresentation => {
    const poseOverride =
      extras.poseOverride === null ? undefined : (extras.poseOverride ?? fighter.poseOverride);
    const smearOverlay =
      extras.smearOverlay === null ? undefined : (extras.smearOverlay ?? fighter.smearOverlay);
    return {
      characterId: fighter.characterId,
      motionPose: pose,
      ...(poseOverride ? { poseOverride } : {}),
      ...(smearOverlay ? { smearOverlay } : {}),
    };
  };
  if (state.near.characterId === characterId) {
    return { ...state, near: patch(state.near) };
  }
  if (state.far.characterId === characterId) {
    return { ...state, far: patch(state.far) };
  }
  return state;
}

/** Normalize absolute targetHpAfter from sealed replay against starting HP. */
export function normalizeHpAfter(hpAfter: number, maxHp: number): number {
  if (maxHp <= 0) return 0;
  return Math.max(0, Math.min(1, hpAfter / maxHp));
}

/**
 * Presentation after silently applying `queue[0..index)` (scrub / start-at-end).
 * FX are dropped so a jump never fires a stale spark; `cueSeq` is the count applied.
 */
export function presentationAtIndex(
  queue: readonly AnimationCommand[],
  index: number,
  ids: { readonly nearId: string; readonly farId: string },
  maxHp: { readonly near: number; readonly far: number },
): { readonly presentation: ReplayPresentationState; readonly cueSeq: number } {
  const end = Math.max(0, Math.min(queue.length, Math.floor(index)));
  let state = initialPresentationState(ids.nearId, ids.farId);
  for (let i = 0; i < end; i += 1) {
    state = applyAnimationCommand(state, queue[i]!, i + 1, maxHp);
  }
  return { presentation: { ...state, activeFx: [] }, cueSeq: end };
}

/** Command index for a scrub fraction; clamps to [0, total]. */
export function commandIndexForProgress(progress: number, total: number): number {
  if (!Number.isFinite(progress) || total <= 0) return 0;
  return Math.max(0, Math.min(total, Math.round(progress * total)));
}

/**
 * Apply one animation command. Identical command streams → identical states.
 * Hit FX only from damage_pop; dodge FX only from dodge_anim; defeat only from defeat_anim.
 */
export function applyAnimationCommand(
  state: ReplayPresentationState,
  cmd: AnimationCommand,
  cueSeq: number,
  maxHp: { readonly near: number; readonly far: number },
): ReplayPresentationState {
  switch (cmd.kind) {
    case 'show_battle':
      return initialPresentationState(state.near.characterId, state.far.characterId);
    case 'turn_banner':
      return { ...state, banner: cmd.actor, activeFx: [] };
    case 'attack_tag':
      return { ...state, activeFx: [] };
    case 'attack_anim': {
      const pose = motionPoseFromSealedAttack(
        cmd.attack,
        cmd.attack === 'weapon' ? (cmd.heavyPhase ?? 'strike') : 'strike',
      );
      return { ...withPose(state, cmd.actor, pose), activeFx: [] };
    }
    case 'dodge_anim': {
      const slot = slotFor(cmd.actor, state.near.characterId, state.far.characterId);
      return {
        ...withPose(state, cmd.actor, 'dodge'),
        activeFx: [{ family: 'dodge', targetSlot: slot, cueKey: `dodge-${cueSeq}` }],
      };
    }
    case 'damage_pop': {
      const slot = slotFor(cmd.target, state.near.characterId, state.far.characterId);
      const max = slot === 'near' ? maxHp.near : maxHp.far;
      const ratio = normalizeHpAfter(cmd.hpAfter, max);
      const victimPose = cmd.blocked ? 'block' : 'hit';
      return {
        ...withPose(state, cmd.target, victimPose === 'block' ? 'attack' : 'hit', {
          poseOverride: null,
        }),
        hp: slot === 'near' ? { ...state.hp, near: ratio } : { ...state.hp, far: ratio },
        activeFx: [{ family: 'hit', targetSlot: 'contact', cueKey: `hit-${cueSeq}` }],
      };
    }
    case 'hud_sync': {
      const slot = slotFor(cmd.actor, state.near.characterId, state.far.characterId);
      const patch: FighterHudState = {
        energy: cmd.energy,
        maxEnergy: cmd.maxEnergy,
        shaken: cmd.shaken,
        tired: cmd.tired,
      };
      return {
        ...state,
        activeFx: [],
        hud: slot === 'near' ? { ...state.hud, near: patch } : { ...state.hud, far: patch },
      };
    }
    case 'combat_callout':
    case 'crit_fx':
      return {
        ...state,
        activeFx:
          cmd.kind === 'crit_fx'
            ? [{ family: 'crit', targetSlot: 'contact', cueKey: `crit-${cueSeq}` }]
            : state.activeFx,
      };
    case 'defeat_anim': {
      const slot = slotFor(cmd.characterId, state.near.characterId, state.far.characterId);
      return {
        ...withPose(state, cmd.characterId, 'defeat'),
        activeFx: [{ family: 'defeat', targetSlot: slot, cueKey: `defeat-${cueSeq}` }],
      };
    }
    case 'motion_beat': {
      const pose = motionPoseFromKitKey(cmd.poseKey);
      let next = withPose(state, cmd.actor, pose, {
        poseOverride: cmd.pose ?? null,
        smearOverlay: cmd.smear ?? null,
      });
      if (cmd.victimId && cmd.victimPoseKey) {
        next = withPose(next, cmd.victimId, motionPoseFromKitKey(cmd.victimPoseKey), {
          poseOverride: null,
          smearOverlay: null,
        });
      }
      if (cmd.fxFamily === 'hit' || cmd.fxFamily === 'dodge' || cmd.fxFamily === 'defeat') {
        const slot =
          cmd.fxFamily === 'hit'
            ? ('contact' as const)
            : slotFor(cmd.actor, state.near.characterId, state.far.characterId);
        return {
          ...next,
          activeFx: [
            { family: cmd.fxFamily, targetSlot: slot, cueKey: `${cmd.fxFamily}-${cueSeq}` },
          ],
        };
      }
      return { ...next, activeFx: [] };
    }
    case 'victory_screen':
      return {
        ...state,
        activeFx: [],
        finished: true,
        showResult: true,
        winnerId: cmd.winner,
      };
  }
}
