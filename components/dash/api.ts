'use client';

export type ApiErr = { code: string; message: string };
export type Res<T> = { data?: T; brief?: string | null; error?: ApiErr };

/** Same-origin call to the dashboard's own API routes. A dead session sends the user back to /login. */
export async function q<T>(path: string, init: RequestInit = {}): Promise<Res<T>> {
  let r: Response;
  try {
    r = await fetch(`/api/quarn${path}`, { ...init, headers: { ...(init.body ? { 'content-type': 'application/json' } : {}), ...init.headers }, cache: 'no-store' });
  } catch {
    return { error: { code: 'NETWORK', message: 'You appear to be offline.' } };
  }
  // only the session check itself ends the session; a 401 elsewhere is just a failed call
  if (r.status === 401 && path === '/me') { await signOut(); return { error: { code: 'SIGNED_OUT', message: 'Signed out' } }; }
  if (r.status === 204) return {};
  const j = (await r.json().catch(() => ({}))) as Res<T>;
  if (!r.ok && !j.error) return { error: { code: `HTTP_${r.status}`, message: 'Request failed' } };
  if (j.error) {
    // a call that ran out of quota tells the sidebar's quota box to refresh
    if (j.error.code === 'BUDGET_EXHAUSTED' || /quota used up/i.test(j.error.message)) { try { window.dispatchEvent(new Event('quarn:quota')); } catch { /* no window */ } }
    j.error = { ...j.error, message: friendly(j.error) };
  }
  return j;
}

/** Time left until the daily quota resets at 00:00 UTC, e.g. "5h 12m". */
export function untilReset(now = Date.now()): string {
  const d = new Date(now);
  const ms = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - now;
  const h = Math.floor(ms / 3_600_000), m = Math.floor((ms % 3_600_000) / 60_000);
  return h ? `${h}h ${m}m` : `${m}m`;
}

/** Error text as people read it: a capital first letter, and the quota error says when it comes back. No end period (callers add it). */
export function friendly(e: { code?: string; message: string }, now = Date.now()): string {
  if (e.code === 'BUDGET_EXHAUSTED' || /quota used up/i.test(e.message)) return `Daily quota used up, it resets at 00:00 UTC (in ${untilReset(now)})`;
  const m = (e.message || 'Request failed').trim().replace(/\.$/, '');
  return m.charAt(0).toUpperCase() + m.slice(1);
}

/** Run one dashboard-allowed tool. */
export const tool = <T,>(name: string, args: Record<string, unknown>) => q<T>(`/dash/${name}`, { method: 'POST', body: JSON.stringify(args) });

export async function signOut() {
  await fetch('/api/quarn/auth/logout', { method: 'POST' }).catch(() => {});
  location.assign('/login');
}

export function readLocal<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
export function writeLocal(key: string, v: unknown) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode: keep it in memory only */ }
}

export const usd = (n: number | null | undefined) => {
  if (n === null || n === undefined) return '—';
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(n >= 1e5 ? 0 : 1)}K`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  return `$${n.toPrecision(3)}`;
};

export const ago = (iso: string) => {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return `${Math.round(s)}s`;
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  return `${Math.round(s / 86400)}d`;
};
