import assert from 'node:assert/strict'
import { AiCore } from '@erp-copilot/ai-core'
import type { LLMProvider } from '@erp-copilot/ai-core'
import type { ConnectorInterface, SchemaContext } from '@erp-copilot/types'

const expectedQuery = "SELECT SUM(amount) AS paid_revenue FROM invoices WHERE status = 'paid'"

const schema: SchemaContext = {
  dbType: 'postgresql',
  dbName: 'mvp_smoke',
  generatedAt: new Date('2026-01-01T00:00:00.000Z'),
  collections: [
    {
      name: 'invoices',
      estimatedCount: 2,
      fields: [
        { name: 'amount', type: 'numeric', nullable: false },
        { name: 'status', type: 'text', nullable: false },
      ],
    },
  ],
}

const provider: LLMProvider = {
  name: 'deterministic-smoke-provider',
  model: 'fixed-response-v1',
  complete: () =>
    Promise.resolve({
      text: JSON.stringify({
        query: expectedQuery,
        explanation: 'Paid revenue is calculated from paid invoices.',
        module: 'finance',
      }),
      model: 'fixed-response-v1',
      provider: 'deterministic-smoke-provider',
    }),
}

const connector: ConnectorInterface = {
  connect: () => Promise.resolve(),
  disconnect: () => Promise.resolve(),
  ping: () => Promise.resolve(true),
  getSchemaContext: () => Promise.resolve(schema),
  executeQuery: (query) => {
    assert.equal(query, expectedQuery)
    return Promise.resolve({
      rows: [{ paid_revenue: 125_000 }],
      rowCount: 1,
      executionTimeMs: 1,
      queryRan: query,
    })
  },
}

async function run(): Promise<void> {
  const ai = new AiCore(provider)
  const result = await ai.ask('What is our total paid revenue?', connector)

  assert.equal(result.queryRan, expectedQuery)
  assert.equal(result.rowCount, 1)
  assert.deepEqual(result.rows, [{ paid_revenue: 125_000 }])
  assert.equal(result.module, 'finance')
  assert.equal(result.visualizationType, 'metric')

  console.log('MVP smoke test passed: question -> validated SQL -> result -> visualization')
}

void run()
