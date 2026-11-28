/**
 * Coin balance context object + types — no react-native (safe for vitest).
 */
import { createContext } from 'react';

export type CoinBalanceStatus = 'loading' | 'ready' | 'error';

export type CoinBalanceContextValue = {
  balance: number;
  status: CoinBalanceStatus;
  setBalance: (n: number) => void;
  refresh: () => Promise<void>;
};

export const CoinBalanceContext = createContext<CoinBalanceContextValue | null>(null);
