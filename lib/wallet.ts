/** Minimal injected-wallet (EIP-1193) helpers for the dashboard. No wallet library is shipped. */
type Eip1193 = { request(args: { method: string; params?: unknown[] }): Promise<unknown> };

export const ELYSIUM = {
  chainId: '0x1863d', // 99901
  chainName: 'Elysium',
  nativeCurrency: { name: 'HYPE', symbol: 'HYPE', decimals: 18 },
  rpcUrls: ['https://rpc.elysium.kinetiq.xyz'],
  blockExplorerUrls: ['https://elysium.kinetiq.xyz/explorer'],
};
export const EXPLORER = 'https://elysium.kinetiq.xyz/explorer';

/** A wallet extension that announced itself (EIP-6963). `icon` is the wallet's own logo, sent by the wallet. */
export type WalletInfo = { uuid: string; name: string; icon: string; rdns: string };
export type Announced = { info: WalletInfo; provider: Eip1193 };

let chosen: Eip1193 | null = null;
/** Use this wallet from now on (several extensions can be installed; window.ethereum is whichever won the race). */
export function useWallet(p: Eip1193) { chosen = p; }

export function ethereum(): Eip1193 | null {
  if (typeof window === 'undefined') return null;
  return chosen ?? ((window as unknown as { ethereum?: Eip1193 }).ethereum) ?? null;
}

/**
 * Every installed EVM wallet, each under its own name and logo (EIP-6963: Rabby, MetaMask, Phantom, OKX, Coinbase, ...).
 * Calls `on` with the full list each time another wallet answers; returns a stop function.
 */
export function discoverWallets(on: (list: Announced[]) => void): () => void {
  const found = new Map<string, Announced>();
  const onAnnounce = (e: Event) => {
    const d = (e as CustomEvent<Announced>).detail;
    if (!d?.info?.rdns || !d.provider || found.has(d.info.rdns)) return;
    // only data: images, so a wallet's logo can never load anything from the network
    if (!/^data:image\/(svg\+xml|png|webp|jpeg|gif)[;,]/i.test(d.info.icon ?? '')) d.info = { ...d.info, icon: '' };
    found.set(d.info.rdns, d);
    on([...found.values()]);
  };
  window.addEventListener('eip6963:announceProvider', onAnnounce);
  window.dispatchEvent(new Event('eip6963:requestProvider'));
  return () => window.removeEventListener('eip6963:announceProvider', onAnnounce);
}

export async function requestAccount(): Promise<string> {
  const eth = ethereum();
  if (!eth) throw new Error('no wallet');
  const accounts = (await eth.request({ method: 'eth_requestAccounts' })) as string[];
  if (!accounts?.[0]) throw new Error('no account');
  return accounts[0];
}

/** Switch the wallet to Elysium, adding the network first if the wallet does not know it. */
export async function switchToElysium() {
  const eth = ethereum();
  if (!eth) throw new Error('no wallet');
  try {
    await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: ELYSIUM.chainId }] });
  } catch (e) {
    if ((e as { code?: number }).code !== 4902) throw e;
    await eth.request({ method: 'wallet_addEthereumChain', params: [ELYSIUM] });
  }
}

/** Hand one prepared, unsigned transaction to the user's wallet. The user signs (or declines) there. */
export async function sendPrepared(tx: { from: string; to: string; data: string; value: string }) {
  const eth = ethereum();
  if (!eth) throw new Error('no wallet');
  await switchToElysium();
  return (await eth.request({ method: 'eth_sendTransaction', params: [{ from: tx.from, to: tx.to, data: tx.data, value: `0x${BigInt(tx.value).toString(16)}` }] })) as string;
}

export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
