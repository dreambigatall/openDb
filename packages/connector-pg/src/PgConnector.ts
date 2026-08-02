import { Pool, type PoolClient } from 'pg'
import type {
  ConnectorInterface,
  SchemaContext,
  CollectionSchema,
  FieldSchema,
  QueryResult,
  RelationEdge,
} from '@erp-copilot/types'

export interface PgConnectorOptions {
  statementTimeoutMs?: number
  lockTimeoutMs?: number
  maxRows?: number
  includeSampleValues?: boolean
}

const DEFAULT_OPTIONS: Required<PgConnectorOptions> = {
  statementTimeoutMs: 10_000,
  lockTimeoutMs: 2_000,
  maxRows: 200,
  includeSampleValues: false,
}

export class PgConnector implements ConnectorInterface {
  private pool: Pool
  private readonly dbName: string
  private readonly options: Required<PgConnectorOptions>

  constructor(connectionString: string, options: PgConnectorOptions = {}) {
    this.pool = new Pool({ connectionString })
    this.options = { ...DEFAULT_OPTIONS, ...options }
    // Extract DB name from connection string
    this.dbName = new URL(connectionString).pathname.replace('/', '')
  }

  async connect(): Promise<void> {
    // Pool connects lazily — just verify with a ping
    await this.ping()
  }

  async disconnect(): Promise<void> {
    await this.pool.end()
  }

  async ping(): Promise<boolean> {
    try {
      await this.pool.query('SELECT 1')
      return true
    } catch {
      return false
    }
  }

  async getSchemaContext(): Promise<SchemaContext> {
    // Get all user tables (exclude pg system schemas)
    const tablesResult = await this.pool.query<{ table_name: string; row_estimate: string }>(`
      SELECT
        t.table_name,
        COALESCE(s.n_live_tup, 0)::text AS row_estimate
      FROM information_schema.tables t
      LEFT JOIN pg_stat_user_tables s ON s.relname = t.table_name
      WHERE t.table_schema = 'public'
        AND t.table_type = 'BASE TABLE'
      ORDER BY t.table_name
    `)

    const collections: CollectionSchema[] = []

    for (const row of tablesResult.rows) {
      const fields = await this.getTableFields(row.table_name)
      collections.push({
        name: row.table_name,
        fields,
        estimatedCount: parseInt(row.row_estimate, 10),
      })
    }

    return {
      dbType: 'postgresql',
      dbName: this.dbName,
      collections,
      generatedAt: new Date(),
    }
  }

  async getForeignKeys(): Promise<RelationEdge[]> {
    const result = await this.pool.query<{
      from_table: string
      from_column: string
      to_table: string
      to_column: string
      constraint_name: string
    }>(`
      SELECT
        tc.table_name AS from_table,
        kcu.column_name AS from_column,
        ccu.table_name AS to_table,
        ccu.column_name AS to_column,
        tc.constraint_name AS constraint_name
      FROM information_schema.table_constraints AS tc
      JOIN information_schema.key_column_usage AS kcu
        ON tc.constraint_name = kcu.constraint_name
       AND tc.table_schema = kcu.table_schema
      JOIN information_schema.constraint_column_usage AS ccu
        ON ccu.constraint_name = tc.constraint_name
       AND ccu.table_schema = tc.table_schema
      WHERE tc.constraint_type = 'FOREIGN KEY'
        AND tc.table_schema = 'public'
      ORDER BY tc.table_name, tc.constraint_name, kcu.ordinal_position
    `)

    return result.rows.map((row) => ({
      from: row.from_table,
      fromField: row.from_column,
      to: row.to_table,
      toField: row.to_column,
      kind: 'foreign_key',
      confidence: 1,
      reason: row.constraint_name,
    }))
  }

  async executeQuery(sql: string): Promise<QueryResult> {
    const statement = this.validateReadOnlyStatement(sql)
    const client = await this.pool.connect()

    const start = Date.now()
    try {
      await client.query('BEGIN TRANSACTION READ ONLY')
      await this.configureTransaction(client)
      const fetchLimit = this.options.maxRows + 1
      const wrapped = `SELECT * FROM (${statement}) AS erp_copilot_result LIMIT ${String(fetchLimit)}`
      const result = await client.query<Record<string, unknown>>(wrapped)
      await client.query('COMMIT')
      const rows = result.rows.slice(0, this.options.maxRows)

      return {
        rows,
        rowCount: rows.length,
        executionTimeMs: Date.now() - start,
        queryRan: statement,
      }
    } catch (error) {
      try {
        await client.query('ROLLBACK')
      } catch {
        // Preserve the original query error if rollback also fails.
      }
      throw error
    } finally {
      client.release()
    }
  }

  private validateReadOnlyStatement(sql: string): string {
    const statement = sql.trim().replace(/;\s*$/, '')
    const normalized = statement.toLowerCase()
    if (!/^(select|with)\b/.test(normalized)) {
      throw new Error('Only SELECT queries are permitted.')
    }
    if (statement.split(';').some((part, index) => index > 0 && part.trim())) {
      throw new Error('Only one SQL statement is permitted.')
    }
    if (
      /\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|copy|call|do)\b/i.test(
        statement,
      ) ||
      /\bselect\s+into\b|\bfor\s+(update|share)\b/i.test(statement)
    ) {
      throw new Error('Only read-only SELECT queries are permitted.')
    }
    return statement
  }

  private async configureTransaction(client: PoolClient): Promise<void> {
    await client.query("SELECT set_config('statement_timeout', $1, true)", [
      String(this.options.statementTimeoutMs),
    ])
    await client.query("SELECT set_config('lock_timeout', $1, true)", [
      String(this.options.lockTimeoutMs),
    ])
  }

  private async getTableFields(tableName: string): Promise<FieldSchema[]> {
    const result = await this.pool.query<{
      column_name: string
      data_type: string
      is_nullable: string
    }>(
      `
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1
      ORDER BY ordinal_position
    `,
      [tableName],
    )

    // Get one sample row for context
    const sampleResult = await this.pool.query<Record<string, unknown>>(
      `SELECT * FROM "${tableName}" LIMIT 1`,
    )
    const sampleRow = sampleResult.rows[0] ?? {}

    return result.rows.map((col) => {
      // Access a value from the sample row in a controlled way.
      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      const sample: unknown = sampleRow[col.column_name]

      return {
        name: col.column_name,
        type: col.data_type,
        nullable: col.is_nullable === 'YES',
        ...(this.options.includeSampleValues ? { sample } : {}),
      }
    })
  }
}
