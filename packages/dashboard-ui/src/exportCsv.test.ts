import { describe, expect, it } from 'vitest'
import { dashboardToCsv, rowsToCsv, safeFilename } from './exportCsv.js'
import type { Widget } from './types.js'

describe('CSV export', () => {
  it('escapes commas, quotes, and newlines', () => {
    expect(rowsToCsv([{ name: 'Acme, Inc.', note: 'He said "paid"\nToday' }])).toBe(
      'name,note\r\n"Acme, Inc.","He said ""paid""\nToday"\r\n',
    )
  })

  it('includes insight provenance in dashboard exports', () => {
    const widget = {
      id: 'w1',
      title: 'Revenue',
      question: 'Total revenue?',
      type: 'metric',
      loading: false,
      createdAt: new Date(),
      result: {
        question: 'Total revenue?',
        explanation: 'The database returned total: 42.',
        module: 'finance',
        queryRan: 'SELECT 42 AS total',
        rows: [{ total: 42 }],
        rowCount: 1,
        executionTimeMs: 2,
        provider: 'test',
        model: 'test-model',
        responseMode: 'database_answer',
        assumptions: [],
        visualizationType: 'metric',
      },
    } satisfies Widget
    expect(dashboardToCsv([widget])).toContain('insight,question,total')
    expect(dashboardToCsv([widget])).toContain('Revenue,Total revenue?,42')
  })

  it('creates safe filenames', () => {
    expect(safeFilename(' Revenue / Q2 ')).toBe('revenue-q2')
  })
})
