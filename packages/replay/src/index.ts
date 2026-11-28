/**
 * Versioned replay envelope + validation + checksums.
 *
 * PURE PACKAGE. A replay stores the full semantic event stream AND the
 * seed/rules/input versions — a seed alone is never sufficient (see
 * docs/adr/0005-deterministic-replay-storage.md).
 */
import { sha256 } from '@noble/hashes/sha2.js';

/** Current envelope version. Bump on breaking shape changes. */
export const REPLAY_VERSION = 1;

export interface FighterSnapshot {
  readonly characterId: string;
  readonly displayName: string;
  readonly hp: number;
  readonly strength: number;
  readonly agility: number;
  readonly speed: number;
  readonly weaponKind: 'sword' | 'axe' | 'dagger';
  readonly weaponPower: number;
}

/** Core attributes for combat-v2 (0–10 each; sum 12 at creation). */
export interface FighterCoreV2 {
  readonly str: number;
  readonly spd: number;
  readonly agi: number;
  readonly sta: number;
}

/** Final secondary attributes for combat-v2 (0–100; quirk + equipment already applied). */
export interface FighterSecV2 {
  readonly qa: number;
  readonly ha: number;
  readonly ap: number;
  readonly bd: number;
  readonly dd: number;
  readonly rd: number;
}

/**
 * Immutable fighter input for combat-v2. Engine recomputes hp/energy/tempo from
 * core and rejects snapshots that disagree (snapshot_inconsistent).
 */
export interface FighterSnapshotV2 {
  readonly characterId: string;
  readonly displayName: string;
  readonly rulesVersion: 'combat-v2';
  readonly core: FighterCoreV2;
  readonly sec: FighterSecV2;
  readonly hp: number;
  readonly energy: number;
  readonly tempo: number;
  /** Animation/audio identity only — engine never reads catalogue power. */
  readonly weaponKind: 'sword' | 'axe' | 'dagger';
}

/** Semantic combat events. Sequence numbers are monotonic; no wall clocks. */
export type BattleEvent =
  | {
      readonly seq: number;
      readonly type: 'battle_started';
      readonly attacker: string;
      readonly defender: string;
    }
  | { readonly seq: number; readonly type: 'turn_started'; readonly actor: string }
  | {
      readonly seq: number;
      readonly type: 'attack_selected';
      readonly actor: string;
      readonly attack: 'basic' | 'weapon';
    }
  | { readonly seq: number; readonly type: 'dodged'; readonly actor: string }
  | {
      readonly seq: number;
      readonly type: 'damage_applied';
      readonly target: string;
      readonly amount: number;
      readonly targetHpAfter: number;
    }
  | { readonly seq: number; readonly type: 'character_defeated'; readonly characterId: string }
  | {
      readonly seq: number;
      readonly type: 'battle_ended';
      readonly winner: string | null;
      readonly reason: 'defeat' | 'action_limit_tiebreak';
    };

/** combat-v2 semantic events (spec §8.5 + UX-4 HUD after-fields). */
export type BattleEventV2 =
  | {
      readonly seq: number;
      readonly type: 'battle_started';
      readonly attacker: string;
      readonly defender: string;
      readonly rulesVersion: 'combat-v2';
      /** Attacker max energy (for HUD fill ratio). */
      readonly attackerMaxEnergy: number;
      /** Defender max energy (for HUD fill ratio). */
      readonly defenderMaxEnergy: number;
    }
  | {
      readonly seq: number;
      readonly type: 'turn_started';
      readonly actor: string;
      /** Actor's `next` time before acting. */
      readonly time: number;
    }
  | {
      readonly seq: number;
      readonly type: 'attack_selected';
      readonly actor: string;
      readonly attack: 'quick' | 'hard';
      /** Actor energy after recover + pay. */
      readonly energyAfter: number;
      /** Actor shaken after recover (−1). */
      readonly shakenAfter: number;
    }
  | {
      readonly seq: number;
      readonly type: 'avoided';
      readonly actor: string;
      readonly by: 'dodge' | 'reflex';
    }
  | {
      readonly seq: number;
      readonly type: 'damage_applied';
      readonly target: string;
      readonly amount: number;
      readonly targetHpAfter: number;
      readonly crit: boolean;
      readonly blocked: boolean;
      /** Target energy after block cost (if any). */
      readonly energyAfter: number;
      /** Target shaken after this hit (uncapped path already applied). */
      readonly shakenAfter: number;
    }
  | {
      readonly seq: number;
      readonly type: 'status_changed';
      readonly actor: string;
      readonly status: 'tired' | 'shaken';
      readonly on: boolean;
    }
  | { readonly seq: number; readonly type: 'character_defeated'; readonly characterId: string }
  | {
      readonly seq: number;
      readonly type: 'battle_ended';
      readonly winner: string | null;
      readonly reason: 'defeat' | 'action_limit_tiebreak';
    };

export type BattleOutcome =
  | { readonly winner: string; readonly loser: string; readonly reason: 'defeat' }
  | {
      readonly winner: null;
      readonly loser: null;
      readonly reason: 'action_limit_tiebreak';
      readonly winnerByTiebreak: string | null;
    };

export interface BattleReplay {
  readonly replayVersion: number;
  readonly rulesVersion: string;
  readonly battleId: string;
  readonly seed: string;
  /** SHA-256 hex over canonical JSON of the fighter snapshots. */
  readonly inputHash: string;
  readonly fighters: readonly [FighterSnapshot, FighterSnapshot];
  readonly events: readonly BattleEvent[];
  readonly outcome: BattleOutcome;
  /** SHA-256 hex over canonical JSON of everything above. */
  readonly checksum: string;
}

/** combat-v2 replay envelope (same REPLAY_VERSION; rulesVersion discriminates). */
export interface BattleReplayV2 {
  readonly replayVersion: number;
  readonly rulesVersion: 'combat-v2';
  readonly battleId: string;
  readonly seed: string;
  readonly inputHash: string;
  readonly fighters: readonly [FighterSnapshotV2, FighterSnapshotV2];
  readonly events: readonly BattleEventV2[];
  readonly outcome: BattleOutcome;
  readonly checksum: string;
}

/** Distributive Omit — preserves union members instead of collapsing keys. */
export type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;

/** A semantic event without its sequence number (engine assigns it). */
export type BattleEventDraft = DistributiveOmit<BattleEvent, 'seq'>;

/** A combat-v2 semantic event without its sequence number. */
export type BattleEventDraftV2 = DistributiveOmit<BattleEventV2, 'seq'>;

// ---------------------------------------------------------------------------
// Validation (runtime — replays cross process/network boundaries)
// ---------------------------------------------------------------------------

export class ReplayValidationError extends Error {
  constructor(
    message: string,
    readonly issues: readonly string[],
  ) {
    super(message);
    this.name = 'ReplayValidationError';
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function fail(issues: string[]): never {
  throw new ReplayValidationError('replay failed validation', issues);
}

function validateFighter(v: unknown, issues: string[], idx: number): void {
  if (!isRecord(v)) {
    issues.push(`fighters[${idx}] not an object`);
    return;
  }
  for (const key of [
    'characterId',
    'displayName',
    'hp',
    'strength',
    'agility',
    'speed',
    'weaponKind',
    'weaponPower',
  ]) {
    if (!(key in v)) issues.push(`fighters[${idx}].${key} missing`);
  }
  if (typeof v['characterId'] !== 'string') issues.push(`fighters[${idx}].characterId not string`);
  if (typeof v['displayName'] !== 'string') issues.push(`fighters[${idx}].displayName not string`);
  for (const key of ['hp', 'strength', 'agility', 'speed', 'weaponPower']) {
    if (key in v && !Number.isInteger(v[key])) issues.push(`fighters[${idx}].${key} not integer`);
  }
  if (
    'weaponKind' in v &&
    v['weaponKind'] !== 'sword' &&
    v['weaponKind'] !== 'axe' &&
    v['weaponKind'] !== 'dagger'
  ) {
    issues.push(`fighters[${idx}].weaponKind invalid`);
  }
}

const EVENT_TYPES = new Set([
  'battle_started',
  'turn_started',
  'attack_selected',
  'dodged',
  'damage_applied',
  'character_defeated',
  'battle_ended',
]);

/**
 * Structural validation of an unknown payload into `BattleReplay`.
 * Checks envelope fields, event ordering/monotonicity, and outcome coherence.
 */
export function validateReplay(raw: unknown): BattleReplay {
  const issues: string[] = [];
  if (!isRecord(raw)) fail(['replay is not an object']);

  const r = raw as Record<string, unknown>;
  if (r['replayVersion'] !== REPLAY_VERSION) {
    issues.push(`replayVersion must be ${REPLAY_VERSION}`);
  }
  if (typeof r['rulesVersion'] !== 'string' || r['rulesVersion'].length === 0) {
    issues.push('rulesVersion missing');
  }
  if (typeof r['battleId'] !== 'string' || r['battleId'].length === 0) {
    issues.push('battleId missing');
  }
  if (typeof r['seed'] !== 'string' || !/^[0-9a-f]{16,128}$/.test(r['seed'] as string)) {
    issues.push('seed malformed');
  }
  if (typeof r['inputHash'] !== 'string' || !/^[0-9a-f]{64}$/.test(r['inputHash'] as string)) {
    issues.push('inputHash malformed');
  }
  if (!Array.isArray(r['fighters']) || r['fighters'].length !== 2) {
    issues.push('fighters must be exactly two entries');
  } else {
    r['fighters'].forEach((f, i) => validateFighter(f, issues, i));
  }

  const events = r['events'];
  if (!Array.isArray(events) || events.length === 0) {
    issues.push('events must be a non-empty array');
  } else {
    let prevSeq = -1;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!isRecord(ev) || typeof ev['type'] !== 'string' || !EVENT_TYPES.has(ev['type'])) {
        issues.push(`events[${i}] unknown type`);
        continue;
      }
      const seq = ev['seq'];
      if (!Number.isInteger(seq) || (seq as number) <= prevSeq) {
        issues.push(`events[${i}].seq not monotonic`);
      } else {
        prevSeq = seq as number;
      }
      if (ev['type'] === 'damage_applied' && !Number.isInteger(ev['amount'])) {
        issues.push(`events[${i}].damage_applied.amount not integer`);
      }
    }
    const first = events[0] as Record<string, unknown> | undefined;
    const last = events[events.length - 1] as Record<string, unknown> | undefined;
    if ((first as Record<string, unknown> | undefined)?.['type'] !== 'battle_started') {
      issues.push('first event must be battle_started');
    }
    if (last?.['type'] !== 'battle_ended') {
      issues.push('last event must be battle_ended');
    }
  }

  if (issues.length > 0) fail(issues);

  return raw as unknown as BattleReplay;
}

// ---------------------------------------------------------------------------
// Canonical serialization + checksums
// ---------------------------------------------------------------------------

/** Deterministic JSON: keys sorted lexicographically at every level. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

function toHex(digest: Uint8Array): string {
  let hex = '';
  for (const b of digest) hex += b.toString(16).padStart(2, '0');
  return hex;
}

export function computeInputHash(fighters: readonly [FighterSnapshot, FighterSnapshot]): string {
  return toHex(sha256(new TextEncoder().encode(canonicalJson(fighters))));
}

/** Computes the replay checksum over the envelope without the checksum field. */
export function computeChecksum(replay: Omit<BattleReplay, 'checksum'>): string {
  return toHex(sha256(new TextEncoder().encode(canonicalJson(replay))));
}

/** Finalizes an unsigned envelope by appending its checksum. */
export function sealReplay(envelope: Omit<BattleReplay, 'checksum'>): BattleReplay {
  return Object.freeze({ ...envelope, checksum: computeChecksum(envelope) });
}

/** Verifies checksum integrity; throws on mismatch. */
export function verifyReplay(replay: BattleReplay): void {
  const { checksum: _ignored, ...rest } = replay;
  const expected = computeChecksum(rest as Omit<BattleReplay, 'checksum'>);
  if (expected !== replay.checksum) {
    throw new ReplayValidationError('replay checksum mismatch', [
      `expected ${expected}`,
      `got ${replay.checksum}`,
    ]);
  }
}

// ---------------------------------------------------------------------------
// combat-v2 validation + checksums (additive; v1 paths unchanged)
// ---------------------------------------------------------------------------

function validateFighterV2(v: unknown, issues: string[], idx: number): void {
  if (!isRecord(v)) {
    issues.push(`fighters[${idx}] not an object`);
    return;
  }
  for (const key of [
    'characterId',
    'displayName',
    'rulesVersion',
    'core',
    'sec',
    'hp',
    'energy',
    'tempo',
    'weaponKind',
  ]) {
    if (!(key in v)) issues.push(`fighters[${idx}].${key} missing`);
  }
  if (typeof v['characterId'] !== 'string') issues.push(`fighters[${idx}].characterId not string`);
  if (typeof v['displayName'] !== 'string') issues.push(`fighters[${idx}].displayName not string`);
  if (v['rulesVersion'] !== 'combat-v2') {
    issues.push(`fighters[${idx}].rulesVersion must be combat-v2`);
  }
  if (typeof v['weaponKind'] !== 'string') issues.push(`fighters[${idx}].weaponKind not string`);
  for (const key of ['hp', 'energy', 'tempo']) {
    if (key in v && !Number.isInteger(v[key])) issues.push(`fighters[${idx}].${key} not integer`);
  }
  if (isRecord(v['core'])) {
    for (const key of ['str', 'spd', 'agi', 'sta']) {
      if (!Number.isInteger(v['core'][key])) {
        issues.push(`fighters[${idx}].core.${key} not integer`);
      }
    }
  } else if ('core' in v) {
    issues.push(`fighters[${idx}].core not an object`);
  }
  if (isRecord(v['sec'])) {
    for (const key of ['qa', 'ha', 'ap', 'bd', 'dd', 'rd']) {
      if (!Number.isInteger(v['sec'][key])) {
        issues.push(`fighters[${idx}].sec.${key} not integer`);
      }
    }
  } else if ('sec' in v) {
    issues.push(`fighters[${idx}].sec not an object`);
  }
}

const EVENT_TYPES_V2 = new Set([
  'battle_started',
  'turn_started',
  'attack_selected',
  'avoided',
  'damage_applied',
  'status_changed',
  'character_defeated',
  'battle_ended',
]);

/**
 * Structural validation for a combat-v2 replay envelope.
 * Requires rulesVersion === 'combat-v2' and v2 event shapes.
 */
export function validateReplayV2(raw: unknown): BattleReplayV2 {
  const issues: string[] = [];
  if (!isRecord(raw)) fail(['replay is not an object']);

  const r = raw as Record<string, unknown>;
  if (r['replayVersion'] !== REPLAY_VERSION) {
    issues.push(`replayVersion must be ${REPLAY_VERSION}`);
  }
  if (r['rulesVersion'] !== 'combat-v2') {
    issues.push("rulesVersion must be 'combat-v2'");
  }
  if (typeof r['battleId'] !== 'string' || r['battleId'].length === 0) {
    issues.push('battleId missing');
  }
  if (typeof r['seed'] !== 'string' || !/^[0-9a-f]{16,128}$/.test(r['seed'] as string)) {
    issues.push('seed malformed');
  }
  if (typeof r['inputHash'] !== 'string' || !/^[0-9a-f]{64}$/.test(r['inputHash'] as string)) {
    issues.push('inputHash malformed');
  }
  if (!Array.isArray(r['fighters']) || r['fighters'].length !== 2) {
    issues.push('fighters must be exactly two entries');
  } else {
    r['fighters'].forEach((f, i) => validateFighterV2(f, issues, i));
  }

  const events = r['events'];
  if (!Array.isArray(events) || events.length === 0) {
    issues.push('events must be a non-empty array');
  } else {
    let prevSeq = -1;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!isRecord(ev) || typeof ev['type'] !== 'string' || !EVENT_TYPES_V2.has(ev['type'])) {
        issues.push(`events[${i}] unknown type`);
        continue;
      }
      const seq = ev['seq'];
      if (!Number.isInteger(seq) || (seq as number) <= prevSeq) {
        issues.push(`events[${i}].seq not monotonic`);
      } else {
        prevSeq = seq as number;
      }
      if (ev['type'] === 'battle_started') {
        if (ev['rulesVersion'] !== 'combat-v2') {
          issues.push(`events[${i}].battle_started.rulesVersion must be combat-v2`);
        }
        if (!Number.isInteger(ev['attackerMaxEnergy'])) {
          issues.push(`events[${i}].battle_started.attackerMaxEnergy not integer`);
        }
        if (!Number.isInteger(ev['defenderMaxEnergy'])) {
          issues.push(`events[${i}].battle_started.defenderMaxEnergy not integer`);
        }
      }
      if (ev['type'] === 'turn_started' && !Number.isInteger(ev['time'])) {
        issues.push(`events[${i}].turn_started.time not integer`);
      }
      if (ev['type'] === 'attack_selected') {
        if (ev['attack'] !== 'quick' && ev['attack'] !== 'hard') {
          issues.push(`events[${i}].attack_selected.attack invalid`);
        }
        if (!Number.isInteger(ev['energyAfter'])) {
          issues.push(`events[${i}].attack_selected.energyAfter not integer`);
        }
        if (!Number.isInteger(ev['shakenAfter'])) {
          issues.push(`events[${i}].attack_selected.shakenAfter not integer`);
        }
      }
      if (ev['type'] === 'avoided' && ev['by'] !== 'dodge' && ev['by'] !== 'reflex') {
        issues.push(`events[${i}].avoided.by invalid`);
      }
      if (ev['type'] === 'damage_applied') {
        if (!Number.isInteger(ev['amount'])) {
          issues.push(`events[${i}].damage_applied.amount not integer`);
        }
        if (typeof ev['crit'] !== 'boolean') {
          issues.push(`events[${i}].damage_applied.crit not boolean`);
        }
        if (typeof ev['blocked'] !== 'boolean') {
          issues.push(`events[${i}].damage_applied.blocked not boolean`);
        }
        if (!Number.isInteger(ev['energyAfter'])) {
          issues.push(`events[${i}].damage_applied.energyAfter not integer`);
        }
        if (!Number.isInteger(ev['shakenAfter'])) {
          issues.push(`events[${i}].damage_applied.shakenAfter not integer`);
        }
      }
      if (ev['type'] === 'status_changed') {
        if (ev['status'] !== 'tired' && ev['status'] !== 'shaken') {
          issues.push(`events[${i}].status_changed.status invalid`);
        }
        if (typeof ev['on'] !== 'boolean') {
          issues.push(`events[${i}].status_changed.on not boolean`);
        }
      }
    }
    const first = events[0] as Record<string, unknown> | undefined;
    const last = events[events.length - 1] as Record<string, unknown> | undefined;
    if (first?.['type'] !== 'battle_started') {
      issues.push('first event must be battle_started');
    }
    if (last?.['type'] !== 'battle_ended') {
      issues.push('last event must be battle_ended');
    }
  }

  if (issues.length > 0) fail(issues);
  return raw as unknown as BattleReplayV2;
}

export function computeInputHashV2(
  fighters: readonly [FighterSnapshotV2, FighterSnapshotV2],
): string {
  return toHex(sha256(new TextEncoder().encode(canonicalJson(fighters))));
}

export function computeChecksumV2(replay: Omit<BattleReplayV2, 'checksum'>): string {
  return toHex(sha256(new TextEncoder().encode(canonicalJson(replay))));
}

export function sealReplayV2(envelope: Omit<BattleReplayV2, 'checksum'>): BattleReplayV2 {
  return Object.freeze({ ...envelope, checksum: computeChecksumV2(envelope) });
}

export function verifyReplayV2(replay: BattleReplayV2): void {
  const { checksum: _ignored, ...rest } = replay;
  const expected = computeChecksumV2(rest as Omit<BattleReplayV2, 'checksum'>);
  if (expected !== replay.checksum) {
    throw new ReplayValidationError('replay checksum mismatch', [
      `expected ${expected}`,
      `got ${replay.checksum}`,
    ]);
  }
}
