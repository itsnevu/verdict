#!/usr/bin/env node
// Check a Quarn rating without trusting Quarn: onchain record -> recorded inputs -> keccak256 here -> engine re-run here.
// usage: quarn-verify <token> [--latest] [--api https://quarn.xyz] [--rpc https://rpc.elysium.kinetiq.xyz] [--oracle 0x...]
import { verifyRating } from '../dist/verify.js';

const args = process.argv.slice(2);
const token = args.find((a) => /^0x[0-9a-fA-F]{40}$/.test(a));
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
if (!token) { console.error('usage: quarn-verify <token address> [--latest] [--api URL] [--rpc URL] [--oracle 0x...]'); process.exit(2); }
const r = await verifyRating(token, { api: opt('--api'), rpc: opt('--rpc'), oracle: opt('--oracle'), mode: args.includes('--latest') ? 'latest' : 'onchain' });
for (const s of r.steps) console.log(`${s.ok ? 'PASS' : 'FAIL'}  ${s.step.padEnd(15)} ${s.detail}`);
console.log(r.ok ? '\nVERIFIED: the onchain rating is exactly what this engine gives the recorded inputs.' : '\nNOT VERIFIED: see the failing step above.');
process.exit(r.ok ? 0 : 1);
