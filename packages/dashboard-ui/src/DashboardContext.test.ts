import { describe, expect, it } from 'vitest'
import { parseStoredWidgets } from './DashboardContext.js'

describe('dashboard persistence', () => {
  it('restores valid widgets without stale loading state', () => {
    const widgets = parseStoredWidgets(
      JSON.stringify([
        {
          id: 'w1',
          title: 'Revenue',
          question: 'Total revenue?',
          type: 'metric',
          loading: true,
          createdAt: '2026-07-29T00:00:00.000Z',
        },
      ]),
    )

    expect(widgets).toHaveLength(1)
    expect(widgets[0]?.loading).toBe(false)
    expect(widgets[0]?.createdAt).toBeInstanceOf(Date)
  })

  it('drops malformed storage instead of crashing the dashboard', () => {
    expect(parseStoredWidgets('{not json')).toEqual([])
    expect(parseStoredWidgets(JSON.stringify([{ id: 'missing-fields' }]))).toEqual([])
  })
})
