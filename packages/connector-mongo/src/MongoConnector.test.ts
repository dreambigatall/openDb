import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MongoConnector, inferRelations } from './MongoConnector.js'
import type { SchemaContext } from '@erp-copilot/types'

const mockToArray = vi.fn().mockResolvedValue([
  { _id: 'id1', name: 'Acme Corp', revenue: 50000, createdAt: new Date() },
  { _id: 'id2', name: 'Beta Ltd', revenue: 30000, createdAt: new Date() },
])

const mockFindLimit = vi.fn().mockReturnThis()
const mockFindSort = vi.fn().mockReturnThis()
const mockFindMaxTimeMS = vi.fn().mockReturnThis()
const mockFind = vi.fn().mockReturnValue({
  limit: mockFindLimit,
  sort: mockFindSort,
  maxTimeMS: mockFindMaxTimeMS,
  toArray: mockToArray,
})

const mockAggregateToArray = vi.fn().mockResolvedValue([{ _id: null, total_salary: 150000 }])
const mockAggregate = vi.fn().mockReturnValue({
  toArray: mockAggregateToArray,
})

const mockCollection = vi.fn().mockReturnValue({
  find: mockFind,
  aggregate: mockAggregate,
  estimatedDocumentCount: vi.fn().mockResolvedValue(2),
})

const mockDb = {
  collection: mockCollection,
  listCollections: vi.fn().mockReturnValue({
    toArray: vi.fn().mockResolvedValue([{ name: 'customers' }]),
  }),
  command: vi.fn().mockResolvedValue({ ok: 1 }),
}

vi.mock('mongodb', () => ({
  MongoClient: vi.fn().mockImplementation(() => ({
    connect: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    db: vi.fn().mockReturnValue(mockDb),
  })),
}))

describe('MongoConnector', () => {
  let connector: MongoConnector

  beforeEach(() => {
    vi.clearAllMocks()
    connector = new MongoConnector('mongodb://localhost:27017', 'erp_test')
  })

  it('connects without throwing', async () => {
    await expect(connector.connect()).resolves.not.toThrow()
  })

  it('getSchemaContext returns correct shape', async () => {
    await connector.connect()
    const ctx = await connector.getSchemaContext()

    expect(ctx.dbType).toBe('mongodb')
    expect(ctx.dbName).toBe('erp_test')
    expect(ctx.collections).toHaveLength(1)
    expect(ctx.collections[0]?.name).toBe('customers')
    expect(ctx.collections[0]?.fields.length).toBeGreaterThan(0)
  })

  it('infers field types from sample docs', async () => {
    await connector.connect()
    const ctx = await connector.getSchemaContext()
    const fields = ctx.collections[0]?.fields ?? []
    const nameField = fields.find((f) => f.name === 'name')
    expect(nameField?.type).toBe('string')
    expect(nameField?.sample).toBeUndefined()
  })

  it('only exposes sample values when explicitly enabled', async () => {
    connector = new MongoConnector('mongodb://localhost:27017', 'erp_test', {
      includeSampleValues: true,
    })
    await connector.connect()
    const ctx = await connector.getSchemaContext()
    const nameField = ctx.collections[0]?.fields.find((field) => field.name === 'name')
    expect(nameField?.sample).toBe('Acme Corp')
  })

  it('executeQuery returns rows', async () => {
    await connector.connect()
    const result = await connector.executeQuery(
      JSON.stringify({ collection: 'customers', filter: {}, limit: 10 }),
    )
    expect(result.rows.length).toBeGreaterThan(0)
    expect(result.rowCount).toBeGreaterThan(0)
    expect(mockFindLimit).toHaveBeenCalledWith(10)
    expect(mockFindMaxTimeMS).toHaveBeenCalledWith(10_000)
  })

  it('executeQuery runs aggregation pipeline when aggregate key is set', async () => {
    await connector.connect()
    const q = JSON.stringify({
      collection: 'employees',
      aggregate: [{ $group: { _id: null, total_salary: { $sum: '$salary' } } }],
    })
    const result = await connector.executeQuery(q)
    expect(mockAggregate).toHaveBeenCalled()
    const firstCall = mockAggregate.mock.calls[0] as unknown[] | undefined
    const pipelineArg: unknown = firstCall?.[0]
    const optionsArg: unknown = firstCall?.[1]
    expect(Array.isArray(pipelineArg)).toBe(true)
    expect(
      Array.isArray(pipelineArg) &&
        pipelineArg.some(
          (stage: unknown) =>
            typeof stage === 'object' &&
            stage !== null &&
            '$limit' in stage &&
            stage.$limit === 200,
        ),
    ).toBe(true)
    expect(optionsArg).toEqual({ allowDiskUse: false, maxTimeMS: 10_000 })
    expect(result.rows[0]).toMatchObject({ total_salary: 150000 })
    expect(result.rowCount).toBe(1)
  })

  it('caps find limits at the connector maximum', async () => {
    connector = new MongoConnector('mongodb://localhost:27017', 'erp_test', { maxRows: 50 })
    await connector.connect()
    await connector.executeQuery(JSON.stringify({ collection: 'customers', limit: 5_000 }))
    expect(mockFindLimit).toHaveBeenCalledWith(50)
  })

  it('blocks write stages and server-side JavaScript operators', async () => {
    await connector.connect()
    await expect(
      connector.executeQuery(
        JSON.stringify({ collection: 'customers', aggregate: [{ $out: 'exfiltrated' }] }),
      ),
    ).rejects.toThrow('Blocked MongoDB operator: $out')
    await expect(
      connector.executeQuery(
        JSON.stringify({ collection: 'customers', filter: { $where: 'sleep(1000)' } }),
      ),
    ).rejects.toThrow('Blocked MongoDB operator: $where')
  })

  it('rejects unknown top-level keys and mixed aggregate/find shapes', async () => {
    await connector.connect()
    await expect(
      connector.executeQuery(JSON.stringify({ collection: 'customers', deleteMany: {} })),
    ).rejects.toThrow('Blocked MongoDB query key: deleteMany')
    await expect(
      connector.executeQuery(
        JSON.stringify({ collection: 'customers', filter: {}, aggregate: [{ $match: {} }] }),
      ),
    ).rejects.toThrow('MongoDB aggregate queries cannot include find options.')
  })

  it('ping returns true when DB is reachable', async () => {
    await connector.connect()
    const result = await connector.ping()
    expect(result).toBe(true)
  })

  it('inferRelations creates inferred edges from *Id fields', () => {
    const schema: SchemaContext = {
      dbType: 'mongodb',
      dbName: 'erp_test',
      generatedAt: new Date(),
      collections: [
        {
          name: 'customers',
          estimatedCount: 1,
          fields: [{ name: 'name', type: 'string', nullable: true }],
        },
        {
          name: 'orders',
          estimatedCount: 1,
          fields: [
            {
              name: 'customerId',
              type: 'string',
              nullable: true,
              sample: '507f1f77bcf86cd799439011',
            },
            { name: 'total', type: 'number', nullable: true },
          ],
        },
      ],
    }

    const rels = inferRelations(schema)
    expect(rels.length).toBe(1)
    expect(rels[0]).toMatchObject({
      from: 'orders',
      fromField: 'customerId',
      to: 'customers',
      kind: 'inferred',
    })
    expect(rels[0]?.confidence).toBeGreaterThanOrEqual(0.85)
    expect(rels[0]?.reason).toContain('objectIdSample')
  })

  it('inferRelations pluralizes classId -> classes', () => {
    const schema: SchemaContext = {
      dbType: 'mongodb',
      dbName: 'erp_test',
      generatedAt: new Date(),
      collections: [
        {
          name: 'classes',
          estimatedCount: 1,
          fields: [{ name: 'name', type: 'string', nullable: true }],
        },
        {
          name: 'users',
          estimatedCount: 1,
          fields: [
            {
              name: 'classId',
              type: 'string',
              nullable: true,
              sample: '507f1f77bcf86cd799439011',
            },
          ],
        },
      ],
    }

    const rels = inferRelations(schema)
    expect(rels).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          from: 'users',
          fromField: 'classId',
          to: 'classes',
          kind: 'inferred',
        }),
      ]),
    )
  })
})
