import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DESIGN_CAPTURE_DEV_EMAIL,
  DESIGN_CAPTURE_SCHEME,
  LIVE_FIGHT_CAPTURE_EMAIL,
  buildDesignCaptureUrl,
  designCaptureCredentials,
  isDesignCaptureEnabled,
  isLiveFightCaptureEnabled,
  listCaptureRoutes,
  parseDesignCaptureUrl,
  parseWebCaptureSearch,
  readDesignCaptureConfig,
} from '../src/design-capture/captureEnv';
import { FIRST_RUN_ROUTES } from '../src/first-run/routes';

describe('C7 design-capture helpers', () => {
  it('treats only explicit truthy flags as capture mode', () => {
    expect(isDesignCaptureEnabled(undefined)).toBe(false);
    expect(isDesignCaptureEnabled('0')).toBe(false);
    expect(isDesignCaptureEnabled('1')).toBe(true);
    expect(isDesignCaptureEnabled('true')).toBe(true);
  });

  it('reads initial route only when capture mode is on', () => {
    expect(readDesignCaptureConfig({ flag: '1', route: 'Replay' })).toEqual({
      enabled: true,
      initialRoute: 'Replay',
      initialPaintId: null,
      initialWeaponId: null,
    });

    expect(readDesignCaptureConfig({ flag: undefined, route: 'Replay' })).toEqual({
      enabled: false,
      initialRoute: null,
      initialPaintId: null,
      initialWeaponId: null,
    });

    expect(readDesignCaptureConfig({ flag: '1', route: 'NotARoute' })).toEqual({
      enabled: true,
      initialRoute: null,
      initialPaintId: null,
      initialWeaponId: null,
    });

    expect(
      readDesignCaptureConfig({ flag: '1', route: 'Stable', paint: 'petrol', weapon: 'axe' }),
    ).toEqual({
      enabled: true,
      initialRoute: 'Stable',
      initialPaintId: 'petrol',
      initialWeaponId: 'axe',
    });
  });

  it('parses web-preview ?route= / ?capture= query (cheap CI stills)', () => {
    expect(parseWebCaptureSearch('?route=ConfirmFight')).toEqual({
      route: 'ConfirmFight',
      captureUrl: 'botore://capture/ConfirmFight',
    });
    expect(parseWebCaptureSearch('captureRoute=Customise')).toEqual({
      route: 'Customise',
      captureUrl: 'botore://capture/Customise',
    });
    expect(parseWebCaptureSearch('?capture=botore://capture/Ranking')).toEqual({
      route: null,
      captureUrl: 'botore://capture/Ranking',
    });
    expect(parseWebCaptureSearch('')).toBeNull();
    expect(parseWebCaptureSearch('?foo=1')).toBeNull();
  });

  it('forwards combat-v2-18 parity replay fixture for ENG-5 AC6', () => {
    expect(parseDesignCaptureUrl('botore://capture/Replay?result=combat-v2-18')).toMatchObject({
      route: 'Replay',
      resultScenario: 'combat-v2-18',
    });
  });

  it('forwards ?route=Replay&result=victory so resultScenario seeds (PRR B2)', () => {
    const parsed = parseWebCaptureSearch('?route=Replay&result=victory');
    expect(parsed).toEqual({
      route: 'Replay',
      captureUrl: 'botore://capture/Replay?result=victory',
    });
    expect(parseDesignCaptureUrl(parsed!.captureUrl!)).toMatchObject({
      route: 'Replay',
      resultScenario: 'victory',
    });
    expect(
      parseDesignCaptureUrl(parseWebCaptureSearch('?route=FightResult&result=defeat')!.captureUrl!),
    ).toMatchObject({
      route: 'FightResult',
      resultScenario: 'defeat',
    });
  });

  it('parses botore://capture deep links used by adb/simctl scripts', () => {
    expect(parseDesignCaptureUrl('botore://capture/Replay')).toEqual({
      route: 'Replay',
      mute: null,
      paintId: null,
      weaponId: null,
      rankingScenario: null,
      failClosed: null,
      poseCompare: null,
      sessionFailure: null,
      fightViewMode: null,
      customiseScenario: null,
      resultScenario: null,
      homeScenario: null,
      fightQuotaScenario: null,
    });
    expect(parseDesignCaptureUrl('botore://capture/Replay?mute=1')).toEqual({
      route: 'Replay',
      mute: true,
      paintId: null,
      weaponId: null,
      rankingScenario: null,
      failClosed: null,
      poseCompare: null,
      sessionFailure: null,
      fightViewMode: null,
      customiseScenario: null,
      resultScenario: null,
      homeScenario: null,
      fightQuotaScenario: null,
    });
    expect(parseDesignCaptureUrl('botore://capture?route=Ranking')).toEqual({
      route: 'Ranking',
      mute: null,
      paintId: null,
      weaponId: null,
      rankingScenario: null,
      failClosed: null,
      poseCompare: null,
      sessionFailure: null,
      fightViewMode: null,
      customiseScenario: null,
      resultScenario: null,
      homeScenario: null,
      fightQuotaScenario: null,
    });
    expect(parseDesignCaptureUrl('botore://capture/Ranking?ranking=empty')).toEqual({
      route: 'Ranking',
      mute: null,
      paintId: null,
      weaponId: null,
      rankingScenario: 'empty',
      failClosed: null,
      poseCompare: null,
      sessionFailure: null,
      fightViewMode: null,
      customiseScenario: null,
      resultScenario: null,
      homeScenario: null,
      fightQuotaScenario: null,
    });
    expect(parseDesignCaptureUrl('botore://capture/Stable?paint=petrol&weapon=axe')).toEqual({
      route: 'Stable',
      mute: null,
      paintId: 'petrol',
      weaponId: 'axe',
      rankingScenario: null,
      failClosed: null,
      poseCompare: null,
      sessionFailure: null,
      fightViewMode: null,
      customiseScenario: null,
      resultScenario: null,
      homeScenario: null,
      fightQuotaScenario: null,
    });
    expect(parseDesignCaptureUrl('botore://capture/Stable?failClosed=1')).toEqual({
      route: 'Stable',
      mute: null,
      paintId: null,
      weaponId: null,
      rankingScenario: null,
      failClosed: true,
      poseCompare: null,
      sessionFailure: null,
      fightViewMode: null,
      customiseScenario: null,
      resultScenario: null,
      homeScenario: null,
      fightQuotaScenario: null,
    });
    expect(parseDesignCaptureUrl('https://example.com/capture/Replay')).toEqual({
      route: null,
      mute: null,
      paintId: null,
      weaponId: null,
      rankingScenario: null,
      failClosed: null,
      poseCompare: null,
      sessionFailure: null,
      fightViewMode: null,
      customiseScenario: null,
      resultScenario: null,
      homeScenario: null,
      fightQuotaScenario: null,
    });
    expect(
      buildDesignCaptureUrl('Stable', { mute: true, paintId: 'petrol', weaponId: 'dagger' }),
    ).toBe(`${DESIGN_CAPTURE_SCHEME}://capture/Stable?mute=1&paint=petrol&weapon=dagger`);
    expect(buildDesignCaptureUrl('Ranking', { rankingScenario: 'error' })).toBe(
      `${DESIGN_CAPTURE_SCHEME}://capture/Ranking?ranking=error`,
    );
    expect(buildDesignCaptureUrl('Stable', { failClosed: true })).toBe(
      `${DESIGN_CAPTURE_SCHEME}://capture/Stable?failClosed=1`,
    );
  });

  it('parses C11 poseCompare deep-link flag', () => {
    expect(parseDesignCaptureUrl('botore://capture/ConfirmFight?poseCompare=1')).toEqual({
      route: 'ConfirmFight',
      mute: null,
      paintId: null,
      weaponId: null,
      rankingScenario: null,
      failClosed: null,
      poseCompare: 'quick-vs-heavy',
      sessionFailure: null,
      fightViewMode: null,
      customiseScenario: null,
      resultScenario: null,
      homeScenario: null,
      fightQuotaScenario: null,
    });
    expect(buildDesignCaptureUrl('ConfirmFight', { poseCompare: 'quick-vs-heavy' })).toBe(
      `${DESIGN_CAPTURE_SCHEME}://capture/ConfirmFight?poseCompare=quick-vs-heavy`,
    );
  });

  it('parses C10 sessionFailure deep-link flag', () => {
    expect(parseDesignCaptureUrl('botore://capture/Opponents?sessionFailure=offline')).toEqual({
      route: 'Opponents',
      mute: null,
      paintId: null,
      weaponId: null,
      rankingScenario: null,
      failClosed: null,
      poseCompare: null,
      sessionFailure: 'offline',
      fightViewMode: null,
      customiseScenario: null,
      resultScenario: null,
      homeScenario: null,
      fightQuotaScenario: null,
    });
    expect(buildDesignCaptureUrl('Ranking', { sessionFailure: 'auth_expired' })).toBe(
      `${DESIGN_CAPTURE_SCHEME}://capture/Ranking?sessionFailure=auth_expired`,
    );
  });

  it('parses D3 Customise capture scenarios', () => {
    expect(parseDesignCaptureUrl('botore://capture/Customise?customise=paint-clean')).toEqual(
      expect.objectContaining({ route: 'Customise', customiseScenario: 'paint-clean' }),
    );
    expect(parseDesignCaptureUrl('botore://capture/Customise?customise=paint-dirty')).toEqual(
      expect.objectContaining({ route: 'Customise', customiseScenario: 'paint-dirty' }),
    );
    expect(parseDesignCaptureUrl('botore://capture/Customise?customise=equipped')).toEqual(
      expect.objectContaining({ route: 'Customise', customiseScenario: 'equipped' }),
    );
    expect(parseDesignCaptureUrl('botore://capture/Customise?customise=weapon-soon')).toEqual(
      expect.objectContaining({ route: 'Customise', customiseScenario: 'weapon-soon' }),
    );
    expect(buildDesignCaptureUrl('Customise', { customiseScenario: 'paint-dirty' })).toBe(
      `${DESIGN_CAPTURE_SCHEME}://capture/Customise?customise=paint-dirty`,
    );
  });

  it('parses coins Customise purchase capture scenarios', () => {
    expect(parseDesignCaptureUrl('botore://capture/Customise?customise=confirm-purchase')).toEqual(
      expect.objectContaining({ route: 'Customise', customiseScenario: 'confirm-purchase' }),
    );
    expect(parseDesignCaptureUrl('botore://capture/Customise?customise=unaffordable')).toEqual(
      expect.objectContaining({ route: 'Customise', customiseScenario: 'unaffordable' }),
    );
    expect(parseDesignCaptureUrl('botore://capture/Customise?customise=priced')).toEqual(
      expect.objectContaining({ route: 'Customise', customiseScenario: 'priced' }),
    );
    expect(buildDesignCaptureUrl('Customise', { customiseScenario: 'confirm-purchase' })).toBe(
      `${DESIGN_CAPTURE_SCHEME}://capture/Customise?customise=confirm-purchase`,
    );
  });

  it('parses D4 Ranking bots/botores/empty/loading capture scenarios', () => {
    expect(parseDesignCaptureUrl('botore://capture/Ranking?ranking=bots')).toEqual(
      expect.objectContaining({ route: 'Ranking', rankingScenario: 'bots' }),
    );
    expect(parseDesignCaptureUrl('botore://capture/Ranking?ranking=botores')).toEqual(
      expect.objectContaining({ route: 'Ranking', rankingScenario: 'botores' }),
    );
    expect(parseDesignCaptureUrl('botore://capture/Ranking?ranking=loading')).toEqual(
      expect.objectContaining({ route: 'Ranking', rankingScenario: 'loading' }),
    );
    expect(buildDesignCaptureUrl('Ranking', { rankingScenario: 'bots' })).toBe(
      `${DESIGN_CAPTURE_SCHEME}://capture/Ranking?ranking=bots`,
    );
    expect(buildDesignCaptureUrl('Ranking', { rankingScenario: 'botores' })).toBe(
      `${DESIGN_CAPTURE_SCHEME}://capture/Ranking?ranking=botores`,
    );
  });

  it('lists the same first-run routes the shell owns', () => {
    expect([...listCaptureRoutes()]).toEqual([...FIRST_RUN_ROUTES]);
  });

  it('keeps Expo public design-capture env reads as static member expressions', () => {
    const source = readFileSync(join(process.cwd(), 'src/design-capture/captureEnv.ts'), 'utf8');
    expect(source).toContain('process.env.EXPO_PUBLIC_DESIGN_CAPTURE');
    expect(source).toContain('process.env.EXPO_PUBLIC_DESIGN_CAPTURE_ROUTE');
    expect(source).toContain('process.env.EXPO_PUBLIC_DESIGN_CAPTURE_PAINT');
    expect(source).toContain('process.env.EXPO_PUBLIC_DESIGN_CAPTURE_WEAPON');
    expect(source).toContain('process.env.EXPO_PUBLIC_DESIGN_CAPTURE_LIVE_FIGHT');
    expect(source).toContain('process.env.EXPO_PUBLIC_DESIGN_CAPTURE_FAIL_CLOSED');
    expect(source).toContain('process.env.EXPO_PUBLIC_DESIGN_CAPTURE_POSE_COMPARE');
    expect(source).not.toMatch(/process\?\.env/);
    expect(source).not.toMatch(/env\?\.\[/);
    const bootstrap = readFileSync(
      join(process.cwd(), 'src/garage/LoadoutSessionContext.tsx'),
      'utf8',
    );
    expect(bootstrap).toContain('isDesignCaptureEnabled');
    expect(bootstrap).toContain('designCaptureCredentials');
  });

  it('C3 live-fight capture credentials require both flags', () => {
    const prevCapture = process.env.EXPO_PUBLIC_DESIGN_CAPTURE;
    const prevLive = process.env.EXPO_PUBLIC_DESIGN_CAPTURE_LIVE_FIGHT;
    try {
      delete process.env.EXPO_PUBLIC_DESIGN_CAPTURE;
      delete process.env.EXPO_PUBLIC_DESIGN_CAPTURE_LIVE_FIGHT;
      expect(isLiveFightCaptureEnabled()).toBe(false);
      expect(designCaptureCredentials().email).toBe(DESIGN_CAPTURE_DEV_EMAIL);

      process.env.EXPO_PUBLIC_DESIGN_CAPTURE = '1';
      process.env.EXPO_PUBLIC_DESIGN_CAPTURE_LIVE_FIGHT = '1';
      expect(isLiveFightCaptureEnabled()).toBe(true);
      expect(designCaptureCredentials().email).toBe(LIVE_FIGHT_CAPTURE_EMAIL);
    } finally {
      if (prevCapture === undefined) delete process.env.EXPO_PUBLIC_DESIGN_CAPTURE;
      else process.env.EXPO_PUBLIC_DESIGN_CAPTURE = prevCapture;
      if (prevLive === undefined) delete process.env.EXPO_PUBLIC_DESIGN_CAPTURE_LIVE_FIGHT;
      else process.env.EXPO_PUBLIC_DESIGN_CAPTURE_LIVE_FIGHT = prevLive;
    }
  });

  it('parses E1 FightResult victory/defeat capture scenarios', () => {
    expect(parseDesignCaptureUrl('botore://capture/FightResult?result=victory')).toEqual(
      expect.objectContaining({ route: 'FightResult', resultScenario: 'victory' }),
    );
    expect(parseDesignCaptureUrl('botore://capture/FightResult?result=defeat')).toEqual(
      expect.objectContaining({ route: 'FightResult', resultScenario: 'defeat' }),
    );
    expect(buildDesignCaptureUrl('FightResult', { resultScenario: 'victory' })).toBe(
      `${DESIGN_CAPTURE_SCHEME}://capture/FightResult?result=victory`,
    );
  });

  it('parses E5 Ludus home=more capture scenario', () => {
    expect(parseDesignCaptureUrl('botore://capture/Stable?home=more')).toEqual({
      route: 'Stable',
      mute: null,
      paintId: null,
      weaponId: null,
      rankingScenario: null,
      failClosed: null,
      poseCompare: null,
      sessionFailure: null,
      fightViewMode: null,
      customiseScenario: null,
      resultScenario: null,
      homeScenario: 'more',
      fightQuotaScenario: null,
    });
    expect(buildDesignCaptureUrl('Stable', { homeScenario: 'more' })).toBe(
      `${DESIGN_CAPTURE_SCHEME}://capture/Stable?home=more`,
    );
  });

  it('parses E3 fightQuota remaining/exhausted capture scenarios', () => {
    expect(parseDesignCaptureUrl('botore://capture/Opponents?fightQuota=remaining')).toEqual(
      expect.objectContaining({ route: 'Opponents', fightQuotaScenario: 'remaining' }),
    );
    expect(parseDesignCaptureUrl('botore://capture/ConfirmFight?fightQuota=exhausted')).toEqual(
      expect.objectContaining({ route: 'ConfirmFight', fightQuotaScenario: 'exhausted' }),
    );
    expect(buildDesignCaptureUrl('Opponents', { fightQuotaScenario: 'exhausted' })).toBe(
      `${DESIGN_CAPTURE_SCHEME}://capture/Opponents?fightQuota=exhausted`,
    );
  });
});
