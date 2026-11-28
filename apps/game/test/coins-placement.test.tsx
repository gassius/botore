import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COIN_BALANCE_RPC } from '../src/supabase/clientReadRpcs';

const root = join(__dirname, '..');

describe('coins client contract', () => {
  it('exports COIN_BALANCE_RPC name', () => {
    expect(COIN_BALANCE_RPC).toBe('get_coin_balance');
  });
});

describe('coins placement markers', () => {
  it('StableScreen source includes CoinBalance on wordmark row', () => {
    const src = readFileSync(join(root, 'src/garage/screens/StableScreen.tsx'), 'utf8');
    expect(src).toContain('ludus-coin-balance');
    expect(src).toContain('CoinBalance');
    expect(src).toContain('wordmarkRow');
  });

  it('CreateBot / Customise / Opponents pass CoinBalance to ScreenHeader', () => {
    const create = readFileSync(join(root, 'src/garage/screens/CreateBotScreen.tsx'), 'utf8');
    const customise = readFileSync(join(root, 'src/garage/screens/CustomiseScreen.tsx'), 'utf8');
    const opponents = readFileSync(join(root, 'src/fight/screens/OpponentsScreen.tsx'), 'utf8');
    expect(create).toContain('create-bot-coin-balance');
    expect(customise).toContain('customise-coin-balance');
    expect(opponents).toContain('opponents-coin-balance');
    expect(customise).toContain('ConfirmPurchaseModal');
  });
});
