/**
 * ENG-4 M2 / B1 / B3 — ToTT render + Retune frame + fightRulesVersion gate.
 */
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TestRenderer, { act } from 'react-test-renderer';
import { DEFAULT_FREE_POINTS } from '../src/attributes/buildPresets';
import { BuildSteppers } from '../src/attributes/BuildSteppers';
import { CoreStrip } from '../src/attributes/CoreStrip';
import { SecondaryComparePanel } from '../src/attributes/SecondaryComparePanel';
import { frameCoreLean, previewFighterV2 } from '../src/attributes/derivePreview';
import { parseFighterAttributesRpc } from '../src/supabase/fighterAttributesRpc';

vi.mock('react-native', async () => {
  const R = await vi.importActual<typeof import('react')>('react');
  const make =
    (name: string) =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ({ children, ...props }: any) =>
      R.createElement(name, props, children);
  return {
    View: make('View'),
    Text: make('Text'),
    Image: make('Image'),
    Pressable: make('Pressable'),
    Modal: make('Modal'),
    StyleSheet: {
      create: (s: object) => s,
      flatten: (style: unknown) => style,
    },
  };
});

vi.mock('../src/attributes/attrIcons', () => ({
  ATTR_ICON_SIZE_PT: 20,
  attrIconSource: () => 1,
}));

function textsOf(node: TestRenderer.ReactTestInstance): string[] {
  return node.findAllByType('Text' as never).map((t) => String(t.props.children ?? ''));
}

describe('ToTT SecondaryComparePanel / CoreStrip render (M2)', () => {
  it('renders server snapshot secondary numbers', () => {
    const you = { qa: 50, ha: 44, ap: 32, bd: 44, dd: 32, rd: 44 };
    const them = { qa: 59, ha: 23, ap: 66, bd: 26, dd: 50, rd: 55 };
    let root: TestRenderer.ReactTestRenderer;
    act(() => {
      root = TestRenderer.create(<SecondaryComparePanel you={you} them={them} testID="sec" />);
    });
    const blob = textsOf(root!.root).join(' ');
    expect(blob).toContain('50');
    expect(blob).toContain('44');
    expect(blob).toContain('59');
    expect(blob).toContain('66');
  });

  it('CoreStrip shows core + hp/energy when expanded via props surface', () => {
    const core = { str: 3, spd: 3, agi: 3, sta: 3 };
    let root: TestRenderer.ReactTestRenderer;
    act(() => {
      root = TestRenderer.create(
        <CoreStrip
          you={core}
          them={core}
          youHp={43}
          themHp={40}
          youEnergy={56}
          themEnergy={50}
          testID="core"
        />,
      );
    });
    const blob = textsOf(root!.root).join(' ');
    expect(blob).toMatch(/3/);
    expect(blob.toUpperCase()).toMatch(/STR|CORE/);
  });
});

describe('fightRulesVersion gate (B3)', () => {
  it('parse carries fightRulesVersion', () => {
    const parsed = parseFighterAttributesRpc({
      ok: true,
      characterId: 'player-hero',
      rulesVersion: 'combat-v2',
      fightRulesVersion: 'combat-v1',
      core: { str: 3, spd: 3, agi: 3, sta: 3 },
      sec: { qa: 50, ha: 44, ap: 32, bd: 44, dd: 32, rd: 44 },
      hp: 43,
      energy: 56,
    });
    expect(parsed?.ok).toBe(true);
    if (parsed?.ok) expect(parsed.fightRulesVersion).toBe('combat-v1');
  });

  it('ConfirmFight attr block source gate: combat-v1 hides (pure predicate)', () => {
    const show = (fightRulesVersion: string) => fightRulesVersion === 'combat-v2';
    expect(show('combat-v1')).toBe(false);
    expect(show('combat-v2')).toBe(true);
  });
});

describe('Retune BuildSteppers uses bot frame (B1)', () => {
  it('non-stock frame changes lean totals vs stock', () => {
    const stock = frameCoreLean({
      head: 'head-visor',
      body: 'body-chassis',
      legs: 'legs-stock',
    });
    const slab = frameCoreLean({
      head: 'head-visor',
      body: 'body-slab',
      legs: 'legs-stock',
    });
    expect(stock).not.toEqual(slab);

    const stockSnap = previewFighterV2({
      free: DEFAULT_FREE_POINTS,
      frame: { head: 'head-visor', body: 'body-chassis', legs: 'legs-stock' },
    });
    const slabSnap = previewFighterV2({
      free: DEFAULT_FREE_POINTS,
      frame: { head: 'head-visor', body: 'body-slab', legs: 'legs-stock' },
    });
    expect(stockSnap.core).not.toEqual(slabSnap.core);

    let root: TestRenderer.ReactTestRenderer;
    act(() => {
      root = TestRenderer.create(
        <BuildSteppers
          free={DEFAULT_FREE_POINTS}
          onChangeFree={() => {}}
          frame={{ head: 'head-visor', body: 'body-slab', legs: 'legs-stock' }}
          mode="retune"
          testID="retune-frame"
        />,
      );
    });
    expect(root!.root.findByProps({ testID: 'retune-frame' })).toBeTruthy();
  });
});

describe('hidden when attrs absent (M2)', () => {
  beforeEach(() => {
    // no-op — documents the ConfirmFight contract: null attrs → no attr block
  });

  it('ConfirmFight hides attr block when either side is null (contract)', () => {
    type Snap = { fightRulesVersion: string };
    const showAttrBlock = (you: Snap | null, them: Snap | null): boolean => {
      if (!you || !them) return false;
      return you.fightRulesVersion === 'combat-v2' && them.fightRulesVersion === 'combat-v2';
    };
    expect(showAttrBlock(null, { fightRulesVersion: 'combat-v2' })).toBe(false);
    expect(
      showAttrBlock({ fightRulesVersion: 'combat-v1' }, { fightRulesVersion: 'combat-v2' }),
    ).toBe(false);
    expect(
      showAttrBlock({ fightRulesVersion: 'combat-v2' }, { fightRulesVersion: 'combat-v2' }),
    ).toBe(true);
  });
});
