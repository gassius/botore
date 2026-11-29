#!/usr/bin/env node
/**
 * Playwright 390×844 webm of full combat-v2 parity replay (18 actions).
 * Requires Expo web export on WEB_PREVIEW_BASE_URL with EXPO_PUBLIC_DESIGN_CAPTURE=1.
 *
 * Env:
 *   WEB_PREVIEW_BASE_URL   (default http://127.0.0.1:4173)
 *   WEB_PREVIEW_OUT_FILE   output path (required)
 *   WEB_PREVIEW_HEAD_SHA   optional label in sidecar manifest
 *   WEB_PREVIEW_FIGHT_TIMEOUT_MS  (default 240000)
 */
import { mkdir, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import {
  parseWebPreviewRouteTokens,
  applyPhoneInsets,
  assertRouteVisible,
} from './capture-routes.mjs';

const WIDTH = 390;
const HEIGHT = 844;
const DEVICE_SCALE_FACTOR = 3;

function captureUrlForReplayV218(base) {
  const q = new URLSearchParams({ result: 'combat-v2-18' });
  const deep = `botore://capture/Replay?${q.toString()}`;
  const params = new URLSearchParams({ capture: deep });
  return `${base}/?${params.toString()}`;
}

function headSha() {
  return process.env.WEB_PREVIEW_HEAD_SHA || process.env.GITHUB_SHA || 'local';
}

async function main() {
  const base = (process.env.WEB_PREVIEW_BASE_URL || 'http://127.0.0.1:4173').replace(/\/$/, '');
  const outFile = process.env.WEB_PREVIEW_OUT_FILE;
  if (!outFile) throw new Error('WEB_PREVIEW_OUT_FILE required');
  const fightTimeout = Number(process.env.WEB_PREVIEW_FIGHT_TIMEOUT_MS || '240000');
  const videoDir = path.join(path.dirname(outFile), '.playwright-video-tmp');
  await mkdir(videoDir, { recursive: true });
  await mkdir(path.dirname(outFile), { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: DEVICE_SCALE_FACTOR,
    recordVideo: { dir: videoDir, size: { width: WIDTH, height: HEIGHT } },
  });
  const page = await context.newPage();
  const url = captureUrlForReplayV218(base);
  console.log(`recording Replay combat-v2-18 ← ${url}`);
  await page.goto(url, { waitUntil: 'networkidle', timeout: 120_000 });
  await applyPhoneInsets(page);
  await assertRouteVisible(page, 'Replay', 'combat-v2-18');

  const deadline = Date.now() + fightTimeout;
  while (Date.now() < deadline) {
    const overlay = page.getByTestId('result-overlay');
    if (await overlay.isVisible().catch(() => false)) {
      await page.waitForTimeout(1500);
      break;
    }
    await page.waitForTimeout(500);
  }
  const overlayVisible = await page
    .getByTestId('result-overlay')
    .isVisible()
    .catch(() => false);
  if (!overlayVisible) {
    throw new Error('Timed out waiting for result-overlay after combat-v2 replay');
  }

  const video = page.video();
  await context.close();
  await browser.close();
  if (!video) throw new Error('Playwright did not record video');
  const rawPath = await video.path();
  await rename(rawPath, outFile);

  const manifest = path.join(path.dirname(outFile), 'manifest-eng5-replay-v2-18action.txt');
  await writeFile(
    manifest,
    [
      `commit=${headSha()}`,
      `platform=web-preview`,
      `viewport=${WIDTH}x${HEIGHT}`,
      `deviceScaleFactor=${DEVICE_SCALE_FACTOR}`,
      `fixture=combat-v2-parity-18-sealed.json`,
      `result=combat-v2-18`,
      `honesty=NOT native acceptance — Expo web / Chromium only`,
      `file=${outFile}`,
      '',
    ].join('\n'),
    'utf8',
  );
  console.log(`wrote ${outFile}`);
  console.log(`wrote ${manifest}`);
}

// Validate token registration at load time.
parseWebPreviewRouteTokens('Replay:combat-v2-18');

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
