import { describe, expect, it } from 'vitest';
import {
  BALANCED_FREE_POINTS,
  EQUIPMENT_PROFILES,
  FRAME_PROFILES,
  SECONDARY_WEIGHTS,
  STOCK_FRAME_CORE,
} from '../src/attribute-profiles.js';
import {
  deriveCore,
  deriveFighterV2,
  quirkFor,
  validateBuildBudget,
  type CoreAttributes,
  type SecondaryAttributes,
  type StatProfile,
} from '../src/attributes.js';

const ZERO_QUIRK: SecondaryAttributes = { qa: 0, ha: 0, ap: 0, bd: 0, dd: 0, rd: 0 };
const CORE_KEYS = ['str', 'spd', 'agi', 'sta'] as const;
const SEC_KEYS = ['qa', 'ha', 'ap', 'bd', 'dd', 'rd'] as const;

const STOCK_FRAME: StatProfile[] = [
  FRAME_PROFILES['body-chassis']!,
  FRAME_PROFILES['legs-stock']!,
  FRAME_PROFILES['head-visor']!,
];

function freeSplitsSummingTo(total: number): CoreAttributes[] {
  const out: CoreAttributes[] = [];
  for (let str = 0; str <= total; str++) {
    for (let spd = 0; spd <= total - str; spd++) {
      for (let agi = 0; agi <= total - str - spd; agi++) {
        out.push({ str, spd, agi, sta: total - str - spd - agi });
      }
    }
  }
  return out;
}

const ALL_FRAMES: StatProfile[][] = [];
for (const body of ['body-chassis', 'body-boiler', 'body-slab']) {
  for (const legs of ['legs-stock', 'legs-piston']) {
    for (const head of ['head-visor', 'head-welder', 'head-can']) {
      ALL_FRAMES.push([FRAME_PROFILES[body]!, FRAME_PROFILES[legs]!, FRAME_PROFILES[head]!]);
    }
  }
}

describe('deriveFighterV2 worked examples (spec §5, quirk=0)', () => {
  const examples: {
    name: string;
    core: CoreAttributes;
    weaponId: keyof typeof EQUIPMENT_PROFILES;
    weaponKind: 'sword' | 'axe' | 'dagger';
    sec: SecondaryAttributes;
    hp: number;
    energy: number;
  }[] = [
    {
      name: 'Balanced+sword',
      core: { str: 3, spd: 3, agi: 3, sta: 3 },
      weaponId: 'weapon-sword',
      weaponKind: 'sword',
      sec: { qa: 50, ha: 44, ap: 32, bd: 44, dd: 32, rd: 44 },
      hp: 43,
      energy: 56,
    },
    {
      name: 'Brute+hammer',
      core: { str: 8, spd: 1, agi: 1, sta: 2 },
      weaponId: 'weapon-hammer',
      weaponKind: 'axe',
      sec: { qa: 22, ha: 100, ap: 2, bd: 67, dd: 17, rd: 14 },
      hp: 42,
      energy: 48,
    },
    {
      name: 'Striker+dagger',
      core: { str: 2, spd: 7, agi: 2, sta: 1 },
      weaponId: 'weapon-dagger',
      weaponKind: 'dagger',
      sec: { qa: 73, ha: 15, ap: 38, bd: 23, dd: 28, rd: 60 },
      hp: 41,
      energy: 40,
    },
    {
      name: 'Evader+spear',
      core: { str: 1, spd: 3, agi: 7, sta: 1 },
      weaponId: 'weapon-spear',
      weaponKind: 'sword',
      sec: { qa: 59, ha: 23, ap: 66, bd: 26, dd: 50, rd: 56 },
      hp: 41,
      energy: 40,
    },
    {
      name: 'Tank+shield',
      core: { str: 3, spd: 1, agi: 1, sta: 7 },
      weaponId: 'weapon-shield',
      weaponKind: 'dagger',
      sec: { qa: 35, ha: 41, ap: 20, bd: 78, dd: 18, rd: 32 },
      hp: 47,
      energy: 88,
    },
    {
      name: 'Bruiser+mace',
      core: { str: 5, spd: 2, agi: 1, sta: 4 },
      weaponId: 'weapon-mace',
      weaponKind: 'axe',
      sec: { qa: 37, ha: 70, ap: 11, bd: 63, dd: 20, rd: 26 },
      hp: 44,
      energy: 64,
    },
  ];

  for (const ex of examples) {
    it(`${ex.name} matches QA/HA/AP/BD/DD/RD/HP/Energy`, () => {
      const snap = deriveFighterV2({
        characterId: 'example',
        displayName: ex.name,
        core: ex.core,
        equipment: [EQUIPMENT_PROFILES[ex.weaponId]!],
        weaponKind: ex.weaponKind,
        quirk: ZERO_QUIRK,
      });
      expect(snap.sec).toEqual(ex.sec);
      expect(snap.hp).toBe(ex.hp);
      expect(snap.energy).toBe(ex.energy);
      expect(snap.tempo).toBe(100 + 3 * ex.core.spd + 2 * ex.core.sta);
      expect(snap.rulesVersion).toBe('combat-v2');
      expect(snap.weaponKind).toBe(ex.weaponKind);
    });
  }

  it('clamps Brute HA 104→100 and equipment HA +26→+25 with arms-heavy', () => {
    const brute = deriveFighterV2({
      characterId: 'brute',
      displayName: 'Brute',
      core: { str: 8, spd: 1, agi: 1, sta: 2 },
      equipment: [EQUIPMENT_PROFILES['weapon-hammer']!],
      weaponKind: 'axe',
      quirk: ZERO_QUIRK,
    });
    // 20 + 64 - 2 + 2 + 20 = 104 → 100
    expect(brute.sec.ha).toBe(100);

    const capped = deriveFighterV2({
      characterId: 'capped',
      displayName: 'Capped',
      core: { str: 0, spd: 0, agi: 0, sta: 0 },
      equipment: [EQUIPMENT_PROFILES['weapon-hammer']!, EQUIPMENT_PROFILES['arms-heavy']!],
      weaponKind: 'axe',
      quirk: ZERO_QUIRK,
    });
    // base HA 20 + equip clamp(26→25) = 45
    expect(capped.sec.ha).toBe(45);
  });

  it('clamps secondary floor to 0 and equipment floor to −25', () => {
    const floor = deriveFighterV2({
      characterId: 'floor',
      displayName: 'Floor',
      core: { str: 10, spd: 0, agi: 0, sta: 0 },
      equipment: [{ sec: { ap: -40, qa: -40 } }],
      weaponKind: 'sword',
      quirk: ZERO_QUIRK,
    });
    // AP: 20 + (−2)*10 + clamp(−40→−25) = −25 → 0
    expect(floor.sec.ap).toBe(0);
    // QA: 20 + 0 + clamp(−40→−25) = −5 → 0
    expect(floor.sec.qa).toBe(0);
  });
});

describe('secondary weight table', () => {
  it('each weight moves the secondary by that amount on a +1 core step', () => {
    const baseCore: CoreAttributes = { str: 3, spd: 3, agi: 3, sta: 3 };
    const base = deriveFighterV2({
      characterId: 'w',
      displayName: 'W',
      core: baseCore,
      equipment: [],
      weaponKind: 'sword',
      quirk: ZERO_QUIRK,
    });

    for (const ck of CORE_KEYS) {
      const bumped: CoreAttributes = { ...baseCore, [ck]: baseCore[ck] + 1 };
      const next = deriveFighterV2({
        characterId: 'w',
        displayName: 'W',
        core: bumped,
        equipment: [],
        weaponKind: 'sword',
        quirk: ZERO_QUIRK,
      });
      for (const sk of SEC_KEYS) {
        expect(next.sec[sk] - base.sec[sk]).toBe(SECONDARY_WEIGHTS[sk][ck]);
      }
    }
  });
});

describe('validateBuildBudget', () => {
  it('accepts stock frame + BALANCED_FREE_POINTS as 3/3/3/3', () => {
    const result = validateBuildBudget({ frame: STOCK_FRAME, free: { ...BALANCED_FREE_POINTS } });
    expect(result).toEqual({ ok: true, core: { str: 3, spd: 3, agi: 3, sta: 3 } });
    expect(deriveCore(STOCK_FRAME, { ...BALANCED_FREE_POINTS })).toEqual({
      str: 3,
      spd: 3,
      agi: 3,
      sta: 3,
    });
    expect(deriveCore(STOCK_FRAME, { str: 0, spd: 0, agi: 0, sta: 0 })).toEqual({
      ...STOCK_FRAME_CORE,
    });
  });

  it('returns free_points_sum when free ≠ 6', () => {
    const result = validateBuildBudget({
      frame: STOCK_FRAME,
      free: { str: 3, spd: 1, agi: 1, sta: 2 },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.map((e) => e.code)).toContain('free_points_sum');
  });

  it('returns free_points_sum for a negative free value', () => {
    const result = validateBuildBudget({
      frame: STOCK_FRAME,
      free: { str: -1, spd: 3, agi: 2, sta: 2 },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.map((e) => e.code)).toContain('free_points_sum');
  });

  it('returns free_points_sum for a fractional free value', () => {
    const result = validateBuildBudget({
      frame: STOCK_FRAME,
      free: { str: 2.5, spd: 1.5, agi: 1, sta: 1 },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.map((e) => e.code)).toContain('free_points_sum');
  });

  it('returns budget_sum when frame + free ≠ 12', () => {
    const result = validateBuildBudget({
      frame: [{ core: { str: 1, spd: 0, agi: 0, sta: 0 } }],
      free: { str: 2, spd: 1, agi: 1, sta: 2 },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.map((e) => e.code)).toContain('budget_sum');
  });

  it('returns core_cap for synthetic over-cap core', () => {
    const result = validateBuildBudget({
      frame: [{ core: { str: 5, spd: 0, agi: 0, sta: 1 } }],
      free: { str: 6, spd: 0, agi: 0, sta: 0 },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some((e) => e.code === 'core_cap')).toBe(true);
  });

  it('returns core_cap for synthetic negative core from frame', () => {
    const result = validateBuildBudget({
      frame: [{ core: { str: -5, spd: 5, agi: 5, sta: 1 } }],
      free: { str: 2, spd: 1, agi: 1, sta: 2 },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some((e) => e.code === 'core_cap')).toBe(true);
  });

  it('handles empty frame profiles and missing core/sec keys', () => {
    expect(deriveCore([{}, { core: { str: 1 } }], { str: 1, spd: 2, agi: 2, sta: 1 })).toEqual({
      str: 2,
      spd: 2,
      agi: 2,
      sta: 1,
    });
    const snap = deriveFighterV2({
      characterId: 'partial',
      displayName: 'Partial',
      core: { str: 3, spd: 3, agi: 3, sta: 3 },
      equipment: [{}, { sec: { qa: 1 } }],
      weaponKind: 'sword',
      quirk: ZERO_QUIRK,
    });
    expect(snap.sec.qa).toBe(48); // 47 base Balanced no equip +1
  });
});

describe('exhaustive frame × free splits', () => {
  it('18 frames × 84 free splits → 1512 valid builds summing to 12', () => {
    const frees = freeSplitsSummingTo(6);
    expect(ALL_FRAMES).toHaveLength(18);
    expect(frees).toHaveLength(84);

    let valid = 0;
    for (const frame of ALL_FRAMES) {
      for (const free of frees) {
        const result = validateBuildBudget({ frame, free });
        if (result.ok) {
          valid += 1;
          expect(CORE_KEYS.reduce((s, k) => s + result.core[k], 0)).toBe(12);
        }
      }
    }
    expect(valid).toBe(1512);
  });
});

describe('quirkFor', () => {
  /** Golden vectors for ENG-3 SQL parity (sha256 quirk formula). */
  const GOLDENS: Record<string, SecondaryAttributes> = {
    'player-hero': { qa: 0, ha: -3, ap: 2, bd: 3, dd: 3, rd: 0 },
    'npc-forge': { qa: 1, ha: 3, ap: 0, bd: -3, dd: -1, rd: 0 },
    'golden-bot-alpha': { qa: -3, ha: -3, ap: 1, bd: -3, dd: -3, rd: 2 },
  };

  it('is deterministic and in −3…+3', () => {
    const a = quirkFor('player-hero');
    const b = quirkFor('player-hero');
    expect(a).toEqual(b);
    for (const k of SEC_KEYS) {
      expect(a[k]).toBeGreaterThanOrEqual(-3);
      expect(a[k]).toBeLessThanOrEqual(3);
    }
  });

  it('matches three golden vectors', () => {
    for (const [id, expected] of Object.entries(GOLDENS)) {
      expect(quirkFor(id), id).toEqual(expected);
    }
  });

  it('over 10_000 ids each of 7 values is within ±3pp of 1/7', () => {
    const counts = new Map<number, number>();
    for (let v = -3; v <= 3; v++) counts.set(v, 0);
    const N = 10_000;
    for (let i = 0; i < N; i++) {
      const q = quirkFor(`id-${i}`);
      for (const k of SEC_KEYS) {
        counts.set(q[k], (counts.get(q[k]) ?? 0) + 1);
      }
    }
    const total = N * SEC_KEYS.length;
    const expected = 1 / 7;
    for (let v = -3; v <= 3; v++) {
      const rate = (counts.get(v) ?? 0) / total;
      expect(Math.abs(rate - expected)).toBeLessThanOrEqual(0.03);
    }
  });

  it('stored quirk overrides quirkFor', () => {
    const override: SecondaryAttributes = { qa: 3, ha: -3, ap: 0, bd: 1, dd: -1, rd: 2 };
    const snap = deriveFighterV2({
      characterId: 'player-hero',
      displayName: 'Override',
      core: { str: 3, spd: 3, agi: 3, sta: 3 },
      equipment: [EQUIPMENT_PROFILES['weapon-sword']!],
      weaponKind: 'sword',
      quirk: override,
    });
    const withZero = deriveFighterV2({
      characterId: 'player-hero',
      displayName: 'Override',
      core: { str: 3, spd: 3, agi: 3, sta: 3 },
      equipment: [EQUIPMENT_PROFILES['weapon-sword']!],
      weaponKind: 'sword',
      quirk: ZERO_QUIRK,
    });
    expect(snap.sec.qa).toBe(withZero.sec.qa + 3);
    expect(snap.sec.ha).toBe(withZero.sec.ha - 3);
  });

  it('defaults quirk from characterId when omitted', () => {
    const q = quirkFor('player-hero');
    const auto = deriveFighterV2({
      characterId: 'player-hero',
      displayName: 'Auto',
      core: { str: 3, spd: 3, agi: 3, sta: 3 },
      equipment: [EQUIPMENT_PROFILES['weapon-sword']!],
      weaponKind: 'sword',
    });
    const explicit = deriveFighterV2({
      characterId: 'player-hero',
      displayName: 'Auto',
      core: { str: 3, spd: 3, agi: 3, sta: 3 },
      equipment: [EQUIPMENT_PROFILES['weapon-sword']!],
      weaponKind: 'sword',
      quirk: q,
    });
    expect(auto).toEqual(explicit);
  });
});
