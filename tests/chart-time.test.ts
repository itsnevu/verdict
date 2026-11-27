import { describe, expect, it, vi } from 'vitest'
import { TickMarkType, type IChartApi, type Time } from 'lightweight-charts'
import { fitBars, localTick, localTime, MIN_WINDOW } from '../components/dash/chartTime'

const fakeChart = () => {
  const ts = { fitContent: vi.fn(), setVisibleLogicalRange: vi.fn() }
  return { chart: { timeScale: () => ts } as unknown as IChartApi, ts }
}

describe('fitBars', () => {
  it('a young pool with a few bars keeps a 60-bar window, bars at the right edge', () => {
    const { chart, ts } = fakeChart()
    fitBars(chart, 5)
    expect(ts.fitContent).not.toHaveBeenCalled()
    expect(ts.setVisibleLogicalRange).toHaveBeenCalledWith({ from: 5 - MIN_WINDOW, to: 7 })
  })
  it('enough bars: fit them all', () => {
    const { chart, ts } = fakeChart()
    fitBars(chart, 117)
    expect(ts.fitContent).toHaveBeenCalledTimes(1)
    expect(ts.setVisibleLogicalRange).not.toHaveBeenCalled()
  })
  it('no chart yet: nothing happens', () => expect(() => fitBars(null, 3)).not.toThrow())
})

describe('local time labels', () => {
  // 27 Nov 2026 21:00 UTC
  const t = Date.UTC(2026, 10, 27, 21, 0) / 1000 as Time
  it('match what the viewer\'s clock shows, 24-hour', () => {
    const local = new Date(Date.UTC(2026, 10, 27, 21, 0))
    const hh = String(local.getHours()).padStart(2, '0'), mm = String(local.getMinutes()).padStart(2, '0')
    expect(localTick(t, TickMarkType.Time)).toBe(`${hh}:${mm}`)
    expect(localTime(t)).toContain(`${hh}:${mm}`)
  })
})
