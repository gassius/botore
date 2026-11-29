/**
 * UX-4 arena floats over the defender — driven only by recorded commands.
 */
import type { AnimationCommand } from '../replay-playback';

export type ArenaFloatCue = {
  readonly slot: 'near' | 'far';
  /** UX-4 headline (BLOCKED, CRITICAL HIT, REFLEX!, DODGED, …). */
  readonly headline?: string;
  readonly damage?: number;
};

function slotForCharacter(characterId: string, nearId: string, farId: string): 'near' | 'far' {
  return characterId === nearId ? 'near' : characterId === farId ? 'far' : 'far';
}

export function arenaFloatFromCommand(
  cmd: AnimationCommand,
  ids: { readonly nearId: string; readonly farId: string },
): ArenaFloatCue | null {
  switch (cmd.kind) {
    case 'damage_pop': {
      const slot = slotForCharacter(cmd.target, ids.nearId, ids.farId);
      if (cmd.blocked) {
        return { slot, headline: 'BLOCKED' };
      }
      if (cmd.crit) {
        return { slot, headline: 'CRITICAL HIT', damage: cmd.amount };
      }
      if (cmd.amount > 0) {
        return { slot, damage: cmd.amount };
      }
      return null;
    }
    case 'combat_callout': {
      if (!cmd.actor) return null;
      const slot = slotForCharacter(cmd.actor, ids.nearId, ids.farId);
      return { slot, headline: cmd.headline };
    }
    default:
      return null;
  }
}
