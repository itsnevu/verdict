import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Mono } from 'next/font/google';
import Reveal from '@/components/ui/Reveal';
import Parallax from '@/components/ui/Parallax';
import './globals.css';

// Page text uses the system stack (no webfont). Inter is scoped per route in lib/fonts.ts.
const mono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-mono', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Quarn · Onchain powers for your agent', template: '%s · Quarn' },
  description: 'Quarn plugs into Claude Code and Codex over MCP: read Elysium, judge tokens and wallets, prepare transactions. Every onchain action gets a rating before you approve it.',
  metadataBase: new URL('https://quarn.xyz'),
  openGraph: { title: 'Quarn · Onchain powers for your agent', description: 'MCP for Claude Code and Codex. Every onchain action gets a rating before you approve it.', type: 'website' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#080A0C',
  colorScheme: 'dark',
};

// marks JS as available so [data-reveal] content is never hidden without it
const jsFlag = `document.documentElement.classList.add('js')`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={mono.variable} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: jsFlag }} /></head>
      <body>
        {/* each route group brings its own chrome: (site) header+footer, (docs) docs shell, (auth) none */}
        {children}
        <Reveal />
        <Parallax />
      </body>
    </html>
  );
}
