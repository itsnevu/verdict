import type { Metadata } from 'next';
import DocArticle from '@/components/docs/DocArticle';
import { brand } from '@/lib/site-data';

export const metadata: Metadata = { title: 'Browser extension' };

export default function ExtensionDoc() {
  return (
    <DocArticle slug="/extension" toc={[{ id: 'what', label: 'What it shows', level: 2 }, { id: 'install', label: 'Install', level: 2 }]}>
      <section aria-labelledby="what">
        <h2 id="what">What it shows</h2>
        <p>The score, label, confidence and one-line reason for the {brand.chain} token you are viewing on DexScreener or Uniswap. It reads only the page URL. It never touches your wallet, never signs anything and never sends page content anywhere.</p>
      </section>
      <section aria-labelledby="install">
        <h2 id="install">Install</h2>
        <p>Load it unpacked: open <code>chrome://extensions</code>, turn on Developer mode, choose Load unpacked and pick the <code>extension</code> folder. Set the API in the popup.</p>
      </section>
    </DocArticle>
  );
}
