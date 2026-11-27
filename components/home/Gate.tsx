'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Badge from '../ui/Badge';
import { gate, missions, type Mission, type MissionStep } from '@/lib/site-data';
import { rove } from '@/lib/rove';

type Mode = (typeof gate.modes)[number]['id'];
type Answer = 'y' | 'n' | 'a';
type Line = { k: string; t: string; cls?: string; diff?: string[]; struck?: boolean };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const needsGate = (s: MissionStep, mode: Mode, always: boolean) =>
  !always && mode !== 'auto' && ((s.t === 'edit' && mode === 'ask') || s.t === 'run');

export default function Gate() {
  const [mode, setMode] = useState<Mode>('ask');
  const [lines, setLines] = useState<Line[]>([{ k: 'ready', t: 'pick a mission on the left', cls: 'k' }]);
  const [waiting, setWaiting] = useState(false);
  const [running, setRunning] = useState<string | null>(null);
  const resolver = useRef<((v: Answer) => void) | null>(null);
  const token = useRef(0);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const body = useRef<HTMLDivElement>(null);
  const yBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => { body.current?.scrollTo({ top: body.current.scrollHeight, behavior: 'smooth' }); }, [lines]);
  useEffect(() => () => { token.current++; }, []);
  const root = useRef<HTMLDivElement>(null);

  const push = (l: Line) => setLines((ls) => [...ls.slice(-60), l]);
  const patchLast = (f: (l: Line) => Line) => setLines((ls) => [...ls.slice(0, -1), f(ls[ls.length - 1])]);

  // auto = the preview that plays when the section first scrolls into view: it must not steal focus
  const run = useCallback(async (m: Mission, auto = false) => {
    const my = ++token.current;
    const alive = () => token.current === my;
    resolver.current = null;
    setRunning(m.id); setWaiting(false);
    setLines([{ k: '›', t: m.title, cls: 'intent' }]);
    let always = false, approved = 0, declined = 0;
    await sleep(350); if (!alive()) return;
    push({ k: 'plan', t: m.steps.map((s) => s.t).join(' → '), cls: 'k' });
    for (const s of m.steps) {
      await sleep(480); if (!alive()) return;
      push({ k: s.t, t: s.label });
      if (needsGate(s, modeRef.current, always)) {
        if (s.diff) push({ k: '', t: '', diff: s.diff });
        push({ k: 'gate', t: 'waiting for you: [Y] approve  [N] decline  [A] always', cls: 'gate' });
        setWaiting(true);
        if (!auto) requestAnimationFrame(() => yBtn.current?.focus({ preventScroll: true }));
        const v = await new Promise<Answer>((res) => { resolver.current = res; });
        setWaiting(false); resolver.current = null;
        if (!alive()) return;
        patchLast((l) => ({ ...l, t: v === 'n' ? 'N · declined' : v === 'a' ? 'A · always for this run' : 'Y · approved', cls: v === 'n' ? 'bad' : 'ok' }));
        if (v === 'n') {
          declined++;
          setLines((ls) => ls.map((l, i) => (i === ls.length - 2 && l.diff ? { ...l, struck: true } : l)));
          push({ k: '↩', t: 'reverted · step skipped, nothing sent', cls: 'bad' });
          continue;
        }
        approved++;
        if (v === 'a') always = true;
      } else if (s.diff) {
        push({ k: '', t: '', diff: s.diff });
      }
      await sleep(320); if (!alive()) return;
      push({ k: '', t: s.out, cls: 'ok' });
    }
    push({ k: 'done', t: `${approved} approved · ${declined} declined · nothing signed for you`, cls: 'intent' });
    setRunning(null);
  }, []);

  // first time the gate is on screen, play mission 1 up to the first Y/N so the terminal is never empty
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      if (token.current === 0) void run(missions[0], true);
    }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, [run]);

  const answer = (v: Answer) => resolver.current?.(v);
  const onKey = (e: React.KeyboardEvent) => {
    if (!waiting) return;
    const k = e.key.toLowerCase();
    if (k === 'y' || k === 'n' || k === 'a') { e.preventDefault(); answer(k); }
  };
  const mi = gate.modes.findIndex((x) => x.id === mode);

  return (
    <div ref={root} className="split" style={{ borderTop: 0 }}>
      <div>
        <Badge tone="accent">{gate.badge}</Badge>
        <h2 id="gate-h" className="h2">{gate.title}</h2>
        <p className="lede">{gate.sub}</p>
        <div className="missions" role="group" aria-label="Missions">
          {missions.map((m, i) => (
            <button key={m.id} type="button" className="mission" aria-pressed={running === m.id} onClick={() => void run(m)}>
              <b>{m.title}</b><small>{m.brief}</small>
              <Badge size="sm">{String(i + 1).padStart(2, '0')}</Badge>
            </button>
          ))}
        </div>
        <div style={{ display: 'grid', gap: 8 }}>
          <span className="label" id="mode-l">Approval mode</span>
          <div className="seg" role="radiogroup" aria-labelledby="mode-l">
            {gate.modes.map((x, j) => (
              <button key={x.id} type="button" role="radio" aria-checked={x.id === mode} tabIndex={x.id === mode ? 0 : -1}
                onClick={() => setMode(x.id)} onKeyDown={(e) => rove(e, mi, gate.modes.length, (k) => setMode(gate.modes[k].id))}>{x.label}</button>
            ))}
          </div>
          <p className="body">{gate.modes[mi].hint}</p>
        </div>
      </div>
      <div>
        <div className="term" onKeyDown={onKey}>
          <div className="term-in">
            <div className="term-h"><span>rating · mode {mode}</span><span>{waiting ? 'waiting for your key' : running ? 'running' : 'idle'}</span></div>
            <div className="term-b" ref={body} role="log" aria-live="polite" aria-label="Mission log" tabIndex={0}>
              {lines.map((l, i) => l.diff ? (
                <div key={i} className={`diff ${l.struck ? 'struck' : ''}`}>
                  {l.diff.map((d) => <div key={d} className={d.startsWith('+') ? 'add' : d.startsWith('-') ? 'del' : ''}>{d}</div>)}
                </div>
              ) : (
                <p key={i}><span className="k">{l.k}</span><span className={l.cls}>{l.t}</span></p>
              ))}
            </div>
            <div className="term-f">
              <button ref={yBtn} type="button" className="btn btn-primary sm" disabled={!waiting} onClick={() => answer('y')}><span className="kbd" aria-hidden style={{ borderColor: 'rgba(0,0,0,.25)', color: '#08090A' }}>Y</span> Approve</button>
              <button type="button" className="btn btn-outline sm" disabled={!waiting} onClick={() => answer('n')}><span className="kbd" aria-hidden>N</span> Decline</button>
              <button type="button" className="btn btn-ghost sm" disabled={!waiting} onClick={() => answer('a')}><span className="kbd" aria-hidden>A</span> Always</button>
              <span className="note">{waiting ? 'or press Y, N or A' : 'example data'}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

