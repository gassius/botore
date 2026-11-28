import { useContext } from 'react';
import { CoinBalanceContext, type CoinBalanceContextValue } from './coinBalanceContext';

const FALLBACK: CoinBalanceContextValue = {
  balance: 0,
  status: 'loading',
  setBalance: () => {
    /* no provider */
  },
  refresh: async () => {
    /* no provider */
  },
};

/** Player coin balance — safe outside provider (returns loading zeros). */
export function useCoinBalance(): CoinBalanceContextValue {
  return useContext(CoinBalanceContext) ?? FALLBACK;
}
