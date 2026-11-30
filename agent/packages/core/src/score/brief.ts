import type { TokenInputs, Rating } from '../types.js';
import { round } from './clamp.js';
import { rawSignals } from './engine.js';

const pct = (v: number) => `${round(v * 100)}%`;
const x = (v: number) => `${v > 0 && v < 0.1 ? round(v, 3) : round(v, 1)}×`;

/** How a token is named in briefs: its symbol in capitals, else a short lowercase address (0xba87…5e81, never 0XBA87…). */
export const tokenName = (symbol: string | null | undefined, address: string) =>
  symbol ? symbol.toUpperCase() : `${address.slice(0, 6).toLowerCase()}…${address.slice(-4).toLowerCase()}`;

/**
 * Deterministic one-paragraph summary assembled from templates.
 * Rules: numbers and direction, <= 60 words, no emoji, never the word "maybe".
 */
export function buildBrief(v: Rating, i: TokenInputs): string {
  const name = tokenName(v.symbol, v.address);
  const r = rawSignals(i);
  const m = i.market;

  if (v.label === null || v.score === null) {
    return `${name} cannot be rated yet: not enough market and holder data (confidence ${v.confidence}). Missing signals: ${v.missingSignals.join(', ')}.`;
  }

  // coverage travels with the number: a score on fewer signals never prints like a score on all of them
  const cov = v.coverage && v.coverage.signals < v.coverage.of
    ? ` on ${v.coverage.signals}/${v.coverage.of} signals${v.scoreRange ? `, ${v.scoreRange.low}-${v.scoreRange.high} with the missing ones` : ''}`
    : v.coverage ? ` on all ${v.coverage.of} signals` : '';
  const head = `${name} scores ${v.score} (${v.label}, confidence ${v.confidence}${cov}).`;
  const lines: string[] = [];
  const has = (f: string) => v.flags.includes(f as never);

  if (v.overrides.some((o) => o.rule === 'no_volume_24h_and_age_gt_24h')) {
    const age = m?.pairCreatedAt ? round((Date.parse(i.now) - Date.parse(m.pairCreatedAt)) / 3_600_000) : null;
    lines.push(`No volume in 24h${age !== null ? ` after ${age}h on market` : ''}, the token has stopped trading.`);
  } else if (has('PUMP_EXHAUSTED') && r.vol_mc != null && r.vol_trend != null) {
    lines.push(`6h volume is ${x(r.vol_mc)} market cap but the pace fell ${pct(1 - r.vol_trend)} against 24h, a pump running out of buyers.`);
  } else if (has('MC_COLLAPSED') && m && m.vol24hUsd !== null) {
    lines.push(`24h volume is ${x(m.vol24hUsd / m.mcUsd)} market cap, the market value has collapsed.`);
  } else if (v.overrides.some((o) => o.rule === 'honeypot_or_sell_fail')) {
    lines.push('A simulated sell fails, the token behaves like a honeypot.');
  } else if (has('INSIDER_HEAVY') && r.top10_share != null) {
    lines.push(`Top 10 holders own ${pct(r.top10_share)} of supply${r.dev_share != null ? `, the dev ${pct(r.dev_share)}` : ''}.`);
  } else if (r.vol_mc != null && r.vol_trend != null) {
    const dir = r.vol_trend >= 1 ? 'up' : 'down';
    lines.push(`6h volume is ${x(r.vol_mc)} market cap, pace ${dir} ${pct(Math.abs(r.vol_trend - 1))} against the 24h average.`);
  }

  if (r.liq_ratio != null) lines.push(`Liquidity ${pct(r.liq_ratio)} of MC.`);
  if (r.dev_share != null && r.dev_share > 0.5 && !has('INSIDER_HEAVY')) lines.push(`The dev holds ${pct(r.dev_share)} of supply.`);

  const shown = v.flags.filter((f) => f !== 'LOW_CONFIDENCE');
  const flagLine = shown.length ? `${shown.length} flag${shown.length === 1 ? '' : 's'}: ${shown.join(', ')}.` : 'No flags.';
  const lowConf = v.confidence < 0.5 ? `Low confidence, missing signals: ${v.missingSignals.join(', ') || 'source data incomplete'}.` : '';

  // enforce the 60-word cap: drop optional middle sentences first
  const assemble = (mid: string[]) => [head, ...mid, flagLine, lowConf].filter(Boolean).join(' ');
  let mid = lines;
  let out = assemble(mid);
  while (wordCount(out) > 60 && mid.length) { mid = mid.slice(0, -1); out = assemble(mid); }
  if (wordCount(out) > 60) out = out.split(/\s+/).slice(0, 60).join(' ');
  return out;
}

export const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
