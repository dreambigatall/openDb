import { describe, it, expect, vi, beforeEach } from 'vitest'
import { AiCore } from './AiCore.js'
import { createProvider } from './providers/index.js'
import type { ConnectorInterface, SchemaContext, QueryResult } from '@erp-copilot/types'

const mockSchema: SchemaContext = {
  dbType: 'postgresql',
  dbName: 'erp_test',
  generatedAt: new Date(),
  collections: [
    {
      name: 'orders',
      estimatedCount: 120,
      fields: [
        { name: 'id', type: 'integer', nullable: false, sample: 1 },
        { name: 'total', type: 'numeric', nullable: true, sample: '99.99' },
        { name: 'status', type: 'varchar', nullable: true, sample: 'paid' },
      ],
    },
  ],
}

const mockQueryResult: QueryResult = {
  rows: [{ id: 1, total: '250.00', status: 'paid' }],
  rowCount: 1,
  executionTimeMs: 12,
  queryRan: 'SELECT id, total, status FROM orders LIMIT 100',
}

const mockConnector: ConnectorInterface = {
  connect: vi.fn().mockResolvedValue(undefined),
  disconnect: vi.fn().mockResolvedValue(undefined),
  ping: vi.fn().mockResolvedValue(true),
  getSchemaContext: vi.fn().mockResolvedValue(mockSchema),
  executeQuery: vi.fn().mockResolvedValue(mockQueryResult),
}

const mockLLMResponse = {
  text: JSON.stringify({
    query: 'SELECT id, total, status FROM orders LIMIT 100',
    explanation: 'Fetches orders with their totals and status.',
    module: 'finance',
    assumptions: ['Paid means status = paid'],
  }),
  model: 'test-model',
  provider: 'test-provider',
}

// Mock provider — implements LLMProvider interface directly
const mockProvider = {
  name: 'mock',
  model: 'mock-model',
  complete: vi.fn().mockResolvedValue(mockLLMResponse),
}

describe('AiCore', () => {
  let aiCore: AiCore

  beforeEach(() => {
    vi.clearAllMocks()
    aiCore = new AiCore(mockProvider)
  })

  it('returns rows when provider returns a valid query', async () => {
    const result = await aiCore.ask('Show me paid orders', mockConnector, mockSchema)
    expect(result.rows.length).toBeGreaterThan(0)
    expect(result.rowCount).toBe(1)
    expect(result.provider).toBe('mock')
    expect(result.model).toBe('mock-model')
    expect(result.responseMode).toBe('database_answer')
    expect(result.assumptions).toEqual(['Paid means status = paid'])
    expect(result.explanation).toBe('The database returned id: 1, total: 250.00, status: paid.')
  })

  it('calls connector.executeQuery with the AI-generated query', async () => {
    await aiCore.ask('Show me paid orders', mockConnector, mockSchema)
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(mockConnector.executeQuery).toHaveBeenCalledWith(
      'SELECT id, total, status FROM orders LIMIT 100',
    )
  })

  it('includes provider and model in result', async () => {
    const result = await aiCore.ask('Show me orders', mockConnector, mockSchema)
    expect(result.provider).toBe('mock')
    expect(result.model).toBe('mock-model')
  })

  it('calls getSchemaContext when schema not provided', async () => {
    await aiCore.ask('Show me orders', mockConnector)
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(mockConnector.getSchemaContext).toHaveBeenCalledOnce()
  })

  it('skips getSchemaContext when schema is provided', async () => {
    await aiCore.ask('Show me orders', mockConnector, mockSchema)
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(mockConnector.getSchemaContext).not.toHaveBeenCalled()
  })

  it('handles null query gracefully', async () => {
    mockProvider.complete.mockResolvedValueOnce({
      ...mockLLMResponse,
      text: JSON.stringify({
        query: null,
        explanation: 'No payroll data in schema.',
        module: 'hr',
      }),
    })
    const result = await aiCore.ask('Show payroll', mockConnector, mockSchema)
    expect(result.rows).toHaveLength(0)
    expect(result.queryRan).toBe('')
    expect(result.responseMode).toBe('clarification_required')
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(mockConnector.executeQuery).not.toHaveBeenCalled()
  })

  it('returns general help without executing a query', async () => {
    mockProvider.complete.mockResolvedValueOnce({
      ...mockLLMResponse,
      text: JSON.stringify({
        query: null,
        explanation: 'Use the Ask box to query your ERP data.',
        module: 'general',
        responseMode: 'general_help',
      }),
    })

    const result = await aiCore.ask('How do I use this copilot?', mockConnector, mockSchema)

    expect(result.responseMode).toBe('general_help')
    expect(result.explanation).toContain('Ask box')
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(mockConnector.executeQuery).not.toHaveBeenCalled()
  })

  it('fails explicitly after two malformed model responses', async () => {
    mockProvider.complete.mockResolvedValue({
      ...mockLLMResponse,
      text: 'not valid JSON',
    })

    await expect(aiCore.ask('Show me orders', mockConnector, mockSchema)).rejects.toThrow(
      'Model returned invalid JSON twice.',
    )
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(mockConnector.executeQuery).not.toHaveBeenCalled()
  })
})

const mongoSchema: SchemaContext = {
  dbType: 'mongodb',
  dbName: 'erp_test',
  generatedAt: new Date(),
  collections: [
    {
      name: 'employees',
      estimatedCount: 50,
      fields: [
        { name: 'name', type: 'string', nullable: false, sample: 'Ada' },
        { name: 'salary', type: 'number', nullable: true, sample: 80000 },
      ],
    },
  ],
}

const aggregateQueryResult: QueryResult = {
  rows: [{ id: 'null', total_salary: 420000 }],
  rowCount: 1,
  executionTimeMs: 5,
  queryRan: '{}',
}

describe('AiCore MongoDB', () => {
  let aiCore: AiCore
  const mongoConnector: ConnectorInterface = {
    connect: vi.fn().mockResolvedValue(undefined),
    disconnect: vi.fn().mockResolvedValue(undefined),
    ping: vi.fn().mockResolvedValue(true),
    getSchemaContext: vi.fn().mockResolvedValue(mongoSchema),
    executeQuery: vi.fn().mockResolvedValue(aggregateQueryResult),
  }

  beforeEach(() => {
    vi.clearAllMocks()
    // eslint-disable-next-line @typescript-eslint/unbound-method
    ;(mongoConnector.executeQuery as ReturnType<typeof vi.fn>).mockResolvedValue(
      aggregateQueryResult,
    )
    aiCore = new AiCore(mockProvider)
    mockProvider.complete.mockResolvedValue({
      text: JSON.stringify({
        query: {
          collection: 'employees',
          aggregate: [{ $group: { _id: null, total_salary: { $sum: '$salary' } } }],
        },
        explanation: 'Total payroll.',
        module: 'hr',
      }),
      model: 'test-model',
      provider: 'test-provider',
    })
  })

  it('passes validated aggregate query to executeQuery', async () => {
    const result = await aiCore.ask('What is the total salary?', mongoConnector, mongoSchema)
    expect(result.rows).toHaveLength(1)
    expect(result.visualizationType).toBe('metric')
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(mongoConnector.executeQuery).toHaveBeenCalledWith(
      JSON.stringify({
        collection: 'employees',
        aggregate: [{ $group: { _id: null, total_salary: { $sum: '$salary' } } }],
      }),
    )
  })

  it('rejects aggregate combined with find keys', async () => {
    mockProvider.complete.mockResolvedValueOnce({
      text: JSON.stringify({
        query: {
          collection: 'employees',
          filter: {},
          aggregate: [{ $group: { _id: null, total_salary: { $sum: '$salary' } } }],
        },
        explanation: 'bad',
        module: 'hr',
      }),
      model: 'test-model',
      provider: 'test-provider',
    })
    await expect(aiCore.ask('Total salary', mongoConnector, mongoSchema)).rejects.toThrow(
      /cannot include "filter"/,
    )
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(mongoConnector.executeQuery).not.toHaveBeenCalled()
  })

  it('rejects $out in aggregation pipeline', async () => {
    mockProvider.complete.mockResolvedValueOnce({
      text: JSON.stringify({
        query: {
          collection: 'employees',
          aggregate: [{ $out: 'stolen' }],
        },
        explanation: 'bad',
        module: 'hr',
      }),
      model: 'test-model',
      provider: 'test-provider',
    })
    await expect(aiCore.ask('Total salary', mongoConnector, mongoSchema)).rejects.toThrow(/\$out/)
  })
})

describe('createProvider factory', () => {
  it('creates a ClaudeProvider', () => {
    const provider = createProvider({ provider: 'claude', apiKey: 'test' })
    expect(provider.name).toBe('claude')
  })

  it('creates an OpenAIProvider', () => {
    const provider = createProvider({ provider: 'openai', apiKey: 'test' })
    expect(provider.name).toBe('openai')
  })

  it('creates a GeminiProvider', () => {
    const provider = createProvider({ provider: 'gemini', apiKey: 'test' })
    expect(provider.name).toBe('gemini')
  })

  it('creates a GrokProvider', () => {
    const provider = createProvider({ provider: 'grok', apiKey: 'test' })
    expect(provider.name).toBe('grok')
  })

  it('throws on unknown provider', () => {
    expect(() =>
      // We intentionally pass an invalid provider to assert error handling.
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
      createProvider({ provider: 'unknown' as unknown as never, apiKey: 'test' }),
    ).toThrow('Unknown provider: unknown')
  })
})
