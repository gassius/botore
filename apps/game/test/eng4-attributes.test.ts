import { describe, expect, it } from 'vitest';
import {
  BUILD_PRESETS,
  DEFAULT_FREE_POINTS,
  budgetStepperState,
  freePointsSum,
  isValidFreePoints,
  matchPreset,
  pointsLeft,
} from '../src/attributes/buildPresets';
import { formatStatDelta, rankStatDeltas } from '../src/attributes/formatStatDelta';
import { SEC_ORDER } from '../src/attributes/statLabels';
import {
  equipmentSecProfile,
  previewAfterPartSwap,
  previewFighterV2,
} from '../src/attributes/derivePreview';
import { parseFighterAttributesRpc } from '../src/supabase/fighterAttributesRpc';

describe('formatStatDelta', () => {
  it('formats card short HARD gain', () => {
    const r = formatStatDelta({ id: 'ha', delta: 16, variant: 'card' });
    expect(r.zero).toBe(false);
    expect(r.positive).toBe(true);
    expect(r.text).toBe('▲\u2009+16 HARD');
    expect(r.accessibilityLabel).toBe('Plus 16 Hard Attack');
  });

  it('formats card AIM loss with U+2212', () => {
    const r = formatStatDelta({ id: 'ap', delta: -7, variant: 'card' });
    expect(r.text).toBe('▼\u2009\u22127 AIM');
    expect(r.accessibilityLabel).toBe('Minus 7 Precision');
  });

  it('formats longest card chip ▼ −7 REFLEX without shortening the label', () => {
    const r = formatStatDelta({ id: 'rd', delta: -7, variant: 'card' });
    expect(r.text).toBe('▼\u2009\u22127 REFLEX');
    expect(r.text).toContain('REFLEX');
    expect(r.text).not.toMatch(/…|\.\.\./);
  });

  it('flags zero deltas', () => {
    expect(formatStatDelta({ id: 'qa', delta: 0 }).zero).toBe(true);
  });
});

describe('budget UI / presets', () => {
  it('Balanced free points sum to 6', () => {
    expect(freePointsSum(DEFAULT_FREE_POINTS)).toBe(6);
    expect(isValidFreePoints(DEFAULT_FREE_POINTS)).toBe(true);
    expect(pointsLeft(DEFAULT_FREE_POINTS)).toBe(0);
    expect(matchPreset(DEFAULT_FREE_POINTS)).toBe('balanced');
  });

  it('exposes provisional presets as DATA', () => {
    const byId = Object.fromEntries(BUILD_PRESETS.map((p) => [p.id, p.free]));
    expect(byId.balanced).toEqual({ str: 2, spd: 1, agi: 1, sta: 2 });
    expect(byId.brute).toEqual({ str: 6, spd: 0, agi: 0, sta: 0 });
    expect(byId.striker).toEqual({ str: 1, spd: 5, agi: 0, sta: 0 });
    expect(byId.evader).toEqual({ str: 0, spd: 1, agi: 5, sta: 0 });
    expect(byId.tank).toEqual({ str: 2, spd: 0, agi: 0, sta: 4 });
    for (const p of BUILD_PRESETS) {
      expect(freePointsSum(p.free)).toBe(6);
    }
  });

  it('disables + at 0 left and at core cap 10', () => {
    const frame = { str: 1, spd: 2, agi: 2, sta: 1 };
    const balanced = budgetStepperState({
      free: DEFAULT_FREE_POINTS,
      frame,
      key: 'str',
    });
    expect(balanced.canIncrement).toBe(false);
    expect(balanced.canDecrement).toBe(true);

    const empty = budgetStepperState({
      free: { str: 0, spd: 0, agi: 0, sta: 0 },
      frame,
      key: 'str',
    });
    expect(empty.canDecrement).toBe(false);
    expect(empty.canIncrement).toBe(true);
  });
});

describe('ToTT / derive preview numbers', () => {
  it('Balanced + sword secondaries match UX-3 defaults (quirk 0)', () => {
    const snap = previewFighterV2({
      free: DEFAULT_FREE_POINTS,
      equipment: { weapon: 'weapon-sword', arms: 'arms-stock' },
    });
    expect(snap.core).toEqual({ str: 3, spd: 3, agi: 3, sta: 3 });
    expect(snap.sec).toEqual({ qa: 50, ha: 44, ap: 32, bd: 44, dd: 32, rd: 44 });
    expect(snap.hp).toBe(43);
    expect(snap.energy).toBe(56);
  });

  it('Sword→Axe HARD preview is 44 → 57 (not 44 → 60)', () => {
    const sword = previewFighterV2({
      free: DEFAULT_FREE_POINTS,
      equipment: { weapon: 'weapon-sword', arms: 'arms-stock' },
    });
    const axe = previewFighterV2({
      free: DEFAULT_FREE_POINTS,
      equipment: { weapon: 'weapon-axe', arms: 'arms-stock' },
    });
    expect(sword.sec.ha).toBe(44);
    expect(axe.sec.ha).toBe(57);
  });

  it('ranks axe chips with HARD first then AIM/REFLEX', () => {
    const ranked = rankStatDeltas(equipmentSecProfile('weapon-axe'), SEC_ORDER);
    expect(ranked[0]).toEqual({ id: 'ha', delta: 16 });
    expect(ranked.slice(0, 3).map((r) => r.id)).toEqual(['ha', 'ap', 'rd']);
  });

  it('Customise panel preview uses server base (Brute + quirk), only delta local', () => {
    const brute = BUILD_PRESETS.find((p) => p.id === 'brute')!.free;
    const quirk = { qa: 2, ha: -1, ap: 0, bd: 1, dd: 0, rd: 0 };
    const server = previewFighterV2({
      free: brute,
      quirk,
      equipment: { weapon: 'weapon-sword', arms: 'arms-stock' },
    });
    const balanced = previewFighterV2({
      free: DEFAULT_FREE_POINTS,
      equipment: { weapon: 'weapon-sword', arms: 'arms-stock' },
    });
    // Non-Balanced + quirk must differ from the Balanced default panel bug.
    expect(server.core).not.toEqual(balanced.core);
    expect(server.sec.qa).not.toBe(balanced.sec.qa);

    const afterAxe = previewAfterPartSwap(
      server.sec,
      SEC_ORDER,
      'weapon',
      'weapon-sword',
      'weapon-axe',
    );
    const swordHa = equipmentSecProfile('weapon-sword').ha ?? 0;
    const axeHa = equipmentSecProfile('weapon-axe').ha ?? 0;
    expect(afterAxe.ha).toBe(server.sec.ha - swordHa + axeHa);
    // Absolute after still carries Brute+quirk baseline (not Balanced 44→57).
    expect(afterAxe.ha).not.toBe(57);
  });
});

describe('get_fighter_attributes parse', () => {
  it('accepts ok server snapshot', () => {
    const parsed = parseFighterAttributesRpc({
      ok: true,
      characterId: 'player-hero',
      rulesVersion: 'combat-v2',
      core: { str: 3, spd: 3, agi: 3, sta: 3 },
      sec: { qa: 50, ha: 44, ap: 32, bd: 44, dd: 32, rd: 44 },
      hp: 43,
      energy: 56,
    });
    expect(parsed?.ok).toBe(true);
    if (parsed?.ok) {
      expect(parsed.sec.ha).toBe(44);
      expect(parsed.hp).toBe(43);
    }
  });

  it('hides panel when body unusable', () => {
    expect(parseFighterAttributesRpc({ ok: true, characterId: 'x' })).toBeNull();
  });
});
