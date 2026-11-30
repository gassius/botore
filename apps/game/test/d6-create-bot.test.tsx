import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolvePaintVisual } from '../src/assembler/paints';
import { resetCaptureIntentForTests } from '../src/design-capture/captureIntentState';
import { CREATE_BOT_LAYOUT } from '../src/garage/create-bot/createBotLayout';
import { CUSTOMISE_BOT_SIZE } from '../src/garage/customise/customiseSlots';
import { PROOF_PAINTS, PROOF_WEAPONS } from '../src/garage/loadout/proofCatalogue';
import { CUSTOMISE_CAROUSEL } from '../src/garage-tag/snap/snapMetrics';
import { garageTag } from '../src/garage-tag/tokens';

const ROOT = process.cwd();

function readSource(rel: string): string {
  return readFileSync(join(ROOT, rel), 'utf8');
}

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
    TextInput: make('TextInput'),
    Image: make('Image'),
    Pressable: make('Pressable'),
    ActivityIndicator: make('ActivityIndicator'),
    ScrollView: make('ScrollView'),
    StyleSheet: {
      create: (s: object) => s,
      absoluteFillObject: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      flatten: (style: any) => {
        if (!style) return {};
        if (Array.isArray(style)) {
          return Object.assign(
            {},
            ...style.filter(Boolean).map((s: unknown) => (s && typeof s === 'object' ? s : {})),
          );
        }
        return typeof style === 'object' ? style : {};
      },
    },
    Platform: { OS: 'web' },
  };
});

vi.mock('react-native-safe-area-context', async () => {
  const R = await vi.importActual<typeof import('react')>('react');
  const SafeAreaContext = R.createContext<{
    top: number;
    right: number;
    bottom: number;
    left: number;
  } | null>(null);
  return {
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) =>
      R.createElement(
        SafeAreaContext.Provider,
        { value: { top: 0, right: 0, bottom: 34, left: 0 } },
        children,
      ),
    SafeAreaView: ({ children, ...props }: { children?: React.ReactNode; testID?: string }) => {
      const insets = R.useContext(SafeAreaContext);
      if (!insets) throw new Error('No safe area value available');
      return R.createElement('SafeAreaView', props, children);
    },
    useSafeAreaInsets: () => {
      const insets = R.useContext(SafeAreaContext);
      if (!insets) throw new Error('No safe area value available');
      return insets;
    },
  };
});

vi.mock('../src/bot/BotAssemblerSlot', () => ({
  BotAssemblerSlot: (props: { testID?: string; size?: number }) =>
    React.createElement('BotAssemblerSlot', {
      testID: props.testID ?? 'bot',
      size: props.size,
    }),
}));

vi.mock('../src/garage-tag/PartPickerStrip', () => ({
  PartPickerStrip: (props: { testID?: string }) =>
    React.createElement('PartPickerStrip', { testID: props.testID ?? 'strip' }),
}));

vi.mock('../src/audio/useTrialUiAudio', () => ({
  useTrialUiAudio: () => ({
    playCue: vi.fn(),
    playUiTap: vi.fn(),
  }),
}));

vi.mock('../src/design-capture', () => ({
  isDesignCaptureEnabled: () => false,
}));

const suggestBotName = vi.fn(async () => 'Rust Baron');
type CreateOwnedBotMockResult =
  { ok: true; characterId: string } | { ok: false; code: string; message: string };
const createOwnedBot = vi.fn(async (): Promise<CreateOwnedBotMockResult> => ({
  ok: true,
  characterId: 'player-dev-2',
}));
const onCreated = vi.fn();
const onBack = vi.fn();

let ownedBotsMock: Array<{
  characterId: string;
  displayName: string;
  wins: number;
  losses: number;
  paint: string;
  weapon: string;
  head: string;
  body: string;
  arms: string;
  legs: string;
  atlasVersion: string;
  isActive: boolean;
}> = [
  {
    characterId: 'player-hero',
    displayName: 'Hero',
    wins: 12,
    losses: 6,
    paint: 'paint-crimson',
    weapon: 'weapon-sword',
    head: 'head-visor',
    body: 'body-chassis',
    arms: 'arms-stock',
    legs: 'legs-stock',
    atlasVersion: 'v1',
    isActive: true,
  },
];
let botCapMock = 3;

vi.mock('../src/garage/LoadoutSessionContext', () => ({
  useGarageSession: () => ({
    ownedBots: ownedBotsMock,
    botCap: botCapMock,
    suggestBotName,
    createOwnedBot,
    loadout: {
      hydration: 'ready',
      dirty: false,
      saving: false,
      pendingLoadout: null,
      confirmedLoadout: null,
      displayName: null,
      characterId: null,
      lastError: null,
      lastErrorCode: null,
    },
    canProgress: false,
    selectPaint: vi.fn(),
    selectWeapon: vi.fn(),
    selectShape: vi.fn(),
    discard: vi.fn(),
    save: vi.fn(),
    renameDisplayName: vi.fn(),
    retryHydration: vi.fn(),
    signOut: vi.fn(),
    getFighterAttributes: vi.fn(),
  }),
}));

vi.mock('../src/first-run/FirstRunContext', () => ({
  useFirstRun: () => ({
    muted: true,
    musicEnabled: false,
    effectsEnabled: false,
    customiseCaptureScenario: null,
  }),
}));

vi.mock('../src/coins', () => ({
  CoinBalance: (props: { testID?: string }) =>
    React.createElement('CoinBalance', { testID: props.testID }),
  CoinPrice: () => null,
  ConfirmPurchaseModal: () => null,
  coinCopy: { notEnough: '', needHave: () => '' },
  useCoinBalance: () => ({ balance: 260 }),
}));

vi.mock('../src/session-failure/useForcedSessionFailure', () => ({
  useForcedSessionFailure: () => null,
}));

import TestRenderer, { ReactTestRenderer, act } from 'react-test-renderer';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BOT_DISPLAY_NAME_MAX_LEN } from '../src/garage/customise/botNameInput';
import { CreateBotScreen } from '../src/garage/screens/CreateBotScreen';

function findByTestId(root: ReactTestRenderer, testID: string) {
  return root.root.findByProps({ testID });
}

function tryFindByTestId(root: ReactTestRenderer, testID: string) {
  try {
    return findByTestId(root, testID);
  } catch {
    return null;
  }
}

describe('D6 / 1amjtrf0x3m Create Bot view', () => {
  let renderer: ReactTestRenderer | null = null;

  beforeEach(() => {
    suggestBotName.mockClear();
    createOwnedBot.mockClear();
    onCreated.mockClear();
    onBack.mockClear();
    createOwnedBot.mockResolvedValue({ ok: true, characterId: 'player-dev-2' });
    suggestBotName.mockResolvedValue('Rust Baron');
    ownedBotsMock = [
      {
        characterId: 'player-hero',
        displayName: 'Hero',
        wins: 12,
        losses: 6,
        paint: 'paint-crimson',
        weapon: 'weapon-sword',
        head: 'head-visor',
        body: 'body-chassis',
        arms: 'arms-stock',
        legs: 'legs-stock',
        atlasVersion: 'v1',
        isActive: true,
      },
    ];
    botCapMock = 3;
    resetCaptureIntentForTests();
  });

  afterEach(() => {
    if (renderer) {
      act(() => {
        renderer!.unmount();
      });
      renderer = null;
    }
  });

  it('wires name+build step 1 then Customise create mode; no paint/weapon on step 1', () => {
    const screen = readSource('src/garage/screens/CreateBotScreen.tsx');
    expect(screen).toContain('BOT_DISPLAY_NAME_MAX_LEN');
    expect(screen).toContain('clampBotNameDraft');
    expect(screen).toContain('BOT_NAME_INPUT_IME_PROPS');
    expect(screen).toContain('create-bot-name');
    expect(screen).toContain('create-bot-reroll');
    expect(screen).toContain('create-bot-next');
    expect(screen).toContain('create-bot-helper');
    // D2: points-left ready gate is visible text (not a 0×0 probe).
    expect(screen).toContain('create-bot-step1-points-left-ready');
    expect(screen).not.toContain('captureProbe');
    expect(screen).toContain('create-bot-build');
    expect(screen).toContain('mode="create"');
    expect(screen).toContain('CREATE_BOT_LAYOUT');
    expect(screen).not.toContain('create-bot-weapon-strip');
    expect(screen).not.toContain('Starting paint');
    expect(CREATE_BOT_LAYOUT.heroHeight).toBe(234);
    expect(CREATE_BOT_LAYOUT.spriteBox).toBe(218);
    expect(CREATE_BOT_LAYOUT.labelInk).toBe('#5E574C');
    expect(garageTag.labelInk).toBe('#5E574C');
    // Step 2 reuses Customise bot size (3f wins).
    expect(CUSTOMISE_BOT_SIZE).toBe(240);

    const customise = readSource('src/garage/screens/CustomiseScreen.tsx');
    expect(customise).toContain("mode === 'create'");
    expect(customise).toContain('create-bot-look-tabs');
    expect(customise).toContain('create-bot-submit');
    expect(customise).toContain('CUSTOMISE_BOT_SIZE + 100');
    expect(customise).toContain('styles.stageCreate');

    const slot = readSource('src/first-run/slots/CreateBotSlot.tsx');
    expect(slot).toContain('CreateBotScreen');
    expect(slot).toContain("goTo('Stable')");

    const stableSlot = readSource('src/first-run/slots/StableSlot.tsx');
    expect(stableSlot).toContain("goTo('CreateBot')");
  });

  it('starting paints are solids only; weapons reuse Customise snap metrics', () => {
    const solids = PROOF_PAINTS.filter((p) => resolvePaintVisual(p.uiAlias).kind === 'solid');
    expect(solids.length).toBeGreaterThanOrEqual(3);
    expect(solids.every((p) => resolvePaintVisual(p.uiAlias).kind === 'solid')).toBe(true);
    // Not an empty capture fixture — catalogue always has weapons for the strip.
    expect(PROOF_WEAPONS.length).toBeGreaterThanOrEqual(3);
    expect(CUSTOMISE_CAROUSEL.visibleCount).toBe(3);
    expect(CUSTOMISE_CAROUSEL.viewportClip).toBe(346);
  });

  it('does not put character ids in player-facing Create Bot copy', () => {
    const screen = readSource('src/garage/screens/CreateBotScreen.tsx');
    expect(screen).not.toMatch(/characterId/);
    expect(screen).not.toMatch(/player-hero/);
    expect(screen).toContain('Your Ludus is full');
  });

  it('disables Next for whitespace-only names', async () => {
    await act(async () => {
      renderer = TestRenderer.create(
        <SafeAreaProvider>
          <CreateBotScreen onCreated={onCreated} onBack={onBack} />
        </SafeAreaProvider>,
      );
    });

    await act(async () => {
      findByTestId(renderer!, 'create-bot-name').props.onChangeText('   ');
    });

    expect(findByTestId(renderer!, 'create-bot-next').props.disabled).toBe(true);
  });

  async function goToLookStep() {
    await act(async () => {
      findByTestId(renderer!, 'create-bot-next').props.onPress();
    });
  }

  it('preserves name case and omits textTransform on Create Bot input (Android E13)', async () => {
    await act(async () => {
      renderer = TestRenderer.create(
        <SafeAreaProvider>
          <CreateBotScreen onCreated={onCreated} onBack={onBack} />
        </SafeAreaProvider>,
      );
    });

    const input = findByTestId(renderer!, 'create-bot-name');
    expect(StyleSheet.flatten(input.props.style).textTransform).toBeUndefined();
    expect(input.props.autoCorrect).toBe(false);
    expect(input.props.autoComplete).toBe('off');
    expect(input.props.autoCapitalize).toBe('none');
    expect(input.props.maxLength).toBe(BOT_DISPLAY_NAME_MAX_LEN);

    await act(async () => {
      input.props.onChangeText('aBcDe');
    });
    expect(findByTestId(renderer!, 'create-bot-name').props.value).toBe('aBcDe');
  });

  it('shows at-cap branch when owned bots reach cap', async () => {
    ownedBotsMock = [1, 2, 3].map((n) => ({
      characterId: `bot-${n}`,
      displayName: `Bot ${n}`,
      wins: 0,
      losses: 0,
      paint: 'paint-cobalt',
      weapon: 'weapon-sword',
      head: 'head-visor',
      body: 'body-chassis',
      arms: 'arms-stock',
      legs: 'legs-stock',
      atlasVersion: 'v1',
      isActive: n === 1,
    }));
    botCapMock = 3;

    await act(async () => {
      renderer = TestRenderer.create(
        <SafeAreaProvider>
          <CreateBotScreen onCreated={onCreated} onBack={onBack} />
        </SafeAreaProvider>,
      );
    });

    expect(findByTestId(renderer!, 'create-bot-at-cap')).toBeTruthy();
    expect(tryFindByTestId(renderer!, 'create-bot-submit')).toBeNull();
  });

  it('advances to look step then creates; keeps paint/weapon on draft', async () => {
    await act(async () => {
      renderer = TestRenderer.create(
        <SafeAreaProvider>
          <CreateBotScreen onCreated={onCreated} onBack={onBack} />
        </SafeAreaProvider>,
      );
    });

    expect(findByTestId(renderer!, 'create-bot-build')).toBeTruthy();
    expect(tryFindByTestId(renderer!, 'create-bot-look-tabs')).toBeNull();

    await goToLookStep();

    expect(findByTestId(renderer!, 'create-bot-look-tabs')).toBeTruthy();
    expect(findByTestId(renderer!, 'create-bot-submit')).toBeTruthy();
    expect(findByTestId(renderer!, 'create-bot-assembler').props.size).toBe(CUSTOMISE_BOT_SIZE);

    await act(async () => {
      findByTestId(renderer!, 'create-bot-submit').props.onPress();
    });

    expect(createOwnedBot).toHaveBeenCalledWith(
      expect.objectContaining({
        freePoints: { str: 2, spd: 1, agi: 1, sta: 2 },
        paint: 'paint-cobalt',
        weapon: 'weapon-sword',
      }),
    );
    expect(onCreated).toHaveBeenCalledTimes(1);
  });

  it('shows error and clears busy when createOwnedBot rejects', async () => {
    createOwnedBot.mockRejectedValueOnce(new Error('network'));

    await act(async () => {
      renderer = TestRenderer.create(
        <SafeAreaProvider>
          <CreateBotScreen onCreated={onCreated} onBack={onBack} />
        </SafeAreaProvider>,
      );
    });
    await goToLookStep();

    await act(async () => {
      findByTestId(renderer!, 'create-bot-submit').props.onPress();
    });

    expect(findByTestId(renderer!, 'create-bot-error').props.children).toContain(
      'Connection problem',
    );
    expect(findByTestId(renderer!, 'create-bot-submit').props.busy).toBe(false);
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('keeps Look step on non-name createOwnedBot failure (B1)', async () => {
    createOwnedBot.mockResolvedValueOnce({
      ok: false,
      code: 'network_error',
      message: 'Connection problem. Try again.',
    });

    await act(async () => {
      renderer = TestRenderer.create(
        <SafeAreaProvider>
          <CreateBotScreen onCreated={onCreated} onBack={onBack} />
        </SafeAreaProvider>,
      );
    });
    await goToLookStep();

    await act(async () => {
      findByTestId(renderer!, 'create-bot-submit').props.onPress();
    });

    expect(findByTestId(renderer!, 'create-bot-look-tabs')).toBeTruthy();
    expect(findByTestId(renderer!, 'create-bot-error').props.children).toBe(
      'Connection problem. Try again.',
    );
    expect(String(findByTestId(renderer!, 'create-bot-error').props.children)).not.toContain(
      'Pick another name',
    );
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('returns to Step 1 only for name_taken (B1)', async () => {
    createOwnedBot.mockResolvedValueOnce({
      ok: false,
      code: 'name_taken',
      message: 'You already have a bot with that name',
    });

    await act(async () => {
      renderer = TestRenderer.create(
        <SafeAreaProvider>
          <CreateBotScreen onCreated={onCreated} onBack={onBack} />
        </SafeAreaProvider>,
      );
    });
    await goToLookStep();

    await act(async () => {
      findByTestId(renderer!, 'create-bot-submit').props.onPress();
    });

    expect(tryFindByTestId(renderer!, 'create-bot-look-tabs')).toBeNull();
    expect(findByTestId(renderer!, 'create-bot-build')).toBeTruthy();
    expect(findByTestId(renderer!, 'create-bot-error').props.children).toBe('Pick another name');
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('mounts stats panel and solids-only paint on Look (B2/M1)', async () => {
    await act(async () => {
      renderer = TestRenderer.create(
        <SafeAreaProvider>
          <CreateBotScreen onCreated={onCreated} onBack={onBack} />
        </SafeAreaProvider>,
      );
    });
    await goToLookStep();

    expect(findByTestId(renderer!, 'create-bot-stats-panel')).toBeTruthy();
    const picker = findByTestId(renderer!, 'create-bot-look-picker');
    const cards = picker.props.cards as Array<{ id: string }>;
    expect(cards.some((c) => c.id === 'paint-hazard')).toBe(false);
    expect(cards.some((c) => c.id === 'paint-racing')).toBe(false);
    expect(cards.some((c) => c.id === 'paint-cobalt')).toBe(true);
  });

  it('disables Look back while Creating (M3)', async () => {
    let resolveCreate!: (v: { ok: true; characterId: string }) => void;
    createOwnedBot.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        }),
    );

    await act(async () => {
      renderer = TestRenderer.create(
        <SafeAreaProvider>
          <CreateBotScreen onCreated={onCreated} onBack={onBack} />
        </SafeAreaProvider>,
      );
    });
    await goToLookStep();

    await act(async () => {
      findByTestId(renderer!, 'create-bot-submit').props.onPress();
    });

    expect(findByTestId(renderer!, 'create-bot-look-back').props.disabled).toBe(true);
    expect(findByTestId(renderer!, 'create-bot-submit').props.busy).toBe(true);

    await act(async () => {
      resolveCreate({ ok: true, characterId: 'player-dev-2' });
    });
  });

  it('latches double-tap on Create bot', async () => {
    let resolveCreate!: (v: { ok: true; characterId: string }) => void;
    createOwnedBot.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        }),
    );

    await act(async () => {
      renderer = TestRenderer.create(
        <SafeAreaProvider>
          <CreateBotScreen onCreated={onCreated} onBack={onBack} />
        </SafeAreaProvider>,
      );
    });
    await goToLookStep();

    await act(async () => {
      findByTestId(renderer!, 'create-bot-submit').props.onPress();
      findByTestId(renderer!, 'create-bot-submit').props.onPress();
    });

    expect(createOwnedBot).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveCreate({ ok: true, characterId: 'player-dev-2' });
    });

    expect(onCreated).toHaveBeenCalledTimes(1);
  });
});
