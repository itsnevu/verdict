import type { Metadata } from 'next';
import Link from 'next/link';
import DocArticle from '@/components/docs/DocArticle';
import { toolHref } from '@/lib/docs-nav';
import { appHref, brand } from '@/lib/site-data';

export const metadata: Metadata = { title: 'Keys & quotas' };

export default function KeysDoc() {
  return (
    <DocArticle slug="/keys" toc={[
      { id: 'what', label: 'What Quarn is', level: 2 }, { id: 'no-key', label: 'Without a key', level: 2 },
      { id: 'scopes', label: 'Keys and scopes', level: 2 }, { id: 'dashboard', label: 'Keys from the dashboard', level: 3 }, { id: 'quota', label: 'Units and quota', level: 2 },
    ]}>
      <section aria-labelledby="what">
        <h2 id="what">What Quarn is</h2>
        <p>{brand.name} is an MCP server for Claude Code, Codex and any other MCP client. It reads EVM chains, rates tokens, wallets and contracts with a deterministic engine, and prepares transactions that you sign in your own wallet. It never holds funds and never signs for you.</p>
      </section>
      <section aria-labelledby="no-key">
        <h2 id="no-key">Without a key</h2>
        <p>Read-only tools answer anyone: scan, compare, explain and history. Calls without a key are counted against the caller&rsquo;s IP address.</p>
      </section>
      <section aria-labelledby="scopes">
        <h2 id="scopes">Keys and scopes</h2>
        <p>A key unlocks the rest. It is shown once and stored only as a hash, so it cannot be shown again. Some tools also need a scope on the key:</p>
        <ul>
          <li><code>watch</code> for <Link href={toolHref('quarn_watch_token')}>quarn_watch_token</Link> and alerts</li>
          <li><code>registry</code> for <Link href={toolHref('quarn_register_mcp')}>quarn_register_mcp</Link></li>
          <li><code>attest</code> for <Link href={toolHref('quarn_attest_token')}>quarn_attest_token</Link>, which costs gas</li>
        </ul>
        <p>Watches and registry entries belong to the key that created them.</p>
        <h3 id="dashboard">Keys from the dashboard</h3>
        <p>Sign in to the <a href={appHref('/login')}>dashboard</a> with your wallet and open <em>API keys</em> to create one. Dashboard keys carry <code>read</code>, <code>watch</code> and <code>registry</code>; they never get <code>attest</code>. You can hold up to 10 live keys and revoke any of them there; a revoked key stops working at once. The dashboard is invite-only for now: a new wallet needs an invite code the first time it signs in.</p>
      </section>
      <section aria-labelledby="quota">
        <h2 id="quota">Units and quota</h2>
        <p>Every call costs units from a daily quota (UTC), per key or per IP without one. Each tool lists its cost; most cost between 0.2 and 2 units, and <Link href={toolHref('quarn_budget')}>quarn_budget</Link> is free and tells you what is left. A self-hosted server allows 500 units a day by default.</p>
      </section>
    </DocArticle>
  );
}
