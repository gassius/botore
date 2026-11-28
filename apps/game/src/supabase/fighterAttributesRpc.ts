/**
 * ENG-3 / ENG-4 fighter attribute + retune RPC contracts.
 */
import type { CoreAttributes, SecondaryAttributes } from '@botore/domain';

export const GET_FIGHTER_ATTRIBUTES_RPC = 'get_fighter_attributes' as const;
export const RETUNE_OWNED_CHARACTER_RPC = 'retune_owned_character' as const;

export type FighterAttributesRpcOk = {
  readonly ok: true;
  readonly characterId: string;
  readonly rulesVersion: 'combat-v2';
  readonly fightRulesVersion?: string;
  readonly core: CoreAttributes;
  readonly sec: SecondaryAttributes;
  readonly hp: number;
  readonly energy: number;
};

export type FighterAttributesRpcFail = {
  readonly ok: false;
  readonly code?: string;
  readonly message?: string;
};

export type RetuneOwnedCharacterRpcOk = {
  readonly ok: true;
  readonly characterId: string;
  readonly core: CoreAttributes;
  readonly freePoints: CoreAttributes;
  readonly retuneAvailable: false;
};

export type RetuneOwnedCharacterRpcFail = {
  readonly ok: false;
  readonly code?: string;
  readonly message?: string;
};

export type FreePointsRpcJson = {
  readonly str: number;
  readonly spd: number;
  readonly agi: number;
  readonly sta: number;
};

function isCore(value: unknown): value is CoreAttributes {
  if (!value || typeof value !== 'object') return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o.str === 'number' &&
    typeof o.spd === 'number' &&
    typeof o.agi === 'number' &&
    typeof o.sta === 'number'
  );
}

function isSec(value: unknown): value is SecondaryAttributes {
  if (!value || typeof value !== 'object') return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o.qa === 'number' &&
    typeof o.ha === 'number' &&
    typeof o.ap === 'number' &&
    typeof o.bd === 'number' &&
    typeof o.dd === 'number' &&
    typeof o.rd === 'number'
  );
}

/** Parse get_fighter_attributes body; null when absent / unusable (hide panel). */
export function parseFighterAttributesRpc(
  body: unknown,
): FighterAttributesRpcOk | FighterAttributesRpcFail | null {
  if (!body || typeof body !== 'object') return null;
  const o = body as Record<string, unknown>;
  if (o.ok !== true) {
    return {
      ok: false,
      ...(typeof o.code === 'string' ? { code: o.code } : {}),
      ...(typeof o.message === 'string' ? { message: o.message } : {}),
    };
  }
  if (!isCore(o.core) || !isSec(o.sec)) return null;
  if (typeof o.hp !== 'number' || typeof o.energy !== 'number') return null;
  if (typeof o.characterId !== 'string') return null;
  return {
    ok: true,
    characterId: o.characterId,
    rulesVersion: 'combat-v2',
    ...(typeof o.fightRulesVersion === 'string' ? { fightRulesVersion: o.fightRulesVersion } : {}),
    core: o.core,
    sec: o.sec,
    hp: o.hp,
    energy: o.energy,
  };
}
