import { NextResponse } from 'next/server';
import { fail } from '@/lib/server/quarn';
import { limit } from '@/lib/server/ratelimit';
import { gtGet } from '@/lib/gt';
import { montraImage, proxied } from '@/lib/montra';

type W = { m5?: number; h1?: number; h6?: number; h24?: number };
type Pair = {
  chainId: string; dexId: string; url: string; pairAddress: string; labels?: string[]; priceUsd?: string; priceNative?: string;
  liquidity?: { usd?: number }; volume?: W; priceChange?: W; txns?: Record<'m5' | 'h1' | 'h6' | 'h24', { buys: number; sells: number }>;
  fdv?: number; marketCap?: number; pairCreatedAt?: number;
  baseToken: { address: string; symbol: string; name: string }; quoteToken: { symbol: string; address?: string };
  info?: { imageUrl?: string; header?: string; websites?: { url: string; label: string }[]; socials?: { url: string; type: string }[] };
};

/** Logo from GeckoTerminal when DexScreener has none (common for brand-new Elysium tokens). */
async function geckoImage(addr: string) {
  try {
    const u = (JSON.parse(await gtGet(`/networks/elysium/tokens/${addr}`)) as { data?: { attributes?: { image_url?: string | null } } }).data?.attributes?.image_url;
    return u && !u.includes('missing') ? u : null;
  } catch { return null; }
}

/** Market card for one Elysium token: deepest DexScreener pair, plus links, banner and per-window stats. */
export async function GET(_req: Request, { params }: { params: Promise<{ addr: string }> }) {
  const blocked = await limit('read'); if (blocked) return blocked;
  const { addr } = await params;
  if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) return fail(400, 'INVALID_ADDRESS', 'paste a 0x + 40 hex address');
  const a = addr.toLowerCase();
  try {
    const r = await fetch(`https://api.dexscreener.com/tokens/v1/elysium/${a}`, { headers: { 'user-agent': 'quarn-dashboard' }, next: { revalidate: 20 }, signal: AbortSignal.timeout(10_000) });
    const pairs = ((await r.json()) as Pair[]).filter((p) => p.chainId === 'elysium' && p.baseToken.address.toLowerCase() === a);
    const p = pairs.sort((x, y) => (y.liquidity?.usd ?? 0) - (x.liquidity?.usd ?? 0))[0];
    if (!p) {
      const image = (await geckoImage(a)) ?? (await montraImage(a));
      return NextResponse.json({ data: image ? { symbol: null, image: proxied(image) } : null });
    }
    const image = p.info?.imageUrl ?? (await geckoImage(a)) ?? (await montraImage(a));
    return NextResponse.json({ data: {
      symbol: p.baseToken.symbol, name: p.baseToken.name, priceUsd: p.priceUsd ? Number(p.priceUsd) : null, priceNative: p.priceNative ? Number(p.priceNative) : null,
      liquidityUsd: p.liquidity?.usd ?? null, volume24h: p.volume?.h24 ?? null, change24h: p.priceChange?.h24 ?? null,
      marketCap: p.marketCap ?? p.fdv ?? null, fdv: p.fdv ?? null, quote: p.quoteToken.symbol, quoteAddress: p.quoteToken.address?.toLowerCase() ?? null, dex: p.dexId, version: p.labels?.[0] ?? null,
      pair: p.pairAddress, url: p.url, createdAt: p.pairCreatedAt ?? null, image: proxied(image), header: p.info?.header ?? null,
      websites: p.info?.websites ?? [], socials: p.info?.socials ?? [],
      windows: (['m5', 'h1', 'h6', 'h24'] as const).map((k) => ({ k, change: p.priceChange?.[k] ?? null, volume: p.volume?.[k] ?? null, buys: p.txns?.[k]?.buys ?? null, sells: p.txns?.[k]?.sells ?? null })),
    } }, { headers: { 'cache-control': 'public, max-age=20' } });
  } catch { return fail(503, 'MARKET_UNAVAILABLE', 'DexScreener is not reachable right now'); }
}
