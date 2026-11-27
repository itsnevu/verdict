import { afterEach, describe, expect, it, vi } from 'vitest'
import { has, swr, warm } from '../lib/swr'

afterEach(() => vi.useRealTimers())
const later = () => new Promise((r) => setTimeout(r, 0))

describe('swr', () => {
  it('waits only for the first load, then serves from memory while fresh', async () => {
    let n = 0
    const load = vi.fn(async () => ++n)
    expect(await swr('k1', { fresh: 1000, maxStale: 10_000 }, load)).toBe(1)
    expect(await swr('k1', { fresh: 1000, maxStale: 10_000 }, load)).toBe(1)
    expect(load).toHaveBeenCalledTimes(1)
  })
  it('serves an expired value at once and refreshes it once in the background', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    let n = 0
    let release!: () => void
    const load = vi.fn(() => (n === 0 ? Promise.resolve(++n) : new Promise<number>((r) => { release = () => r(++n) })))
    await swr('k2', { fresh: 1000, maxStale: 60_000 }, load)
    vi.setSystemTime(Date.now() + 5000)
    // two viewers right after expiry: both get the old value instantly, one refresh runs
    const [a, b] = await Promise.all([swr('k2', { fresh: 1000, maxStale: 60_000 }, load), swr('k2', { fresh: 1000, maxStale: 60_000 }, load)])
    expect([a, b]).toEqual([1, 1])
    expect(load).toHaveBeenCalledTimes(2)
    release(); await later()
    expect(await swr('k2', { fresh: 1000, maxStale: 60_000 }, load)).toBe(2)
  })
  it('a failed refresh keeps the old value; a value past maxStale makes the caller wait', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    await swr('k3', { fresh: 1000, maxStale: 10_000 }, async () => 'old')
    vi.setSystemTime(Date.now() + 2000)
    expect(await swr('k3', { fresh: 1000, maxStale: 10_000 }, async () => { throw new Error('upstream down') })).toBe('old')
    await later()
    vi.setSystemTime(Date.now() + 60_000)
    expect(await swr('k3', { fresh: 1000, maxStale: 10_000 }, async () => 'new')).toBe('new')
  })
  it('concurrent first loads share one call; warm never throws', async () => {
    const load = vi.fn(async () => 'v')
    await Promise.all([swr('k4', { fresh: 1000, maxStale: 1000 }, load), swr('k4', { fresh: 1000, maxStale: 1000 }, load)])
    expect(load).toHaveBeenCalledTimes(1)
    await expect(warm('k5', async () => { throw new Error('x') })).resolves.toBeUndefined()
    expect(has('k5')).toBe(false)
    await warm('k6', async () => 1)
    expect(has('k6')).toBe(true)
  })
})
