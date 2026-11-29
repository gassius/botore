/**
 * UX-4 floating callouts + damage numbers over defender bots (arena layer).
 * Timings: pop 120 ms / hold 480 ms / fade 200 ms (same rhythm as plate spec).
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { garageTag } from '../garage-tag';
import type { ArenaFloatCue } from './arenaFloatFromCommand';

export const FIGHT_VIEW_ARENA_FLOAT_POP_MS = 120;
export const FIGHT_VIEW_ARENA_FLOAT_HOLD_MS = 480;
export const FIGHT_VIEW_ARENA_FLOAT_FADE_MS = 200;

type ActiveFloat = ArenaFloatCue & {
  readonly key: number;
  readonly opacity: number;
};

export function FightViewArenaFloats({
  cues,
  reducedMotion = false,
  testID = 'fight-view-arena-floats',
}: {
  readonly cues: readonly ArenaFloatCue[];
  readonly reducedMotion?: boolean;
  readonly testID?: string;
}): React.ReactElement {
  const [active, setActive] = useState<readonly ActiveFloat[]>([]);
  const keyRef = React.useRef(0);

  useEffect(() => {
    if (cues.length === 0) return;
    const latest = cues[cues.length - 1]!;
    const key = (keyRef.current += 1);
    const holdMs = reducedMotion
      ? FIGHT_VIEW_ARENA_FLOAT_HOLD_MS + FIGHT_VIEW_ARENA_FLOAT_FADE_MS
      : FIGHT_VIEW_ARENA_FLOAT_HOLD_MS;
    setActive((prev) => [...prev, { ...latest, key, opacity: 0 }]);
    const pop = setTimeout(() => {
      setActive((prev) => prev.map((f) => (f.key === key ? { ...f, opacity: 1 } : f)));
    }, FIGHT_VIEW_ARENA_FLOAT_POP_MS);
    const fade = setTimeout(() => {
      setActive((prev) => prev.map((f) => (f.key === key ? { ...f, opacity: 0 } : f)));
    }, FIGHT_VIEW_ARENA_FLOAT_POP_MS + holdMs);
    const done = setTimeout(
      () => {
        setActive((prev) => prev.filter((f) => f.key !== key));
      },
      FIGHT_VIEW_ARENA_FLOAT_POP_MS + holdMs + FIGHT_VIEW_ARENA_FLOAT_FADE_MS,
    );
    return () => {
      clearTimeout(pop);
      clearTimeout(fade);
      clearTimeout(done);
    };
  }, [cues, reducedMotion]);

  return (
    <View pointerEvents="none" style={styles.root} testID={testID}>
      {active.map((f) => {
        return (
          <View
            key={f.key}
            style={[
              styles.cluster,
              f.slot === 'near' ? styles.clusterNear : styles.clusterFar,
              { opacity: reducedMotion ? 1 : f.opacity },
            ]}
            testID={`${testID}-${f.slot}`}
          >
            {f.headline ? (
              <View style={styles.headlinePlate}>
                <Text style={styles.headline} allowFontScaling>
                  {f.headline}
                </Text>
              </View>
            ) : null}
            {typeof f.damage === 'number' && f.damage > 0 ? (
              <Text style={styles.damage} allowFontScaling testID={`${testID}-damage`}>
                -{f.damage}
              </Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 12,
  },
  cluster: {
    position: 'absolute',
    alignItems: 'center',
    minWidth: 72,
  },
  clusterNear: {
    left: '18%',
    top: '38%',
  },
  clusterFar: {
    right: '14%',
    top: '38%',
  },
  headlinePlate: {
    backgroundColor: 'rgba(36,33,29,0.88)',
    borderWidth: 2,
    borderColor: garageTag.mustard,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 4,
  },
  headline: {
    color: garageTag.cream,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  damage: {
    marginTop: 4,
    color: '#E8C547',
    fontSize: 22,
    fontWeight: '900',
    textShadowColor: 'rgba(0,0,0,0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
});
