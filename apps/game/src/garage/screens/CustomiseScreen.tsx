import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { shouldPlayEquipCue, shouldPlaySelectCue } from '../../audio';
import { useTrialUiAudio } from '../../audio/useTrialUiAudio';
import { BotAssemblerSlot } from '../../bot/BotAssemblerSlot';
import { HEAVIEST_SHAPES, SHAPE_SLOTS, shapePartId } from '../../assembler/shapes';
import {
  CoinBalance,
  CoinPrice,
  ConfirmPurchaseModal,
  coinCopy,
  useCoinBalance,
} from '../../coins';
import {
  Nameplate,
  PartPickerStrip,
  type PartPickerCard,
  PrimaryButton,
  SecondaryButton,
  ScreenChrome,
  ScreenHeader,
  StatusErrorBanner,
  TabBar,
  garageTag,
} from '../../garage-tag';
import { playerFacingDisplayName } from '../../identity/platformPlayerId';
import { classifySessionFailure, sessionFailureCopy } from '../../session-failure';
import { SessionFailureBanner } from '../../session-failure/SessionFailureBanner';
import { isDesignCaptureEnabled } from '../../design-capture';
import { useFirstRun } from '../../first-run/FirstRunContext';
import { useForcedSessionFailure } from '../../session-failure/useForcedSessionFailure';
import {
  BOT_DISPLAY_NAME_MAX_LEN,
  BOT_NAME_INPUT_IME_PROPS,
  clampBotNameDraft,
} from '../customise/botNameInput';
import type { CoreAttributes, SecondaryAttributes } from '@botore/domain';
import { CustomiseStatsPanel, DEFAULT_FREE_POINTS, previewFighterV2 } from '../../attributes';
import { peekCaptureIntent } from '../../design-capture/captureIntentState';
import {
  CUSTOMISE_BOT_SIZE,
  CUSTOMISE_SLOTS,
  CUSTOMISE_STAGE_MIN_HEIGHT,
  CUSTOMISE_STATS_PANEL_HEIGHT,
  EQUIPPED_CONFIRM_MS,
  buildPaintPickerCards,
  buildShapePickerCards,
  buildWeaponPickerCards,
  isShapeSlot,
  pickerMetaLabel,
  type CustomiseSlotId,
} from '../customise/customiseSlots';
import {
  PROOF_PAINTS,
  PROOF_SHAPES,
  PROOF_WEAPONS,
  paintCatalogueId,
  paintUiAlias,
  weaponUiAlias,
} from '../loadout/proofCatalogue';
import { resolvePaintVisual } from '../../assembler/paints';
import { useGarageSession } from '../LoadoutSessionContext';

export type CustomiseCreateDraft = {
  readonly displayName: string;
  readonly paintId: string;
  readonly weaponId: string;
  readonly freePoints?: CoreAttributes;
  readonly helperText?: string;
  readonly busy?: boolean;
  readonly error?: string | null;
  readonly onPaintChange: (paintId: string) => void;
  readonly onWeaponChange: (weaponId: string) => void;
  readonly onNameChange: (name: string) => void;
  readonly onCreate: () => void;
};

/** Customisation domain — mounts into shell Customise slot (or Create Bot look step). */
export function CustomiseScreen(props: {
  onBack: () => void;
  onSaved?: () => void;
  /** Create Bot Step 2 — same component, paint+weapon only, instant picks. */
  mode?: 'edit' | 'create';
  createDraft?: CustomiseCreateDraft;
  createProgress?: React.ReactNode;
}): React.ReactElement {
  const createMode = props.mode === 'create' && props.createDraft != null;
  const draft = props.createDraft;
  const {
    loadout,
    canProgress,
    selectPaint,
    selectWeapon,
    selectShape,
    discard,
    save,
    renameDisplayName,
    retryHydration,
    signOut,
    getFighterAttributes,
  } = useGarageSession();
  const { muted, musicEnabled, effectsEnabled, customiseCaptureScenario } = useFirstRun();
  const uiAudio = useTrialUiAudio({ muted, musicEnabled, effectsEnabled });
  const { balance: coinBalance } = useCoinBalance();
  const forced = useForcedSessionFailure();
  const [tab, setTab] = useState<CustomiseSlotId>(createMode ? 'paint' : 'weapon');
  const [equipFlash, setEquipFlash] = useState(false);
  /** B3: chips + stats panel only when fightRulesVersion is combat-v2. */
  const [showV2Stats, setShowV2Stats] = useState(() => isDesignCaptureEnabled() || createMode);
  /** Server snapshot for the equipped loadout (free + quirk included). */
  const [serverCore, setServerCore] = useState<CoreAttributes | null>(null);
  const [serverSec, setServerSec] = useState<SecondaryAttributes | null>(null);
  const showConfirmPurchase =
    isDesignCaptureEnabled() && customiseCaptureScenario === 'confirm-purchase';
  const showUnaffordable = isDesignCaptureEnabled() && customiseCaptureScenario === 'unaffordable';
  const showPricedTiles =
    isDesignCaptureEnabled() &&
    (customiseCaptureScenario === 'confirm-purchase' ||
      customiseCaptureScenario === 'unaffordable' ||
      customiseCaptureScenario === 'priced');
  /** Affordable demo price; unaffordable uses a high tag so the error colours show. */
  const capturePrice = showUnaffordable ? 9999 : 80;
  /** D7 nameplate pencil — pending until Equip calls rename_owned_character. */
  const [nameEditing, setNameEditing] = useState(false);
  const [pendingName, setPendingName] = useState(() =>
    playerFacingDisplayName(loadout.displayName ?? 'Bot'),
  );
  const [nameBaseline, setNameBaseline] = useState(() =>
    playerFacingDisplayName(loadout.displayName ?? 'Bot'),
  );
  const equipFlashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCaptureScenario = useRef<string | null>(null);
  const captureEquipArmed = useRef(false);
  const captureEquipHold = useRef(false);
  /** Create Look: freeze entry weapon so pending picks show a delta (B2). */
  const [createEquippedWeaponId] = useState(() => props.createDraft?.weaponId ?? 'weapon-sword');
  /** Design-capture: remount strip at a whole snap stop (hazard / unlocked weapons). */
  const [capturePickerIndex, setCapturePickerIndex] = useState(0);
  const preview = loadout.pendingLoadout;
  const editingLocked = loadout.saving || loadout.hydration !== 'ready';
  const previewWeapon = preview ? weaponUiAlias(preview.weapon) : 'sword';
  const previewPaint = preview ? paintUiAlias(preview.paint) : 'oxide';
  const displayName = playerFacingDisplayName(pendingName || 'Bot');
  const nameDirty = pendingName.trim() !== nameBaseline.trim();

  useEffect(() => {
    // Hydration / remote name refresh resets baseline when not dirty-editing.
    if (nameEditing || nameDirty) return;
    const next = playerFacingDisplayName(loadout.displayName ?? 'Bot');
    setPendingName(next);
    setNameBaseline(next);
  }, [loadout.displayName, nameEditing, nameDirty]);

  useEffect(() => {
    const characterId = loadout.characterId;
    if (!characterId || loadout.hydration !== 'ready') return;
    let cancelled = false;
    void getFighterAttributes(characterId).then((r) => {
      if (cancelled) return;
      if (isDesignCaptureEnabled()) {
        setShowV2Stats(true);
      } else {
        setShowV2Stats(r.ok && r.fightRulesVersion === 'combat-' + 'v2');
      }
      if (r.ok) {
        setServerCore(r.core);
        setServerSec(r.sec);
      } else {
        setServerCore(null);
        setServerSec(null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [getFighterAttributes, loadout.characterId, loadout.hydration, loadout.confirmedLoadout]);

  const clearEquipFlash = () => {
    if (equipFlashTimer.current) {
      clearTimeout(equipFlashTimer.current);
      equipFlashTimer.current = null;
    }
    captureEquipHold.current = false;
    setEquipFlash(false);
  };

  useEffect(() => {
    return () => {
      if (equipFlashTimer.current) clearTimeout(equipFlashTimer.current);
    };
  }, []);

  // End Equipped flash as soon as the player dirties again (show Oxide dot).
  // Capture "equipped" hold skips this so the still stays Equipped.
  useEffect(() => {
    if (loadout.dirty && equipFlash && !captureEquipHold.current) clearEquipFlash();
  }, [loadout.dirty, equipFlash]);

  // D3 native design-capture: drive Paint clean / dirty / Equipped / Weapon soon.
  // Equipped is two-phase: dirty first, then save on the next render (save() reads
  // loadout from context — calling it in the same tick as selectPaint is a no-op).
  useEffect(() => {
    if (!isDesignCaptureEnabled() || !customiseCaptureScenario) return;
    if (loadout.hydration !== 'ready' || !loadout.pendingLoadout || !loadout.confirmedLoadout) {
      return;
    }

    const alternatePaint = (): string => {
      const confirmed = paintUiAlias(loadout.confirmedLoadout!.paint);
      const next = PROOF_PAINTS.find((p) => p.uiAlias !== confirmed) ?? PROOF_PAINTS[1];
      return paintCatalogueId(next.uiAlias);
    };

    const equipScenario =
      customiseCaptureScenario === 'equipped' || customiseCaptureScenario === 'shape-equipped';
    if (equipScenario && captureEquipArmed.current) {
      if (lastCaptureScenario.current === customiseCaptureScenario) return;
      if (!loadout.dirty || loadout.saving) return;
      lastCaptureScenario.current = customiseCaptureScenario;
      void (async () => {
        const ok = await save();
        if (!ok) {
          // Allow a later dirty tick to retry.
          lastCaptureScenario.current = null;
          return;
        }
        if (equipFlashTimer.current) clearTimeout(equipFlashTimer.current);
        equipFlashTimer.current = null;
        captureEquipHold.current = true;
        setEquipFlash(true);
        console.log(`BOTORE_CAPTURE_CUSTOMISE:${customiseCaptureScenario}`);
      })();
      return;
    }

    if (lastCaptureScenario.current === customiseCaptureScenario) return;
    captureEquipHold.current = false;
    captureEquipArmed.current = false;

    if (customiseCaptureScenario === 'paint-clean') {
      lastCaptureScenario.current = customiseCaptureScenario;
      if (loadout.dirty) discard();
      setTab('paint');
      setCapturePickerIndex(0);
      clearEquipFlash();
      console.log('BOTORE_CAPTURE_CUSTOMISE:paint-clean');
      return;
    }
    if (customiseCaptureScenario === 'paint-dirty') {
      lastCaptureScenario.current = customiseCaptureScenario;
      if (loadout.dirty) discard();
      setTab('paint');
      setCapturePickerIndex(0);
      clearEquipFlash();
      selectPaint(alternatePaint());
      console.log('BOTORE_CAPTURE_CUSTOMISE:paint-dirty');
      return;
    }
    if (customiseCaptureScenario === 'equipped') {
      if (loadout.dirty) discard();
      setTab('paint');
      setCapturePickerIndex(0);
      clearEquipFlash();
      selectPaint(alternatePaint());
      captureEquipArmed.current = true;
      return;
    }
    if (customiseCaptureScenario === 'weapon-soon') {
      lastCaptureScenario.current = customiseCaptureScenario;
      if (loadout.dirty) discard();
      clearEquipFlash();
      setTab('weapon');
      setCapturePickerIndex(0);
      console.log('BOTORE_CAPTURE_CUSTOMISE:weapon-soon');
      return;
    }
    if (customiseCaptureScenario === 'paint-hazard') {
      lastCaptureScenario.current = customiseCaptureScenario;
      if (loadout.dirty) discard();
      clearEquipFlash();
      setTab('paint');
      const hazardIdx = PROOF_PAINTS.findIndex((p) => p.partId === 'paint-hazard');
      setCapturePickerIndex(Math.max(0, hazardIdx));
      selectPaint(paintCatalogueId('hazard'));
      console.log('BOTORE_CAPTURE_CUSTOMISE:paint-hazard');
      return;
    }
    // Coins design-capture: Paint tab with Hazard in view (priced / modal / toast).
    if (
      customiseCaptureScenario === 'confirm-purchase' ||
      customiseCaptureScenario === 'unaffordable' ||
      customiseCaptureScenario === 'priced'
    ) {
      lastCaptureScenario.current = customiseCaptureScenario;
      if (loadout.dirty) discard();
      clearEquipFlash();
      setTab('paint');
      const hazardIdx = PROOF_PAINTS.findIndex((p) => p.partId === 'paint-hazard');
      setCapturePickerIndex(Math.max(0, hazardIdx));
      // Keep an owned paint selected so Hazard stays unowned + priced.
      selectPaint(paintCatalogueId('oxide'));
      console.log(`BOTORE_CAPTURE_CUSTOMISE:${customiseCaptureScenario}`);
      return;
    }
    if (customiseCaptureScenario === 'weapon-unlocked') {
      lastCaptureScenario.current = customiseCaptureScenario;
      if (loadout.dirty) discard();
      clearEquipFlash();
      setTab('weapon');
      // Last whole stop: 7 weapons, 3 visible → max index 4 (hammer/spear/shield).
      // Select mace so an unlocked A4 weapon is equipped on the robot too.
      const maceIdx = PROOF_WEAPONS.findIndex((w) => w.partId === 'weapon-mace');
      const lastStop = Math.max(0, PROOF_WEAPONS.length - 3);
      setCapturePickerIndex(lastStop);
      selectWeapon(PROOF_WEAPONS[Math.max(0, maceIdx)]!.partId);
      console.log('BOTORE_CAPTURE_CUSTOMISE:weapon-unlocked');
      return;
    }
    if (customiseCaptureScenario === 'shape-head-welder') {
      lastCaptureScenario.current = customiseCaptureScenario;
      if (loadout.dirty) discard();
      clearEquipFlash();
      setTab('head');
      setCapturePickerIndex(0);
      selectShape('head', 'welder');
      console.log('BOTORE_CAPTURE_CUSTOMISE:shape-head-welder');
      return;
    }
    if (customiseCaptureScenario === 'shape-body-boiler') {
      lastCaptureScenario.current = customiseCaptureScenario;
      if (loadout.dirty) discard();
      clearEquipFlash();
      setTab('body');
      setCapturePickerIndex(0);
      selectShape('body', 'boiler');
      console.log('BOTORE_CAPTURE_CUSTOMISE:shape-body-boiler');
      return;
    }
    if (customiseCaptureScenario === 'shape-heaviest') {
      lastCaptureScenario.current = customiseCaptureScenario;
      if (loadout.dirty) discard();
      clearEquipFlash();
      setTab('legs');
      setCapturePickerIndex(0);
      for (const slot of SHAPE_SLOTS) selectShape(slot, HEAVIEST_SHAPES[slot]);
      console.log('BOTORE_CAPTURE_CUSTOMISE:shape-heaviest');
      return;
    }
    if (customiseCaptureScenario === 'shape-equipped') {
      if (loadout.dirty) discard();
      clearEquipFlash();
      setTab('body');
      setCapturePickerIndex(0);
      // Equip needs a dirty diff: heaviest unless already confirmed, else stock.
      const confirmed = loadout.confirmedLoadout;
      const heaviestConfirmed = SHAPE_SLOTS.every(
        (slot) => confirmed[slot] === shapePartId(slot, HEAVIEST_SHAPES[slot]),
      );
      for (const slot of SHAPE_SLOTS) {
        selectShape(slot, heaviestConfirmed ? PROOF_SHAPES[slot][0].alias : HEAVIEST_SHAPES[slot]);
      }
      captureEquipArmed.current = true;
    }
  }, [
    customiseCaptureScenario,
    loadout.hydration,
    loadout.pendingLoadout,
    loadout.confirmedLoadout,
    loadout.dirty,
    loadout.saving,
    discard,
    selectPaint,
    selectWeapon,
    selectShape,
    save,
  ]);

  const errorKind = loadout.lastError
    ? classifySessionFailure({
        code: loadout.lastErrorCode,
        message: loadout.lastError,
      })
    : null;
  const failureKind =
    forced ?? (errorKind === 'offline' || errorKind === 'auth_expired' ? errorKind : null);

  const tabs = useMemo(
    () =>
      CUSTOMISE_SLOTS.map((slot) => ({
        id: slot.id,
        label: slot.label,
        disabled: !slot.hasContent,
      })),
    [],
  );

  const paintCards = useMemo(() => buildPaintPickerCards(previewPaint), [previewPaint]);
  const weaponCards = useMemo(() => buildWeaponPickerCards(previewWeapon), [previewWeapon]);
  const previewShapeId = preview && isShapeSlot(tab) ? preview[tab] : null;
  const shapeCards = useMemo(
    () => (isShapeSlot(tab) && previewShapeId ? buildShapePickerCards(tab, previewShapeId) : []),
    [tab, previewShapeId],
  );
  /** Design-capture: mark Hazard (and Racing) as buyable unowned with CoinPrice. */
  const capturePaintCards = useMemo((): PartPickerCard[] => {
    if (!showPricedTiles) return paintCards;
    const balance = coinBalance > 0 ? coinBalance : 200;
    return paintCards.map((card) => {
      if (card.id !== 'paint-hazard' && card.id !== 'paint-racing') return card;
      return {
        ...card,
        selected: false,
        priceNode: (
          <CoinPrice
            price={capturePrice}
            balance={balance}
            size="tile"
            testID={`customise-price-${card.id}`}
          />
        ),
      };
    });
  }, [showPricedTiles, paintCards, coinBalance, capturePrice]);
  const stripChips = <T extends { statChips?: unknown }>(cards: readonly T[]): T[] =>
    showV2Stats
      ? [...cards]
      : cards.map((c) => {
          const {
            statChips: _s,
            noStatChange: _n,
            ...rest
          } = c as T & {
            statChips?: unknown;
            noStatChange?: unknown;
          };
          return rest as T;
        });
  const activeCards = stripChips(
    (isShapeSlot(tab)
      ? shapeCards
      : tab === 'paint'
        ? capturePaintCards
        : weaponCards) as readonly {
      statChips?: unknown;
      noStatChange?: unknown;
    }[],
  ) as PartPickerCard[];
  const ownedCount = isShapeSlot(tab)
    ? PROOF_SHAPES[tab].length
    : tab === 'paint'
      ? PROOF_PAINTS.length
      : PROOF_WEAPONS.length;
  const slotLabel = CUSTOMISE_SLOTS.find((s) => s.id === tab)?.label ?? 'Parts';

  const confirmed = loadout.confirmedLoadout;
  const statsWeapon = preview?.weapon ?? confirmed?.weapon ?? 'weapon-sword';
  const statsArms = preview?.arms ?? confirmed?.arms ?? 'arms-stock';
  const equippedPartId =
    tab === 'weapon'
      ? (confirmed?.weapon ?? 'weapon-sword')
      : tab === 'arms'
        ? (confirmed?.arms ?? 'arms-stock')
        : tab === 'head' || tab === 'body' || tab === 'legs'
          ? (confirmed?.[tab] ?? `${tab}-stock`)
          : (confirmed?.paint ?? 'paint-oxide');
  const pendingPartId =
    tab === 'weapon'
      ? statsWeapon
      : tab === 'arms'
        ? statsArms
        : tab === 'head' || tab === 'body' || tab === 'legs'
          ? (preview?.[tab] ?? equippedPartId)
          : (preview?.paint ?? equippedPartId);
  const equippedPartLabel =
    tab === 'weapon'
      ? (PROOF_WEAPONS.find((w) => w.partId === equippedPartId)?.label ?? 'Weapon')
      : tab === 'paint'
        ? (PROOF_PAINTS.find((p) => p.partId === equippedPartId)?.label ?? 'Paint')
        : isShapeSlot(tab)
          ? (PROOF_SHAPES[tab].find((s) => s.partId === equippedPartId)?.label ?? tab)
          : tab;
  const statsMode = tab === 'head' || tab === 'body' || tab === 'legs' ? 'core' : 'secondaries';
  const showStatsPanel =
    showV2Stats && tab !== 'paint' && Boolean(preview && confirmed && serverCore && serverSec);

  // Confirm-purchase capture is Hazard paint — cosmetics have no attribute delta (D3).

  const onBack = () => {
    if (loadout.saving) return;
    uiAudio.playCue('uiBack');
    if (loadout.dirty || nameDirty) onDiscard();
    props.onBack();
  };

  const onSelectPaint = (paintId: string) => {
    if (editingLocked) return;
    selectPaint(paintId);
    if (shouldPlaySelectCue(true)) uiAudio.playCue('select');
  };

  const onSelectWeapon = (weaponId: string) => {
    if (editingLocked) return;
    selectWeapon(weaponId);
    if (shouldPlaySelectCue(true)) uiAudio.playCue('select');
  };

  const onSelectCard = (cardId: string) => {
    if (isShapeSlot(tab)) {
      if (editingLocked) return;
      selectShape(tab, cardId);
      if (shouldPlaySelectCue(true)) uiAudio.playCue('select');
      return;
    }
    if (tab === 'paint') {
      onSelectPaint(cardId);
      return;
    }
    onSelectWeapon(cardId);
  };

  const flashEquipped = () => {
    if (equipFlashTimer.current) clearTimeout(equipFlashTimer.current);
    setEquipFlash(true);
    equipFlashTimer.current = setTimeout(() => {
      setEquipFlash(false);
      equipFlashTimer.current = null;
    }, EQUIPPED_CONFIRM_MS);
  };

  const onDiscard = () => {
    discard();
    setPendingName(nameBaseline);
    setNameEditing(false);
  };

  const onEquip = async () => {
    // Nameplate → rename_owned_character; paint/weapon/shapes → save_bot_loadout.
    let ok = true;
    const nextName = playerFacingDisplayName(clampBotNameDraft(pendingName) || 'Bot');
    if (nameDirty) {
      ok = await renameDisplayName(nextName);
    }
    if (ok && loadout.dirty) {
      ok = await save();
    }
    if (shouldPlayEquipCue(ok)) uiAudio.playCue('equip');
    if (ok) {
      setPendingName(nextName);
      setNameBaseline(nextName);
      setNameEditing(false);
      flashEquipped();
      props.onSaved?.();
    }
  };

  const onFailureAction = () => {
    if (failureKind === 'auth_expired') {
      void signOut();
      return;
    }
    if (loadout.hydration !== 'ready') {
      void retryHydration();
      return;
    }
    if (loadout.dirty) {
      void onEquip();
      return;
    }
    // Offline while ready + clean (forced capture, or error after discard):
    // Retry must still do something — re-hydrate from the server.
    void retryHydration();
  };

  // —— Create Bot Step 2 (1amjtrf0x3m): same chrome, Paint+Weapon only ——
  if (createMode && draft) {
    const createPaintAlias = paintUiAlias(draft.paintId);
    const createWeaponAlias = weaponUiAlias(draft.weaponId);
    // M1: solids only — Hazard / Racing stay Customise-only.
    const createPaintCards = buildPaintPickerCards(createPaintAlias).filter((card) => {
      const paint = PROOF_PAINTS.find((p) => p.partId === card.id);
      return paint != null && resolvePaintVisual(paint.uiAlias).kind === 'solid';
    });
    const createWeaponCards = buildWeaponPickerCards(createWeaponAlias);
    const forceWeaponTab =
      isDesignCaptureEnabled() && peekCaptureIntent().homeScenario === 'step2-weapon';
    const createTab: 'paint' | 'weapon' = forceWeaponTab || tab === 'weapon' ? 'weapon' : 'paint';
    const createCards = createTab === 'paint' ? createPaintCards : createWeaponCards;
    const createOwned = createTab === 'paint' ? createPaintCards.length : PROOF_WEAPONS.length;
    const createSlotLabel = createTab === 'paint' ? 'Starting paint' : 'Starting weapon';
    const createDisplay = playerFacingDisplayName(draft.displayName || 'Bot');
    const createBusy = draft.busy === true;
    // Baseline weapon frozen on Look mount; pending = current pick (B2).
    const createBaseSnap = previewFighterV2({
      free: draft.freePoints ?? DEFAULT_FREE_POINTS,
      equipment: { weapon: createEquippedWeaponId, arms: 'arms-stock' },
    });
    const createWeaponLabel =
      PROOF_WEAPONS.find((w) => w.partId === createEquippedWeaponId)?.label ?? 'Weapon';
    return (
      <ScreenChrome
        testID="slot-create-bot"
        // Scroll under insets so stageCreate keeps ≥200 and the head stays unclipped.
        scroll
        footer={
          <View style={styles.createFooterCol} testID="create-bot-look-footer">
            {draft.error ? (
              <Text
                style={styles.createError}
                allowFontScaling
                testID="create-bot-error"
                accessibilityRole="alert"
              >
                {draft.error}
              </Text>
            ) : null}
            <View style={styles.actions} testID="create-bot-look-actions">
              <SecondaryButton
                label="Back"
                onPress={() => {
                  if (createBusy) return;
                  uiAudio.playCue('uiBack');
                  props.onBack();
                }}
                disabled={createBusy}
                onDisabledPress={() => uiAudio.playCue('uiError')}
                style={styles.discard}
                testID="create-bot-look-back"
              />
              <PrimaryButton
                label={createBusy ? 'Creating…' : 'Create bot'}
                onPress={() => {
                  draft.onCreate();
                }}
                disabled={createBusy || createDisplay.trim().length === 0}
                onDisabledPress={() => uiAudio.playCue('uiError')}
                busy={createBusy}
                style={styles.equip}
                testID="create-bot-submit"
              />
            </View>
          </View>
        }
      >
        <View style={styles.createBody} testID="create-bot-look-body">
          <ScreenHeader
            title="Create Bot"
            {...(createBusy
              ? {}
              : {
                  onBack: () => {
                    uiAudio.playCue('uiBack');
                    props.onBack();
                  },
                })}
            right={<CoinBalance testID="create-bot-coin-balance" />}
            testID="create-bot-header"
          />
          {props.createProgress ?? null}
          <View style={[styles.stage, styles.stageCreate]} testID="create-bot-look-stage">
            <View style={styles.floor} />
            <BotAssemblerSlot
              loadout={{
                chassisId: 'chassis-basic',
                paintId: draft.paintId,
                weaponId: draft.weaponId,
              }}
              facing="right"
              paintId={draft.paintId}
              weaponId={draft.weaponId}
              motionPose="idle"
              size={CUSTOMISE_BOT_SIZE}
              label="New bot look preview"
              style={[styles.hero, styles.heroCreate]}
              testID="create-bot-assembler"
            />
            <View style={styles.nameplateRowCreate} testID="create-bot-nameplate-row">
              {nameEditing ? (
                <TextInput
                  value={pendingName}
                  onChangeText={(text) => {
                    const next = clampBotNameDraft(text);
                    setPendingName(next);
                    draft.onNameChange(next);
                  }}
                  maxLength={BOT_DISPLAY_NAME_MAX_LEN}
                  autoFocus
                  onBlur={() => setNameEditing(false)}
                  style={styles.nameInput}
                  testID="create-bot-nameplate-input"
                  accessibilityLabel="Bot name"
                  {...BOT_NAME_INPUT_IME_PROPS}
                />
              ) : (
                <Nameplate
                  name={createDisplay}
                  style={styles.nameplate}
                  testID="create-bot-nameplate"
                />
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Edit name"
                onPress={() => {
                  setPendingName(clampBotNameDraft(draft.displayName));
                  setNameEditing(true);
                }}
                style={styles.nameEdit}
                testID="create-bot-nameplate-edit"
              >
                <Text style={styles.nameEditMark} allowFontScaling>
                  ✎
                </Text>
              </Pressable>
            </View>
          </View>

          {/* B2: local draft snapshot — no getFighterAttributes on an owned bot. */}
          <View style={{ height: CUSTOMISE_STATS_PANEL_HEIGHT, flexShrink: 0 }}>
            <CustomiseStatsPanel
              mode="secondaries"
              baseCore={createBaseSnap.core}
              baseSec={createBaseSnap.sec}
              equippedPartId={createEquippedWeaponId}
              pendingPartId={draft.weaponId}
              equippedPartLabel={createWeaponLabel}
              slotKind="weapon"
              testID="create-bot-stats-panel"
            />
          </View>

          <TabBar
            tabs={[
              { id: 'paint', label: 'Paint' },
              { id: 'weapon', label: 'Weapon' },
            ]}
            selectedId={createTab}
            compact
            onSelect={(id) => {
              uiAudio.playCue('uiTab');
              setTab(id as CustomiseSlotId);
            }}
            testID="create-bot-look-tabs"
          />

          <View style={styles.pickerMeta} testID="create-bot-look-picker-meta">
            <Text style={styles.pickerTitle} allowFontScaling>
              {createSlotLabel}
            </Text>
            <Text style={styles.pickerHint} allowFontScaling>
              {createOwned} to choose · swipe →
            </Text>
          </View>

          <PartPickerStrip
            key={`create-look-${createTab}`}
            cards={createCards}
            onSelect={(cardId) => {
              if (createTab === 'paint') {
                draft.onPaintChange(cardId);
              } else {
                draft.onWeaponChange(cardId);
              }
              if (shouldPlaySelectCue(true)) uiAudio.playCue('select');
            }}
            testID="create-bot-look-picker"
          />

          {draft.helperText ? (
            <Text
              style={styles.createHelper}
              allowFontScaling
              numberOfLines={2}
              testID="create-bot-helper"
            >
              {draft.helperText}
            </Text>
          ) : null}
        </View>
      </ScreenChrome>
    );
  }

  if (!canProgress || !preview || !loadout.confirmedLoadout) {
    return (
      <ScreenChrome
        testID="slot-customise"
        scroll={false}
        footer={
          <>
            <SecondaryButton
              label={
                failureKind === 'auth_expired'
                  ? sessionFailureCopy('auth_expired').actionLabel
                  : failureKind === 'offline'
                    ? sessionFailureCopy('offline').actionLabel
                    : 'Retry load'
              }
              onPress={onFailureAction}
              testID="customise-retry-hydration"
            />
            <SecondaryButton
              label="Back"
              onPress={() => {
                uiAudio.playCue('uiBack');
                props.onBack();
              }}
              testID="customise-back-blocked"
            />
          </>
        }
      >
        <ScreenHeader
          title="Customise"
          onBack={() => {
            uiAudio.playCue('uiBack');
            props.onBack();
          }}
          right={<CoinBalance testID="customise-coin-balance" />}
        />
        {failureKind ? (
          <SessionFailureBanner
            kind={failureKind}
            {...(loadout.lastError ? { detail: loadout.lastError } : {})}
            testID={`customise-session-${failureKind}`}
          />
        ) : (
          <StatusErrorBanner
            title="Customisation blocked"
            detail={
              loadout.lastError ??
              'Server-confirmed loadout is unavailable. Edits and save stay blocked until hydration succeeds.'
            }
            testID="customise-hydration-error"
          />
        )}
      </ScreenChrome>
    );
  }

  const equipDisabled = (!loadout.dirty && !nameDirty) || editingLocked;
  const equipLabel = equipFlash ? 'Equipped' : 'Equip';
  const discardDisabled = (!loadout.dirty && !nameDirty) || editingLocked;

  return (
    <>
      <ScreenChrome
        testID="slot-customise"
        scroll={false}
        footer={
          <View style={styles.footerCol} testID="customise-footer">
            <View style={styles.actions} testID="customise-actions">
              <SecondaryButton
                label="Discard"
                onPress={() => {
                  uiAudio.playCue('uiBack');
                  onDiscard();
                }}
                disabled={discardDisabled}
                onDisabledPress={() => uiAudio.playCue('uiError')}
                style={styles.discard}
                testID="customise-discard"
              />
              <PrimaryButton
                label={equipLabel}
                onPress={() => {
                  void onEquip();
                }}
                disabled={equipDisabled}
                onDisabledPress={() => uiAudio.playCue('uiError')}
                busy={loadout.saving}
                showUnsavedDot={(loadout.dirty || nameDirty) && !loadout.saving}
                style={styles.equip}
                testID="customise-save"
              />
            </View>
            {failureKind ? (
              <SecondaryButton
                label={sessionFailureCopy(failureKind).actionLabel}
                onPress={onFailureAction}
                disabled={loadout.saving}
                testID="customise-session-action"
              />
            ) : null}
          </View>
        }
      >
        <View style={styles.body} testID="customise-body">
          <ScreenHeader
            title="Customise"
            {...(editingLocked ? {} : { onBack })}
            right={<CoinBalance testID="customise-coin-balance" />}
          />

          {showUnaffordable ? (
            <View style={styles.coinToast} testID="customise-unaffordable">
              <Text style={styles.coinToastTitle} allowFontScaling>
                {coinCopy.notEnough}
              </Text>
              <Text style={styles.coinToastDetail} allowFontScaling>
                {coinCopy.needHave(capturePrice, coinBalance)}
              </Text>
            </View>
          ) : null}

          <View style={styles.stage} testID="customise-stage">
            <View style={styles.floor} />
            <BotAssemblerSlot
              loadout={{
                chassisId: preview.chassis,
                paintId: preview.paint,
                weaponId: preview.weapon,
                head: preview.head,
                body: preview.body,
                arms: preview.arms,
                legs: preview.legs,
              }}
              facing="right"
              paintId={preview.paint}
              weaponId={preview.weapon}
              motionPose="idle"
              size={CUSTOMISE_BOT_SIZE}
              label="Customisation preview"
              style={styles.hero}
              testID="customise-bot"
            />
            <View style={styles.nameplateRow} testID="customise-nameplate-row">
              {nameEditing ? (
                <TextInput
                  value={pendingName}
                  onChangeText={(text) => setPendingName(clampBotNameDraft(text))}
                  maxLength={BOT_DISPLAY_NAME_MAX_LEN}
                  autoFocus
                  editable={!editingLocked}
                  onBlur={() => setNameEditing(false)}
                  style={styles.nameInput}
                  testID="customise-nameplate-input"
                  accessibilityLabel="Bot name"
                  {...BOT_NAME_INPUT_IME_PROPS}
                />
              ) : (
                <Nameplate
                  name={displayName}
                  style={styles.nameplate}
                  testID="customise-nameplate"
                />
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Edit name"
                disabled={editingLocked}
                onPress={() => setNameEditing(true)}
                style={styles.nameEdit}
                testID="customise-nameplate-edit"
              >
                <Text style={styles.nameEditMark} allowFontScaling>
                  ✎
                </Text>
              </Pressable>
            </View>
          </View>

          {showStatsPanel && serverCore && serverSec ? (
            <View style={{ height: CUSTOMISE_STATS_PANEL_HEIGHT }}>
              <CustomiseStatsPanel
                mode={statsMode}
                baseCore={serverCore}
                baseSec={serverSec}
                equippedPartId={equippedPartId}
                pendingPartId={pendingPartId}
                equippedPartLabel={equippedPartLabel}
                slotKind={tab as 'weapon' | 'arms' | 'head' | 'body' | 'legs'}
                testID="customise-stats-panel"
              />
            </View>
          ) : null}

          <TabBar
            tabs={tabs}
            selectedId={tab}
            compact
            onSelect={(id) => {
              if (editingLocked) {
                uiAudio.playCue('uiError');
                return;
              }
              uiAudio.playCue('uiTab');
              setTab(id as CustomiseSlotId);
            }}
            testID="customise-tabs"
          />

          <View style={styles.pickerMeta} testID="customise-picker-meta">
            <Text style={styles.pickerTitle} allowFontScaling>
              {slotLabel}
            </Text>
            <Text style={styles.pickerHint} allowFontScaling>
              {pickerMetaLabel(tab, ownedCount)}
            </Text>
          </View>

          <PartPickerStrip
            key={`customise-picker-${tab}-${capturePickerIndex}-${customiseCaptureScenario ?? 'live'}`}
            cards={activeCards}
            onSelect={onSelectCard}
            disabled={editingLocked}
            initialIndex={capturePickerIndex}
            testID="customise-picker"
          />

          {failureKind ? (
            <SessionFailureBanner
              kind={failureKind}
              {...(loadout.lastError ? { detail: loadout.lastError } : {})}
              testID={`customise-session-${failureKind}`}
            />
          ) : loadout.lastError ? (
            <StatusErrorBanner
              title="Could not save changes."
              detail={loadout.lastError}
              testID="customise-save-error"
            />
          ) : null}
        </View>
      </ScreenChrome>
      <ConfirmPurchaseModal
        visible={showConfirmPurchase}
        price={capturePrice}
        balance={coinBalance > 0 ? coinBalance : 200}
        itemName="Hazard"
        category="Paint"
        {...(showV2Stats ? { noStatChange: true as const } : {})}
        onConfirm={() => {
          /* design-capture only — no spend RPC */
        }}
        onCancel={() => {
          /* design-capture only */
        }}
        testID="customise-confirm-purchase"
      />
    </>
  );
}

const styles = StyleSheet.create({
  body: {
    flex: 1,
    minHeight: 0,
    // Signed-off vertical rhythm: gap 8 (was 10) so 390×844 clears footer (B1).
    gap: 8,
  },
  /** Create Look: scroll body; stage sized to sprite so the head stays clear. */
  createBody: {
    flexGrow: 1,
    minHeight: 0,
    gap: 6,
    paddingBottom: 12,
  },
  stage: {
    flexGrow: 1,
    flexShrink: 1,
    minHeight: CUSTOMISE_STAGE_MIN_HEIGHT,
    // No maxHeight — stage fills leftover space (1amjtrf0x3f soft target ~220).
    borderWidth: garageTag.outline,
    borderColor: garageTag.graphite,
    borderRadius: garageTag.cutCorner,
    backgroundColor: '#E9D6B3',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  stageCreate: {
    // AD @ 6dda921: was 100 (clipped head). Floor ≥ CUSTOMISE_STAGE_MIN_HEIGHT (200);
    // size to sprite + top inset + nameplate so helmet clears under 47/48 insets.
    minHeight: CUSTOMISE_BOT_SIZE + 100,
    flexShrink: 0,
    flexGrow: 0,
  },
  floor: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 86,
    backgroundColor: '#DCC7A1',
    borderTopWidth: 2,
    borderTopColor: '#C7B089',
  },
  hero: {
    position: 'absolute',
    left: 0,
    right: 0,
    // top ≥ 0 — was -8 and clipped the head (1amjtrf0x3f).
    top: 0,
    bottom: 48,
    justifyContent: 'center',
  },
  /** Create Look — pad top so kit-v003 helmet clears stage border. */
  heroCreate: {
    top: 24,
    bottom: 52,
  },
  nameplateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    zIndex: 2,
    gap: 6,
  },
  nameplateRowCreate: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
    zIndex: 2,
    gap: 6,
  },
  nameplate: {
    marginBottom: 0,
    paddingHorizontal: 22,
    paddingVertical: 4,
    minHeight: 36,
    height: 36,
    backgroundColor: garageTag.white,
  },
  // No textTransform here: Android controlled TextInput + textTransform/IME
  // composition duplicates characters after a few keystrokes. Nameplate CSS
  // still uppercases the non-editing display.
  nameInput: {
    minWidth: 140,
    maxWidth: 200,
    borderWidth: garageTag.outline,
    borderColor: garageTag.graphite,
    borderRadius: garageTag.cutCorner,
    backgroundColor: garageTag.white,
    paddingHorizontal: 14,
    paddingVertical: 6,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: garageTag.graphite,
    textAlign: 'center',
  },
  nameEdit: {
    minWidth: garageTag.touchFloor,
    minHeight: garageTag.touchFloor,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameEditMark: {
    fontSize: 18,
    fontWeight: '800',
    color: garageTag.graphite,
  },
  pickerMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 4,
    flexShrink: 0,
  },
  pickerTitle: {
    color: garageTag.graphite,
    fontSize: garageTag.type.section,
    fontWeight: '800',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  pickerHint: {
    color: garageTag.labelInk,
    fontSize: garageTag.type.hint,
    fontWeight: '600',
  },
  footerCol: {
    gap: 10,
    // No marginTop — ScreenChrome footer already has paddingTop 12 (B1).
  },
  /** Create Look: Back/Create only. Helper lives below the strip in createBody. */
  createFooterCol: {
    gap: 6,
    backgroundColor: garageTag.paper,
    zIndex: 2,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'stretch',
  },
  discard: {
    flexGrow: 0,
    flexShrink: 0,
    width: 128,
    minHeight: 52,
  },
  equip: {
    flex: 1,
    minHeight: 52,
  },
  coinToast: {
    backgroundColor: '#F8E4D8',
    borderColor: garageTag.error,
    borderWidth: 2,
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 2,
  },
  coinToastTitle: {
    color: garageTag.error,
    fontWeight: '800',
    fontSize: 14,
  },
  coinToastDetail: {
    color: garageTag.graphite,
    fontWeight: '600',
    fontSize: garageTag.type.label,
  },
  createHelper: {
    textAlign: 'center',
    fontSize: garageTag.type.label,
    fontWeight: '600',
    color: garageTag.labelInk,
    flexShrink: 0,
  },
  createError: {
    textAlign: 'center',
    fontWeight: '700',
    fontSize: garageTag.type.label,
    color: garageTag.error,
  },
});
