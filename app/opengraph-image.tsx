import { ImageResponse } from 'next/og';

export const alt = 'Quarn: onchain powers for your agent';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
// rendered on request: prerendering next/og at build time fails on Windows (font URL resolution)
export const runtime = 'edge';

async function inter(): Promise<ArrayBuffer | null> {
  try {
    const css = await (await fetch('https://fonts.googleapis.com/css2?family=Inter:wght@500', { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 6.1) AppleWebKit/533.21 (KHTML, like Gecko) Version/5.0 Safari/533.21' } })).text();
    const url = css.match(/src: url\((.+?)\) format\('(?:truetype|opentype)'\)/)?.[1];
    return url ? await (await fetch(url)).arrayBuffer() : null;
  } catch {
    return null;
  }
}

/** The Quarn mark as a data URI (the edge runtime bundles the file via import.meta.url). */
async function markDataUri(): Promise<string | null> {
  try {
    const buf = new Uint8Array(await (await fetch(new URL('../public/brand/quarn-mark.png', import.meta.url))).arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return `data:image/png;base64,${btoa(bin)}`;
  } catch {
    return null;
  }
}

export default async function OgImage() {
  const [font, mark] = await Promise.all([inter(), markDataUri()]);
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 72, color: '#FCFCFC', fontFamily: 'Inter', backgroundColor: '#080A0C', backgroundImage: 'radial-gradient(70% 70% at 50% 110%, rgba(107, 71, 245,.45), rgba(8,10,12,0) 70%)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18, fontSize: 40, letterSpacing: -0.5 }}>
          {mark && <img src={mark} width={56} height={56} alt="" />}
          Quarn
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', fontSize: 96, letterSpacing: -3.5, lineHeight: 1.03 }}>
          <span>Onchain powers</span>
          <span style={{ color: '#F1ECFF', textShadow: '0 0 30px rgba(168, 138, 252,.6)' }}>for your agent.</span>
        </div>
        <div style={{ display: 'flex', fontSize: 26, color: '#C6C9CE' }}>MCP for Claude Code and Codex · every onchain action gets a rating first</div>
      </div>
    ),
    { ...size, ...(font ? { fonts: [{ name: 'Inter', data: font, weight: 500 as const, style: 'normal' as const }] } : {}) },
  );
}
