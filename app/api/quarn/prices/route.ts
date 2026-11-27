import { NextResponse } from 'next/server';
import { proxied } from '@/lib/montra';

const IDS = ['bitcoin', 'ethereum', 'solana', 'binancecoin', 'hyperliquid'];
type Coin = { symbol: string; price: number; change24h: number | null; image: string | null };
const g = globalThis as unknown as { __prices?: { at: number; data: Coin[] } };

/** Major coin prices for the dashboard status bar (CoinGecko, cached 60 s; a stale copy is served if it fails). */
export async function GET() {
  const c = g.__prices;
  if (c && Date.now() - c.at < 60_000) return NextResponse.json({ data: c.data });
  try {
    const r = await fetch(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${IDS.join(',')}&price_change_percentage=24h`, { headers: { accept: 'application/json', 'user-agent': 'quarn-dashboard' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(String(r.status));
    const rows = (await r.json()) as { id: string; symbol: string; current_price: number; price_change_percentage_24h: number | null; image: string }[];
    const data = IDS.map((id) => rows.find((x) => x.id === id)).filter(Boolean).map((x) => ({ symbol: x!.symbol.toUpperCase(), price: x!.current_price, change24h: x!.price_change_percentage_24h, image: proxied(x!.image) }));
    g.__prices = { at: Date.now(), data };
    return NextResponse.json({ data });
  } catch {
    return NextResponse.json({ data: c?.data ?? [] });
  }
}
