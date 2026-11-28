import { describe, expect, it } from 'vitest';
import { formatCoins } from '../src/coins/formatCoins';
import { coinCopy } from '../src/coins/coinCopy';

describe('formatCoins', () => {
  it('formats plain and abbreviated boundaries', () => {
    expect(formatCoins(0)).toBe('0');
    expect(formatCoins(200)).toBe('200');
    expect(formatCoins(1234)).toBe('1,234');
    expect(formatCoins(9999)).toBe('9,999');
    expect(formatCoins(10_000)).toBe('10k');
    expect(formatCoins(12_345)).toBe('12.3k');
    expect(formatCoins(999_999)).toBe('999.9k');
    expect(formatCoins(1_000_000)).toBe('1M');
    expect(formatCoins(1_250_000)).toBe('1.2M');
  });

  it('clamps negative and NaN to 0', () => {
    expect(formatCoins(-5)).toBe('0');
    expect(formatCoins(Number.NaN)).toBe('0');
  });
});

describe('coinCopy', () => {
  it('uses player wording never bot', () => {
    expect(coinCopy.unlocksForPlayer('Paint')).toBe('Paint  ·  unlocks for this player');
    expect(coinCopy.unlocksForPlayer('Paint').toLowerCase()).not.toContain('bot');
    expect(coinCopy.award(20)).toBe('+20 COINS');
    expect(coinCopy.a11yBalance(200)).toBe('Coins, 200');
    expect(coinCopy.needHave(80, 50)).toBe('You need 80. You have 50.');
  });
});
