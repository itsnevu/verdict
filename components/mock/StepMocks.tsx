'use client';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import Image from 'next/image';
import {
  Activity, ArrowLeftRight, Bot, Box, ChartColumn, Check, FileText, Gauge, Hash, Link2, ShieldAlert, ShieldCheck, Stamp, Undo2, Wallet,
} from 'lucide-react';
import Badge, { labelTone } from '../ui/Badge';
import BrandLogo from '../BrandLogos';

/** Counts up every `ms` while `on`; frozen under reduced motion. */
function useCycle(on: boolean, ms: number) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!on || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = setInterval(() => { if (!document.hidden) setN((x) => x + 1); }, ms);
    return () => clearInterval(id);
  }, [on, ms]);
  return n;
}

const RH = <BrandLogo name="elysium" size={15} />;
const ROWS = 7;
const PER_ROW = 4;

/** Tokens trading on Elysium (DexScreener, Nov 2026). Background only: no scores shown for them. */
type Tok = { sym: string; logo: string | null };
const ELYSIUM_TOKENS: Tok[] = [
  { sym: 'MONTRA', logo: '/tokens/montra.png' }, { sym: 'EDOGE', logo: '/tokens/edoge.png' }, { sym: 'OBOL', logo: '/tokens/obol.png' },
  { sym: 'POCKET', logo: '/tokens/pocket.png' }, { sym: 'MLAUNCH', logo: '/tokens/mlaunch.png' }, { sym: 'kHYPE', logo: '/tokens/khype.png' },
  { sym: 'HI', logo: '/tokens/hi.png' }, { sym: 'PERP', logo: '/tokens/perp.png' }, { sym: 'EACCAT', logo: '/tokens/eaccat.png' },
  { sym: 'QUOTED', logo: '/tokens/quoted.png' }, { sym: 'MAXIMUS', logo: '/tokens/maximus.png' }, { sym: 'A/ACC', logo: '/tokens/aacc.png' },
  { sym: 'BLOB', logo: '/tokens/blob.png' }, { sym: 'KLEOS', logo: '/tokens/kleos.png' }, { sym: 'CRAFT', logo: '/tokens/craft.png' },
  { sym: 'AETHER', logo: '/tokens/aether.png' }, { sym: 'ORPHEUS', logo: '/tokens/orpheus.png' }, { sym: 'CTZN', logo: '/tokens/ctzn.png' },
  { sym: 'eRings', logo: '/tokens/erings.png' }, { sym: 'ELYSIANS', logo: '/tokens/elysians.png' }, { sym: 'e/acc', logo: '/tokens/eacc.png' },
];

const t = (sym: string, f: string): Tok => ({ sym, logo: `/tokens/${f}.png` });
// each step gets its own slice of the ecosystem
const INSPECT_TOKENS = [t('INTEL', 'intel'), t('EI', 'ei'), t('HOME', 'home'), t('ELYCAT', 'elycat'), t('EINU', 'einu'), t('BULL', 'bull'), t('ep/acc', 'epacc'), t('CTZN', 'ctzn'), t('ORPHEUS', 'orpheus'), t('EDOGE', 'edoge')];
const ACT_TOKENS = [t('kHYPE', 'khype'), t('POCKET', 'pocket'), t('MONTRA', 'montra'), t('PERP', 'perp'), t('ELYSIUMLP', 'elysiumlp'), t('QUOTED', 'quoted'), t('BLOB', 'blob'), t('HI', 'hi'), t('MAXIMUS', 'maximus'), t('CRAFT', 'craft')];
const PROVE_TOKENS = [t('KNTQ', 'kntq'), t('eRings', 'erings'), t('A/ACC', 'aacc'), t('KLEOS', 'kleos'), t('AETHER', 'aether'), t('OBOL', 'obol'), t('ELYSIANS', 'elysians'), t('MLAUNCH', 'mlaunch'), t('EACCAT', 'eaccat'), t('e/acc', 'eacc')];

function TokenCard({ t }: { t: { sym: string; logo: string | null } }) {
  return (
    <div className="sk sk-tok">
      {t.logo ? <Image src={t.logo} alt="" width={34} height={34} className="sk-ic sk-img" /> : <span className="sk-ic sk-txt">{t.sym.slice(0, 2)}</span>}
      <span className="sk-l"><b>{t.sym}</b><small>{RH} Elysium</small></span>
      <i className="sk-r" />
    </div>
  );
}

/** Accent-framed panel: drifting grid of background cards (skeletons, or real Elysium tokens), one focus card, one caption. */
function Stage({ on, caption, icons, tokens, children }: { on: boolean; caption: string; icons: ReactNode[]; tokens?: Tok[]; children: ReactNode }) {
  return (
    <div className={`sm2 ${on ? 'is-on' : ''}`}>
      <div className="sm2-in">
        <div className="sm2-grid">
          {Array.from({ length: ROWS }, (_, r) => (
            <div key={r} className="sm2-row" style={{ '--row': r } as CSSProperties}>
              {Array.from({ length: PER_ROW }, (_, c) => tokens ? <TokenCard key={c} t={tokens[(r * PER_ROW + c * 5) % tokens.length]} /> : (
                <div key={c} className="sk">
                  <span className="sk-ic">{icons[(r * 2 + c) % icons.length]}</span>
                  <span className="sk-l"><i style={{ width: `${58 + ((r + c) % 3) * 12}%` }} /><i style={{ width: `${30 + ((r * c) % 3) * 10}%` }} /></span>
                  <i className="sk-r" />
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="sm2-focus">{children}</div>
        <p className="sm2-cap">{caption}<span className="sm2-spin" /></p>
      </div>
    </div>
  );
}

// real tokens carry their live scan from 27 Nov 2026; ROBOT is the synthetic demo token
const TOKENS = [
  { sym: 'KNTQ', score: 55, label: 'WATCH', logo: '/tokens/kntq.png' },
  { sym: 'eRings', score: 95, label: 'HEALTHY', logo: '/tokens/erings.png' },
  { sym: 'kHYPE', score: 61, label: 'WATCH', logo: '/tokens/khype.png' },
  { sym: 'ROBOT', score: 22, label: 'COLLAPSING', logo: null },
];

export function JudgeMock({ on }: { on: boolean }) {
  const t = TOKENS[useCycle(on, 2600) % TOKENS.length];
  return (
    <Stage on={on} caption="Token ratings" tokens={ELYSIUM_TOKENS} icons={[<Gauge key="g" />, RH, <ChartColumn key="c" />, <Activity key="a" />]}>
      {t.logo ? <Image src={t.logo} alt="" width={38} height={38} className="fc-ic fc-img" /> : <span className="fc-ic"><Bot aria-hidden /></span>}
      <span className="fc-t"><b>{t.sym}</b><small>{RH} {t.logo ? 'Elysium' : 'demo token'}</small></span>
      <span className="fc-r"><span className={`fc-n ${t.score < 35 ? 'bad' : ''}`}>{t.score}</span><Badge size="sm" tone={labelTone(t.label)}>{t.label}</Badge></span>
    </Stage>
  );
}

const FLAGS = ['mint found', 'not renounced', 'mixer funded'];

export function InspectMock({ on }: { on: boolean }) {
  const f = FLAGS[useCycle(on, 2200) % FLAGS.length];
  return (
    <Stage on={on} caption="Contract reader" tokens={INSPECT_TOKENS} icons={[<FileText key="f" />, <Wallet key="w" />, RH, <Hash key="h" />]}>
      <span className="fc-ic"><FileText aria-hidden /></span>
      <span className="fc-t"><b>0x09bd…77c1</b><small>deployed yesterday</small></span>
      <span className="fc-r"><Badge size="sm" tone="bad">{f}</Badge></span>
    </Stage>
  );
}

export function ActMock({ on }: { on: boolean }) {
  const hot = useCycle(on, 900) % 2 === 0;
  return (
    <Stage on={on} caption="Waiting for your key" tokens={ACT_TOKENS} icons={[<ShieldAlert key="s" />, <ArrowLeftRight key="x" />, <Undo2 key="u" />, RH]}>
      <span className="fc-ic"><ShieldCheck aria-hidden /></span>
      <span className="fc-t"><b>Revoke ×3</b><small>simulated ok</small></span>
      <span className="fc-r"><span className={`kbd ${hot ? 'hot' : ''}`}>Y</span><span className="kbd">N</span></span>
    </Stage>
  );
}

export function ProveMock({ on }: { on: boolean }) {
  const done = useCycle(on, 1500) % 3 !== 0;
  return (
    <Stage on={on} caption="Onchain record" tokens={PROVE_TOKENS} icons={[<Box key="b" />, <Link2 key="l" />, RH, <Stamp key="s" />]}>
      <span className="fc-ic"><Stamp aria-hidden /></span>
      <span className="fc-t"><b>Rating recorded</b><small>0x7e1c…a94f</small></span>
      <span className="fc-r"><span className={`fc-ok ${done ? 'show' : ''}`}><Check aria-hidden /></span></span>
    </Stage>
  );
}

export const STEP_MOCKS = { judge: JudgeMock, inspect: InspectMock, act: ActMock, prove: ProveMock } as const;
