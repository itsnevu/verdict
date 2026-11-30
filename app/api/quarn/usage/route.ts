import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { COOKIE_NAME, read } from '@/lib/server/session';
import { readUsage } from '@/lib/server/usage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Owner-only usage numbers. ?probe=1 only answers whether the signed-in wallet is an owner (for the menu link). */
export async function GET(req: Request) {
  const s = read((await cookies()).get(COOKIE_NAME)?.value);
  const owners = (process.env.OWNER_WALLETS || '0xed2eb19876aa2d5c1ec2fb6147fa83142f7958a2').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
  const owner = Boolean(s && owners.includes(s.wallet));
  if (new URL(req.url).searchParams.get('probe')) return NextResponse.json({ data: { owner } });
  if (!owner) return NextResponse.json({ error: { code: 'FORBIDDEN', message: 'Usage is visible to the owner only' } }, { status: 403 });
  try {
    return NextResponse.json({ data: await readUsage() }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return NextResponse.json({ error: { code: 'USAGE_UNAVAILABLE', message: String((e as Error).message).slice(0, 120) } }, { status: 503 });
  }
}
