#!/usr/bin/env node
// quarn: connect Quarn (onchain ratings and safe transaction prep, MCP) to the agents on this machine.
//   npx quarn init      detect Claude Code, Codex, Cursor and Droid, ask for your key, add the MCP server
//   npx quarn doctor    check the endpoint and your key, list the tools
// No dependencies. The key is never printed, logged, or written into the current folder.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const URL_MCP = process.env.QUARN_MCP_URL || 'https://quarn.xyz/mcp';
const KEY_RE = /^qrn_[A-Za-z0-9_-]{16,}$/;
const WIN = process.platform === 'win32';

const c = (n, s) => (process.stdout.isTTY ? `\x1b[${n}m${s}\x1b[0m` : s);
const ok = (s) => console.log(`${c(32, '✓')} ${s}`);
const warn = (s) => console.log(`${c(33, '!')} ${s}`);
const bad = (s) => console.log(`${c(31, '✗')} ${s}`);
const dim = (s) => c(2, s);

const args = process.argv.slice(2);
const cmd = args[0] && !args[0].startsWith('-') ? args[0] : 'help';
const flag = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true) : undefined; };

function has(bin) {
  const r = spawnSync(WIN ? 'where' : 'which', [bin], { stdio: 'ignore' });
  return r.status === 0;
}

// run a client CLI; on Windows the npm shims are .cmd files, which need a shell (args are validated, no user text)
function run(bin, argv) {
  const r = spawnSync(bin, argv, { stdio: ['ignore', 'pipe', 'pipe'], shell: WIN, encoding: 'utf8' });
  return { code: r.status ?? 1, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim() };
}

function ask(question, hidden = false) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      // mask what is typed: the key must not end up on screen or in scrollback
      rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); else rl.output.write(s.replace(/[^\r\n]/g, '•')); };
    }
    rl.question(question, (a) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(a.trim()); });
  });
}

async function getKey() {
  const k = typeof flag('key') === 'string' ? flag('key') : process.env.QUARN_KEY;
  if (k) return k;
  if (!process.stdin.isTTY) return '';
  console.log(dim('Make a key on your dashboard: https://app.quarn.xyz/keys (shown once). Press Enter to continue without one: read-only tools still work.'));
  return ask('Quarn key (qrn_…): ', true);
}

async function rpc(key, method, params = {}) {
  const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
  if (key) headers.authorization = `Bearer ${key}`;
  const r = await fetch(URL_MCP, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(20_000) });
  const text = await r.text();
  let j = null;
  try { j = JSON.parse(text.startsWith('event:') || text.startsWith('data:') ? text.split('\n').find((l) => l.startsWith('data:'))?.slice(5) ?? '{}' : text); } catch { /* not json */ }
  return { status: r.status, j };
}

// ── clients ──
const clients = {
  claude: {
    name: 'Claude Code',
    found: () => has('claude'),
    add(key, scope) {
      run('claude', ['mcp', 'remove', 'quarn', ...(scope === 'user' ? ['--scope', 'user'] : [])]);
      const a = ['mcp', 'add', '--transport', 'http', ...(scope === 'user' ? ['--scope', 'user'] : []), 'quarn', URL_MCP];
      if (key) a.push('--header', `"Authorization: Bearer ${key}"`);
      return run('claude', a);
    },
    after: (scope) => (scope === 'user' ? 'Available in every folder. Start a new claude session.' : 'Added for this folder. Start claude here.'),
  },
  codex: {
    name: 'Codex',
    found: () => has('codex'),
    add(key) {
      run('codex', ['mcp', 'remove', 'quarn']);
      return run('codex', key ? ['mcp', 'add', 'quarn', '--url', URL_MCP, '--bearer-token-env-var', 'QUARN_KEY'] : ['mcp', 'add', 'quarn', '--url', URL_MCP]);
    },
    after: (_s, key) => (key ? `Codex reads the key from QUARN_KEY. Add it to your shell profile: ${WIN ? 'setx QUARN_KEY "qrn_…"' : 'export QUARN_KEY=qrn_…'} (use your key).` : 'Start a new codex session.'),
  },
  cursor: {
    name: 'Cursor',
    file: join(homedir(), '.cursor', 'mcp.json'),
    found() { return existsSync(join(homedir(), '.cursor')); },
    add(key) {
      let conf = {};
      if (existsSync(this.file)) {
        try { conf = JSON.parse(readFileSync(this.file, 'utf8')); } catch { return { code: 1, out: `${this.file} is not valid JSON; fix it or add Quarn by hand` }; }
      } else mkdirSync(join(homedir(), '.cursor'), { recursive: true });
      conf.mcpServers = { ...(conf.mcpServers ?? {}), quarn: { url: URL_MCP, ...(key ? { headers: { Authorization: `Bearer ${key}` } } : {}) } };
      writeFileSync(this.file, `${JSON.stringify(conf, null, 2)}\n`, { mode: 0o600 });
      return { code: 0, out: '' };
    },
    after: () => 'Restart Cursor, then check Settings → MCP.',
  },
  droid: {
    name: 'Droid',
    found: () => has('droid'),
    add(key) {
      run('droid', ['mcp', 'remove', 'quarn']);
      const a = ['mcp', 'add', 'quarn', URL_MCP, '--type', 'http'];
      if (key) a.push('--header', `"Authorization: Bearer ${key}"`);
      return run('droid', a);
    },
    after: () => 'Start a new droid session.',
  },
};

async function doctor(key) {
  console.log(`\n${c(1, 'Checking')} ${URL_MCP}`);
  try {
    const r = await rpc(key, 'tools/list');
    if (r.status === 401 || r.status === 403) { bad(`The endpoint refused this key (HTTP ${r.status}). Make a new one on your dashboard.`); return false; }
    const tools = r.j?.result?.tools;
    if (!Array.isArray(tools)) { bad(`Unexpected answer (HTTP ${r.status}). Try again in a minute.`); return false; }
    ok(`${tools.length} tools ${key ? 'with your key' : 'without a key (read-only)'}`);
    console.log(dim(`  ${tools.slice(0, 8).map((t) => t.name).join(', ')}${tools.length > 8 ? ', …' : ''}`));
    return true;
  } catch (e) {
    bad(`Could not reach ${URL_MCP}: ${e.message}`);
    return false;
  }
}

async function init() {
  console.log(`${c(1, 'Quarn')} ${dim('· onchain ratings for your agent')}\n`);
  const only = typeof flag('client') === 'string' ? String(flag('client')).toLowerCase() : null;
  const scope = flag('scope') === 'project' ? 'project' : 'user';
  const found = Object.entries(clients).filter(([k, v]) => (only ? k === only : v.found()));
  if (!found.length) {
    warn(only ? `Unknown client "${only}". Use one of: ${Object.keys(clients).join(', ')}.` : 'No supported agent found (Claude Code, Codex, Cursor, Droid).');
    console.log(`  Any MCP client works by hand:\n  url:    ${URL_MCP}\n  header: Authorization: Bearer <your qrn_ key>`);
    process.exit(1);
  }
  console.log(`Found: ${found.map(([, v]) => v.name).join(', ')}`);

  const key = await getKey();
  if (key && !KEY_RE.test(key)) { bad('That does not look like a Quarn key (it starts with qrn_). Nothing was changed.'); process.exit(1); }

  let any = false;
  for (const [, cl] of found) {
    const r = cl.add(key, scope);
    if (r.code === 0) { ok(`${cl.name}: added "quarn"`); console.log(dim(`  ${cl.after(scope, key)}`)); any = true; }
    else bad(`${cl.name}: ${r.out.split('\n').filter(Boolean).slice(-1)[0] ?? 'failed'}`);
  }
  if (any) await doctor(key);
  console.log(`\nThen ask your agent: ${c(36, '"list the quarn tools"')}  ${dim('· docs: https://docs.quarn.xyz')}`);
}

function help() {
  console.log(`${c(1, 'quarn')} · connect Quarn to your agent

  npx quarn init                 detect your agents, ask for your key, add the MCP server
  npx quarn init --client codex  only one client: claude, codex, cursor, droid
  npx quarn init --scope project Claude Code: this folder only (default: every folder)
  npx quarn doctor               check the endpoint and your key

  Key: --key qrn_…, the QUARN_KEY variable, or typed when asked (hidden).
  Endpoint: ${URL_MCP}`);
}

if (cmd === 'init') await init();
else if (cmd === 'doctor') { const k = await getKey(); process.exit((await doctor(k)) ? 0 : 1); }
else help();
