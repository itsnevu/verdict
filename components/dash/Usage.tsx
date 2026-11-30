'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { Mark } from '../Logo';
import { q } from './api';
import type { Usage as U } from '@/lib/server/usage';

const fmt = (n: number) => n.toLocaleString('en-US');

/** Owner-only: who installs the CLI, who calls the tools, which tools, from where. Aggregates only. */
export default function Usage() {
  const [u, setU] = useState<U | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    setBusy(true);
    const r = await q<U>('/usage');
    if (r.data) { setU(r.data); setErr(null); } else setErr(r.error?.message ?? 'Could not load usage');
    setBusy(false);
  };
  useEffect(() => { void load(); }, []);

  const max = Math.max(1, ...(u?.daily.map((d) => d.calls) ?? [1]));
  const maxC = Math.max(1, ...(u?.daily.map((d) => Math.max(d.callers, d.installs)) ?? [1]));
  const W = 720, H = 180, bw = W / 30;

  return (
    <div className="kp">
      <header className="kp-top">
        <Link href="/" className="cm-logo"><Mark size={18} /> Quarn</Link>
        <Link href="/" className="kp-back"><ArrowLeft aria-hidden /> Dashboard</Link>
      </header>
      <main id="main" className="kp-main us">
        <div className="us-head">
          <div>
            <h1 className="kp-h">Usage</h1>
            <p className="kp-sub">Who installs Quarn and who calls its tools. Counts only: no keys, no IP addresses. Visible to the owner wallet only.</p>
          </div>
          <button type="button" className="us-refresh" onClick={load} disabled={busy}><RefreshCw aria-hidden className={busy ? 'db-spin' : ''} /> Refresh</button>
        </div>
        {err && <p className="db-empty err">{err}</p>}
        {!u && !err && <p className="db-empty">Loading…</p>}
        {u && <>
          {!u.db && <p className="db-empty err">Tool-call numbers are off: USAGE_DB_URL is not set on this server.</p>}
          <section className="us-tiles" aria-label="Totals">
            <div className="us-tile"><small>Installs (npx)</small><b>{fmt(u.installs.all)}</b><span>{fmt(u.installs.d7)} in 7 days · {fmt(u.installs.uniqueToday)} today</span></div>
            <div className="us-tile hot"><small>Active agents · 7 days</small><b>{fmt(u.callers.d7)}</b><span>{fmt(u.callers.d1)} today · {fmt(u.callers.d30)} in 30 days</span></div>
            <div className="us-tile"><small>Tool calls · 7 days</small><b>{fmt(u.calls.d7)}</b><span>{fmt(u.calls.d1)} today · {u.calls.d7 ? ((u.calls.errors7 / u.calls.d7) * 100).toFixed(1) : '0'}% failed</span></div>
            <div className="us-tile"><small>With an API key · 30 days</small><b>{fmt(u.callers.keyed30)}</b><span>of {fmt(u.callers.d30)} active agents</span></div>
            <div className="us-tile hot"><small>Wallets signed up</small><b>{fmt(u.dashboard.users)}</b><span>{fmt(u.dashboard.new1)} new today · {fmt(u.dashboard.new7)} in 7 days</span></div>
            <div className="us-tile hot"><small>Active wallets · today</small><b>{fmt(u.dashboard.active1)}</b><span>{fmt(u.dashboard.active7)} in 7 days (signed in)</span></div>
            <div className="us-tile"><small>Live API keys</small><b>{fmt(u.dashboard.keys)}</b><span>{fmt(u.calls.all)} tool calls all time</span></div>
          </section>

          <section className="us-card" aria-label="New wallets, last 30 days">
            <div className="us-card-h"><h2>New wallets · 30 days</h2><span className="db-hint">{fmt(u.dashboard.signups.reduce((a, d) => a + d.n, 0))} in 30 days</span></div>
            {(() => { const sm = Math.max(1, ...u.dashboard.signups.map((d) => d.n)); return (
              <svg viewBox={`0 0 ${W} ${H + 22}`} className="us-chart" role="img" aria-label="New wallets per day over 30 days">
                {[0.25, 0.5, 0.75, 1].map((f) => <line key={f} x1={0} x2={W} y1={H - H * f} y2={H - H * f} className="grid" />)}
                {u.dashboard.signups.map((d, i) => (
                  <g key={d.day}>
                    <rect x={i * bw + 3} y={H - (d.n / sm) * H} width={bw - 6} height={(d.n / sm) * H} rx={2} className="bar"><title>{`${d.day}: ${d.n} new wallets`}</title></rect>
                    {i % 5 === 0 && <text x={i * bw + bw / 2} y={H + 16} textAnchor="middle" className="lab">{d.day.slice(5)}</text>}
                  </g>
                ))}
                <text x={W} y={12} textAnchor="end" className="lab">{fmt(sm)} / day</text>
              </svg>
            ); })()}
          </section>

          <section className="us-card" aria-label="Last 30 days">
            <div className="us-card-h"><h2>Last 30 days</h2>
              <span className="us-legend"><i className="c" /> tool calls <i className="a" /> active agents <i className="n" /> installs</span></div>
            <svg viewBox={`0 0 ${W} ${H + 22}`} className="us-chart" role="img" aria-label="Daily tool calls, active agents and installs over 30 days">
              {[0.25, 0.5, 0.75, 1].map((f) => <line key={f} x1={0} x2={W} y1={H - H * f} y2={H - H * f} className="grid" />)}
              {u.daily.map((d, i) => (
                <g key={d.day}>
                  <rect x={i * bw + 3} y={H - (d.calls / max) * H} width={bw - 6} height={(d.calls / max) * H} rx={2} className="bar"><title>{`${d.day}: ${d.calls} calls, ${d.callers} agents, ${d.installs} installs`}</title></rect>
                  {i % 5 === 0 && <text x={i * bw + bw / 2} y={H + 16} textAnchor="middle" className="lab">{d.day.slice(5)}</text>}
                </g>
              ))}
              <polyline fill="none" className="line-a" points={u.daily.map((d, i) => `${i * bw + bw / 2},${H - (d.callers / maxC) * H * 0.9}`).join(' ')} />
              <polyline fill="none" className="line-n" points={u.daily.map((d, i) => `${i * bw + bw / 2},${H - (d.installs / maxC) * H * 0.9}`).join(' ')} />
              <text x={W} y={12} textAnchor="end" className="lab">{fmt(max)} calls</text>
            </svg>
          </section>

          <section className="us-card" aria-label="Most checked tokens, last 7 days">
            <div className="us-card-h"><h2>Most checked tokens · 7 days</h2><span className="db-hint">ranked by people, not clicks</span></div>
            <div className="us-table">
              <div className="us-row us-top th"><span>#</span><span>Token</span><span>People</span><span>Checks</span><span>Score</span><span>Label</span></div>
              {u.topTokens.length ? u.topTokens.map((t, i) => (
                <div key={t.addr} className="us-row us-top"><span>{i + 1}</span><span className="t" title={t.addr}>{t.symbol ?? `${t.addr.slice(0, 6)}…${t.addr.slice(-4)}`}</span><span>{fmt(t.checkers)}</span><span>{fmt(t.checks)}</span><span>{t.score ?? '–'}</span><span className={t.label === 'COLLAPSING' || t.label === 'DEAD' ? 'bad' : ''}>{t.label ?? '–'}</span></div>
              )) : <p className="db-empty">No token checks in the last 7 days.</p>}
            </div>
            <p className="db-hint" style={{ marginTop: 8 }}>People = distinct signed-in wallets, API keys or IPs. Landing-page checks without sign-in may share one bucket.</p>
          </section>

          <div className="us-split">
            <section className="us-card" aria-label="Tools, last 7 days">
              <div className="us-card-h"><h2>Tools · 7 days</h2><span className="db-hint">{u.tools.length} used</span></div>
              <div className="us-table">
                <div className="us-row th"><span>Tool</span><span>Calls</span><span>Agents</span><span>Failed</span><span>Avg</span></div>
                {u.tools.length ? u.tools.map((t) => (
                  <div key={t.tool} className="us-row"><span className="t">{t.tool.replace(/^quarn_/, '')}</span><span>{fmt(t.calls)}</span><span>{fmt(t.callers)}</span><span className={t.errors ? 'bad' : ''}>{fmt(t.errors)}</span><span>{t.ms >= 1000 ? `${(t.ms / 1000).toFixed(1)}s` : `${t.ms}ms`}</span></div>
                )) : <p className="db-empty">No tool calls in the last 7 days.</p>}
              </div>
            </section>
            <section className="us-card" aria-label="Sources, last 7 days">
              <div className="us-card-h"><h2>Where calls come from · 7 days</h2></div>
              <div className="us-table">
                <div className="us-row us-src th"><span>Agent id</span><span>Calls</span></div>
                {u.sources.length ? u.sources.map((s) => (
                  <div key={s.agent} className="us-row us-src"><span className="t">{s.agent === 'landing-try-live' ? 'Landing page · Try live' : s.agent}</span><span>{fmt(s.calls)}</span></div>
                )) : <p className="db-empty">Nothing yet.</p>}
              </div>
              <p className="db-hint" style={{ marginTop: 8 }}>Agent ids are what each client sends (Claude Code, Codex, …); calls without a key are grouped by agent id.</p>
            </section>
          </div>
        </>}
      </main>
    </div>
  );
}
