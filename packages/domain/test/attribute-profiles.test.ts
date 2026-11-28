import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BALANCED_FREE_POINTS,
  EQUIPMENT_PROFILES,
  FRAME_POINTS,
  FRAME_PROFILES,
  SECONDARY_WEIGHTS,
  STOCK_FRAME_CORE,
} from '../src/attribute-profiles.js';

const CORE_KEYS = ['str', 'spd', 'agi', 'sta'] as const;
const SEC_KEYS = ['qa', 'ha', 'ap', 'bd', 'dd', 'rd'] as const;

describe('attribute-profiles seed tables', () => {
  it('matches spec §4.1 frame leans and point budgets', () => {
    expect(FRAME_PROFILES).toEqual({
      'body-chassis': { core: { str: 1, spd: 1, agi: 0, sta: 1 } },
      'body-boiler': { core: { str: 1, spd: 0, agi: 0, sta: 2 } },
      'body-slab': { core: { str: 2, spd: 0, agi: 0, sta: 1 } },
      'legs-stock': { core: { str: 0, spd: 1, agi: 1, sta: 0 } },
      'legs-piston': { core: { str: 0, spd: 2, agi: 0, sta: 0 } },
      'head-visor': { core: { str: 0, spd: 0, agi: 1, sta: 0 } },
      'head-welder': { core: { str: 1, spd: 0, agi: 0, sta: 0 } },
      'head-can': { core: { str: 0, spd: 1, agi: 0, sta: 0 } },
    });

    for (const [id, profile] of Object.entries(FRAME_PROFILES)) {
      const core = profile.core!;
      const sum = CORE_KEYS.reduce((s, k) => s + (core[k] ?? 0), 0);
      const slot = id.startsWith('body-') ? 'body' : id.startsWith('legs-') ? 'legs' : 'head';
      expect(sum, id).toBe(FRAME_POINTS[slot]);
    }
  });

  it('matches spec §6 equipment profiles with lowercase keys', () => {
    expect(EQUIPMENT_PROFILES).toEqual({
      'weapon-sword': { sec: { qa: 3, ha: 3 } },
      'weapon-axe': { sec: { qa: -5, ha: 16, ap: -7, rd: -7 } },
      'weapon-mace': { sec: { ha: 10, ap: -6, bd: 4, rd: -6 } },
      'weapon-dagger': { sec: { qa: 11, ha: -8, ap: 5, bd: -4 } },
      'weapon-hammer': { sec: { qa: -8, ha: 20, ap: -8, rd: -8 } },
      'weapon-spear': { sec: { qa: 2, ap: 10, dd: -4 } },
      'weapon-shield': { sec: { ha: -8, bd: 16, dd: -4 } },
      'arms-stock': { sec: {} },
      'arms-heavy': { sec: { qa: -6, ha: 6, bd: 6, rd: -8 } },
    });

    const blob = JSON.stringify({ FRAME_PROFILES, EQUIPMENT_PROFILES, SECONDARY_WEIGHTS });
    expect(blob).not.toMatch(/"[A-Z]{2}"/);
  });

  it('stock frame + Balanced free points is 3/3/3/3', () => {
    expect(STOCK_FRAME_CORE).toEqual({ str: 1, spd: 2, agi: 2, sta: 1 });
    expect(BALANCED_FREE_POINTS).toEqual({ str: 2, spd: 1, agi: 1, sta: 2 });
    const core = { str: 0, spd: 0, agi: 0, sta: 0 };
    for (const k of CORE_KEYS) {
      core[k] = STOCK_FRAME_CORE[k] + BALANCED_FREE_POINTS[k];
    }
    expect(core).toEqual({ str: 3, spd: 3, agi: 3, sta: 3 });
  });

  it('secondary weights match spec §5 table', () => {
    expect(SECONDARY_WEIGHTS).toEqual({
      qa: { str: 0, spd: 5, agi: 3, sta: 1 },
      ha: { str: 8, spd: -2, agi: 0, sta: 1 },
      ap: { str: -2, spd: 1, agi: 5, sta: 0 },
      bd: { str: 5, spd: -1, agi: 0, sta: 4 },
      dd: { str: -1, spd: 0, agi: 5, sta: 0 },
      rd: { str: -1, spd: 5, agi: 3, sta: 1 },
    });
    expect(SEC_KEYS.every((k) => k in SECONDARY_WEIGHTS)).toBe(true);
  });

  it('source has no Math.random or Date', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '../src');
    for (const file of ['attributes.ts', 'attribute-profiles.ts']) {
      const src = readFileSync(join(root, file), 'utf8');
      expect(src).not.toMatch(/Math\.random/);
      expect(src).not.toMatch(/\bDate\b/);
    }
  });
});
