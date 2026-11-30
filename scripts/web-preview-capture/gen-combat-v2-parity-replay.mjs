#!/usr/bin/env node
/**
 * Write sealed combat-v2 parity case 0 (18 actions) for design-capture Replay.
 * Deterministic — regenerate only when parity fixture or engine changes.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSha256Rng, seedToKeyMaterial } from '../../packages/rng/dist/index.js';
import { simulateBattleV2Full } from '../../packages/combat-engine/dist/v2.js';
import { verifyReplayV2 } from '../../packages/replay/dist/index.js';
import { readFile } from 'node:fs/promises';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '../..');
const FIXTURE = path.join(REPO, 'packages/combat-engine/test/fixtures/parity-v2.json');
const OUT = path.join(REPO, 'apps/game/assets/replay-fixtures/combat-v2-parity-18-sealed.json');

async function main() {
  const parity = JSON.parse(await readFile(FIXTURE, 'utf8'));
  const c = parity.cases[0];
  if (!c) throw new Error('parity-v2 case 0 missing');
  const result = simulateBattleV2Full({
    battleId: c.id,
    seed: c.seed,
    attacker: c.attacker,
    defender: c.defender,
    rng: createSha256Rng(seedToKeyMaterial(c.seed)),
  });
  if (result.actions !== 18) {
    throw new Error(`expected 18 actions, got ${result.actions}`);
  }
  if (c.expected?.checksum && result.replay.checksum !== c.expected.checksum) {
    throw new Error(`checksum mismatch: ${result.replay.checksum} vs ${c.expected.checksum}`);
  }
  verifyReplayV2(result.replay);
  await mkdir(path.dirname(OUT), { recursive: true });
  await writeFile(OUT, `${JSON.stringify(result.replay, null, 2)}\n`, 'utf8');
  console.log(
    `wrote ${OUT} checksum=${result.replay.checksum.slice(0, 16)}… events=${result.replay.events.length}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
