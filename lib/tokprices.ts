/** USD prices from DexScreener pairs, for valuing a wallet's holdings. Pure, so it can be tested on real responses. */
export type Price = { priceUsd: number | null; change24h: number | null; liquidityUsd: number | null; image: string | null; name: string | null };
export type DsPair = {
  baseToken: { address: string; name?: string }; quoteToken?: { address: string; name?: string }
  priceUsd?: string; priceNative?: string; liquidity?: { usd?: number }; priceChange?: { h24?: number }; info?: { imageUrl?: string }
};

/**
 * The deepest pool wins for each wanted token. DexScreener returns every pair a token is in, often with it as the
 * quote (WHYPE, USDC): then its USD price is the base's USD price divided by the base's price in the quote.
 */
export function bestPrices(pairs: DsPair[], want: Set<string>, img: (u?: string) => string | null = (u) => u ?? null, into: Record<string, Price> = {}): Record<string, Price> {
  const out = into;
  for (const p of pairs) {
    const liq = p.liquidity?.usd ?? 0;
    const base = p.baseToken.address.toLowerCase();
    const quote = p.quoteToken?.address.toLowerCase();
    const asked = want.has(base) ? base : quote && want.has(quote) ? quote : null;
    if (!asked) continue;
    const price = asked === base ? Number(p.priceUsd) : Number(p.priceUsd) / Number(p.priceNative);
    if (!Number.isFinite(price) || price <= 0) continue;
    const prev = out[asked];
    if (prev && (prev.liquidityUsd ?? 0) >= liq) continue;
    out[asked] = {
      priceUsd: price, change24h: asked === base ? p.priceChange?.h24 ?? null : prev?.change24h ?? null, liquidityUsd: liq || null,
      image: (asked === base ? img(p.info?.imageUrl) : null) ?? prev?.image ?? null,
      name: (asked === base ? p.baseToken.name : p.quoteToken?.name) ?? null,
    };
  }
  return out;
}
