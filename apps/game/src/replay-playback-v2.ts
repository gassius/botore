/**
 * combat-v2 replay → animation queue (ENG-5).
 */
import { type BattleEventV2, type BattleReplayV2, validateReplayV2 } from '@botore/replay';
import type { KitWeaponKind } from './assembler/workshopFrameTypes';
import {
  defeatCaptureBeatIndex,
  expandWeaponSequence,
  hitStopFrames,
  type FightTimelineBeat,
} from './fight/a2FightTimeline';
import { expandCombatV2Clip } from './fight/combatV2Timeline';
import type { AnimationCommand } from './replay-playback';
import { pushBeats, pushMotionBeat } from './replay-playback-shared';

const KIT_WEAPONS: readonly KitWeaponKind[] = [
  'sword',
  'axe',
  'dagger',
  'mace',
  'hammer',
  'spear',
  'shield',
];

function weaponKindForV2(replay: BattleReplayV2, characterId: string): KitWeaponKind {
  const fighter = replay.fighters.find((f) => f.characterId === characterId);
  const kind = fighter?.weaponKind;
  if (kind && (KIT_WEAPONS as readonly string[]).includes(kind)) {
    return kind as KitWeaponKind;
  }
  return 'sword';
}

function opponentOf(replay: BattleReplayV2, actorId: string): string | null {
  const ids = replay.fighters.map((f) => f.characterId);
  return ids.find((id) => id !== actorId) ?? null;
}

function maxEnergyFor(replay: BattleReplayV2, characterId: string): number {
  const started = replay.events.find((e) => e.type === 'battle_started');
  if (!started || started.type !== 'battle_started') {
    const f = replay.fighters.find((x) => x.characterId === characterId);
    return f?.energy ?? 0;
  }
  if (characterId === started.attacker) return started.attackerMaxEnergy;
  if (characterId === started.defender) return started.defenderMaxEnergy;
  const f = replay.fighters.find((x) => x.characterId === characterId);
  return f?.energy ?? 0;
}

function tiredFromEnergy(energy: number, maxEnergy: number): boolean {
  return maxEnergy > 0 && energy * 100 < 30 * maxEnergy;
}

function pushHudSync(
  queue: AnimationCommand[],
  actor: string,
  patch: {
    readonly energy: number;
    readonly maxEnergy: number;
    readonly shaken: number;
  },
): void {
  queue.push({
    kind: 'hud_sync',
    actor,
    energy: patch.energy,
    maxEnergy: patch.maxEnergy,
    shaken: patch.shaken,
    tired: tiredFromEnergy(patch.energy, patch.maxEnergy),
  });
}

function attackOutcomeIndex(
  events: readonly BattleEventV2[],
  fromIndex: number,
): { readonly kind: 'damage' | 'avoided' | 'none'; readonly index: number } {
  for (let i = fromIndex + 1; i < events.length; i += 1) {
    const ev = events[i]!;
    if (ev.type === 'damage_applied') return { kind: 'damage', index: i };
    if (ev.type === 'avoided') return { kind: 'avoided', index: i };
    if (
      ev.type === 'attack_selected' ||
      ev.type === 'turn_started' ||
      ev.type === 'character_defeated' ||
      ev.type === 'battle_ended'
    ) {
      break;
    }
  }
  return { kind: 'none', index: -1 };
}

function pushCombatV2Beats(
  queue: AnimationCommand[],
  actor: string,
  beats: readonly FightTimelineBeat[],
  extras: Parameters<typeof pushBeats>[3] = {},
): void {
  pushBeats(queue, actor, beats, extras);
}

export function compileAnimationQueueV2(
  rawReplay: unknown,
  opts: { readonly reducedMotion?: boolean } = {},
): AnimationCommand[] {
  const replay = validateReplayV2(rawReplay);
  const queue: AnimationCommand[] = [];
  const reducedMotion = Boolean(opts.reducedMotion);
  const consumed = new Set<number>();
  const events = replay.events;

  const started = events[0];
  if (started?.type === 'battle_started') {
    queue.push({
      kind: 'show_battle',
      attacker: started.attacker,
      defender: started.defender,
    });
    for (const fighter of replay.fighters) {
      const weapon = weaponKindForV2(replay, fighter.characterId);
      const walk = expandWeaponSequence(weapon, 'walk_in', { reducedMotion });
      pushCombatV2Beats(queue, fighter.characterId, walk);
      queue.push({
        kind: 'motion_beat',
        actor: fighter.characterId,
        poseKey: 'idle',
        frames: 1,
        markers: [],
      });
      const maxE =
        fighter.characterId === started.attacker
          ? started.attackerMaxEnergy
          : started.defenderMaxEnergy;
      pushHudSync(queue, fighter.characterId, {
        energy: maxE,
        maxEnergy: maxE,
        shaken: 0,
      });
    }
  }

  for (let i = 0; i < events.length; i += 1) {
    const ev = events[i]!;
    switch (ev.type) {
      case 'battle_started':
        break;
      case 'turn_started':
        queue.push({ kind: 'turn_banner', actor: ev.actor });
        break;
      case 'attack_selected': {
        const weapon = weaponKindForV2(replay, ev.actor);
        const victimId = opponentOf(replay, ev.actor);
        const outcome = attackOutcomeIndex(events, i);
        const hitConnects = outcome.kind === 'damage';
        const sealedAttack = ev.attack === 'hard' ? 'weapon' : 'basic';
        queue.push({
          kind: 'attack_tag',
          actor: ev.actor,
          attack: sealedAttack,
        });
        pushHudSync(queue, ev.actor, {
          energy: ev.energyAfter,
          maxEnergy: maxEnergyFor(replay, ev.actor),
          shaken: ev.shakenAfter,
        });

        const beats = expandWeaponSequence(weapon, 'attack', {
          hitConnects,
          reducedMotion,
          attack: sealedAttack,
        });
        const attackerStop = hitConnects ? hitStopFrames(weapon) : 0;
        let damageInserted = false;
        let avoidInserted = false;

        for (const beat of beats) {
          const isContact = beat.hitStop || beat.markers.includes('hit');

          if (!damageInserted && outcome.kind === 'damage' && isContact) {
            const dmg = events[outcome.index]!;
            if (dmg.type === 'damage_applied') {
              if (dmg.crit) {
                queue.push({ kind: 'crit_fx', target: dmg.target });
              }
              queue.push({
                kind: 'damage_pop',
                target: dmg.target,
                amount: dmg.amount,
                hpAfter: dmg.targetHpAfter,
                ...(dmg.blocked ? { blocked: true } : {}),
                ...(dmg.crit ? { crit: true } : {}),
                heavy: ev.attack === 'hard',
              });
              pushHudSync(queue, dmg.target, {
                energy: dmg.energyAfter,
                maxEnergy: maxEnergyFor(replay, dmg.target),
                shaken: dmg.shakenAfter,
              });
              if (dmg.blocked && victimId) {
                const blockWeapon = weaponKindForV2(replay, victimId);
                const blockBeats = expandCombatV2Clip(blockWeapon, 'block', {
                  reducedMotion,
                  hitStopFrames: attackerStop,
                });
                pushCombatV2Beats(queue, victimId, blockBeats);
              }
              consumed.add(outcome.index);
              damageInserted = true;
            }
          }

          const victimPoseKey = (() => {
            if (!hitConnects || !victimId) return undefined;
            const dmg = events[outcome.index];
            if (dmg?.type === 'damage_applied' && dmg.blocked) return 'block';
            return 'hit_react';
          })();

          pushMotionBeat(queue, ev.actor, beat, {
            ...(victimId && victimPoseKey === 'hit_react'
              ? { victimId, victimPoseKey: 'hit_react' }
              : {}),
            ...(isContact && hitConnects ? { fxFamily: 'hit' as const } : {}),
          });

          if (!avoidInserted && outcome.kind === 'avoided' && beat.markers.includes('swing')) {
            const avoid = events[outcome.index]!;
            if (avoid.type === 'avoided') {
              const avoidWeapon = weaponKindForV2(replay, avoid.actor);
              const clip = avoid.by === 'reflex' ? 'avoid_reflex' : 'avoid_dodge';
              const avoidBeats = expandCombatV2Clip(avoidWeapon, clip, { reducedMotion });
              pushCombatV2Beats(
                queue,
                avoid.actor,
                avoidBeats,
                avoid.by === 'dodge' ? { fxOnFirst: 'dodge' } : {},
              );
              queue.push({
                kind: 'combat_callout',
                headline: avoid.by === 'reflex' ? 'REFLEX!' : 'DODGED',
                detail:
                  avoid.by === 'reflex' ? 'Reflex save — attack avoided' : 'Hard attack dodged',
                actor: avoid.actor,
              });
              consumed.add(outcome.index);
              avoidInserted = true;
            }
          }
        }

        if (hitConnects && outcome.index >= 0) {
          const dmg = events[outcome.index];
          if (dmg?.type === 'damage_applied' && !dmg.blocked) {
            const victimWeapon = weaponKindForV2(replay, dmg.target);
            const shakenBeats = expandCombatV2Clip(victimWeapon, 'shaken', { reducedMotion });
            if (shakenBeats.length > 0) {
              pushCombatV2Beats(queue, dmg.target, shakenBeats);
            }
          }
        }
        break;
      }
      case 'avoided': {
        if (consumed.has(i)) break;
        const avoidWeapon = weaponKindForV2(replay, ev.actor);
        const clip = ev.by === 'reflex' ? 'avoid_reflex' : 'avoid_dodge';
        const avoidBeats = expandCombatV2Clip(avoidWeapon, clip, { reducedMotion });
        pushCombatV2Beats(
          queue,
          ev.actor,
          avoidBeats,
          ev.by === 'dodge' ? { fxOnFirst: 'dodge' } : {},
        );
        break;
      }
      case 'damage_applied':
        if (consumed.has(i)) break;
        queue.push({
          kind: 'damage_pop',
          target: ev.target,
          amount: ev.amount,
          hpAfter: ev.targetHpAfter,
          ...(ev.blocked ? { blocked: true } : {}),
          ...(ev.crit ? { crit: true } : {}),
        });
        pushHudSync(queue, ev.target, {
          energy: ev.energyAfter,
          maxEnergy: maxEnergyFor(replay, ev.target),
          shaken: ev.shakenAfter,
        });
        break;
      case 'status_changed': {
        const weapon = weaponKindForV2(replay, ev.actor);
        if (ev.status === 'tired') {
          const clip = ev.on ? 'tired_in' : 'tired_out';
          const tiredBeats = expandCombatV2Clip(weapon, clip, { reducedMotion });
          pushCombatV2Beats(queue, ev.actor, tiredBeats);
          if (ev.on) {
            const idle = expandCombatV2Clip(weapon, 'tired_idle', { reducedMotion });
            pushCombatV2Beats(queue, ev.actor, idle);
          } else {
            queue.push({
              kind: 'motion_beat',
              actor: ev.actor,
              poseKey: 'idle',
              frames: 1,
              markers: [],
            });
          }
        }
        break;
      }
      case 'character_defeated': {
        const weapon = weaponKindForV2(replay, ev.characterId);
        const beats = expandWeaponSequence(weapon, 'knockout', { reducedMotion });
        const defeatFxAt = defeatCaptureBeatIndex(beats);
        beats.forEach((beat, index) => {
          pushMotionBeat(queue, ev.characterId, beat, {
            ...(index === defeatFxAt ? { fxFamily: 'defeat' as const } : {}),
          });
        });
        break;
      }
      case 'battle_ended':
        queue.push({ kind: 'victory_screen', winner: ev.winner });
        break;
    }
  }
  return queue;
}
