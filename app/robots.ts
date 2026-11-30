import type { MetadataRoute } from 'next';

// Pages may be indexed; the data endpoints are for agents that use Quarn through /mcp under the terms, not for crawlers.
// Well-behaved bots and AI agents honour this; it does not stop anyone who ignores it (rate limits and quotas do that).
const DATA = ['/api/', '/v1/', '/mcp', '/app'];
const AI_BOTS = ['GPTBot', 'ChatGPT-User', 'OAI-SearchBot', 'ClaudeBot', 'Claude-User', 'Claude-SearchBot', 'anthropic-ai', 'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'CCBot', 'Bytespider', 'Applebot-Extended', 'meta-externalagent', 'Amazonbot', 'cohere-ai'];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: '*', allow: '/', disallow: DATA },
      { userAgent: AI_BOTS, allow: ['/', '/docs'], disallow: DATA },
    ],
  };
}
