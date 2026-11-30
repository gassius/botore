import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { simulateBattleV2Full } from '../../../packages/combat-engine/src/v2';
import { createSha256Rng, seedToKeyMaterial } from '@botore/rng';
import { goldenBattle, runGoldenBattle } from '@botore/test-fixtures';
import { compileAnimationQueue, commandDuration, PlaybackController } from '../src/replay-playback';
import { presentationAtIndex } from '../src/replay/playbackState';
import { calloutFromCommand } from '../src/fight-view/calloutFromCommand';

const FIXTURES = join(__dirname, '../../../packages/combat-engine/test/fixtures');

describe('ENG-5 combat-v2 replay HUD + playback', () => {
  it('v1 golden replays (3 fixtures) compile unchanged queue fingerprints', () => {
    const fingerprints: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const replay = runGoldenBattle(goldenBattle(i));
      const queue = compileAnimationQueue(replay);
      fingerprints.push(queue.map((c) => c.kind).join(','));
      expect(queue[0]?.kind).toBe('show_battle');
      expect(queue.at(-1)?.kind).toBe('victory_screen');
    }
    expect(fingerprints[0]).toMatch(/motion_beat/);
    expect(new Set(fingerprints).size).toBe(3);
    expect(fingerprints).toMatchInlineSnapshot(`
      [
        "show_battle,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,damage_pop,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,damage_pop,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,damage_pop,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,damage_pop,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,damage_pop,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,victory_screen",
        "show_battle,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,damage_pop,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,damage_pop,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,damage_pop,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,damage_pop,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,damage_pop,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,damage_pop,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,victory_screen",
        "show_battle,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,damage_pop,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,damage_pop,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,damage_pop,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,damage_pop,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,damage_pop,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,damage_pop,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,damage_pop,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,turn_banner,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,damage_pop,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,motion_beat,victory_screen",
      ]
    `);
  });

  it('compiles parity-v2 18-action fight end-to-end', () => {
    const parity = JSON.parse(readFileSync(join(FIXTURES, 'parity-v2.json'), 'utf8')) as {
      cases: Array<{
        id: string;
        seed: string;
        attacker: unknown;
        defender: unknown;
        expected: { actions: number };
      }>;
    };
    const c = parity.cases[0]!;
    const result = simulateBattleV2Full({
      battleId: c.id,
      seed: c.seed,
      attacker: c.attacker as never,
      defender: c.defender as never,
      rng: createSha256Rng(seedToKeyMaterial(c.seed)),
    });
    expect(result.actions).toBe(18);
    const queue = compileAnimationQueue(result.replay);
    const pb = new PlaybackController(queue);
    let ms = 0;
    while (!pb.finished && ms < 600_000) {
      const cmd = pb.advance();
      if (!cmd) break;
      ms += commandDuration(cmd);
    }
    expect(pb.finished).toBe(true);
    expect(queue.some((cmd) => cmd.kind === 'hud_sync')).toBe(true);
    expect(queue.some((cmd) => cmd.kind === 'attack_tag')).toBe(true);
    expect(queue.some((cmd) => cmd.kind === 'attack_anim')).toBe(false);
  });

  it('reduced motion compacts v2 avoid clips', () => {
    const parity = JSON.parse(readFileSync(join(FIXTURES, 'parity-v2.json'), 'utf8')) as {
      cases: Array<{ id: string; seed: string; attacker: unknown; defender: unknown }>;
    };
    const c = parity.cases[0]!;
    const result = simulateBattleV2Full({
      battleId: c.id,
      seed: c.seed,
      attacker: c.attacker as never,
      defender: c.defender as never,
      rng: createSha256Rng(seedToKeyMaterial(c.seed)),
    });
    const full = compileAnimationQueue(result.replay).length;
    const reduced = compileAnimationQueue(result.replay, { reducedMotion: true }).length;
    expect(reduced).toBeLessThanOrEqual(full);
  });

  it('hud_sync updates presentation shaken from events only', () => {
    const parity = JSON.parse(readFileSync(join(FIXTURES, 'parity-v2.json'), 'utf8')) as {
      cases: Array<{ id: string; seed: string; attacker: unknown; defender: unknown }>;
    };
    const c = parity.cases[0]!;
    const result = simulateBattleV2Full({
      battleId: c.id,
      seed: c.seed,
      attacker: c.attacker as never,
      defender: c.defender as never,
      rng: createSha256Rng(seedToKeyMaterial(c.seed)),
    });
    const nearId = result.replay.fighters[0]!.characterId;
    const farId = result.replay.fighters[1]!.characterId;
    const queue = compileAnimationQueue(result.replay);
    const lastHud = [...queue].reverse().find((cmd) => cmd.kind === 'hud_sync');
    expect(lastHud?.kind).toBe('hud_sync');
    const { presentation } = presentationAtIndex(
      queue,
      queue.length,
      { nearId, farId },
      { near: result.replay.fighters[0]!.hp, far: result.replay.fighters[1]!.hp },
    );
    expect(presentation.hud.near.maxEnergy).toBeGreaterThan(0);
  });

  it('FightViewHud AC4: TIRED pulse disabled when reducedMotion', () => {
    const src = readFileSync(join(__dirname, '../src/fight-view/FightViewHud.tsx'), 'utf8');
    expect(src).toContain('readonly reducedMotion?: boolean');
    expect(src).toMatch(/if \(!tired \|\| reducedMotion\)/);
  });

  it('emits DODGED combat_callout for dodge avoids', () => {
    const parity = JSON.parse(readFileSync(join(FIXTURES, 'parity-v2.json'), 'utf8')) as {
      cases: Array<{ id: string; seed: string; attacker: unknown; defender: unknown }>;
    };
    const c = parity.cases[0]!;
    const result = simulateBattleV2Full({
      battleId: c.id,
      seed: c.seed,
      attacker: c.attacker as never,
      defender: c.defender as never,
      rng: createSha256Rng(seedToKeyMaterial(c.seed)),
    });
    const queue = compileAnimationQueue(result.replay);
    const dodged = queue.find((cmd) => cmd.kind === 'combat_callout' && cmd.headline === 'DODGED');
    expect(dodged).toBeDefined();
    if (dodged?.kind === 'combat_callout') {
      expect(dodged.detail).toBe('Hard attack dodged');
      expect(dodged.actor).toBeTruthy();
    }
  });

  it('maps blocked/crit damage to callouts', () => {
    const fighters = [
      { characterId: 'a', displayName: 'A' },
      { characterId: 'b', displayName: 'B' },
    ];
    expect(
      calloutFromCommand(
        {
          kind: 'damage_pop',
          target: 'b',
          amount: 1,
          hpAfter: 10,
          blocked: true,
        },
        fighters,
        { lastAttackerId: 'a', wasHeavy: false },
      )?.headline,
    ).toBe('BLOCKED');
    expect(
      calloutFromCommand(
        {
          kind: 'damage_pop',
          target: 'b',
          amount: 9,
          hpAfter: 1,
          crit: true,
        },
        fighters,
        { lastAttackerId: 'a', wasHeavy: true },
      )?.headline,
    ).toBe('CRITICAL HIT');
  });
});
