import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTrialUiAudio } from '../../audio/useTrialUiAudio';
import { BotAssemblerSlot } from '../../bot/BotAssemblerSlot';
import { CoinBalance } from '../../coins';
import { peekCaptureIntent } from '../../design-capture/captureIntentState';
import { isDesignCaptureEnabled } from '../../design-capture';
import { useFirstRun } from '../../first-run/FirstRunContext';
import { PrimaryButton, ScreenChrome, ScreenHeader, garageTag } from '../../garage-tag';
import { useGarageSession } from '../LoadoutSessionContext';
import {
  BOT_DISPLAY_NAME_MAX_LEN,
  BOT_NAME_INPUT_IME_PROPS,
  clampBotNameDraft,
} from '../customise/botNameInput';
import type { CoreAttributes, SecondaryAttributes } from '@botore/domain';
import {
  BuildSteppers,
  DEFAULT_FREE_POINTS,
  isValidFreePoints,
  pointsLeft,
  previewFighterV2,
} from '../../attributes';
import { CreateBotProgress, type CreateBotStepId } from '../create-bot/CreateBotProgress';
import { CREATE_BOT_LAYOUT } from '../create-bot/createBotLayout';
import { CustomiseScreen } from './CustomiseScreen';

/** Only these codes bounce the player to Step 1 with “Pick another name”. */
const NAME_CONFLICT_CODES = new Set(['invalid_display_name', 'name_taken']);

/**
 * D6 / 1amjtrf0x3m Create Bot — Step 1 name+build, Step 2 Customise create mode.
 */
export function CreateBotScreen(props: {
  onCreated: () => void;
  onBack: () => void;
  /** CreateBotSlot wires Android hardware back to the two-step goBack. */
  bindBackHandler?: (handler: () => void) => void;
}): React.ReactElement {
  const { ownedBots, botCap, suggestBotName, createOwnedBot } = useGarageSession();
  const { muted, musicEnabled, effectsEnabled } = useFirstRun();
  const uiAudio = useTrialUiAudio({ muted, musicEnabled, effectsEnabled });

  const [name, setName] = useState('');
  const [paintId, setPaintId] = useState('paint-cobalt');
  const [weaponId, setWeaponId] = useState('weapon-sword');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameReady, setNameReady] = useState(false);
  const [step, setStep] = useState<CreateBotStepId>('nameBuild');
  const [freePoints, setFreePoints] = useState<CoreAttributes>({ ...DEFAULT_FREE_POINTS });
  const [prevSec, setPrevSec] = useState<SecondaryAttributes | null>(null);
  const [nameEmptyAttempt, setNameEmptyAttempt] = useState(false);

  const createInFlight = useRef(false);
  const createdLatch = useRef(false);
  const mountedRef = useRef(true);

  const ownedCount = ownedBots.length;
  const cap = botCap > 0 ? botCap : 3;
  const nextSlot = ownedCount + 1;
  const atCap = ownedCount >= cap;
  const forceAtCapCapture =
    isDesignCaptureEnabled() && peekCaptureIntent().homeScenario === 'at-cap';
  const showAtCap = (atCap || forceAtCapCapture) && !busy && !createdLatch.current;
  const trimmed = name.trim();
  const nameOk = trimmed.length > 0 && trimmed.length <= BOT_DISPLAY_NAME_MAX_LEN;
  const pointsOk = isValidFreePoints(freePoints) && pointsLeft(freePoints) === 0;
  const left = pointsLeft(freePoints);
  const canAdvanceToLook = !atCap && !busy && nameOk && pointsOk;
  const canCreate = canAdvanceToLook && step === 'look';

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Design-capture CreateBot scenarios (build / points-left / step2-weapon).
  useEffect(() => {
    if (!isDesignCaptureEnabled()) return;
    if (showAtCap) return;
    const home = peekCaptureIntent().homeScenario;
    if (home !== 'build' && home !== 'points-left' && home !== 'step2-weapon') return;
    if (!trimmed) {
      setName('Chispa');
      setNameReady(true);
    }
    if (home === 'points-left') {
      // 3 points left → NEXT disabled as SPEND ALL 6 POINTS.
      // Always re-apply so rollName / Balanced default cannot wipe the still.
      setFreePoints({ str: 2, spd: 1, agi: 0, sta: 0 });
      setStep('nameBuild');
      return;
    }
    if (home === 'step2-weapon') {
      setFreePoints({ ...DEFAULT_FREE_POINTS });
      setWeaponId('weapon-sword');
      setPaintId('paint-cobalt');
      setStep('look');
      return;
    }
    setStep('nameBuild');
  }, [showAtCap, trimmed]);

  // Capture stills: keep points-left applied even if name settles later.
  useEffect(() => {
    if (!isDesignCaptureEnabled()) return;
    if (peekCaptureIntent().homeScenario !== 'points-left') return;
    setFreePoints({ str: 2, spd: 1, agi: 0, sta: 0 });
    setStep('nameBuild');
  }, []);

  const rollName = useCallback(async () => {
    try {
      const suggested = await suggestBotName();
      if (!mountedRef.current) return;
      if (suggested) {
        setName(clampBotNameDraft(suggested));
        setError(null);
        setNameEmptyAttempt(false);
        return;
      }
      setName('Rust Baron');
    } catch {
      if (!mountedRef.current) return;
      setName('Rust Baron');
      setError('Could not load a name. Try again.');
    } finally {
      if (mountedRef.current) setNameReady(true);
    }
  }, [suggestBotName]);

  useEffect(() => {
    void rollName();
  }, [rollName]);

  const onChangeFree = useCallback(
    (next: CoreAttributes) => {
      setFreePoints((prev) => {
        const before = previewFighterV2({
          free: prev,
          equipment: { weapon: weaponId, arms: 'arms-stock' },
        });
        setPrevSec(before.sec);
        return next;
      });
    },
    [weaponId],
  );

  const onCreate = useCallback(async () => {
    if (createInFlight.current || !canCreate) {
      uiAudio.playCue('uiError');
      return;
    }
    createInFlight.current = true;
    setBusy(true);
    setError(null);
    uiAudio.playCue('uiConfirm');
    try {
      const result = await createOwnedBot({
        displayName: trimmed,
        paint: paintId,
        weapon: weaponId,
        freePoints,
      });
      if (!result.ok) {
        uiAudio.playCue('uiError');
        if (!mountedRef.current) return;
        // Only name conflicts return to Step 1; everything else stays on Look.
        if (NAME_CONFLICT_CODES.has(result.code)) {
          setStep('nameBuild');
          setError('Pick another name');
        } else {
          setError(result.message);
        }
        return;
      }
      createdLatch.current = true;
      if (mountedRef.current) props.onCreated();
    } catch {
      uiAudio.playCue('uiError');
      if (mountedRef.current) setError('Connection problem. Try again.');
    } finally {
      createInFlight.current = false;
      if (mountedRef.current) setBusy(false);
    }
  }, [canCreate, createOwnedBot, freePoints, paintId, props, trimmed, uiAudio, weaponId]);

  const goBack = useCallback(() => {
    // Ignore back while create is in flight (spec + M3).
    if (busy || createInFlight.current) return;
    uiAudio.playCue('uiBack');
    if (step === 'look') {
      setStep('nameBuild');
      return;
    }
    props.onBack();
  }, [busy, props, step, uiAudio]);

  const bindBackHandler = props.bindBackHandler;
  useEffect(() => {
    bindBackHandler?.(goBack);
  }, [bindBackHandler, goBack]);

  if (showAtCap) {
    return (
      <ScreenChrome
        testID="slot-create-bot"
        scroll={false}
        footer={
          <PrimaryButton
            label="Back to Ludus"
            onPress={() => {
              uiAudio.playCue('uiBack');
              props.onBack();
            }}
            testID="create-bot-back-full"
          />
        }
      >
        <ScreenHeader
          title="Create Bot"
          onBack={() => {
            uiAudio.playCue('uiBack');
            props.onBack();
          }}
          right={<CoinBalance testID="create-bot-coin-balance" />}
          testID="create-bot-header"
        />
        <View style={styles.fullBody}>
          <Text style={styles.fullCopy} allowFontScaling testID="create-bot-at-cap">
            Your Ludus is full
          </Text>
        </View>
      </ScreenChrome>
    );
  }

  if (step === 'look') {
    return (
      <CustomiseScreen
        mode="create"
        onBack={goBack}
        createDraft={{
          displayName: trimmed || name,
          paintId,
          weaponId,
          freePoints,
          helperText: `Bot ${nextSlot} of ${cap} · frame parts can be swapped later in Customise`,
          busy,
          error,
          onPaintChange: (id) => {
            setPaintId(id);
            setError(null);
          },
          onWeaponChange: (id) => {
            setWeaponId(id);
            setError(null);
          },
          onNameChange: (next) => {
            setName(clampBotNameDraft(next));
            setError(null);
          },
          onCreate: () => {
            void onCreate();
          },
        }}
        createProgress={
          <CreateBotProgress
            step="look"
            onSelectStep={(s) => {
              if (busy) return;
              if (s === 'nameBuild') {
                uiAudio.playCue('uiBack');
                setStep('nameBuild');
              }
            }}
          />
        }
      />
    );
  }

  const primaryLabel = !nameOk ? 'Name your bot' : left > 0 ? 'Spend all 6 points' : 'Next: Look →';
  const primaryDisabled = !canAdvanceToLook;
  const showNameError = nameEmptyAttempt && !nameOk;

  return (
    <ScreenChrome
      testID="slot-create-bot"
      // Scroll under 47/48 insets so hero (spriteBox + pad) stays unclipped (AD @ 6dda921).
      scroll
      footer={
        <View style={styles.footer}>
          {/* Own row between secondaries and CTA — never over BLOCK/DODGE/REFLEX (D1). */}
          <Text style={styles.helper} allowFontScaling testID="create-bot-helper">
            Bot {nextSlot} of {cap} · your 6 points lock when the bot is created
          </Text>
          {error ? (
            <Text
              style={styles.error}
              allowFontScaling
              testID="create-bot-error"
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
            >
              {error}
            </Text>
          ) : null}
          {/* Ready gate for CreateBot:step1-points-left — wraps visible CTA (not 0×0). */}
          <View testID={left > 0 ? 'create-bot-step1-points-left-ready' : 'create-bot-next-wrap'}>
            <PrimaryButton
              label={primaryLabel}
              onPress={() => {
                if (!nameOk) {
                  setNameEmptyAttempt(true);
                  uiAudio.playCue('uiError');
                  return;
                }
                if (left > 0) {
                  uiAudio.playCue('uiError');
                  return;
                }
                uiAudio.playCue('uiConfirm');
                setError(null);
                setStep('look');
              }}
              disabled={primaryDisabled}
              onDisabledPress={() => {
                if (!nameOk) setNameEmptyAttempt(true);
                uiAudio.playCue('uiError');
              }}
              style={styles.primary}
              testID="create-bot-next"
            />
          </View>
        </View>
      }
    >
      <View style={styles.form}>
        <ScreenHeader
          title="Create Bot"
          onBack={goBack}
          right={<CoinBalance testID="create-bot-coin-balance" />}
          testID="create-bot-header"
        />

        <CreateBotProgress
          step="nameBuild"
          onSelectStep={() => {
            /* already on step 1 */
          }}
        />

        <View style={styles.hero} testID="create-bot-preview">
          <View style={styles.spriteBox}>
            <BotAssemblerSlot
              loadout={{ chassisId: 'chassis-basic', paintId, weaponId }}
              facing="right"
              paintId={paintId}
              weaponId={weaponId}
              motionPose="idle"
              size={CREATE_BOT_LAYOUT.spriteBox}
              label="New bot preview"
              testID="create-bot-assembler"
            />
          </View>
          <View style={styles.nameCol}>
            <Text style={styles.sectionLabel} allowFontScaling>
              Name
            </Text>
            {!nameReady ? (
              <ActivityIndicator
                color={garageTag.graphite}
                style={styles.nameLoading}
                accessibilityLabel="Loading name"
              />
            ) : (
              <View style={styles.nameFieldCol}>
                <TextInput
                  value={name}
                  onChangeText={(v) => {
                    setName(clampBotNameDraft(v));
                    setError(null);
                    setNameEmptyAttempt(false);
                  }}
                  maxLength={BOT_DISPLAY_NAME_MAX_LEN}
                  placeholder="Bot name"
                  placeholderTextColor={garageTag.labelInk}
                  style={[styles.nameInput, showNameError ? styles.nameInputError : null]}
                  testID="create-bot-name"
                  accessibilityLabel="Bot name"
                  {...BOT_NAME_INPUT_IME_PROPS}
                />
                <Text style={styles.nameCounter} allowFontScaling testID="create-bot-name-count">
                  {trimmed.length}/{BOT_DISPLAY_NAME_MAX_LEN}
                </Text>
              </View>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="New name"
              onPress={() => {
                uiAudio.playUiTap();
                void rollName();
              }}
              style={styles.reroll}
              testID="create-bot-reroll"
            >
              <Text style={styles.rerollText} allowFontScaling>
                ⚄ New name
              </Text>
            </Pressable>
            {showNameError ? (
              <Text style={styles.nameHintError} allowFontScaling testID="create-bot-name-hint">
                Name your bot
              </Text>
            ) : null}
          </View>
        </View>

        <BuildSteppers
          free={freePoints}
          onChangeFree={onChangeFree}
          weaponId={weaponId}
          previousSec={prevSec}
          mode="create"
          testID="create-bot-build"
        />
      </View>
    </ScreenChrome>
  );
}

const styles = StyleSheet.create({
  form: {
    flexGrow: 1,
    gap: 10,
    minHeight: 0,
  },
  hero: {
    width: '100%',
    maxWidth: CREATE_BOT_LAYOUT.heroWidth,
    height: CREATE_BOT_LAYOUT.heroHeight,
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 12,
    borderWidth: garageTag.outline,
    borderColor: garageTag.graphite,
    borderRadius: garageTag.cutCorner,
    backgroundColor: garageTag.paper,
    // Hero height = spriteBox + 2×padding so hidden overflow only trims atlas margin.
    overflow: 'hidden',
    padding: 8,
    flexShrink: 0,
  },
  spriteBox: {
    // Width tracks visible art (~68% of size) + pad; height is the full spriteBox.
    width: CREATE_BOT_LAYOUT.spriteBox * 0.68 + 16,
    height: CREATE_BOT_LAYOUT.spriteBox,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  nameCol: {
    flex: 1,
    gap: 6,
    justifyContent: 'center',
  },
  sectionLabel: {
    fontWeight: '800',
    fontSize: garageTag.type.label,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: garageTag.graphite,
  },
  nameLoading: {
    height: CREATE_BOT_LAYOUT.nameInputHeight,
  },
  nameFieldCol: {
    width: '100%',
    maxWidth: CREATE_BOT_LAYOUT.nameInputWidth,
    gap: 2,
  },
  nameInput: {
    width: '100%',
    minHeight: CREATE_BOT_LAYOUT.nameInputHeight,
    borderWidth: 3,
    borderColor: garageTag.graphite,
    borderRadius: 8,
    backgroundColor: garageTag.cream,
    paddingHorizontal: 12,
    fontWeight: '800',
    fontSize: garageTag.type.value,
    letterSpacing: 0.6,
    color: garageTag.graphite,
  },
  nameInputError: {
    borderColor: garageTag.error,
  },
  /** W1: under the field, right-aligned — not inside the input. */
  nameCounter: {
    alignSelf: 'flex-end',
    fontWeight: '700',
    fontSize: garageTag.type.label,
    color: garageTag.labelInk,
  },
  reroll: {
    alignSelf: 'flex-start',
    minHeight: 36,
    paddingHorizontal: 10,
    borderWidth: 2,
    borderColor: garageTag.graphite,
    borderRadius: 8,
    backgroundColor: garageTag.mustard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rerollText: {
    fontWeight: '800',
    fontSize: garageTag.type.label,
    color: garageTag.graphite,
  },
  nameHintError: {
    fontWeight: '700',
    fontSize: garageTag.type.label,
    color: garageTag.error,
  },
  footer: {
    gap: 6,
    // Paint over any residual body overflow so helper stays its own row (D1).
    backgroundColor: garageTag.paper,
    zIndex: 2,
  },
  primary: {
    minHeight: CREATE_BOT_LAYOUT.primaryHeight,
  },
  helper: {
    textAlign: 'center',
    fontSize: garageTag.type.label,
    fontWeight: '600',
    color: garageTag.labelInk,
    flexShrink: 0,
  },
  error: {
    textAlign: 'center',
    fontWeight: '700',
    fontSize: garageTag.type.label,
    color: garageTag.error,
  },
  fullBody: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  fullCopy: {
    fontWeight: '800',
    fontSize: garageTag.type.value,
    textTransform: 'uppercase',
    color: garageTag.graphite,
  },
});
