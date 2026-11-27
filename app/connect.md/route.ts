import { brand, connect, toolCatalog } from '@/lib/site-data';

/**
 * https://quarn.xyz/connect.md — setup steps an agent can read and follow (linked from the "Ask your agent" prompt).
 * Built from the same data as the Connect section, so the site and this file never disagree.
 */
export const dynamic = 'force-static';

function body(): string {
  const clients = connect.clients
    .map((c) => `## ${c.id}\n\n\`\`\`\n${c.cmd}\n\`\`\`\n\n${c.note}\n`)
    .join('\n');
  return `# Connect ${brand.name} to your agent

${connect.sub}

Endpoint: ${brand.mcpUrl} (MCP over streamable HTTP, POST only)
Auth: header \`Authorization: Bearer <key>\`. Keys start with \`qrn_\`.

## Rules for the agent doing the setup

- Ask the user for their key. Never guess it, print it back, or write it into the repository.
- Replace \`qrn_your_key\` in the command below with the key the user gives you.
- Run only the block for the client you are running in.
- After adding the server, tell the user if they must restart you, then list the ${brand.name.toLowerCase()} tools.
  You should see ${toolCatalog.length}. ${connect.readOnly}

${clients}
## Check it works

${connect.steps.map((s, i) => `${i + 1}. **${s.t}.** ${s.d}`).join('\n')}
`;
}

export function GET() {
  return new Response(body(), {
    headers: { 'content-type': 'text/markdown; charset=utf-8', 'cache-control': 'public, max-age=300' },
  });
}
