/**
 * JSON-RPC batch: many calls in one HTTP request (the Elysium RPC accepts arrays).
 * Each result is null when that single call failed, so one bad address never sinks the batch.
 */
const RPC = process.env.ELYSIUM_RPC_URL ?? 'https://rpc.elysium.kinetiq.xyz'
const CHUNK = 50

export async function batch(calls: { method: string; params: unknown[] }[], url: string = RPC): Promise<unknown[]> {
  const out: unknown[] = new Array(calls.length).fill(null)
  const chunks: number[][] = []
  for (let i = 0; i < calls.length; i += CHUNK) chunks.push([...Array(Math.min(CHUNK, calls.length - i)).keys()].map((k) => i + k))
  await Promise.all(chunks.map(async (idx) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await fetch(url, {
          method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(12_000),
          body: JSON.stringify(idx.map((i) => ({ jsonrpc: '2.0', id: i, method: calls[i]!.method, params: calls[i]!.params }))),
        })
        if (r.status === 429) throw new Error('rate limited')
        const list = (await r.json()) as { id: number; result?: unknown }[]
        if (!Array.isArray(list)) throw new Error('not a batch reply')
        for (const x of list) if (x && typeof x.id === 'number' && x.result !== undefined) out[x.id] = x.result
        return
      } catch { await new Promise((s) => setTimeout(s, 500 * (attempt + 1))) }
    }
  }))
  return out
}
