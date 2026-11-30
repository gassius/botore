#!/usr/bin/env node
/**
 * Playwright 390×844 PNG of combat-v2 shield block frame (defender weapon_shield).
 * Requires Expo web export with EXPO_PUBLIC_DESIGN_CAPTURE=1.
 *
 * Env:
 *   WEB_PREVIEW_BASE_URL   (default http://127.0.0.1:4173)
 *   WEB_PREVIEW_OUT_FILE   output path (required)
 *   WEB_PREVIEW_HEAD_SHA   optional label in sidecar manifest
 *   WEB_PREVIEW_SETTLE_MS  (default 2500)
 */
import { mkdir, writeFile } from 'node:fs/promises';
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

function captureUrlForShieldBlock(base) {
  const q = new URLSearchParams({ result: 'combat-v2-shield-block' });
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
  const settleMs = Number(process.env.WEB_PREVIEW_SETTLE_MS || '2500');
  await mkdir(path.dirname(outFile), { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: DEVICE_SCALE_FACTOR,
  });
  const page = await context.newPage();
  const url = captureUrlForShieldBlock(base);
  console.log(`capturing Replay combat-v2-shield-block ← ${url}`);
  await page.goto(url, { waitUntil: 'networkidle', timeout: 120_000 });
  await applyPhoneInsets(page);
  await assertRouteVisible(page, 'Replay', 'combat-v2-shield-block');
  await page.waitForTimeout(settleMs);

  const arena = page.getByTestId('fight-view-arena');
  await arena.screenshot({ path: outFile, type: 'png' });

  await context.close();
  await browser.close();

  const manifest = path.join(path.dirname(outFile), 'manifest-eng5-replay-v2-shield-block.txt');
  await writeFile(
    manifest,
    [
      `commit=${headSha()}`,
      `platform=web-preview`,
      `viewport=${WIDTH}x${HEIGHT}`,
      `deviceScaleFactor=${DEVICE_SCALE_FACTOR}`,
      `fixture=combat-v2-parity-18-sealed.json`,
      `result=combat-v2-shield-block`,
      `build=defender:weapon_shield`,
      `honesty=NOT native acceptance — Expo web / Chromium only`,
      `file=${outFile}`,
      '',
    ].join('\n'),
    'utf8',
  );
  console.log(`wrote ${outFile}`);
  console.log(`wrote ${manifest}`);
}

parseWebPreviewRouteTokens('Replay:combat-v2-shield-block');

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
