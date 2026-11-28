/**
 * Coin UI components — RN mocked like other behavioural screen tests.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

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
    Modal: ({
      visible,
      children,
      ...props
    }: {
      visible?: boolean;
      children?: React.ReactNode;
      testID?: string;
    }) => (visible ? R.createElement('Modal', props, children) : null),
    StyleSheet: {
      create: (s: object) => s,
      absoluteFillObject: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
    },
    Pressable: make('Pressable'),
    Platform: { OS: 'web' },
  };
});

vi.mock('../src/coins/coinArt', () => ({
  coinIconSource: () => 1,
  coinArt: { source16: 1, source20: 1, source24: 1 },
}));

import TestRenderer, { ReactTestRenderer, act } from 'react-test-renderer';
import { CoinAward } from '../src/coins/CoinAward';
import { CoinBalance } from '../src/coins/CoinBalance';
import { CoinBalanceContext } from '../src/coins/coinBalanceContext';
import { CoinPrice } from '../src/coins/CoinPrice';
import { ConfirmPurchaseModal } from '../src/coins/ConfirmPurchaseModal';
import { coinCopy } from '../src/coins/coinCopy';

function findByTestId(root: ReactTestRenderer, testID: string) {
  return root.root.findByProps({ testID });
}

function findByLabelText(root: ReactTestRenderer, label: string) {
  return root.root.findByProps({ accessibilityLabel: label });
}

function wrap(
  ui: React.ReactElement,
  balance = 200,
  status: 'loading' | 'ready' | 'error' = 'ready',
) {
  return (
    <CoinBalanceContext.Provider
      value={{
        balance,
        status,
        setBalance: () => undefined,
        refresh: async () => undefined,
      }}
    >
      {ui}
    </CoinBalanceContext.Provider>
  );
}

describe('CoinBalance', () => {
  let renderer: ReactTestRenderer | null = null;

  afterEach(() => {
    if (renderer) {
      act(() => {
        renderer!.unmount();
      });
      renderer = null;
    }
  });

  it('renders number and a11y label', () => {
    act(() => {
      renderer = TestRenderer.create(wrap(<CoinBalance testID="cb" />, 200));
    });
    expect(findByTestId(renderer!, 'cb-value').props.children).toBe('200');
    expect(findByLabelText(renderer!, coinCopy.a11yBalance(200))).toBeTruthy();
  });

  it('shows 0 and loading opacity', () => {
    act(() => {
      renderer = TestRenderer.create(wrap(<CoinBalance testID="cb" />, 0, 'loading'));
    });
    expect(findByTestId(renderer!, 'cb-value').props.children).toBe('0');
    expect(findByTestId(renderer!, 'cb-pill').props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ opacity: 0.5 })]),
    );
  });
});

describe('CoinPrice', () => {
  let renderer: ReactTestRenderer | null = null;

  afterEach(() => {
    if (renderer) {
      act(() => {
        renderer!.unmount();
      });
      renderer = null;
    }
  });

  it('marks unaffordable with error colours', () => {
    act(() => {
      renderer = TestRenderer.create(wrap(<CoinPrice price={80} balance={200} testID="price" />));
    });
    expect(findByTestId(renderer!, 'price-value').props.children).toBe('80');
    act(() => {
      renderer!.update(wrap(<CoinPrice price={250} balance={200} testID="price" />));
    });
    expect(findByTestId(renderer!, 'price-value').props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ color: '#8C372C' })]),
    );
  });
});

describe('ConfirmPurchaseModal', () => {
  let renderer: ReactTestRenderer | null = null;

  afterEach(() => {
    if (renderer) {
      act(() => {
        renderer!.unmount();
      });
      renderer = null;
    }
  });

  it('shows player unlock copy and disables BUY when unaffordable', () => {
    act(() => {
      renderer = TestRenderer.create(
        wrap(
          <ConfirmPurchaseModal
            visible
            price={250}
            balance={200}
            itemName="Hazard"
            category="Paint"
            onConfirm={() => undefined}
            onCancel={() => undefined}
            testID="modal"
          />,
        ),
      );
    });
    expect(findByTestId(renderer!, 'modal-subtitle').props.children).toBe(
      coinCopy.unlocksForPlayer('Paint'),
    );
    expect(
      String(findByTestId(renderer!, 'modal-subtitle').props.children).toLowerCase(),
    ).not.toContain('bot');
    expect(findByTestId(renderer!, 'modal-after').props.children).toBe(coinCopy.balanceAfter(0));
    expect(findByTestId(renderer!, 'modal-buy').props.disabled).toBe(true);
  });
});

describe('CoinAward', () => {
  let renderer: ReactTestRenderer | null = null;

  afterEach(() => {
    if (renderer) {
      act(() => {
        renderer!.unmount();
      });
      renderer = null;
    }
  });

  it('renders +n COINS', () => {
    act(() => {
      renderer = TestRenderer.create(<CoinAward amount={20} testID="award" />);
    });
    expect(findByTestId(renderer!, 'award-label').props.children).toBe('+20 COINS');
  });
});
