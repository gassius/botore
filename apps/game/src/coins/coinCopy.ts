import { formatCoins } from './formatCoins';

/** Exact player-facing coin copy (design spec). Never "for a bot". */
export const coinCopy = {
  notEnough: 'Not enough coins.',
  needHave: (price: number, balance: number): string =>
    `You need ${formatCoins(price)}. You have ${formatCoins(balance)}.`,
  confirmTitle: '— CONFIRM PURCHASE —',
  unlocksForPlayer: (category: string): string => `${category}  ·  unlocks for this player`,
  balanceAfter: (n: number): string => `Your balance after:  ${formatCoins(n)}`,
  buy: 'BUY',
  cancel: 'CANCEL',
  award: (n: number): string => `+${formatCoins(n)} COINS`,
  coins: 'Coins',
  a11yBalance: (n: number): string => `Coins, ${formatCoins(n)}`,
  chipGain: (n: number): string => `+${formatCoins(n)}`,
  chipSpend: (n: number): string => `−${formatCoins(n)}`,
} as const;
