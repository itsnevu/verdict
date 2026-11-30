import { describe, expect, it } from 'vitest';
import { walletAllowed } from '../src/accounts.js';

describe('sign-in allowlist (SIGNIN_WALLETS)', () => {
  const owner = '0xEd2eB19876aa2D5C1ec2FB6147FA83142F7958a2';
  it('lets only listed wallets in, in any letter case', () => {
    expect(walletAllowed(owner, owner.toLowerCase())).toBe(true);
    expect(walletAllowed(owner.toLowerCase(), ` ${owner} , 0x1111111111111111111111111111111111111111`)).toBe(true);
    expect(walletAllowed('0x2222222222222222222222222222222222222222', owner)).toBe(false);
  });
  it('an empty list lets everyone in', () => {
    expect(walletAllowed('0x2222222222222222222222222222222222222222', '')).toBe(true);
  });
  it('defaults to the owner wallet when the variable is not set at all', () => {
    const was = process.env.SIGNIN_WALLETS;
    delete process.env.SIGNIN_WALLETS;
    try {
      expect(walletAllowed(owner)).toBe(true);
      expect(walletAllowed('0x2222222222222222222222222222222222222222')).toBe(false);
    } finally { process.env.SIGNIN_WALLETS = was; }
  });
});
