import { afterEach, expect, test, vi } from 'vitest'
import { formatDate } from './dates'

afterEach(() => vi.unstubAllEnvs())

test('dates show the day that was typed in every time zone', () => {
  for (const zone of ['America/Los_Angeles', 'UTC', 'Pacific/Auckland']) {
    vi.stubEnv('TZ', zone)
    expect(formatDate('2026-01-05'), zone).toBe('Jan 5, 2026')
  }
})
