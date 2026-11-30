import { Pool } from 'pg';
import { db } from '../db';
import { migrate } from '../db/migrate';

/**
 * Usage numbers for the owner's page. Tool calls come from the API's Postgres (read-only role,
 * USAGE_DB_URL); installer downloads come from this site's SQLite. Aggregates only: no keys, no IPs.
 */
const g = globalThis as unknown as { __usagePool?: Pool };
function pool(): Pool | null {
  const url = process.env.USAGE_DB_URL;
  if (!url) return null;
  g.__usagePool ??= new Pool({ connectionString: url, max: 2, idleTimeoutMillis: 30_000, statement_timeout: 8000 });
  return g.__usagePool;
}

// a caller = the API key's quota bucket when there is one, else the agent id
const CALLER = "coalesce(quota_key, agent_id)";

export type Usage = {
  calls: { all: number; d1: number; d7: number; d30: number; errors7: number };
  callers: { all: number; d1: number; d7: number; d30: number; keyed30: number };
  daily: { day: string; calls: number; callers: number; installs: number }[];
  tools: { tool: string; calls: number; callers: number; errors: number; ms: number }[];
  sources: { agent: string; calls: number }[];
  dashboard: { users: number; new1: number; new7: number; active1: number; active7: number; keys: number; signups: { day: string; n: number }[] };
  installs: { all: number; d7: number; uniqueToday: number; daily: Record<string, number> };
  /** Most-checked tokens over 7 days, ranked by distinct checkers (one wallet / key / IP counts once), then by checks. */
  topTokens: { addr: string; symbol: string | null; checks: number; checkers: number; score: number | null; label: string | null }[];
  db: boolean;
};

export async function readUsage(): Promise<Usage> {
  migrate();
  const ins = {
    all: (db.prepare('SELECT count(*) n FROM installs').get() as { n: number }).n,
    d7: (db.prepare('SELECT count(*) n FROM installs WHERE ts > ?').get(Date.now() - 7 * 86_400_000) as { n: number }).n,
    uniqueToday: (db.prepare('SELECT count(DISTINCT ip_hash) n FROM installs WHERE day = ?').get(new Date().toISOString().slice(0, 10)) as { n: number }).n,
    daily: Object.fromEntries((db.prepare('SELECT day, count(DISTINCT ip_hash) n FROM installs WHERE ts > ? GROUP BY day').all(Date.now() - 30 * 86_400_000) as { day: string; n: number }[]).map((r) => [r.day, r.n])),
  };
  const empty: Usage = {
    calls: { all: 0, d1: 0, d7: 0, d30: 0, errors7: 0 }, callers: { all: 0, d1: 0, d7: 0, d30: 0, keyed30: 0 },
    daily: [], tools: [], sources: [], dashboard: { users: 0, new1: 0, new7: 0, active1: 0, active7: 0, keys: 0, signups: [] }, installs: ins, topTokens: [], db: false,
  };
  const p = pool();
  if (!p) return empty;

  const n = (v: unknown) => Number(v ?? 0);
  const [tot, tools, daily, sources, dash, signups, top] = await Promise.all([
    p.query(`SELECT count(*) a,
      count(*) FILTER (WHERE ts > now() - interval '1 day') d1, count(*) FILTER (WHERE ts > now() - interval '7 days') d7,
      count(*) FILTER (WHERE ts > now() - interval '30 days') d30, count(*) FILTER (WHERE NOT ok AND ts > now() - interval '7 days') e7,
      count(DISTINCT ${CALLER}) ca, count(DISTINCT ${CALLER}) FILTER (WHERE ts > now() - interval '1 day') c1,
      count(DISTINCT ${CALLER}) FILTER (WHERE ts > now() - interval '7 days') c7, count(DISTINCT ${CALLER}) FILTER (WHERE ts > now() - interval '30 days') c30,
      count(DISTINCT ${CALLER}) FILTER (WHERE authenticated AND ts > now() - interval '30 days') k30
      FROM agent_calls`),
    p.query(`SELECT tool, count(*) calls, count(DISTINCT ${CALLER}) callers, count(*) FILTER (WHERE NOT ok) errors, round(avg(duration_ms)) ms
      FROM agent_calls WHERE ts > now() - interval '7 days' GROUP BY tool ORDER BY calls DESC LIMIT 40`),
    p.query(`SELECT to_char(date_trunc('day', ts), 'YYYY-MM-DD') AS day, count(*) calls, count(DISTINCT ${CALLER}) callers
      FROM agent_calls WHERE ts > now() - interval '30 days' GROUP BY 1 ORDER BY 1`),
    p.query(`SELECT agent_id agent, count(*) calls FROM agent_calls WHERE ts > now() - interval '7 days' GROUP BY 1 ORDER BY 2 DESC LIMIT 10`),
    // "active" = signed in within the window (a session lasts a week, so a daily visitor may not sign in daily)
    p.query(`SELECT (SELECT count(*) FROM users) users,
      (SELECT count(*) FROM users WHERE created_at > now() - interval '1 day') new1, (SELECT count(*) FROM users WHERE created_at > now() - interval '7 days') new7,
      (SELECT count(*) FROM users WHERE last_login_at > now() - interval '1 day') active1, (SELECT count(*) FROM users WHERE last_login_at > now() - interval '7 days') active7,
      (SELECT count(*) FROM user_keys WHERE revoked_at IS NULL) keys`),
    p.query(`SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day, count(*) n FROM users WHERE created_at > now() - interval '30 days' GROUP BY 1 ORDER BY 1`),
    // every successful tool call on a token address counts as a check; tokens / scores add the symbol and latest rating
    p.query(`SELECT c.addr, count(*) checks, count(DISTINCT ${CALLER}) checkers, t.symbol, s.score, s.label
      FROM agent_calls c LEFT JOIN tokens t ON t.addr = c.addr
      LEFT JOIN LATERAL (SELECT score, label FROM scores WHERE addr = c.addr ORDER BY ts DESC LIMIT 1) s ON true
      WHERE c.ok AND c.addr IS NOT NULL AND c.ts > now() - interval '7 days'
      GROUP BY c.addr, t.symbol, s.score, s.label ORDER BY checkers DESC, checks DESC LIMIT 25`).catch(() => ({ rows: [] as Record<string, unknown>[] })),
  ]);
  const t = tot.rows[0];
  // 30 days, oldest first, zeros filled in so the chart has no gaps
  const byDay = new Map(daily.rows.map((r) => [r.day as string, r]));
  const days = Array.from({ length: 30 }, (_, i) => new Date(Date.now() - (29 - i) * 86_400_000).toISOString().slice(0, 10));
  return {
    calls: { all: n(t.a), d1: n(t.d1), d7: n(t.d7), d30: n(t.d30), errors7: n(t.e7) },
    callers: { all: n(t.ca), d1: n(t.c1), d7: n(t.c7), d30: n(t.c30), keyed30: n(t.k30) },
    daily: days.map((d) => ({ day: d, calls: n(byDay.get(d)?.calls), callers: n(byDay.get(d)?.callers), installs: ins.daily[d] ?? 0 })),
    tools: tools.rows.map((r) => ({ tool: r.tool, calls: n(r.calls), callers: n(r.callers), errors: n(r.errors), ms: n(r.ms) })),
    sources: sources.rows.map((r) => ({ agent: String(r.agent).slice(0, 48), calls: n(r.calls) })),
    dashboard: {
      users: n(dash.rows[0].users), new1: n(dash.rows[0].new1), new7: n(dash.rows[0].new7), active1: n(dash.rows[0].active1), active7: n(dash.rows[0].active7), keys: n(dash.rows[0].keys),
      signups: (() => { const m = new Map(signups.rows.map((r) => [r.day as string, n(r.n)])); return days.map((d) => ({ day: d, n: m.get(d) ?? 0 })); })(),
    },
    installs: ins,
    topTokens: top.rows.map((r) => ({ addr: String(r.addr), symbol: (r.symbol as string | null) ?? null, checks: n(r.checks), checkers: n(r.checkers), score: r.score == null ? null : n(r.score), label: (r.label as string | null) ?? null })),
    db: true,
  };
}
