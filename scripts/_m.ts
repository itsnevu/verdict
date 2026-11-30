import { marksFor } from '../lib/marks'
const show = async (t: string, tag: string) => { const a = Date.now(); const m = await marksFor(t); console.log(tag, t.slice(0, 8), (Date.now() - a) + 'ms', JSON.stringify(m.dev), 'trades', m.trades.length, m.trades.slice(0, 12).map((x) => (x.own ? 'D' : 'd') + x.side[0] + Math.round(x.tokens / 1e6) + 'M@' + new Date(x.t).toISOString().slice(5, 16)).join(' ')) }
;(async () => { for (const t of process.argv.slice(2)) await show(t, 'cold') ; const g = globalThis as any; g.__swr?.clear(); for (const t of process.argv.slice(2)) await show(t, 'warm') })()
