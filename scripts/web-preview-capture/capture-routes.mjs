#!/usr/bin/env node
/**
 * Playwright 390×844 screenshots of Expo web export (cheap design preview).
 * Honesty: web preview is NOT native acceptance evidence.
 *
 * Fail closed: waits for the route root testID; exits non-zero if
 * SessionAuthErrorScreen or PlayableMisconfiguredScreen is shown; rejects
 * near-uniform / inset-occluded stills.
 *
 * Phone-ish frame (design polish after #110 / #111):
 * - deviceScaleFactor 3 (~native px/pt)
 * - Worst-case insets: iPhone top 47 + Android nav bottom 48 → ~749 pt usable
 *
 * Env:
 *   WEB_PREVIEW_BASE_URL  (default http://127.0.0.1:4173)
 *   WEB_PREVIEW_ROUTES    comma-separated FirstRunRoute ids (default Stable)
 *   WEB_PREVIEW_OUT_DIR   (default artifacts/web-preview-captures)
 *   WEB_PREVIEW_SETTLE_MS (default 4000)
 *   WEB_PREVIEW_HEAD_SHA  PR head SHA (falls back to GITHUB_SHA / local)
 */
import { inflateSync } from 'node:zlib';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const WIDTH = 390;
const HEIGHT = 844;
/** ~native Pixel density (design: native ≈ 2.77 px/pt). */
const DEVICE_SCALE_FACTOR = 3;
/**
 * Worst case of each edge on a 390×844@3x frame (M1):
 * iPhone-ish status/safe top 47 + Android nav bottom 48 → usable ≈ 749 pt.
 */
const INSET_TOP_PT = 47;
const INSET_BOTTOM_PT = 48;
const INSET_HEX = '#000000';

/** First-run route → root testID (RN web maps testID → data-testid). */
const ROUTE_ROOT_TEST_IDS = {
  Stable: 'slot-stable',
  CreateBot: 'slot-create-bot',
  Customise: 'slot-customise',
  Opponents: 'slot-opponents',
  ConfirmFight: 'slot-confirm',
  Replay: 'slot-replay',
  FightResult: 'slot-result',
  Ranking: 'slot-ranking',
  Settings: 'slot-settings',
};

const FAIL_CLOSED_TEST_IDS = ['session-auth-error', 'playable-misconfigured'];

/** Guard banners that mean design-capture fixtures were not seeded. */
const FAIL_CLOSED_GUARD_TEXTS = [
  'No opponent selected',
  'Server fight required',
  'Backend result required',
];

/** Per-route ready signal (beyond the slot root) so guards cannot pass as “visible”. */
const ROUTE_READY_TEST_IDS = {
  ConfirmFight: 'confirm-fighters',
  Replay: 'fight-view-arena',
  FightResult: 'fight-result',
};

/**
 * Scenario-specific ready signals (Customise coins stills, etc.).
 * Keyed as `Route:scenario`.
 */
const SCENARIO_READY_TEST_IDS = {
  'Customise:confirm-purchase': 'customise-confirm-purchase',
  'Customise:unaffordable': 'customise-unaffordable',
  'Customise:priced': 'customise-price-paint-hazard',
  'Stable:retune': 'retune-prompt',
  'CreateBot:build': 'create-bot-build',
  // Distinct from BuildSteppers' create-bot-build-points-left counter.
  'CreateBot:step1-points-left': 'create-bot-step1-points-left-ready',
  'CreateBot:step2-weapon': 'create-bot-stats-panel',
  'Replay:hud-v2': 'fight-view-hud-near-energy',
  'Replay:combat-v2-18': 'fight-view-arena',
  'Replay:combat-v2-shield-block': 'fight-view-arena',
  'ConfirmFight:core-open': 'confirm-core-strip-overlay',
};

/**
 * Parse `WEB_PREVIEW_ROUTES` tokens.
 * Plain FirstRunRoute ids (`Stable`) or `Route:scenario` (`Customise:confirm-purchase`).
 * @returns {{ route: string, scenario: string | null, token: string }[]}
 */
export function parseWebPreviewRouteTokens(raw) {
  const parts = String(raw || 'Stable')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  /** @type {{ route: string, scenario: string | null, token: string }[]} */
  const out = [];
  const seen = new Set();
  for (const token of parts) {
    const colon = token.indexOf(':');
    let route = token;
    let scenario = null;
    if (colon > 0) {
      route = token.slice(0, colon);
      scenario = token.slice(colon + 1) || null;
    }
    if (!ROUTE_ROOT_TEST_IDS[route]) {
      throw new Error(`Unknown web-preview route token: ${token}`);
    }
    const key = scenario ? `${route}:${scenario}` : route;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ route, scenario, token: key });
  }
  return out;
}

function routesFromEnv() {
  return parseWebPreviewRouteTokens(process.env.WEB_PREVIEW_ROUTES || 'Stable');
}

function headSha() {
  const raw = process.env.WEB_PREVIEW_HEAD_SHA || process.env.GITHUB_SHA || 'local';
  return raw;
}

/**
 * Reserve phone chrome ONCE: pad `#root` only and paint opaque inset bars.
 *
 * Must NOT use `body > *` — that also matches:
 * - the fixed inset bars (B1 blank stills), and
 * - react-native-safe-area-context's web probe div (`env(safe-area-inset-*)`),
 *   whose computed padding becomes the app's SafeArea insets → double inset
 *   (cream panel ~628pt instead of ~749pt usable).
 */
export async function applyPhoneInsets(page) {
  await page.evaluate(
    ({ top, bottom }) => {
      const STYLE_ID = 'botore-web-preview-phone-insets';
      document.getElementById(STYLE_ID)?.remove();
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = `
        html, body {
          margin: 0 !important;
          padding: 0 !important;
          height: 100% !important;
          box-sizing: border-box !important;
          overflow: hidden !important;
          background: #000 !important;
        }
        /* Expo web root only — never inset bars or the RNSAC probe div. */
        #root {
          box-sizing: border-box !important;
          padding-top: ${top}px !important;
          padding-bottom: ${bottom}px !important;
          min-height: 100% !important;
          height: 100% !important;
          overflow: hidden !important;
        }
        #botore-web-preview-inset-top,
        #botore-web-preview-inset-bottom {
          position: fixed !important;
          left: 0 !important;
          right: 0 !important;
          z-index: 2147483647 !important;
          pointer-events: none !important;
          background: #000 !important;
          padding: 0 !important;
          margin: 0 !important;
          min-height: 0 !important;
          box-sizing: border-box !important;
          overflow: hidden !important;
        }
        #botore-web-preview-inset-top {
          top: 0 !important;
          height: ${top}px !important;
          max-height: ${top}px !important;
        }
        #botore-web-preview-inset-bottom {
          bottom: 0 !important;
          height: ${bottom}px !important;
          max-height: ${bottom}px !important;
        }
      `;
      document.head.appendChild(style);
      for (const [id, where] of [
        ['botore-web-preview-inset-top', 'top'],
        ['botore-web-preview-inset-bottom', 'bottom'],
      ]) {
        if (!document.getElementById(id)) {
          const bar = document.createElement('div');
          bar.id = id;
          bar.setAttribute('data-botore-phone-inset', where);
          document.body.appendChild(bar);
        }
      }
    },
    { top: INSET_TOP_PT, bottom: INSET_BOTTOM_PT },
  );
}

/**
 * Fail closed when the route root is in the DOM but covered by inset chrome
 * (isVisible ignores occlusion).
 */
async function assertRouteHitAtCenter(page, route) {
  const rootId = ROUTE_ROOT_TEST_IDS[route];
  const x = Math.floor(WIDTH / 2);
  const y = Math.floor(INSET_TOP_PT + (HEIGHT - INSET_TOP_PT - INSET_BOTTOM_PT) / 2);
  const hit = await page.evaluate(
    ({ x, y, rootId }) => {
      const el = document.elementFromPoint(x, y);
      if (!el) return { ok: false, reason: 'elementFromPoint returned null' };
      const root = document.querySelector(`[data-testid="${rootId}"]`);
      if (!root) return { ok: false, reason: `missing [data-testid=${rootId}]` };
      if (
        el.hasAttribute('data-botore-phone-inset') ||
        el.id?.startsWith('botore-web-preview-inset')
      ) {
        return {
          ok: false,
          reason: `hit inset chrome (${el.id || el.getAttribute('data-botore-phone-inset')})`,
        };
      }
      const inside = root === el || root.contains(el);
      return {
        ok: inside,
        reason: inside
          ? 'ok'
          : `elementFromPoint hit ${el.tagName}#${el.id || ''}[data-testid=${el.getAttribute('data-testid')}] outside ${rootId}`,
      };
    },
    { x, y, rootId },
  );
  if (!hit.ok) {
    throw new Error(
      `Web preview fail-closed: center (${x},${y}) not inside ${rootId} for ${route}: ${hit.reason}`,
    );
  }
}

async function assertNoGuardBanners(page, route) {
  for (const text of FAIL_CLOSED_GUARD_TEXTS) {
    const hit = page.getByText(text, { exact: true });
    if (await hit.isVisible().catch(() => false)) {
      throw new Error(
        `Web preview fail-closed: saw guard text "${text}" while capturing ${route} (seed design-capture fixtures)`,
      );
    }
  }
}

/**
 * @param {string} base
 * @param {string} route
 * @param {string | null} [scenario]
 */
function captureUrlForRoute(base, route, scenario = null) {
  // Prefer the supported design-capture deep link so fixture query params
  // (`result=victory`, `customise=confirm-purchase`, …) flow through
  // parseDesignCaptureUrl. Flat `?route=&result=` also works once
  // parseWebCaptureSearch forwards them.
  const q = new URLSearchParams();
  if (route === 'FightResult' || route === 'Replay') {
    q.set('result', 'victory');
  }
  if (route === 'Customise' && scenario) {
    q.set('customise', scenario);
  }
  if (route === 'Stable' && scenario === 'retune') {
    q.set('home', 'retune');
  }
  if (route === 'CreateBot' && scenario === 'build') {
    q.set('home', 'build');
  }
  if (route === 'CreateBot' && scenario === 'step1-points-left') {
    q.set('home', 'points-left');
  }
  if (route === 'CreateBot' && scenario === 'step2-weapon') {
    q.set('home', 'step2-weapon');
  }
  if (route === 'Replay' && scenario === 'hud-v2') {
    q.set('home', 'hud-v2');
    q.set('result', 'victory');
  }
  if (route === 'Replay' && scenario === 'combat-v2-18') {
    q.set('result', 'combat-v2-18');
  }
  if (route === 'Replay' && scenario === 'combat-v2-shield-block') {
    q.set('result', 'combat-v2-shield-block');
  }
  if (route === 'ConfirmFight' && scenario === 'core-open') {
    q.set('home', 'core-open');
  }
  const deepQuery = q.toString() ? `?${q.toString()}` : '';
  const deep = `botore://capture/${route}${deepQuery}`;
  const params = new URLSearchParams({ capture: deep });
  return `${base}/?${params.toString()}`;
}

/**
 * @param {import('playwright').Page} page
 * @param {string} route
 * @param {string | null} [scenario]
 */
export async function assertRouteVisible(page, route, scenario = null) {
  const rootId = ROUTE_ROOT_TEST_IDS[route];
  if (!rootId) {
    throw new Error(`No root testID mapping for route ${route}`);
  }
  const scenarioKey = scenario ? `${route}:${scenario}` : null;
  const readyId =
    (scenarioKey && SCENARIO_READY_TEST_IDS[scenarioKey]) || ROUTE_READY_TEST_IDS[route];
  const label = scenarioKey || route;

  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    for (const badId of FAIL_CLOSED_TEST_IDS) {
      const bad = page.getByTestId(badId);
      if (await bad.isVisible().catch(() => false)) {
        throw new Error(
          `Web preview fail-closed: saw testID=${badId} while capturing ${label} (expected ${rootId})`,
        );
      }
    }
    const root = page.getByTestId(rootId);
    if (await root.isVisible().catch(() => false)) {
      if (readyId) {
        const ready = page.getByTestId(readyId);
        if (!(await ready.isVisible().catch(() => false))) {
          // Opponent / sealed-fight fixtures may still be seeding — keep waiting
          // rather than fail-closed on a transient guard banner.
          await page.waitForTimeout(500);
          continue;
        }
      }
      // Ready (or no ready gate): guard banners must be gone.
      await assertNoGuardBanners(page, label);
      // Confirm-purchase Modal / Retune prompt cover the route root center —
      // skip the occlusion check for those scenarios.
      if (scenario !== 'confirm-purchase' && scenario !== 'retune' && scenario !== 'core-open') {
        await assertRouteHitAtCenter(page, route);
      }
      return;
    }
    await page.waitForTimeout(500);
  }
  // Prefer a clear fixture-seed error over a generic timeout when a guard stuck.
  await assertNoGuardBanners(page, label);
  throw new Error(
    `Web preview fail-closed: timed out waiting for testID=${rootId}${
      readyId ? ` + ${readyId}` : ''
    } on route ${label}`,
  );
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Decode PNG IHDR + IDAT (8-bit RGB/RGBA) and measure colour diversity.
 * Rejects near-uniform stills (B1b) including solid inset black.
 */
export function analyzePngPaint(buf) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (buf.length < 24 || !buf.subarray(0, 8).equals(sig)) {
    throw new Error('not a PNG');
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatParts = [];
  while (offset + 8 <= buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > buf.length) break;
    const data = buf.subarray(dataStart, dataEnd);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatParts.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }
  if (!width || !height) throw new Error('PNG missing IHDR');
  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`unsupported PNG bitDepth=${bitDepth} colorType=${colorType}`);
  }
  const inflated = inflateSync(Buffer.concat(idatParts));
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const expected = (stride + 1) * height;
  if (inflated.length < expected) {
    throw new Error(`PNG IDAT too short: ${inflated.length} < ${expected}`);
  }

  const rgba = Buffer.alloc(stride * height);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    const filter = inflated[rowStart];
    const raw = inflated.subarray(rowStart + 1, rowStart + 1 + stride);
    const out = rgba.subarray(y * stride, (y + 1) * stride);
    for (let i = 0; i < stride; i++) {
      const left = i >= bpp ? out[i - bpp] : 0;
      const up = prev[i];
      const upLeft = i >= bpp ? prev[i - bpp] : 0;
      const x = raw[i];
      let val;
      switch (filter) {
        case 0:
          val = x;
          break;
        case 1:
          val = (x + left) & 0xff;
          break;
        case 2:
          val = (x + up) & 0xff;
          break;
        case 3:
          val = (x + ((left + up) >> 1)) & 0xff;
          break;
        case 4:
          val = (x + paethPredictor(left, up, upLeft)) & 0xff;
          break;
        default:
          throw new Error(`unsupported PNG filter ${filter}`);
      }
      out[i] = val;
    }
    prev = Buffer.from(out);
  }

  /** @type {Map<number, number>} */
  const counts = new Map();
  let total = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * stride + x * bpp;
      const key = (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2];
      counts.set(key, (counts.get(key) || 0) + 1);
      total += 1;
    }
  }
  let dominantKey = 0;
  let dominantCount = 0;
  for (const [key, count] of counts) {
    if (count > dominantCount) {
      dominantCount = count;
      dominantKey = key;
    }
  }
  const dominantHex = `#${dominantKey.toString(16).padStart(6, '0')}`;
  return {
    width,
    height,
    unique: counts.size,
    total,
    dominantShare: total > 0 ? dominantCount / total : 1,
    dominantHex,
  };
}

export function assertPaintNotBlank(stats, route) {
  if (stats.unique < 50) {
    throw new Error(
      `Web preview fail-closed: ${route} still near-uniform (unique colours=${stats.unique} < 50)`,
    );
  }
  if (stats.dominantShare > 0.98) {
    throw new Error(
      `Web preview fail-closed: ${route} still near-uniform (${(stats.dominantShare * 100).toFixed(1)}% ${stats.dominantHex})`,
    );
  }
  if (stats.dominantHex === INSET_HEX && stats.dominantShare > 0.9) {
    throw new Error(
      `Web preview fail-closed: ${route} still dominated by inset colour ${INSET_HEX} (${(stats.dominantShare * 100).toFixed(1)}%)`,
    );
  }
}

async function assertScreenshotHasPaint(filePath, route) {
  const buf = await readFile(filePath);
  const stats = analyzePngPaint(buf);
  assertPaintNotBlank(stats, route);
  console.log(
    `paint-ok ${route}: unique=${stats.unique} dominant=${stats.dominantHex} ${(stats.dominantShare * 100).toFixed(1)}%`,
  );
}

async function main() {
  const base = (process.env.WEB_PREVIEW_BASE_URL || 'http://127.0.0.1:4173').replace(/\/$/, '');
  const outDir = process.env.WEB_PREVIEW_OUT_DIR || 'artifacts/web-preview-captures';
  const settleMs = Number(process.env.WEB_PREVIEW_SETTLE_MS || '4000');
  const routes = routesFromEnv();
  const fullSha = headSha();
  const sha = fullSha.slice(0, 12);

  await mkdir(outDir, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: DEVICE_SCALE_FACTOR,
  });
  const page = await context.newPage();
  const written = [];

  for (const entry of routes) {
    const { route, scenario, token } = entry;
    const url = captureUrlForRoute(base, route, scenario);
    console.log(`capturing ${token} ← ${url}`);
    await page.goto(url, { waitUntil: 'networkidle', timeout: 120_000 });
    await applyPhoneInsets(page);
    await assertRouteVisible(page, route, scenario);
    if (Number.isFinite(settleMs) && settleMs > 0) {
      await page.waitForTimeout(settleMs);
      // Re-apply after settle (SPA remounts can wipe injected chrome).
      await applyPhoneInsets(page);
      // Re-check after settle — auth can still race into the error screen.
      await assertRouteVisible(page, route, scenario);
    }
    // Filename uses the token so Customise:priced ≠ Customise.
    const fileSlug = token.replace(/:/g, '-');
    const file = path.join(outDir, `web-${WIDTH}x${HEIGHT}-${fileSlug}-${sha}.png`);
    await page.screenshot({ path: file, fullPage: false });
    await assertScreenshotHasPaint(file, token);
    written.push(file);
    console.log(`wrote ${file}`);
  }

  const usable = HEIGHT - INSET_TOP_PT - INSET_BOTTOM_PT;
  const manifest = [
    `commit=${fullSha}`,
    `platform=web-preview`,
    `viewport=${WIDTH}x${HEIGHT}`,
    `deviceScaleFactor=${DEVICE_SCALE_FACTOR}`,
    `insets=top${INSET_TOP_PT},bottom${INSET_BOTTOM_PT}`,
    `insetsNote=worst-case iPhone top 47 + Android nav bottom 48`,
    `usable≈${usable}pt`,
    `honesty=NOT native acceptance — Expo web / Chromium only`,
    `routes=${routes.map((r) => r.token).join(',')}`,
    ...written.map((f) => `file=${f}`),
    '',
  ].join('\n');
  await writeFile(path.join(outDir, `manifest-web-${sha}.txt`), manifest, 'utf8');

  await browser.close();
}

const entry = process.argv[1] ? path.basename(process.argv[1]) : '';
const isMain = entry === 'capture-routes.mjs';

if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
