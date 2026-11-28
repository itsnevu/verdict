/**
 * The token's own page on the launchpad it came from, for the clickable launchpad badge on a token's logo.
 * Each pattern was checked against a live token on 28 Nov 2026 (Ascend's from the links on its own explore page).
 * Client-safe: no server imports.
 */
const PAGES: Record<string, (ca: string) => string> = {
  Montra: (ca) => `https://montramarkets.xyz/token/${ca}`,
  Ascend: (ca) => `https://app.ascendlaunch.xyz/tokens/${ca}`,
  Volta: (ca) => `https://www.volta.family/token/${ca}`,
  Boxa: (ca) => `https://boxa.club/token/${ca}`,
};

export function padTokenUrl(padName: string | null | undefined, ca: string | null | undefined): string | null {
  if (!padName || !ca || !/^0x[0-9a-fA-F]{40}$/.test(ca)) return null;
  const page = PAGES[padName];
  return page ? page(ca.toLowerCase()) : null;
}
