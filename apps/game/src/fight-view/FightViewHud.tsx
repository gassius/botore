/**
 * In-arena HUD: bot names (caps) + botore labels + HP bars with mustard chip trail + VS.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { garageTag } from '../garage-tag';

export type FightViewHudSide = {
  readonly botName: string;
  /** Botore / owner line under the bot name — omit when unknown. */
  readonly ownerLabel?: string;
  /** Current HP ratio 0..1. */
  readonly hp: number;
  /** Fill colour (oxide left / petrol right). */
  readonly fillColor: string;
  /** combat-v2: energy / maxEnergy for the energy bar (omit on v1). */
  readonly energy?: number;
  readonly maxEnergy?: number;
  /** combat-v2: tired when energy < 30% of max. */
  readonly tired?: boolean;
  /** combat-v2: shaken stacks (0 = hidden). */
  readonly shaken?: number;
};

export type FightViewHudProps = {
  readonly near: FightViewHudSide;
  readonly far: FightViewHudSide;
  /** Safe-area top inset — arena stays full-bleed; HUD pads below the notch. */
  readonly topInset?: number;
  /** When true, reserve energy bar + status lane (UX-4). v1 stays unchanged. */
  readonly combatV2?: boolean;
  /** UX-4 AC4: skip TIRED energy-bar pulse when reduced motion is on. */
  readonly reducedMotion?: boolean;
  readonly testID?: string;
};

const CHIP_HOLD_MS = 700;
const TIRED_PULSE_MS = 500;

function useChipTrail(hp: number): number {
  const [chip, setChip] = useState(hp);
  const prevHp = useRef(hp);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const previous = prevHp.current;
    prevHp.current = hp;
    if (hp < previous - 0.001) {
      // Damage: mustard chip holds at the pre-hit value, then catches up.
      setChip(previous);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setChip(hp), CHIP_HOLD_MS);
      return;
    }
    setChip((current) => (hp > current ? hp : current));
  }, [hp]);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  return Math.max(chip, hp);
}

function HudSide({
  side,
  align,
  combatV2,
  reducedMotion,
  testID,
}: {
  side: FightViewHudSide;
  align: 'left' | 'right';
  combatV2: boolean;
  reducedMotion: boolean;
  testID: string;
}): React.ReactElement {
  const chip = useChipTrail(side.hp);
  const fillPct = Math.max(0, Math.min(100, side.hp * 100));
  const chipPct = Math.max(fillPct, Math.min(100, chip * 100));
  const right = align === 'right';
  const maxEnergy = side.maxEnergy ?? 0;
  const energy = side.energy ?? 0;
  const energyPct = maxEnergy > 0 ? Math.max(0, Math.min(100, (energy / maxEnergy) * 100)) : 0;
  const tired = side.tired === true || (maxEnergy > 0 && energy * 100 < 30 * maxEnergy);
  const shaken = side.shaken ?? 0;
  const [tiredPulse, setTiredPulse] = useState(true);

  useEffect(() => {
    if (!tired || reducedMotion) {
      setTiredPulse(true);
      return;
    }
    const id = setInterval(() => {
      setTiredPulse((v) => !v);
    }, TIRED_PULSE_MS);
    return () => clearInterval(id);
  }, [tired, reducedMotion]);

  return (
    <View style={[styles.side, right ? styles.sideRight : null]} testID={testID}>
      <Text
        style={[styles.name, right ? styles.textRight : null]}
        numberOfLines={1}
        allowFontScaling
      >
        {side.botName}
      </Text>
      {side.ownerLabel ? (
        <Text
          style={[styles.owner, right ? styles.textRight : null]}
          numberOfLines={1}
          allowFontScaling
        >
          {side.ownerLabel}
        </Text>
      ) : (
        <View style={styles.ownerSpacer} />
      )}
      <View
        style={styles.hp}
        accessibilityRole="progressbar"
        accessibilityValue={{ now: Math.round(fillPct), min: 0, max: 100 }}
        testID={`${testID}-hp`}
      >
        <View
          style={[
            styles.chip,
            right ? styles.fillRight : styles.fillLeft,
            { width: `${chipPct}%` },
          ]}
          testID={`${testID}-chip`}
        />
        <View
          style={[
            styles.fill,
            right ? styles.fillRight : styles.fillLeft,
            { width: `${fillPct}%`, backgroundColor: side.fillColor },
          ]}
        />
      </View>
      {combatV2 && maxEnergy > 0 ? (
        <>
          <View
            style={[styles.energy, right ? styles.energyRight : null]}
            accessibilityRole="progressbar"
            accessibilityLabel={`${side.botName} energy ${Math.round(energyPct)} percent${tired ? ', tired' : ''}`}
            accessibilityValue={{ now: Math.round(energyPct), min: 0, max: 100 }}
            testID={`${testID}-energy`}
          >
            <View
              style={[
                styles.energyFill,
                right ? styles.fillRight : styles.fillLeft,
                {
                  width: `${energyPct}%`,
                  backgroundColor: tired ? (tiredPulse ? '#86A8A3' : '#6E918C') : garageTag.mustard,
                },
              ]}
            />
            <View style={[styles.energyTick, right ? styles.energyTickRight : null]} />
          </View>
          <View
            style={[styles.statusLane, right ? styles.statusLaneRight : null]}
            pointerEvents="none"
          >
            {tired ? (
              <View style={styles.chipTired} testID={`${testID}-chip-tired`}>
                <Text style={styles.chipText} allowFontScaling={false} maxFontSizeMultiplier={1}>
                  TIRED
                </Text>
              </View>
            ) : null}
            {shaken > 0 ? (
              <View style={styles.chipShaken} testID={`${testID}-chip-shaken`}>
                <Text style={styles.chipText} allowFontScaling={false} maxFontSizeMultiplier={1}>
                  {tired ? `SHAKEN \u2212${shaken}` : `SHAKEN \u2212${shaken} AIM`}
                </Text>
              </View>
            ) : null}
          </View>
        </>
      ) : null}
    </View>
  );
}

export function FightViewHud({
  near,
  far,
  topInset = 0,
  combatV2 = false,
  reducedMotion = false,
  testID = 'fight-view-hud',
}: FightViewHudProps): React.ReactElement {
  return (
    <View
      style={[styles.root, { paddingTop: 12 + topInset, paddingBottom: combatV2 ? 36 : 26 }]}
      pointerEvents="box-none"
      testID={testID}
    >
      <View style={styles.row} pointerEvents="box-none">
        <HudSide
          side={near}
          align="left"
          combatV2={combatV2}
          reducedMotion={reducedMotion}
          testID={`${testID}-near`}
        />
        <HudSide
          side={far}
          align="right"
          combatV2={combatV2}
          reducedMotion={reducedMotion}
          testID={`${testID}-far`}
        />
      </View>
      <Text style={[styles.vs, { top: 14 + topInset }]} allowFontScaling testID={`${testID}-vs`}>
        VS
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 12,
    paddingBottom: 26,
    backgroundColor: 'rgba(36,33,29,0.72)',
    zIndex: 5,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 14,
  },
  side: {
    flex: 1,
    minWidth: 0,
  },
  sideRight: {
    alignItems: 'flex-end',
  },
  name: {
    color: garageTag.white,
    fontSize: 19,
    fontWeight: '900',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    lineHeight: 22,
  },
  owner: {
    color: '#d9c9ab',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  ownerSpacer: {
    height: 16,
  },
  textRight: {
    textAlign: 'right',
  },
  hp: {
    height: 14,
    borderWidth: 2.5,
    borderColor: garageTag.graphite,
    borderRadius: 4,
    backgroundColor: '#5a5247',
    marginTop: 7,
    overflow: 'hidden',
    width: '100%',
  },
  chip: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    backgroundColor: garageTag.mustard,
  },
  fill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
  },
  fillLeft: {
    left: 0,
  },
  fillRight: {
    right: 0,
  },
  vs: {
    position: 'absolute',
    left: 0,
    right: 0,
    textAlign: 'center',
    color: garageTag.mustard,
    fontWeight: '900',
    fontSize: 13,
    letterSpacing: 2,
    zIndex: 6,
  },
  energy: {
    height: 6,
    marginTop: 4,
    borderWidth: 1,
    borderColor: garageTag.graphite,
    borderRadius: 3,
    backgroundColor: '#4A443B',
    overflow: 'hidden',
    width: '100%',
  },
  energyRight: {},
  energyFill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
  },
  energyTick: {
    position: 'absolute',
    left: '30%',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(255,248,232,0.65)',
  },
  energyTickRight: {
    left: undefined,
    right: '30%',
  },
  statusLane: {
    marginTop: 4,
    height: 16,
    flexDirection: 'row',
    gap: 3,
    alignItems: 'center',
    width: '100%',
  },
  statusLaneRight: {
    flexDirection: 'row-reverse',
  },
  chipTired: {
    height: 16,
    paddingHorizontal: 5,
    borderWidth: 1,
    borderColor: '#D9C9AB',
    borderTopLeftRadius: 4,
    borderBottomRightRadius: 4,
    backgroundColor: '#3F5E5A',
    justifyContent: 'center',
  },
  chipShaken: {
    height: 16,
    paddingHorizontal: 5,
    borderWidth: 1,
    borderColor: '#D9C9AB',
    borderTopLeftRadius: 4,
    borderBottomRightRadius: 4,
    backgroundColor: '#8C372C',
    justifyContent: 'center',
  },
  chipText: {
    color: '#FFF8E8',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
});
