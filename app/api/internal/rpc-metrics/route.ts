export const runtime = 'nodejs'

import { report } from '@/lib/rpc/proxy'

export async function GET() {
  return Response.json(report())
}
