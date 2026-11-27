type Lane = 'user' | 'bg'
type Waiter = { lane: Lane; at: number; resolve: () => void }

const RATE_PER_MIN = 70
const BURST = 10
const BG_FLOOR = 4

const g = globalThis as any
if (!g.__bucket) g.__bucket = { tokens: BURST, last: Date.now(), waiters: [] as Waiter[], timer: null as NodeJS.Timeout | null }
const s = g.__bucket as { tokens: number; last: number; waiters: Waiter[]; timer: NodeJS.Timeout | null }

function refill() {
  const now = Date.now()
  if (now > s.last) {
    s.tokens = Math.min(BURST, s.tokens + ((now - s.last) / 60_000) * RATE_PER_MIN)
    s.last = now
  }
}

function pump() {
  refill()
  for (let i = 0; i < s.waiters.length; i++) {
    const w = s.waiters[i]
    const starved = Date.now() - w.at > 10_000
    const need = w.lane === 'bg' && !starved ? BG_FLOOR : 1
    if (s.tokens >= need) {
      s.tokens -= 1
      s.waiters.splice(i--, 1)
      w.resolve()
    }
  }
  if (!s.waiters.length && s.timer) {
    clearInterval(s.timer)
    s.timer = null
  }
}

export function take(lane: Lane): Promise<void> {
  refill()
  const need = lane === 'bg' ? BG_FLOOR : 1
  if (s.tokens >= need && s.waiters.length === 0) {
    s.tokens -= 1
    return Promise.resolve()
  }
  return new Promise<void>((resolve) => {
    s.waiters.push({ lane, at: Date.now(), resolve })
    if (!s.timer) s.timer = setInterval(pump, 150)
  })
}
