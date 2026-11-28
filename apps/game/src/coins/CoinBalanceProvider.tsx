/**
 * Player coin balance — loads get_coin_balance on session ready.
 * Fight result calls setBalance(coinBalance) so Ludus stays correct without a refetch.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { useGarageSession } from '../garage/LoadoutSessionContext';
import { readSupabasePublicConfig } from '../garage/auth/supabasePublicConfig';
import { COIN_BALANCE_RPC, type CoinBalanceRpcOk } from '../supabase/clientReadRpcs';
import {
  CoinBalanceContext,
  type CoinBalanceContextValue,
  type CoinBalanceStatus,
} from './coinBalanceContext';

async function fetchCoinBalance(accessToken: string): Promise<number | null> {
  const config = readSupabasePublicConfig();
  if (!config) return null;
  try {
    const res = await fetch(`${config.url}/rest/v1/rpc/${COIN_BALANCE_RPC}`, {
      method: 'POST',
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: '{}',
    });
    if (!res.ok) return null;
    const body = (await res.json()) as CoinBalanceRpcOk | { ok?: boolean };
    if (!body || body.ok !== true || typeof (body as CoinBalanceRpcOk).balance !== 'number') {
      return null;
    }
    return Math.max(0, Math.floor((body as CoinBalanceRpcOk).balance));
  } catch {
    return null;
  }
}

export function CoinBalanceProvider(props: { children: React.ReactNode }): React.ReactElement {
  const { session } = useGarageSession();
  const [balance, setBalanceState] = useState(0);
  const [status, setStatus] = useState<CoinBalanceStatus>('loading');
  const tokenRef = useRef<string | null>(null);
  tokenRef.current = session?.accessToken ?? null;

  const refresh = useCallback(async () => {
    const token = tokenRef.current;
    if (!token) {
      setStatus('loading');
      return;
    }
    setStatus((prev) => (prev === 'ready' ? 'loading' : prev));
    const next = await fetchCoinBalance(token);
    if (next === null) {
      setStatus('error');
      return;
    }
    setBalanceState(next);
    setStatus('ready');
  }, []);

  const setBalance = useCallback((n: number) => {
    if (!Number.isFinite(n)) return;
    setBalanceState(Math.max(0, Math.floor(n)));
    setStatus('ready');
  }, []);

  useEffect(() => {
    if (!session?.accessToken) {
      setStatus('loading');
      return;
    }
    void refresh();
  }, [session?.accessToken, refresh]);

  useEffect(() => {
    const onChange = (state: AppStateStatus) => {
      if (state === 'active' && tokenRef.current) void refresh();
    };
    const sub = AppState.addEventListener('change', onChange);
    return () => sub.remove();
  }, [refresh]);

  const value = useMemo<CoinBalanceContextValue>(
    () => ({ balance, status, setBalance, refresh }),
    [balance, status, setBalance, refresh],
  );

  return <CoinBalanceContext.Provider value={value}>{props.children}</CoinBalanceContext.Provider>;
}
