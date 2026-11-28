/**
 * Player-facing coin number format (design spec).
 * 0–9,999 with comma; 10k+ / 1M+ one decimal floored, trailing .0 dropped.
 */
export function formatCoins(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '0';
  const value = Math.floor(n);

  if (value < 10_000) {
    return value.toLocaleString('en-US');
  }

  if (value < 1_000_000) {
    const tenths = Math.floor(value / 100) / 10;
    return formatAbbrev(tenths, 'k');
  }

  const tenths = Math.floor(value / 100_000) / 10;
  return formatAbbrev(tenths, 'M');
}

function formatAbbrev(tenths: number, suffix: 'k' | 'M'): string {
  if (Number.isInteger(tenths)) return `${tenths}${suffix}`;
  return `${tenths.toFixed(1)}${suffix}`;
}
