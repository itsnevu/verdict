'use client';
import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { Check } from 'lucide-react';
import Badge, { labelTone } from '../ui/Badge';
import { short, tryLive as c } from '@/lib/site-data';
import { friendly } from '@/components/dash/api';

type Row = { signal: string; raw: number | null; score: number | null; contribution: number; status: string };
type Rating = { symbol: string | null; score: number | null; label: string | null; confidence: number; flags: string[]; breakdown: Row[]; missingSignals: string[] };
type Res = { data?: Rating; brief?: string; error?: { code: string; message: string } };
type Skill = { name: string; brief?: string; facts: [string, string][]; error?: string };

/** Top-level scalar fields of a skill's data, for a compact readout. */
function facts(d: unknown): [string, string][] {
  if (!d || typeof d !== 'object') return [];
  return Object.entries(d as Record<string, unknown>)
    .filter(([, v]) => (v !== null && ['string', 'number', 'boolean'].includes(typeof v)) || (Array.isArray(v) && v.length > 0))
    .slice(0, 6)
    .map(([k, v]) => [k, Array.isArray(v) ? (v.every((x) => typeof x === 'string') ? (v as string[]).slice(0, 3).join(' · ') : `${v.length} items`) : String(v)]);
}

const isAddr = (a: string) => /^0x[0-9a-fA-F]{40}$/.test(a.trim());

/** Idle demo: types an example address, shows "reading", then an example rating. No network calls. */
function useDemo(active: boolean) {
  const [typed, setTyped] = useState('');
  const [phase, setPhase] = useState<'type' | 'load' | 'done'>('type');
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const addr = c.samples[0].addr;
    if (!active) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setTyped(addr); setPhase('done'); return; }
    let i = 0, t: ReturnType<typeof setTimeout>, started = false;
    const step = () => {
      i += 2;
      setTyped(addr.slice(0, i));
      if (i < addr.length) t = setTimeout(step, 28);
      else { setPhase('load'); t = setTimeout(() => setPhase('done'), 1300); }
    };
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting && !started) { started = true; t = setTimeout(step, 400); } }, { threshold: 0.4 });
    if (host.current) io.observe(host.current);
    return () => { clearTimeout(t); io.disconnect(); };
  }, [active]);
  return { typed, phase, host };
}

/** Stable two-colour gradient per address, for tokens that have no logo anywhere yet. */
const gradOf = (a: string) => { let h = 0; for (const ch of a) h = (h * 31 + ch.charCodeAt(0)) >>> 0; const x = h % 360, y = (x + 40 + (h >> 9) % 80) % 360; return `linear-gradient(135deg, hsl(${x} 70% 55%), hsl(${y} 75% 40%))`; };

export default function LiveScan() {
  const [addr, setAddr] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Res | null>(null);
  const [skill, setSkill] = useState<Skill | null>(null);
  const [skillBusy, setSkillBusy] = useState<string | null>(null);
  const [logo, setLogo] = useState<string | null>(null);
  // 'wait' while we look for the logo or it is downloading; 'ok' once the image has painted
  const [logoState, setLogoState] = useState<'wait' | 'ok' | 'none'>('wait');
  const touched = addr !== '' || busy || res !== null;
  const demo = useDemo(!touched);

  const run = async (a: string) => {
    const v = a.trim();
    setAddr(v); setSkill(null); setBusy(true); setRes(null); setLogo(null); setLogoState('wait');
    // real logo for any token: DexScreener first, GeckoTerminal as fallback (same route as the dashboard)
    if (/^0x[0-9a-fA-F]{40}$/.test(v)) fetch(`/api/quarn/market/${v}`).then((x) => x.json()).then((j: { data?: { image?: string | null } | null }) => { setLogo(j.data?.image ?? null); if (!j.data?.image) setLogoState('none'); }).catch(() => setLogoState('none'));
    else setLogoState('none');
    try {
      const r = await fetch(`/api/quarn/scan/${encodeURIComponent(v)}`);
      setRes((await r.json()) as Res);
    } catch {
      setRes({ error: { code: 'NETWORK', message: 'Could not reach the server.' } });
    } finally { setBusy(false); }
  };

  const runSkill = async (k: string, label: string) => {
    setSkillBusy(k); setSkill(null);
    try {
      const r = await fetch(`/api/quarn/tool/${k}?address=${encodeURIComponent(addr.trim())}`);
      const j = (await r.json()) as { data?: unknown; brief?: string; error?: { message: string } };
      setSkill(j.error ? { name: label, facts: [], error: friendly(j.error) } : { name: label, brief: j.brief, facts: facts(j.data) });
    } catch {
      setSkill({ name: label, facts: [], error: 'Could not reach the server.' });
    } finally { setSkillBusy(null); }
  };

  const v = res?.data;
  const top = v ? [...v.breakdown].filter((r) => r.status === 'ok').sort((a, b) => b.contribution - a.contribution).slice(0, 5) : [];
  const valid = isAddr(addr);
  const knownLogo = c.samples.find((s) => s.addr === addr.trim().toLowerCase())?.logo;

  return (
    <div ref={demo.host} className="stack">
      <form className="scan-form" onSubmit={(e) => { e.preventDefault(); void run(addr.trim() || c.samples[0].addr); }} aria-describedby="scan-hint">
        <div style={{ flex: 1, minWidth: 0 }}>
          <label htmlFor="scan-addr" className="field-l">Token or wallet address</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input id="scan-addr" className="input" value={addr} onChange={(e) => setAddr(e.target.value)} placeholder={touched ? '0x… address on Elysium' : demo.typed || '0x… address on Elysium'} spellCheck={false} autoComplete="off" inputMode="text" />
            <button type="submit" className="btn btn-primary" disabled={busy} title={addr.trim() ? undefined : `Empty field judges the example (${c.samples[0].sym})`}>{busy ? 'Judging…' : 'Judge'}</button>
          </div>
        </div>
      </form>
      <p id="scan-hint" className="sr-only">Paste a 0x address and press Judge. Results are announced below.</p>

      <div className="chip-row">
        <span className="label">Try</span>
        {c.samples.map((s) => <button key={s.sym} type="button" className="chip" onClick={() => void run(s.addr)} disabled={busy}>{s.sym}</button>)}
      </div>

      <div aria-live="polite" style={{ display: 'grid', gap: 12 }}>
        {!touched && (
          <div className="vcard" aria-hidden>
            <div className="vcard-top">
              <Image src={c.samples[0].logo} alt="" width={44} height={44} className="vcard-av vcard-img" />
              <span className="vcard-id"><b>${c.demo.sym}</b><small>{demo.phase === 'type' ? <span className="typing">{short(demo.typed || '0x', 4, 4)}</span> : short(c.samples[0].addr)}</small></span>
              {demo.phase === 'done' && <span className="vcard-score"><b>{c.demo.score}</b><Badge size="sm" tone="watch">{c.demo.label}</Badge></span>}
            </div>
            <div className={`vcard-status ${demo.phase === 'done' ? 'ok' : ''}`}>
              {demo.phase === 'done' ? <><Check aria-hidden /> Example rating · press Judge for a live one</> : demo.phase === 'load' ? <><span className="spin" /> Reading Elysium…</> : <>Waiting for an address</>}
            </div>
          </div>
        )}

        {busy && (
          <div className="vcard"><div className="vcard-status"><span className="spin" aria-hidden /> Reading liquidity, holders and volume. The first scan of a token can take a few seconds.</div></div>
        )}

        {res?.error && <p className="err">{res.error.code === 'API_UNAVAILABLE' ? 'The Quarn API is not reachable right now. Try again in a moment.' : friendly(res.error)}</p>}

        {v && (
          <div className="vcard">
            <div className="vcard-top">
              {knownLogo ? <Image src={knownLogo} alt="" width={44} height={44} className="vcard-av vcard-img" />
                // eslint-disable-next-line @next/next/no-img-element
                : logoState !== 'none' ? (
                  <span className="vcard-av vcard-load" data-ok={logoState === 'ok' || undefined}>
                    {logoState !== 'ok' && <span className="vcard-spin" aria-label="Loading logo" />}
                    {logo && <img src={logo} alt="" width={44} height={44} className="vcard-img" onLoad={() => setLogoState('ok')} onError={() => { setLogo(null); setLogoState('none'); }} />}
                  </span>
                )
                : <span className="vcard-av" style={{ background: gradOf(addr), color: '#fff', borderColor: 'transparent' }}>{(v.symbol ?? '??').slice(0, 2)}</span>}
              <span className="vcard-id"><b>{v.symbol ? `$${v.symbol}` : 'Token'}</b><small>{short(addr)} · confidence {v.confidence}</small></span>
              <span className="vcard-score"><b className={labelTone(v.label) === 'bad' ? 'bad' : ''}>{v.score ?? '–'}</b><Badge size="sm" tone={labelTone(v.label)}>{v.label ?? 'No rating'}</Badge></span>
            </div>
            {res?.brief && <p className="body">{res.brief}</p>}
            {top.length > 0 && (
              <ul className="bars" aria-label="Strongest signals">
                {top.map((r) => <li key={r.signal}><span>{r.signal}</span><span className="bar" aria-hidden><i style={{ transform: `scaleX(${(r.score ?? 0) / 100})` }} /></span><span className="v">{r.score?.toFixed(0)}</span></li>)}
              </ul>
            )}
            <p className="note">{v.flags.length ? `Flags: ${v.flags.join(', ')}. ` : 'No flags. '}{v.missingSignals.length ? `Not visible yet: ${v.missingSignals.join(', ')}.` : 'All signals read.'}</p>
            <div className="vcard-status ok"><Check aria-hidden /> Rating ready</div>
          </div>
        )}
      </div>

      {/* deeper checks appear only when they can run, instead of sitting there disabled */}
      {valid ? (
        <div className="chip-row" role="group" aria-label="Deeper checks on this address">
          <span className="label">Go deeper</span>
          {c.skills.map((x) => (
            <button key={x.k} type="button" className="chip" disabled={!!skillBusy} title={`${x.for} address`} onClick={() => void runSkill(x.k, x.l)}>
              {skillBusy === x.k ? 'Reading…' : x.l}
            </button>
          ))}
        </div>
      ) : (
        <p className="note">{c.skills.length} deeper checks unlock with a full 0x address: wash trading, LP, deployer, approvals and more.</p>
      )}

      {skill && (
        <div className="vcard" aria-live="polite">
          <p style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{skill.name}</p>
          {skill.error ? <p className="err">{skill.error}</p> : (
            <>
              {skill.brief && <p className="body">{skill.brief}</p>}
              {skill.facts.length > 0 && <dl className="facts">{skill.facts.map(([k, val]) => <div key={k}><dt>{k}</dt><dd>{val}</dd></div>)}</dl>}
            </>
          )}
        </div>
      )}
    </div>
  );
}
