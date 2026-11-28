import { defineConfig } from 'vitest/config';

// Coverage include/workers unchanged vs #117. Heavy invariants/matrix tests skip under
// `--coverage` (see test/*.test.ts) so V8 instrumentation does not flaky-timeout the gate;
// the unit job still runs them at full size.
const collectingCoverage = process.argv.includes('--coverage');

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    env: {
      // Workers do not inherit CLI argv; pass coverage mode explicitly for skipIf.
      BOTORE_VITEST_COVERAGE: collectingCoverage ? '1' : '',
    },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      thresholds: {
        lines: 85,
        functions: 85,
        branches: 70,
        statements: 85,
      },
    },
  },
});
