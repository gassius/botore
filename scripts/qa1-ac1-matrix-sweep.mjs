#!/usr/bin/env node
/**
 * QA-1 AC1 — combat-v2 statistical acceptance: 10×10 archetype matrix + 439-build sweep.
 *
 * 1. Optionally regenerates n=20_000 Python reference (sha256-counter-v1 parity sim).
 * 2. Runs the TypeScript engine on the same matrix seeds.
 * 3. Runs the 439 legal 12-point build sweep (60 random opponents × 40 fights each).
 *
 * Pass: every matrix cell within ±1.5 pp of reference; sweep min ≥ 33%, max ≤ 69%.
 *
 * Usage:
 *   pnpm exec turbo run build --filter=@botore/rng --filter=@botore/combat-engine
 *   node scripts/qa1-ac1-matrix-sweep.mjs
 *   node scripts/qa1-ac1-matrix-sweep.mjs --use-fixture   # skip Python regen (faster)
 *   node scripts/qa1-ac1-matrix-sweep.mjs --matrix-only
 */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSha256Rng, seedToKeyMaterial } from '../packages/rng/dist/index.js';
import {
  COMBAT_V2,
  derivedMaxEnergy,
  derivedMaxHp,
  derivedTempo,
  simulateBattleV2Full,
} from '../packages/combat-engine/dist/v2.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..');
const MATRIX_FIXTURE = join(REPO, 'packages/combat-engine/test/fixtures/matrix-v2.json');

const MATRIX_N = 20_000;
const MATRIX_TOL_PP = 1.5;
const SWEEP_MIN_PP = 33;
const SWEEP_MAX_PP = 69;
const SWEEP_N_OPP = 60;
const SWEEP_N_FIGHT = 40;

const ARCH_NAMES = [
  'Balanced',
  'Brute',
  'Striker',
  'Evader',
  'Tank',
  'Glass-STR',
  'Glass-SPD',
  'Glass-AGI',
  'Glass-STA',
  'Bruiser',
];

const ARCH_CORE = {
  Balanced: [3, 3, 3, 3],
  Brute: [8, 1, 1, 2],
  Striker: [2, 7, 2, 1],
  Evader: [1, 3, 7, 1],
  Tank: [3, 1, 1, 7],
  'Glass-STR': [10, 2, 0, 0],
  'Glass-SPD': [0, 10, 2, 0],
  'Glass-AGI': [0, 2, 10, 0],
  'Glass-STA': [0, 2, 0, 10],
  Bruiser: [5, 2, 1, 4],
};

const SEC_WEIGHTS = {
  qa: [20, 0, 5, 3, 1],
  ha: [20, 8, -2, 0, 1],
  ap: [20, -2, 1, 5, 0],
  bd: [20, 5, -1, 0, 4],
  dd: [20, -1, 0, 5, 0],
  rd: [20, -1, 5, 3, 1],
};

function parseArgs(argv) {
  return {
    useFixture: argv.includes('--use-fixture'),
    matrixOnly: argv.includes('--matrix-only'),
    sweepOnly: argv.includes('--sweep-only'),
    json: argv.includes('--json'),
  };
}

function clamp(lo, hi, v) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

/** Deterministic mulberry32 — stable opponent sampling (seed 5 matches validate.py intent). */
function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleSample(items, count, rand) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

function makeFighter(displayName, characterId, coreTuple) {
  const [stre, spd, agi, sta] = coreTuple;
  const core = { str: stre, spd, agi, sta };
  const sec = { qa: 0, ha: 0, ap: 0, bd: 0, dd: 0, rd: 0 };
  for (const key of Object.keys(SEC_WEIGHTS)) {
    const [c, wStr, wSpd, wAgi, wSta] = SEC_WEIGHTS[key];
    sec[key] = clamp(0, 100, c + wStr * stre + wSpd * spd + wAgi * agi + wSta * sta);
  }
  return {
    characterId,
    displayName,
    rulesVersion: 'combat-v2',
    core,
    sec,
    hp: derivedMaxHp(sta),
    energy: derivedMaxEnergy(sta),
    tempo: derivedTempo(spd, sta),
    weaponKind: 'sword',
  };
}

function matrixFightSeed(key, i) {
  return createHash('sha256').update(`botore/matrix/v2/${key}/${i}`, 'utf8').digest('hex');
}

function sweepFightSeed(cKey, oKey, duelSeed, i) {
  return createHash('sha256')
    .update(`botore/sweep/v2/${cKey}/${oKey}/${duelSeed}/${i}`, 'utf8')
    .digest('hex');
}

function duelFighters(fighterA, fighterB, n, seedPrefix) {
  let wins = 0;
  let decided = 0;
  for (let i = 0; i < n; i++) {
    const aIsAtt = i % 2 === 0;
    const att = aIsAtt ? fighterA : fighterB;
    const dfn = aIsAtt ? fighterB : fighterA;
    const seed = sweepFightSeed(seedPrefix.c, seedPrefix.o, seedPrefix.duel, i);
    const result = simulateBattleV2Full({
      battleId: `s-${seedPrefix.c}-${seedPrefix.o}-${i}`,
      seed,
      attacker: att,
      defender: dfn,
      rng: createSha256Rng(seedToKeyMaterial(seed)),
    });
    let w;
    if (result.replay.outcome.reason === 'action_limit_tiebreak') {
      w = result.replay.outcome.winnerByTiebreak;
    } else {
      w = result.replay.outcome.winner;
    }
    if (w === null) continue;
    decided += 1;
    if (aIsAtt) {
      if (w === att.characterId) wins += 1;
    } else if (w === dfn.characterId) {
      wins += 1;
    }
  }
  return decided > 0 ? wins / decided : 0;
}

function runMatrixCellTs(nameA, nameB, key, n) {
  const a = makeFighter(nameA, 'a', ARCH_CORE[nameA]);
  const b = makeFighter(nameB, 'b', ARCH_CORE[nameB]);
  let wins = 0;
  const lengths = [];
  let timeouts = 0;
  for (let i = 0; i < n; i++) {
    const aIsAtt = i % 2 === 0;
    const att = aIsAtt ? a : b;
    const dfn = aIsAtt ? b : a;
    const seed = matrixFightSeed(key, i);
    const result = simulateBattleV2Full({
      battleId: `m-${i}`,
      seed,
      attacker: att,
      defender: dfn,
      rng: createSha256Rng(seedToKeyMaterial(seed)),
    });
    lengths.push(result.actions);
    let w;
    if (result.replay.outcome.reason === 'action_limit_tiebreak') {
      timeouts += 1;
      w = result.replay.outcome.winnerByTiebreak;
    } else {
      w = result.replay.outcome.winner;
    }
    if (w === null) continue;
    const rowWon = (aIsAtt && w === att.characterId) || (!aIsAtt && w === dfn.characterId);
    if (rowWon) wins += 1;
  }
  lengths.sort((x, y) => x - y);
  return {
    winPct: Math.round((1_000_000 * wins) / n) / 10_000,
    median: lengths[Math.floor(lengths.length / 2)],
    timeoutPct: Math.round((1_000_000 * timeouts) / n) / 10_000,
    n,
  };
}

function legalBuilds() {
  const out = [];
  for (let s = 0; s <= 10; s++) {
    for (let p = 0; p <= 10; p++) {
      for (let a = 0; a <= 10; a++) {
        for (let t = 0; t <= 10; t++) {
          if (s + p + a + t === 12) out.push([s, p, a, t]);
        }
      }
    }
  }
  return out;
}

function coreKey(c) {
  return c.join(',');
}

function regenPythonMatrix(n, outPath) {
  const py = `
import json, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(REPO, 'scripts/combat-v2-parity'))})
from sim import ARCH, matrix_cell
names = list(ARCH.keys())
cells = {}
for i, a in enumerate(names):
    for j, b in enumerate(names):
        if i == j:
            continue
        key = f"{a}|{b}"
        print(f"python matrix {key} n=${MATRIX_N}…", flush=True)
        cells[key] = matrix_cell(a, b, n=${n}, key=key)
payload = {
    "version": 2,
    "rulesVersion": "combat-v2",
    "n": ${n},
    "rng": "sha256-counter-v1",
    "seedScheme": "sha256(botore/matrix/v2/{key}/{i})",
    "note": "QA-1 AC1 ephemeral reference (regenerated)",
    "cells": cells,
}
Path(${JSON.stringify(outPath)}).write_text(json.dumps(payload, indent=2, sort_keys=True) + "\\n")
print("wrote", ${JSON.stringify(outPath)}, flush=True)
`;
  const r = spawnSync('python3', ['-c', py], { stdio: 'inherit', cwd: REPO });
  if (r.status !== 0) {
    throw new Error(`Python matrix regen failed (exit ${r.status ?? 'null'})`);
  }
}

function expectedMatrixKeys() {
  const keys = [];
  for (let i = 0; i < ARCH_NAMES.length; i++) {
    for (let j = 0; j < ARCH_NAMES.length; j++) {
      if (i === j) continue;
      keys.push(`${ARCH_NAMES[i]}|${ARCH_NAMES[j]}`);
    }
  }
  return keys;
}

function loadMatrixRef(path) {
  const data = JSON.parse(readFileSync(path, 'utf8'));
  if (data.n !== MATRIX_N) {
    throw new Error(`reference matrix n=${data.n}, expected ${MATRIX_N}`);
  }
  const cells = data.cells;
  if (!cells || typeof cells !== 'object' || Array.isArray(cells)) {
    throw new Error('reference matrix missing or invalid cells object');
  }
  const keys = expectedMatrixKeys();
  if (keys.length !== 90) {
    throw new Error(`internal: expected 90 matrix keys, got ${keys.length}`);
  }
  const missing = [];
  const bad = [];
  for (const key of keys) {
    const cell = cells[key];
    if (!cell || typeof cell !== 'object') {
      missing.push(key);
      continue;
    }
    const { winPct, n } = cell;
    if (n !== MATRIX_N) {
      bad.push(`${key}: n=${n}`);
      continue;
    }
    if (typeof winPct !== 'number' || !Number.isFinite(winPct)) {
      bad.push(`${key}: winPct=${String(winPct)}`);
    }
  }
  const extra = Object.keys(cells).filter((k) => !keys.includes(k));
  if (missing.length > 0) {
    throw new Error(
      `reference matrix missing ${missing.length} cell(s), e.g. ${missing.slice(0, 5).join(', ')}`,
    );
  }
  if (bad.length > 0) {
    throw new Error(`reference matrix invalid cells: ${bad.slice(0, 8).join('; ')}`);
  }
  if (Object.keys(cells).length < 90) {
    throw new Error(`reference matrix truncated: ${Object.keys(cells).length}/90 cells`);
  }
  if (extra.length > 0) {
    throw new Error(`reference matrix has unexpected keys: ${extra.slice(0, 5).join(', ')}`);
  }
  return data;
}

function runMatrixCheck(ref) {
  const errs = [];
  let worstDelta = 0;
  let worstKey = '';
  for (const key of expectedMatrixKeys()) {
    const refCell = ref.cells[key];
    const [a, b] = key.split('|');
    const ts = runMatrixCellTs(a, b, key, MATRIX_N);
    const delta = Math.abs(ts.winPct - refCell.winPct);
    if (delta > worstDelta) {
      worstDelta = delta;
      worstKey = key;
    }
    if (delta > MATRIX_TOL_PP) {
      errs.push({ key, ts: ts.winPct, ref: refCell.winPct, delta });
    }
  }
  const medians = Object.values(ref.cells).map((c) => c.median);
  const meanMedian = medians.reduce((x, y) => x + y, 0) / medians.length;
  return {
    pass: errs.length === 0,
    worstDelta,
    worstKey,
    mismatchCount: errs.length,
    mismatches: errs.slice(0, 12),
    meanRefMedian: meanMedian,
    cellCount: Object.keys(ref.cells).length,
  };
}

function runBuildSweep() {
  const builds = legalBuilds();
  if (builds.length !== 439) {
    throw new Error(`expected 439 legal builds, got ${builds.length}`);
  }
  const fighters = new Map();
  for (const c of builds) {
    const k = coreKey(c);
    fighters.set(k, makeFighter(k, `b-${k}`, c));
  }
  const rand = mulberry32(5);
  const rates = new Map();
  for (const c of builds) {
    const cKey = coreKey(c);
    const others = builds.filter((o) => coreKey(o) !== cKey);
    const opp = shuffleSample(others, SWEEP_N_OPP, rand);
    let weighted = 0;
    let n = 0;
    const self = fighters.get(cKey);
    for (const o of opp) {
      const oKey = coreKey(o);
      const foe = fighters.get(oKey);
      const duelSeed = createHash('sha256')
        .update(`botore/sweep/v2/duel-seed/${cKey}/${oKey}`, 'utf8')
        .digest('hex')
        .slice(0, 12);
      const wr = duelFighters(self, foe, SWEEP_N_FIGHT, {
        c: cKey,
        o: oKey,
        duel: duelSeed,
      });
      weighted += wr * SWEEP_N_FIGHT;
      n += SWEEP_N_FIGHT;
    }
    rates.set(cKey, weighted / n);
  }
  const vals = [...rates.entries()].sort((a, b) => a[1] - b[1]);
  const min = vals[0][1] * 100;
  const max = vals[vals.length - 1][1] * 100;
  const balanced = (rates.get('3,3,3,3') ?? 0) * 100;
  return {
    pass: min >= SWEEP_MIN_PP && max <= SWEEP_MAX_PP,
    buildCount: builds.length,
    minPct: Math.round(min * 10) / 10,
    maxPct: Math.round(max * 10) / 10,
    balancedPct: Math.round(balanced * 10) / 10,
    bottom3: vals.slice(0, 3).map(([k, v]) => ({ core: k, winPct: Math.round(v * 1000) / 10 })),
    top3: vals
      .slice(-3)
      .reverse()
      .map(([k, v]) => ({ core: k, winPct: Math.round(v * 1000) / 10 })),
  };
}

function retuneHints(matrix, sweep, ranMatrix, ranSweep) {
  const hints = [];
  if (ranMatrix && matrix && !matrix.pass) {
    hints.push(
      'Matrix parity drift: review COMBAT_V2 tuning constants in packages/combat-engine/src/v2.ts (data/constants, not sim logic).',
    );
    hints.push(
      'Compare scripts/combat-v2-parity/sim.py P{} block — HP_BASE, ENERGY_*, HIT_*, DMG_*, CRIT_*, BLOCK_*, SHAKEN_*.',
    );
  }
  if (ranSweep && sweep && !sweep.pass) {
    if (sweep.minPct < SWEEP_MIN_PP) {
      hints.push(
        `Sweep min ${sweep.minPct}% < ${SWEEP_MIN_PP}%: STA-0 dumps likely too weak — HP_BASE / ENERGY_BASE / ENERGY_PER_STA.`,
      );
    }
    if (sweep.maxPct > SWEEP_MAX_PP) {
      hints.push(
        `Sweep max ${sweep.maxPct}% > ${SWEEP_MAX_PP}%: SPD/AGI skew builds too strong — TEMPO_*, HIT_*, DMG_* balance.`,
      );
    }
  }
  if (hints.length === 0) {
    hints.push('None — matrix and sweep within AC1 thresholds; no constant retune suggested.');
  }
  return hints;
}

function formatReport({ matrix, sweep, refSource, hints, ranMatrix, ranSweep }) {
  const matrixBlock = ranMatrix
    ? [
        `cells: ${matrix.cellCount}`,
        `worst delta: ${matrix.worstDelta.toFixed(4)} pp (${matrix.worstKey || 'n/a'})`,
        `mismatches: ${matrix.mismatchCount}`,
        `matrix: ${matrix.pass ? 'PASS' : 'FAIL'}`,
      ].join('\n')
    : '(skipped — use full run for AC1 matrix gate)';

  const sweepBlock = ranSweep
    ? [
        `legal builds: ${sweep.buildCount}`,
        `min: ${sweep.minPct}%  max: ${sweep.maxPct}%  balanced (3,3,3,3): ${sweep.balancedPct}%`,
        `sweep: ${sweep.pass ? 'PASS' : 'FAIL'} (min ≥ ${SWEEP_MIN_PP}%, max ≤ ${SWEEP_MAX_PP}%)`,
      ].join('\n')
    : '(skipped — use full run for AC1 sweep gate)';

  const overallPass = (!ranMatrix || matrix.pass) && (!ranSweep || sweep.pass);

  const lines = [
    '=== QA-1 AC1 combat-v2 matrix + build sweep (TypeScript engine) ===',
    `reference: ${refSource} (n=${MATRIX_N}, ±${MATRIX_TOL_PP} pp)`,
    '',
    '--- 10×10 archetype matrix ---',
    matrixBlock,
    '',
    '--- 439-build sweep (60 opp × 40 fights) ---',
    sweepBlock,
    '',
    '--- retune candidates (data/constants) ---',
    ...hints.map((h) => `• ${h}`),
    '',
    `OVERALL: ${overallPass ? 'PASS' : 'FAIL'}`,
  ];
  return { text: lines.join('\n'), overallPass };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  let refPath = MATRIX_FIXTURE;
  let refSource = MATRIX_FIXTURE;
  let tmpDir;

  const ranMatrix = !opts.sweepOnly;
  const ranSweep = !opts.matrixOnly;
  if (!ranMatrix && !ranSweep) {
    throw new Error('specify at most one of --matrix-only or --sweep-only');
  }

  if (ranMatrix && !opts.useFixture) {
    tmpDir = mkdtempSync(join(tmpdir(), 'qa1-matrix-'));
    refPath = join(tmpDir, 'matrix-ref-20k.json');
    refSource = 'Python sim (regenerated)';
    console.error(`Regenerating Python n=${MATRIX_N} matrix → ${refPath}`);
    regenPythonMatrix(MATRIX_N, refPath);
  } else if (ranMatrix) {
    console.error(`Using checked-in fixture ${MATRIX_FIXTURE}`);
  }

  const ref = ranMatrix ? loadMatrixRef(refPath) : null;

  /** @type {ReturnType<typeof runMatrixCheck> | null} */
  let matrix = null;
  /** @type {ReturnType<typeof runBuildSweep> | null} */
  let sweep = null;

  if (ranMatrix) {
    console.error('Running TypeScript matrix (n=20000 per cell)…');
    matrix = runMatrixCheck(ref);
  }
  if (ranSweep) {
    console.error('Running 439-build sweep…');
    sweep = runBuildSweep();
  }

  const hints = retuneHints(matrix, sweep, ranMatrix, ranSweep);
  const { text: report, overallPass } = formatReport({
    matrix,
    sweep,
    refSource,
    hints,
    ranMatrix,
    ranSweep,
  });

  if (opts.json) {
    const payload = {
      matrix,
      sweep,
      hints,
      ranMatrix,
      ranSweep,
      pass: overallPass,
      constants: { ...COMBAT_V2 },
    };
    console.log(JSON.stringify(payload, null, 2));
  } else {
    console.log(report);
  }

  if (tmpDir) {
    rmSync(tmpDir, { recursive: true, force: true });
  }

  if (!overallPass) {
    process.exit(1);
  }
}

try {
  main();
} catch (err) {
  console.error(err);
  process.exit(1);
}
