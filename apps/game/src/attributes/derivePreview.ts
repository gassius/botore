/**
 * Client previews via deriveFighterV2 only — no formula copies.
 */
import {
  deriveCore,
  deriveFighterV2,
  EQUIPMENT_PROFILES,
  FRAME_PROFILES,
  type CoreAttributes,
  type FighterSnapshotV2,
  type SecondaryAttributes,
  type StatProfile,
} from '@botore/domain';
import type { LoadoutWeaponKind } from '@botore/domain';
import { CORE_ORDER, SEC_ORDER } from './statLabels';

export type FramePartIds = {
  readonly head: string;
  readonly body: string;
  readonly legs: string;
};

export type EquipmentPartIds = {
  readonly weapon: string;
  readonly arms: string;
};

const STOCK_FRAME: FramePartIds = {
  head: 'head-visor',
  body: 'body-chassis',
  legs: 'legs-stock',
};

function profileFor(partId: string): StatProfile {
  return FRAME_PROFILES[partId] ?? EQUIPMENT_PROFILES[partId] ?? {};
}

export function frameProfiles(parts: FramePartIds): readonly StatProfile[] {
  return [profileFor(parts.body), profileFor(parts.legs), profileFor(parts.head)];
}

export function equipmentProfiles(parts: EquipmentPartIds): readonly StatProfile[] {
  return [profileFor(parts.weapon), profileFor(parts.arms)];
}

export function frameCoreLean(parts: FramePartIds = STOCK_FRAME): CoreAttributes {
  return deriveCore(frameProfiles(parts), { str: 0, spd: 0, agi: 0, sta: 0 });
}

/** Stock frame lean copy for Build step (exact UX-3 string). */
export const STOCK_FRAME_LEAN_COPY =
  'Chassis +1 STR +1 SPD +1 STA  ·  Stock legs +1 SPD +1 AGI  ·  Visor slit +1 AGI';

/** Animation identity only — domain LoadoutWeaponKind is sword|axe|dagger. */
export function weaponKindFromPartId(weaponId: string): LoadoutWeaponKind {
  const id = weaponId.toLowerCase().replace(/-/g, '_');
  if (id.includes('axe') || id.includes('hammer') || id.includes('mace')) return 'axe';
  if (id.includes('dagger')) return 'dagger';
  return 'sword';
}

/**
 * Preview snapshot. quirk=0 for Build/Customise previews (real quirk at create).
 */
export function previewFighterV2(input: {
  readonly characterId?: string;
  readonly displayName?: string;
  readonly free: CoreAttributes;
  readonly frame?: FramePartIds;
  readonly equipment?: EquipmentPartIds;
  readonly quirk?: SecondaryAttributes;
}): FighterSnapshotV2 {
  const frame = input.frame ?? STOCK_FRAME;
  const equipment = input.equipment ?? { weapon: 'weapon-sword', arms: 'arms-stock' };
  const core = deriveCore(frameProfiles(frame), input.free);
  return deriveFighterV2({
    characterId: input.characterId ?? 'preview',
    displayName: input.displayName ?? 'Preview',
    core,
    equipment: equipmentProfiles(equipment),
    weaponKind: weaponKindFromPartId(equipment.weapon),
    quirk: input.quirk ?? { qa: 0, ha: 0, ap: 0, bd: 0, dd: 0, rd: 0 },
  });
}

export function secDeltas(
  before: SecondaryAttributes,
  after: SecondaryAttributes,
): Partial<Record<keyof SecondaryAttributes, number>> {
  const out: Partial<Record<keyof SecondaryAttributes, number>> = {};
  for (const k of SEC_ORDER) {
    const d = after[k] - before[k];
    if (d !== 0) out[k] = d;
  }
  return out;
}

export function coreDeltas(
  before: CoreAttributes,
  after: CoreAttributes,
): Partial<Record<CoreKey, number>> {
  const out: Partial<Record<CoreKey, number>> = {};
  for (const k of CORE_ORDER) {
    const d = after[k] - before[k];
    if (d !== 0) out[k] = d;
  }
  return out;
}

export type CoreKey = import('@botore/domain').CoreKey;

/** Equipment catalogue sec profile for chip display (part's own stats). */
export function equipmentSecProfile(partId: string): Partial<SecondaryAttributes> {
  return EQUIPMENT_PROFILES[partId]?.sec ?? {};
}

/** Frame catalogue core lean for chip display. */
export function frameCoreProfile(partId: string): Partial<CoreAttributes> {
  return FRAME_PROFILES[partId]?.core ?? {};
}

function contributionFromPart(
  slotKind: 'weapon' | 'arms' | 'head' | 'body' | 'legs' | 'paint',
  partId: string,
  key: CoreKey | keyof SecondaryAttributes,
): number {
  if (slotKind === 'weapon' || slotKind === 'arms') {
    const sec = equipmentSecProfile(partId);
    return (
      (sec as Partial<Record<keyof SecondaryAttributes, number>>)[
        key as keyof SecondaryAttributes
      ] ?? 0
    );
  }
  if (slotKind === 'head' || slotKind === 'body' || slotKind === 'legs') {
    const core = frameCoreProfile(partId);
    return (core as Partial<Record<CoreKey, number>>)[key as CoreKey] ?? 0;
  }
  return 0;
}

/**
 * Local preview delta on top of a server-equipped snapshot.
 * `after[k] = base[k] - equippedContrib[k] + pendingContrib[k]`.
 */
export function previewAfterPartSwap<T extends CoreKey | keyof SecondaryAttributes>(
  base: Record<T, number>,
  order: readonly T[],
  slotKind: 'weapon' | 'arms' | 'head' | 'body' | 'legs' | 'paint',
  equippedPartId: string,
  pendingPartId: string,
): Record<T, number> {
  const out = { ...base };
  for (const k of order) {
    const delta =
      contributionFromPart(slotKind, pendingPartId, k) -
      contributionFromPart(slotKind, equippedPartId, k);
    out[k] = base[k] + delta;
  }
  return out;
}

export { STOCK_FRAME };
