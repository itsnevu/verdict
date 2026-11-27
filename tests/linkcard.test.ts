import { describe, expect, it } from 'vitest';
import { parseLink } from '../lib/linkcard';

describe('link previews: what a launch row link points at', () => {
  it('X profiles and posts, with tracking junk and escaped ampersands', () => {
    expect(parseLink('https://x.com/troy_protocol')).toEqual({ kind: 'x-profile', handle: 'troy_protocol' });
    expect(parseLink('twitter.com/troy_protocol/')).toEqual({ kind: 'x-profile', handle: 'troy_protocol' });
    expect(parseLink('@troy_protocol')).toEqual({ kind: 'x-profile', handle: 'troy_protocol' });
    expect(parseLink('https://x.com/DemonicLoki/status/2118762848470143051?a=0KHP\\u0026s=20')).toEqual({ kind: 'x-post', handle: 'DemonicLoki', id: '2118762848470143051' });
  });
  it('GitHub repos (any path inside) and users', () => {
    expect(parseLink('https://github.com/hyperliquid-dex/hyperliquid-python-sdk/blob/master/examples/basic_spot_order.py?utm_source=x')).toEqual({ kind: 'gh-repo', owner: 'hyperliquid-dex', repo: 'hyperliquid-python-sdk' });
    expect(parseLink('github.com/troy-protocol')).toEqual({ kind: 'gh-user', login: 'troy-protocol' });
  });
  it('nothing for pages that are not a profile, post, repo or user', () => {
    expect(parseLink('https://x.com/i/status/123456789')).toBeNull();
    expect(parseLink('https://x.com/search?q=quarn')).toBeNull();
    expect(parseLink('https://github.com/orgs/foo')).toBeNull();
    expect(parseLink('https://t.me/quarn')).toBeNull();
    expect(parseLink('https://quarn.xyz')).toBeNull();
    expect(parseLink('')).toBeNull();
  });
});
