import { describe, expect, it } from 'vitest'
import { friendly, untilReset } from '../components/dash/api'

describe('friendly error text', () => {
  const now = Date.UTC(2026, 10, 28, 18, 48) // 18:48 UTC → 5h 12m to the reset
  it('says when the daily quota comes back', () => {
    expect(untilReset(now)).toBe('5h 12m')
    expect(friendly({ code: 'BUDGET_EXHAUSTED', message: 'daily cost-unit quota used up' }, now)).toBe('Daily quota used up, it resets at 00:00 UTC (in 5h 12m)')
    expect(untilReset(Date.UTC(2026, 10, 28, 23, 50))).toBe('10m')
  })
  it('starts every other message with a capital and drops the end period (callers add their own)', () => {
    expect(friendly({ code: 'X', message: 'the Quarn API is not reachable right now' })).toBe('The Quarn API is not reachable right now')
    expect(friendly({ code: 'X', message: 'sign in again.' })).toBe('Sign in again')
    expect(friendly({ code: 'X', message: '' })).toBe('Request failed')
  })
})
