import { MongoClient, type Db, type Document, type Sort } from 'mongodb'
import type {
  ConnectorInterface,
  SchemaContext,
  CollectionSchema,
  FieldSchema,
  QueryResult,
  RelationEdge,
} from '@erp-copilot/types'

export interface MongoConnectorOptions {
  maxTimeMs?: number
  maxRows?: number
  includeSampleValues?: boolean
}

const DEFAULT_OPTIONS: Required<MongoConnectorOptions> = {
  maxTimeMs: 10_000,
  maxRows: 200,
  includeSampleValues: false,
}

type MongoReadQuery = {
  collection: string
  filter?: Record<string, unknown>
  projection?: Record<string, unknown>
  sort?: Record<string, unknown>
  limit?: number
  aggregate?: Document[]
}

function isLikelyObjectId(value: unknown): boolean {
  if (typeof value !== 'string') return false
  return /^[a-fA-F0-9]{24}$/.test(value)
}

function toSingular(name: string): string {
  // intentionally simple, schema canvas is best-effort for Mongo
  if (name.endsWith('ies') && name.length > 3) return `${name.slice(0, -3)}y`
  if (name.endsWith('ses') && name.length > 3) return name.slice(0, -2) // e.g. addresses -> address
  if (name.endsWith('s') && name.length > 1) return name.slice(0, -1)
  return name
}

function toPlural(name: string): string {
  if (name.endsWith('y') && name.length > 1) return `${name.slice(0, -1)}ies`
  // pluralize common english endings: class -> classes, box -> boxes, match -> matches
  if (/(s|x|z|ch|sh)$/i.test(name)) return `${name}es`
  return `${name}s`
}

function normalizeIdentifier(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
}

function stripIdSuffix(fieldName: string): { base: string; isArrayHint: boolean } | null {
  const n = normalizeIdentifier(fieldName)

  // common patterns: customerId, customer_id, customer_ids, customerIds
  const match = /^(.*?)(?:_?ids?|_?id)$/.exec(n)
  if (!match) return null

  const base = match[1] ?? ''
  if (!base) return null

  const isArrayHint = /_?ids$/.test(n)
  return { base, isArrayHint }
}

export function inferRelations(schema: SchemaContext): RelationEdge[] {
  const collections = schema.collections.map((c) => c.name)
  const byNormalized = new Map<string, string>()

  for (const c of collections) {
    byNormalized.set(normalizeIdentifier(c), c)
    byNormalized.set(normalizeIdentifier(toSingular(c)), c)
    byNormalized.set(normalizeIdentifier(toPlural(c)), c)
  }

  const relations: RelationEdge[] = []

  for (const col of schema.collections) {
    for (const field of col.fields) {
      const idParts = stripIdSuffix(field.name)
      if (!idParts) continue

      const base = idParts.base
      const candidates = [base, toPlural(base), toSingular(base), `${base}s`].map(
        normalizeIdentifier,
      )

      let target: string | undefined
      let reason = 'fieldNameMatch'
      let confidence = 0.5

      for (const cand of candidates) {
        const resolved = byNormalized.get(cand)
        if (resolved) {
          target = resolved
          confidence = 0.85
          reason = cand === normalizeIdentifier(base) ? 'fieldNameMatch' : 'pluralizationGuess'
          break
        }
      }

      if (!target) continue

      const sampleLooksLikeOid = isLikelyObjectId(field.sample)
      if (sampleLooksLikeOid) {
        confidence = Math.min(0.95, confidence + 0.1)
        reason = `${reason}+objectIdSample`
      }

      relations.push({
        from: col.name,
        fromField: field.name,
        to: target,
        kind: 'inferred',
        confidence,
        reason,
      })
    }
  }

  return relations
}

export class MongoConnector implements ConnectorInterface {
  private client: MongoClient
  private db: Db | null = null
  private readonly uri: string
  private readonly dbName: string
  private readonly options: Required<MongoConnectorOptions>

  constructor(uri: string, dbName: string, options: MongoConnectorOptions = {}) {
    this.uri = uri
    this.dbName = dbName
    this.options = { ...DEFAULT_OPTIONS, ...options }
    this.client = new MongoClient(uri)
  }

  async connect(): Promise<void> {
    await this.client.connect()
    this.db = this.client.db(this.dbName)
  }

  async disconnect(): Promise<void> {
    await this.client.close()
    this.db = null
  }

  async ping(): Promise<boolean> {
    try {
      await this.client.db('admin').command({ ping: 1 })
      return true
    } catch {
      return false
    }
  }

  async getSchemaContext(): Promise<SchemaContext> {
    if (!this.db) throw new Error('Not connected. Call connect() first.')

    const collectionInfos = await this.db.listCollections().toArray()
    const collections: CollectionSchema[] = []

    for (const info of collectionInfos) {
      const col = this.db.collection(info.name)
      const estimatedCount = await col.estimatedDocumentCount()

      // Sample up to 20 docs to infer field types
      const samples = await col.find({}).limit(20).maxTimeMS(this.options.maxTimeMs).toArray()
      const fields = this.inferFields(samples)

      collections.push({ name: info.name, fields, estimatedCount })
    }

    return {
      dbType: 'mongodb',
      dbName: this.dbName,
      collections,
      generatedAt: new Date(),
    }
  }

  async executeQuery(queryJson: string): Promise<QueryResult> {
    if (!this.db) throw new Error('Not connected. Call connect() first.')

    const start = Date.now()

    // Query format: { "collection": "orders", "filter": {...}, "limit": 50 }
    // OR { "collection": "orders", "aggregate": [ { "$match": ... }, ... ] }
    const parsed = this.parseReadOnlyQuery(queryJson)

    const col = this.db.collection(parsed.collection)

    if (parsed.aggregate && Array.isArray(parsed.aggregate)) {
      const maxRows = this.options.maxRows
      const pipeline = parsed.aggregate.map((stage) => {
        if (!('$limit' in stage)) return stage
        const limit: unknown = (stage as Record<string, unknown>)['$limit']
        if (typeof limit !== 'number' || !Number.isFinite(limit) || limit < 1) {
          throw new Error('MongoDB $limit must be a positive number.')
        }
        return { ...stage, $limit: Math.min(Math.floor(limit), maxRows) }
      })
      const hasLimit = pipeline.some((stage) => '$limit' in stage)
      if (!hasLimit) {
        pipeline.push({ $limit: maxRows })
      }
      const rows = await col
        .aggregate(pipeline, { allowDiskUse: false, maxTimeMS: this.options.maxTimeMs })
        .toArray()
      const capped = rows.slice(0, maxRows)
      return {
        rows: capped.map(({ _id, ...rest }) => ({ id: String(_id), ...rest })),
        rowCount: capped.length,
        executionTimeMs: Date.now() - start,
        queryRan: queryJson,
      }
    }

    const findOptions = parsed.projection
      ? { projection: parsed.projection as Document }
      : undefined
    const sortSpec = (parsed.sort ?? {}) as unknown as Sort

    const rows = await col
      .find(parsed.filter ?? {}, findOptions)
      .sort(sortSpec)
      .limit(Math.min(parsed.limit ?? this.options.maxRows, this.options.maxRows))
      .maxTimeMS(this.options.maxTimeMs)
      .toArray()

    return {
      rows: rows.map(({ _id, ...rest }) => ({ id: String(_id), ...rest })),
      rowCount: rows.length,
      executionTimeMs: Date.now() - start,
      queryRan: queryJson,
    }
  }

  private parseReadOnlyQuery(queryJson: string): MongoReadQuery {
    const value: unknown = JSON.parse(queryJson)
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('MongoDB query must be an object.')
    }

    const parsed = value as MongoReadQuery
    if (typeof parsed.collection !== 'string' || !parsed.collection.trim()) {
      throw new Error('MongoDB query must include a collection name.')
    }

    const allowed = new Set(['collection', 'filter', 'projection', 'sort', 'limit', 'aggregate'])
    for (const key of Object.keys(value)) {
      if (!allowed.has(key)) throw new Error(`Blocked MongoDB query key: ${key}`)
    }

    if (parsed.aggregate !== undefined) {
      if (!Array.isArray(parsed.aggregate) || parsed.aggregate.length === 0) {
        throw new Error('MongoDB aggregate must be a non-empty pipeline array.')
      }
      if (
        parsed.filter !== undefined ||
        parsed.projection !== undefined ||
        parsed.sort !== undefined ||
        parsed.limit !== undefined
      ) {
        throw new Error('MongoDB aggregate queries cannot include find options.')
      }
      if (parsed.aggregate.length > 30) {
        throw new Error('MongoDB aggregate pipeline has too many stages.')
      }
    } else if (
      parsed.limit !== undefined &&
      (typeof parsed.limit !== 'number' || !Number.isFinite(parsed.limit) || parsed.limit < 1)
    ) {
      throw new Error('MongoDB query limit must be a positive number.')
    }

    this.assertNoDangerousOperators(value)
    return parsed
  }

  private assertNoDangerousOperators(value: unknown): void {
    if (Array.isArray(value)) {
      value.forEach((item) => {
        this.assertNoDangerousOperators(item)
      })
      return
    }
    if (!value || typeof value !== 'object') return

    const blocked = new Set(['$out', '$merge', '$where', '$function', '$accumulator'])
    for (const [key, nested] of Object.entries(value)) {
      if (blocked.has(key)) throw new Error(`Blocked MongoDB operator: ${key}`)
      this.assertNoDangerousOperators(nested)
    }
  }

  private inferFields(docs: Record<string, unknown>[]): FieldSchema[] {
    const fieldMap = new Map<string, { types: Set<string>; samples: unknown[] }>()

    for (const doc of docs) {
      for (const [key, value] of Object.entries(doc)) {
        if (key === '_id') continue
        if (!fieldMap.has(key)) fieldMap.set(key, { types: new Set(), samples: [] })
        const entry = fieldMap.get(key)
        if (!entry) continue
        entry.types.add(this.inferType(value))
        if (entry.samples.length < 3) entry.samples.push(value)
      }
    }

    return Array.from(fieldMap.entries()).map(([name, { types, samples }]) => ({
      name,
      type: types.size === 1 ? ([...types][0] ?? 'mixed') : 'mixed',
      nullable: types.has('null'),
      ...(this.options.includeSampleValues ? { sample: samples[0] } : {}),
    }))
  }

  private inferType(value: unknown): string {
    if (value === null || value === undefined) return 'null'
    if (value instanceof Date) return 'date'
    if (Array.isArray(value)) return 'array'
    if (typeof value === 'object') return 'object'
    return typeof value
  }
}
