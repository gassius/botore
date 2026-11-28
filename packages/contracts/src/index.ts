/**
 * API contracts — TypeBox schemas (runtime-validated) + static types + OpenAPI.
 *
 * ADR-0003: TypeBox chosen over Zod for JSON-Schema-native OpenAPI generation.
 * These schemas define the wire format for the vertical slice.
 */
import { Type, type Static } from '@sinclair/typebox';
import { type FighterSnapshot } from '@botore/replay';

// --- Shared ----------------------------------------------------------------

export const IdSchema = Type.String({ minLength: 1, maxLength: 64 });
export const UuidSchema = Type.String({
  pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',
});

export const ErrorSchema = Type.Object({
  error: Type.String(),
  code: Type.Optional(Type.String()),
  details: Type.Optional(Type.Unknown()),
});
export type ApiError = Static<typeof ErrorSchema>;

// --- Opponents -------------------------------------------------------------

export const OpponentSchema = Type.Object({
  characterId: IdSchema,
  displayName: Type.String({ minLength: 1, maxLength: 48 }),
  hp: Type.Integer({ minimum: 1 }),
  strength: Type.Integer({ minimum: 0 }),
  agility: Type.Integer({ minimum: 0 }),
  speed: Type.Integer({ minimum: 0 }),
  weaponKind: Type.Union([Type.Literal('sword'), Type.Literal('axe'), Type.Literal('dagger')]),
  weaponPower: Type.Integer({ minimum: 0 }),
});
export type Opponent = Static<typeof OpponentSchema>;

export const OpponentListResponseSchema = Type.Object({
  opponents: Type.Array(OpponentSchema, { maxItems: 3 }),
});
export type OpponentListResponse = Static<typeof OpponentListResponseSchema>;

// --- Battles ---------------------------------------------------------------

export const CreateBattleRequestSchema = Type.Object({
  opponentId: IdSchema,
});
export type CreateBattleRequest = Static<typeof CreateBattleRequestSchema>;

export const BattleStartedResponseSchema = Type.Object({
  battleId: UuidSchema,
  status: Type.Literal('completed'),
  outcome: Type.Object({
    winner: Type.Union([IdSchema, Type.Null()]),
    reason: Type.Union([Type.Literal('defeat'), Type.Literal('action_limit_tiebreak')]),
  }),
  xpAwarded: Type.Integer({ minimum: 0, maximum: 2 }),
  replayChecksum: Type.String({ pattern: '^[0-9a-f]{64}$' }),
});
export type BattleStartedResponse = Static<typeof BattleStartedResponseSchema>;

export const ReplayResponseSchema = Type.Object({
  battleId: UuidSchema,
  replay: Type.Object({
    replayVersion: Type.Integer(),
    rulesVersion: Type.String(),
    seed: Type.String(),
    inputHash: Type.String(),
    fighters: Type.Array(Type.Unknown(), { minItems: 2, maxItems: 2 }),
    events: Type.Array(Type.Unknown(), { minItems: 1 }),
    outcome: Type.Unknown(),
    checksum: Type.String(),
  }),
});
export type ReplayResponse = Static<typeof ReplayResponseSchema>;

/**
 * F2/F3 Edge Function response: full semantic replay computed server-side,
 * then atomically persisted (`persistence: persisted|repeated`).
 */
export const FightComputeResponseSchema = Type.Object({
  battleId: UuidSchema,
  status: Type.Literal('completed'),
  rulesVersion: Type.Union([Type.Literal('combat-v1'), Type.Literal('combat-v2')]),
  seed: Type.String({ pattern: '^[0-9a-f]{16,128}$' }),
  outcome: Type.Object({
    winner: Type.Union([IdSchema, Type.Null()]),
    reason: Type.Union([Type.Literal('defeat'), Type.Literal('action_limit_tiebreak')]),
  }),
  replay: Type.Object({
    replayVersion: Type.Integer(),
    rulesVersion: Type.String(),
    battleId: Type.String(),
    seed: Type.String(),
    inputHash: Type.String({ pattern: '^[0-9a-f]{64}$' }),
    fighters: Type.Array(Type.Unknown(), { minItems: 2, maxItems: 2 }),
    events: Type.Array(Type.Unknown(), { minItems: 1 }),
    outcome: Type.Unknown(),
    checksum: Type.String({ pattern: '^[0-9a-f]{64}$' }),
  }),
  replayChecksum: Type.String({ pattern: '^[0-9a-f]{64}$' }),
  xpAwarded: Type.Integer({ minimum: 1, maximum: 2 }),
  /** Optional coin award from combat-v1 (migration 0044). */
  coinsAwarded: Type.Optional(Type.Integer({ minimum: 0 })),
  /** Optional post-award coin balance from combat-v1 (migration 0044). */
  coinBalance: Type.Optional(Type.Integer({ minimum: 0 })),
  loadoutVersionIds: Type.Object({
    attacker: UuidSchema,
    defender: UuidSchema,
  }),
  atlasVersions: Type.Object({
    attacker: Type.String({ pattern: '^v[0-9]+$' }),
    defender: Type.String({ pattern: '^v[0-9]+$' }),
  }),
  allowancesRemaining: Type.Integer({ minimum: 0, maximum: 3 }),
  utcDay: Type.String({ minLength: 8, maxLength: 32 }),
  persistence: Type.Union([Type.Literal('persisted'), Type.Literal('repeated')]),
  repeated: Type.Boolean(),
  service: Type.Literal('combat-v1'),
});
export type FightComputeResponse = Static<typeof FightComputeResponseSchema>;

// --- Bots-as-data loadouts -------------------------------------------------

export const PartSlotKindSchema = Type.Union([
  Type.Literal('chassis'),
  Type.Literal('paint'),
  Type.Literal('weapon'),
  Type.Literal('shield'),
  Type.Literal('drone'),
  Type.Literal('decal'),
  Type.Literal('head'),
  Type.Literal('body'),
  Type.Literal('arms'),
  Type.Literal('legs'),
]);
export type PartSlotKindDto = Static<typeof PartSlotKindSchema>;

const ShapePartIdSchema = Type.Optional(Type.Union([IdSchema, Type.Null()]));

// --- Combat-v2 attributes --------------------------------------------------

export const CoreAttributesSchema = Type.Object({
  str: Type.Integer({ minimum: 0, maximum: 10 }),
  spd: Type.Integer({ minimum: 0, maximum: 10 }),
  agi: Type.Integer({ minimum: 0, maximum: 10 }),
  sta: Type.Integer({ minimum: 0, maximum: 10 }),
});
export type CoreAttributesDto = Static<typeof CoreAttributesSchema>;

export const SecondaryAttributesSchema = Type.Object({
  qa: Type.Integer({ minimum: 0, maximum: 100 }),
  ha: Type.Integer({ minimum: 0, maximum: 100 }),
  ap: Type.Integer({ minimum: 0, maximum: 100 }),
  bd: Type.Integer({ minimum: 0, maximum: 100 }),
  dd: Type.Integer({ minimum: 0, maximum: 100 }),
  rd: Type.Integer({ minimum: 0, maximum: 100 }),
});
export type SecondaryAttributesDto = Static<typeof SecondaryAttributesSchema>;

/** Quirk contribution per secondary (−3…+3); used for stored quirk validation. */
export const QuirkAttributesSchema = Type.Object({
  qa: Type.Integer({ minimum: -3, maximum: 3 }),
  ha: Type.Integer({ minimum: -3, maximum: 3 }),
  ap: Type.Integer({ minimum: -3, maximum: 3 }),
  bd: Type.Integer({ minimum: -3, maximum: 3 }),
  dd: Type.Integer({ minimum: -3, maximum: 3 }),
  rd: Type.Integer({ minimum: -3, maximum: 3 }),
});
export type QuirkAttributesDto = Static<typeof QuirkAttributesSchema>;

export const StatProfileSchema = Type.Object({
  core: Type.Optional(
    Type.Object({
      str: Type.Optional(Type.Integer()),
      spd: Type.Optional(Type.Integer()),
      agi: Type.Optional(Type.Integer()),
      sta: Type.Optional(Type.Integer()),
    }),
  ),
  sec: Type.Optional(
    Type.Object({
      qa: Type.Optional(Type.Integer()),
      ha: Type.Optional(Type.Integer()),
      ap: Type.Optional(Type.Integer()),
      bd: Type.Optional(Type.Integer()),
      dd: Type.Optional(Type.Integer()),
      rd: Type.Optional(Type.Integer()),
    }),
  ),
});
export type StatProfileDto = Static<typeof StatProfileSchema>;

export const FighterSnapshotV2Schema = Type.Object({
  characterId: IdSchema,
  displayName: Type.String({ minLength: 1, maxLength: 48 }),
  rulesVersion: Type.Literal('combat-v2'),
  core: CoreAttributesSchema,
  sec: SecondaryAttributesSchema,
  hp: Type.Integer({ minimum: 1 }),
  energy: Type.Integer({ minimum: 0 }),
  tempo: Type.Integer({ minimum: 1 }),
  weaponKind: Type.Union([Type.Literal('sword'), Type.Literal('axe'), Type.Literal('dagger')]),
});
export type FighterSnapshotV2Dto = Static<typeof FighterSnapshotV2Schema>;

export const CataloguePartSchema = Type.Object({
  partId: IdSchema,
  slotKind: PartSlotKindSchema,
  displayName: Type.String({ minLength: 1, maxLength: 48 }),
  weaponKind: Type.Union([
    Type.Literal('sword'),
    Type.Literal('axe'),
    Type.Literal('dagger'),
    Type.Null(),
  ]),
  weaponPower: Type.Union([Type.Integer({ minimum: 0, maximum: 99 }), Type.Null()]),
  soundTags: Type.Array(Type.String({ minLength: 1, maxLength: 64 }), { maxItems: 16 }),
  mediaKey: Type.String({ minLength: 1, maxLength: 256 }),
  isActive: Type.Boolean(),
  statProfile: Type.Optional(StatProfileSchema),
});
export type CataloguePartDto = Static<typeof CataloguePartSchema>;

export const BotLoadoutSchema = Type.Object({
  chassis: IdSchema,
  paint: IdSchema,
  weapon: IdSchema,
  shield: Type.Union([IdSchema, Type.Null()]),
  drone: Type.Union([IdSchema, Type.Null()]),
  decals: Type.Array(IdSchema, { maxItems: 8 }),
  soundTags: Type.Array(Type.String({ minLength: 1, maxLength: 64 }), { maxItems: 32 }),
  // Saves from 0039 on always carry shapes; older immutable versions omit them (= stock).
  head: Type.Optional(IdSchema),
  body: Type.Optional(IdSchema),
  arms: Type.Optional(IdSchema),
  legs: Type.Optional(IdSchema),
});
export type BotLoadoutDto = Static<typeof BotLoadoutSchema>;

export const SaveBotLoadoutRequestSchema = Type.Object({
  characterId: IdSchema,
  loadout: Type.Object({
    chassis: IdSchema,
    paint: IdSchema,
    weapon: IdSchema,
    shield: Type.Optional(Type.Union([IdSchema, Type.Null()])),
    drone: Type.Optional(Type.Union([IdSchema, Type.Null()])),
    decals: Type.Optional(Type.Array(IdSchema, { maxItems: 8 })),
    soundTags: Type.Optional(
      Type.Array(Type.String({ minLength: 1, maxLength: 64 }), { maxItems: 32 }),
    ),
    head: ShapePartIdSchema,
    body: ShapePartIdSchema,
    arms: ShapePartIdSchema,
    legs: ShapePartIdSchema,
  }),
  atlasVersion: Type.Optional(Type.String({ pattern: '^v[0-9]+$' })),
});
export type SaveBotLoadoutRequest = Static<typeof SaveBotLoadoutRequestSchema>;

export const SaveBotLoadoutResponseSchema = Type.Object({
  loadoutVersionId: UuidSchema,
  loadout: BotLoadoutSchema,
  atlasVersion: Type.String({ pattern: '^v[0-9]+$' }),
});
export type SaveBotLoadoutResponse = Static<typeof SaveBotLoadoutResponseSchema>;

// --- Atlas media packs -----------------------------------------------------

export const AtlasManifestEntrySchema = Type.Object({
  assetKey: Type.String({ minLength: 1, maxLength: 128 }),
  kind: Type.Union([Type.Literal('image'), Type.Literal('audio'), Type.Literal('manifest')]),
  partId: Type.Union([IdSchema, Type.Null()]),
  role: Type.String({ minLength: 1, maxLength: 64 }),
  path: Type.String({ minLength: 1, maxLength: 256 }),
  storagePath: Type.Optional(Type.String({ minLength: 1, maxLength: 320 })),
  soundTags: Type.Array(Type.String({ minLength: 1, maxLength: 64 }), { maxItems: 16 }),
});
export type AtlasManifestEntryDto = Static<typeof AtlasManifestEntrySchema>;

export const AtlasManifestResponseSchema = Type.Object({
  ok: Type.Literal(true),
  version: Type.String({ pattern: '^v[0-9]+$' }),
  status: Type.Literal('published'),
  publishedAt: Type.Union([Type.String(), Type.Null()]),
  budgetsFinal: Type.Literal(false),
  manifest: Type.Record(Type.String(), Type.Unknown()),
  entries: Type.Array(AtlasManifestEntrySchema),
  bucket: Type.Literal('atlas'),
  prefix: Type.String({ minLength: 1, maxLength: 32 }),
});
export type AtlasManifestResponse = Static<typeof AtlasManifestResponseSchema>;

// --- Health ----------------------------------------------------------------

export const HealthSchema = Type.Object({
  status: Type.Literal('ok'),
  service: Type.String(),
  version: Type.String(),
});
export type Health = Static<typeof HealthSchema>;

export const ReadySchema = Type.Object({
  ready: Type.Boolean(),
  checks: Type.Record(Type.String(), Type.Boolean()),
});
export type Ready = Static<typeof ReadySchema>;

/** Edge Function / SQL backend_health_snapshot response. */
export const BackendHealthSchema = Type.Object({
  status: Type.Union([Type.Literal('ok'), Type.Literal('degraded'), Type.Literal('error')]),
  service: Type.Optional(Type.String()),
  checks: Type.Record(Type.String(), Type.Unknown()),
  checked_at: Type.Optional(Type.String()),
});
export type BackendHealth = Static<typeof BackendHealthSchema>;

/** Converts a validated opponent into the engine's fighter snapshot shape. */
export function opponentToFighterSnapshot(o: Opponent): FighterSnapshot {
  return {
    characterId: o.characterId,
    displayName: o.displayName,
    hp: o.hp,
    strength: o.strength,
    agility: o.agility,
    speed: o.speed,
    weaponKind: o.weaponKind,
    weaponPower: o.weaponPower,
  };
}
