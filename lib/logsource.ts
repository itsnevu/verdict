import { getLogs } from './rpc/proxy'

const EXPLORER = process.env.ELYSIUM_EXPLORER_API ?? 'https://elysiumscan.com/api'
const RPC_SPAN = 50

type Opts = { address: string; topic0: string; topic1?: string; from: number; to: number }

export async function fetchLogs(o: Opts) {
  const span = o.to - o.from + 1
  const mode = process.env.LOG_SOURCE ?? (span > RPC_SPAN ? 'explorer' : 'rpc')

  if (mode === 'explorer') {
    try {
      const url = new URL(EXPLORER)
      url.searchParams.set('module', 'logs')
      url.searchParams.set('action', 'getLogs')
      url.searchParams.set('fromBlock', String(o.from))
      url.searchParams.set('toBlock', String(o.to))
      url.searchParams.set('address', o.address)
      url.searchParams.set('topic0', o.topic0)
      if (o.topic1) url.searchParams.set('topic1', o.topic1)

      const res = await fetch(url, { signal: AbortSignal.timeout(20_000) })
      const body = await res.json()
      if (body?.status === '1' && Array.isArray(body.result)) return body.result
      if (/no records/i.test(String(body?.message ?? ''))) return []
      throw new Error(`explorer: ${body?.message ?? res.status}`)
    } catch (e) {
      if (process.env.LOG_SOURCE === 'explorer') throw e
    }
  }

  return getLogs({
    address: o.address,
    topics: o.topic1 ? [o.topic0, o.topic1] : [o.topic0],
    fromBlock: '0x' + o.from.toString(16),
    toBlock: '0x' + o.to.toString(16),
  }, 'bg')
}
