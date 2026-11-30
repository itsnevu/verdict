// Terms and privacy. Written from what the site, API and extension actually do.
// draft: true shows a "Draft" badge. Set it to false once the text has had legal review.
export type LegalDoc = {
  title: string;
  updated: string;
  draft: boolean;
  intro: string;
  sections: { h: string; body: string[]; subs?: { h: string; body: string[] }[] }[];
};

export const terms: LegalDoc = {
  title: 'Terms of Service',
  updated: '2026-12-01',
  draft: true,
  intro: 'These terms cover the Quarn website, the HTTP API, the MCP server and the browser extension. By using any of them you agree to these terms.',
  sections: [
    {
      h: 'What Quarn is',
      body: ['Quarn reads public blockchain data, scores tokens, wallets and contracts, and prepares transactions that you can choose to sign. It is information software. It does not trade, hold assets or act for you.'],
    },
    {
      h: 'Not financial advice',
      body: ['A rating is the output of a fixed formula applied to public data at one moment. It can be wrong, incomplete or out of date, for example when a data source is unavailable. It is not investment, legal or tax advice. You decide what to do with it and you carry the result.'],
    },
    {
      h: 'You sign every transaction',
      body: ['Quarn never holds funds or private keys. Transactions it prepares are unsigned and are sent to your own wallet. Check every transaction in your wallet before you sign it. A signed transaction on a blockchain cannot be reversed by us.'],
      subs: [
        { h: 'Simulations', body: ['A simulation shows what a transaction would do at the moment it ran. State can change before you sign, so a simulated result is not a promise.'] },
        { h: 'Your rules', body: ['QUARN.md rules are checked before anything is prepared. They are a safety net, not a guarantee, and you are responsible for what they allow.'] },
      ],
    },
    {
      h: 'API keys and quotas',
      body: ['Keep your API key secret. You are responsible for calls made with it. Read-only tools work without a key and are limited per IP address. Daily quotas and rate limits apply and may change.'],
    },
    {
      h: 'Acceptable use',
      body: ['Do not use Quarn to attack, overload or probe other systems, to get around quotas, or to break the law. We may suspend keys or block addresses that do.'],
      subs: [
        { h: 'Not allowed', body: ['Probing Quarn itself: calling tools your key has no scope for, testing for vulnerabilities outside the rules under Security reports, or load and denial-of-service testing. Getting around limits: rotating IP addresses, keys, accounts or agent IDs, or spoofing headers, to get more quota or a fresh rate limit. Scraping: crawling the API, the MCP server or the site in bulk, or copying ratings, scores or market data in order to build a dataset, mirror or competing service.'] },
        { h: 'AI agents', body: ['These rules apply to automated agents in the same way as to people. If your agent calls Quarn, you are responsible for what it does. An agent asked to break these rules should decline.'] },
      ],
    },
    {
      h: 'Use of Quarn data',
      body: ['You may use the results Quarn returns to make your own decisions and to show them to your own users, with Quarn named as the source. You may not resell, sublicense or republish Quarn data in bulk, or offer it as a feed or API of your own, without our written permission. Onchain ratings in QuarnOracle are public; this section covers the data served by our website, API and MCP server.'],
    },
    {
      h: 'Security reports',
      body: ['If you find a vulnerability, report it through quarn.xyz/support with the subject starting with "SECURITY", before sharing it anywhere else. Test only with your own wallet and API keys, do not access or change other users\' data, and do not degrade the service. Good-faith research that follows these rules will not be treated as a breach of these terms. Details are in /.well-known/security.txt.'],
    },
    {
      h: 'Onchain records',
      body: ['Ratings written to QuarnOracle are public and permanent. Writing one records the rating and a hash of its inputs, not an endorsement.'],
    },
    {
      h: 'Availability and changes',
      body: ['The service is provided as is, without warranties of any kind. It may be unavailable, change or stop. We may update these terms; the date at the top shows the latest version.'],
    },
    {
      h: 'Open source',
      body: ['The Quarn software is released under the MIT license. That license, not these terms, governs your use of the source code.'],
    },
    {
      h: 'Contact',
      body: ['Official announcements, including any contract address, are made only on quarn.xyz and the official X account.'],
    },
  ],
};

export const privacy: LegalDoc = {
  title: 'Privacy Policy',
  updated: '2026-12-01',
  draft: true,
  intro: 'Quarn is built to need as little about you as possible. This page lists what is processed, why, and what is not.',
  sections: [
    {
      h: 'The website',
      body: ['The website sets no cookies and runs no analytics or advertising scripts. It does not store anything in your browser.'],
      subs: [
        { h: 'Live scan', body: ['When you paste an address and run a scan, that address is sent to the Quarn API through this site. The API looks it up in public chain data.'] },
      ],
    },
    {
      h: 'The API and MCP server',
      body: ['To run quotas and rate limits, the API counts calls per API key, or per IP address when there is no key. To stop abuse, our web server keeps an access log (IP address, time, requested path, status and user agent); it is rotated and old entries are deleted as the log grows.'],
      subs: [
        { h: 'API keys', body: ['Keys are stored only as sha256 hashes. We cannot show you a key again after it is created.'] },
        { h: 'Agent identity', body: ['If your agent sends an X-Agent-Id header, it is used in logs and, for authenticated calls, on the public leaderboard.'] },
        { h: 'Watches and webhooks', body: ['When you watch a token, the token, your webhook URL and alert settings are stored with your key until the watch expires or you remove it.'] },
      ],
    },
    {
      h: 'The dashboard',
      body: ['The dashboard at app.quarn.xyz is invite-only. You sign in by signing a message with your wallet; this costs no gas and approves nothing.'],
      subs: [
        { h: 'Account', body: ['We store your wallet address and when the account was created and last signed in. Invite codes are stored only as hashes, with a count of how often each was used. Sign-in sessions are kept in an httpOnly cookie and stored on our side only as a hash; they expire after 7 days or when you log out.'] },
        { h: 'In your browser only', body: ['Your watchlist and your QUARN.md rules stay in your browser (localStorage). They are sent to the API only when you run a scan or a rules check, and are not stored there.'] },
        { h: 'Your wallet', body: ['To show your approvals, the dashboard reads public chain data for your signed-in address. Transactions it prepares are handed to your wallet; we never see your keys and never sign for you.'] },
      ],
    },
    {
      h: 'Public blockchain data',
      body: ['Addresses, balances and transactions are public on the blockchain. Quarn reads them from public sources such as DexScreener and the chain RPC. Those requests come from our servers, not from your browser.'],
    },
    {
      h: 'The browser extension',
      body: ['The extension reads only the URL of the DexScreener or Uniswap page you are on, to find the token address. It never reads page content, never touches your wallet and never signs anything.'],
    },
    {
      h: 'What we do not do',
      body: ['We do not sell data, we do not ask for your name or email to use the read-only tools, and we never ask for a private key or seed phrase. Anyone who does is not us.'],
    },
    {
      h: 'Changes',
      body: ['If this policy changes, the date at the top changes with it.'],
    },
  ],
};
