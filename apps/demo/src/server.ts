import express from 'express'
import cors from 'cors'
import type { ErrorRequestHandler, RequestHandler } from 'express'
import {
  buildFeaturePlanPrompt,
  parseFeaturePlan,
  buildSchemaExplanationPrompt,
  parseSchemaExplanation,
} from '@erp-copilot/ai-core'
import type { RelationEdge } from '@erp-copilot/types'
import { randomUUID } from 'node:crypto'
import { createCopilotRuntime } from './copilotRuntime.js'

const { config, connector, provider, aiCore, getSchema, telemetry, toApiError } =
  createCopilotRuntime()

let databaseConnected = false
let databaseError: string | null = null
let connectionAttempt: Promise<void> | null = null

function publicDatabaseTarget(): {
  type: 'mongodb' | 'postgresql'
  database: string
  host: string
} {
  if (config.database.type === 'mongodb') {
    let host = 'configured MongoDB server'
    try {
      host = new URL(config.database.uri).host || host
    } catch {
      // Do not expose an invalid URI because it may contain credentials.
    }
    return { type: 'mongodb', database: config.database.dbName, host }
  }

  let database = 'configured database'
  let host = 'configured PostgreSQL server'
  try {
    const url = new URL(config.database.connectionString)
    database = url.pathname.replace(/^\//, '') || database
    host = url.host || host
  } catch {
    // Do not expose an invalid connection string because it may contain credentials.
  }
  return { type: 'postgresql', database, host }
}

async function connectDatabase(): Promise<void> {
  if (databaseConnected) return
  if (connectionAttempt) return connectionAttempt

  connectionAttempt = connector
    .connect()
    .then(async () => {
      const reachable = await connector.ping()
      if (!reachable) throw new Error('Database ping failed after connecting.')
      databaseConnected = true
      databaseError = null
    })
    .catch((error: unknown) => {
      databaseConnected = false
      databaseError =
        'Database connection failed. Check the server-side connection variables and restart the API.'
      throw error
    })
    .finally(() => {
      connectionAttempt = null
    })

  return connectionAttempt
}

const app = express()

function log(
  level: 'info' | 'warn' | 'error',
  event: string,
  details: Record<string, unknown> = {},
): void {
  const entry = JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    event,
    service: 'erp-copilot-api',
    environment: config.environment,
    ...details,
  })
  if (level === 'error') console.error(entry)
  else if (level === 'warn') console.warn(entry)
  else console.log(entry)
}

app.disable('x-powered-by')
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || config.corsOrigins.includes(origin)) {
        callback(null, true)
        return
      }
      callback(new Error('Origin is not allowed by CORS policy.'))
    },
    methods: ['GET', 'POST'],
  }),
)

const securityHeaders: RequestHandler = (_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
  next()
}
app.use(securityHeaders)

const requestLogger: RequestHandler = (req, res, next) => {
  const startedAt = performance.now()
  const requestId = req.header('x-request-id')?.slice(0, 100) || randomUUID()
  res.setHeader('X-Request-Id', requestId)
  res.on('finish', () => {
    log('info', 'request_completed', {
      requestId,
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs: Math.round(performance.now() - startedAt),
    })
  })
  next()
}
app.use(requestLogger)

const rateBuckets = new Map<string, { count: number; resetAt: number }>()
const rateLimiter: RequestHandler = (req, res, next) => {
  const now = Date.now()
  const key = req.ip || req.socket.remoteAddress || 'unknown-client'
  const current = rateBuckets.get(key)
  const bucket =
    !current || current.resetAt <= now
      ? { count: 0, resetAt: now + config.rateLimitWindowMs }
      : current
  bucket.count += 1
  rateBuckets.set(key, bucket)
  res.setHeader('RateLimit-Limit', String(config.rateLimitMaxRequests))
  res.setHeader(
    'RateLimit-Remaining',
    String(Math.max(0, config.rateLimitMaxRequests - bucket.count)),
  )
  if (bucket.count > config.rateLimitMaxRequests) {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests. Try again later.',
        responseMode: 'query_failed',
      },
    })
    return
  }
  next()
}
app.use(rateLimiter)
app.use(express.json({ limit: config.requestBodyLimit }))

// â”€â”€ Routes â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' })
})

app.get('/ready', (_req, res) => {
  const providerConfigured = Boolean(config.ai.apiKey)
  const ready = databaseConnected && providerConfigured
  res.status(ready ? 200 : 503).json({
    status: ready ? 'ready' : 'not_ready',
    checks: { database: databaseConnected, provider: providerConfigured },
  })
})

app.get('/api/setup/status', (_req, res) => {
  res.json({
    database: { ...publicDatabaseTarget(), connected: databaseConnected },
    provider: {
      name: config.ai.provider,
      model: provider.model,
      configured: Boolean(config.ai.apiKey),
    },
    ready: databaseConnected && Boolean(config.ai.apiKey),
    ...(databaseError ? { databaseError } : {}),
  })
})

app.post('/api/setup/test-connection', (_req, res) => {
  void connectDatabase()
    .then(() => getSchema())
    .then((schema) => {
      res.json({
        connected: true,
        database: publicDatabaseTarget(),
        schema: {
          collections: schema.collections.length,
          fields: schema.collections.reduce(
            (total, collection) => total + collection.fields.length,
            0,
          ),
          estimatedRecords: schema.collections.reduce(
            (total, collection) => total + collection.estimatedCount,
            0,
          ),
        },
      })
    })
    .catch(() => {
      res.status(503).json({
        error: {
          code: 'DATABASE_UNAVAILABLE',
          message: 'Could not connect to the configured database.',
          hint: 'Check the server-side connection variables, network access, and database permissions.',
          responseMode: 'query_failed',
        },
      })
    })
})

app.get('/api/metrics', (_req, res) => {
  const total = telemetry.totalRequests || 1
  res.json({
    ...telemetry,
    parseFailureRate: telemetry.parseRetryRequests / total,
    queryFailureRate: telemetry.failedRequests / total,
    avgLatencyMs: telemetry.totalLatencyMs / total,
    avgExecutionTimeMs: telemetry.totalExecutionTimeMs / total,
    avgInputTokens: telemetry.totalInputTokens / total,
    avgOutputTokens: telemetry.totalOutputTokens / total,
    promptVersion: config.ai.promptVersion,
    schemaCollectionCap: config.ai.maxSchemaCollections,
    maxQueryRows: config.safety.maxRows,
    queryTimeoutMs: config.safety.queryTimeoutMs,
    schemaSamplesEnabled: config.safety.includeSampleValues,
  })
})

app.get('/api/schema', (_req, res) => {
  void getSchema()
    .then((schema) => {
      res.json(schema)
    })
    .catch((err: unknown) => {
      res.status(500).json({ error: toApiError(err) })
    })
})

app.get('/api/schema-graph', (_req, res) => {
  void getSchema()
    .then(async (schema) => {
      let relations: unknown[] = []

      if (schema.dbType === 'postgresql') {
        const maybe = connector as unknown as { getForeignKeys?: () => Promise<unknown[]> }
        if (typeof maybe.getForeignKeys === 'function') {
          relations = await maybe.getForeignKeys()
        }
      } else {
        const mongo = (await import('@erp-copilot/connector-mongo')) as unknown as {
          inferRelations?: (s: typeof schema) => unknown[]
        }
        relations = typeof mongo.inferRelations === 'function' ? mongo.inferRelations(schema) : []
      }

      res.json({ schema, relations })
    })
    .catch((err: unknown) => {
      res.status(500).json({ error: toApiError(err) })
    })
})

// â”€â”€ Suggestions endpoint â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
interface Suggestion {
  question: string
  category: string
  description: string
}

function generateSuggestions(schema: Awaited<ReturnType<typeof getSchema>>): Suggestion[] {
  const collections = schema.collections
  const suggestions: Suggestion[] = []

  // Generate suggestions based on collection names
  for (const col of collections) {
    const name = col.name.toLowerCase()
    const pretty = col.name.replace(/([A-Z])/g, ' $1').trim()

    // Revenue/Finance related
    if (
      name.includes('invoice') ||
      name.includes('order') ||
      name.includes('payment') ||
      name.includes('revenue') ||
      name.includes('sale')
    ) {
      suggestions.push({
        question: `Show me total revenue from ${pretty.toLowerCase()}`,
        category: 'Finance',
        description: 'Get total revenue',
      })
      suggestions.push({
        question: `What are the top 10 ${pretty.toLowerCase()} by amount?`,
        category: 'Finance',
        description: 'Top records by value',
      })
      suggestions.push({
        question: `Show ${pretty.toLowerCase()} from the last 30 days`,
        category: 'Finance',
        description: 'Recent records',
      })
    }

    // Inventory/Products
    if (
      name.includes('product') ||
      name.includes('inventory') ||
      name.includes('stock') ||
      name.includes('item')
    ) {
      suggestions.push({
        question: `List all ${pretty.toLowerCase()}`,
        category: 'Inventory',
        description: 'Show all products',
      })
      suggestions.push({
        question: `Which ${pretty.toLowerCase()} has the lowest stock?`,
        category: 'Inventory',
        description: 'Low stock items',
      })
      suggestions.push({
        question: `Show ${pretty.toLowerCase()} inventory value`,
        category: 'Inventory',
        description: 'Total inventory value',
      })
    }

    // Customers/CRM
    if (
      name.includes('customer') ||
      name.includes('client') ||
      name.includes('contact') ||
      name.includes('lead')
    ) {
      suggestions.push({
        question: `How many ${pretty.toLowerCase()} do we have?`,
        category: 'CRM',
        description: 'Count all records',
      })
      suggestions.push({
        question: `Show me recent ${pretty.toLowerCase()}`,
        category: 'CRM',
        description: 'Recent additions',
      })
      suggestions.push({
        question: `List ${pretty.toLowerCase()} by location`,
        category: 'CRM',
        description: 'Group by location',
      })
    }

    // Employees/HR
    if (
      name.includes('employee') ||
      name.includes('staff') ||
      name.includes('department') ||
      name.includes('salary')
    ) {
      suggestions.push({
        question: `How many ${pretty.toLowerCase()} are there?`,
        category: 'HR',
        description: 'Employee count',
      })
      suggestions.push({
        question: `Show ${pretty.toLowerCase()} by department`,
        category: 'HR',
        description: 'Group by department',
      })
      suggestions.push({
        question: `What is the average salary for ${pretty.toLowerCase()}?`,
        category: 'HR',
        description: 'Salary statistics',
      })
    }

    // Generic suggestions
    if (suggestions.length < 15) {
      suggestions.push({
        question: `Show me all ${pretty.toLowerCase()}`,
        category: 'General',
        description: 'List all records',
      })
      suggestions.push({
        question: `How many ${pretty.toLowerCase()} exist?`,
        category: 'General',
        description: 'Count records',
      })
    }
  }

  // Add some universal analytics
  suggestions.push({
    question: 'Show me the most recent data across all tables',
    category: 'General',
    description: 'Recent data overview',
  })
  suggestions.push({
    question: 'What data do we have in our database?',
    category: 'General',
    description: 'Database overview',
  })

  // Limit and deduplicate
  const unique = suggestions.slice(0, 20)
  return unique
}

function completeWithTimeout(systemPrompt: string, userPrompt: string, timeoutMs = 45000) {
  return Promise.race([
    provider.complete(systemPrompt, userPrompt),
    new Promise<never>((_resolve, reject) => {
      setTimeout(() => {
        reject(new Error('AI provider timed out while explaining the schema.'))
      }, timeoutMs)
    }),
  ])
}
app.post('/api/schema/explain', (req, res) => {
  const { entityName } = req.body as { entityName?: string }
  if (!entityName?.trim()) {
    res.status(400).json({ error: 'entityName is required' })
    return
  }

  void getSchema()
    .then(async (schema) => {
      const selectedName = entityName.trim()
      const selected = schema.collections.find((collection) => collection.name === selectedName)
      if (!selected) {
        res
          .status(404)
          .json({
            error: {
              code: 'ENTITY_NOT_FOUND',
              message: 'The selected table or collection was not found.',
            },
          })
        return null
      }

      let allRelations: unknown[] = []
      if (schema.dbType === 'postgresql') {
        const maybe = connector as unknown as { getForeignKeys?: () => Promise<unknown[]> }
        if (typeof maybe.getForeignKeys === 'function') allRelations = await maybe.getForeignKeys()
      } else {
        const mongo = (await import('@erp-copilot/connector-mongo')) as unknown as {
          inferRelations?: (s: typeof schema) => unknown[]
        }
        allRelations =
          typeof mongo.inferRelations === 'function' ? mongo.inferRelations(schema) : []
      }

      const relations = allRelations.filter(
        (relation): relation is { from: string; to: string } => {
          if (!relation || typeof relation !== 'object') return false
          const candidate = relation as { from?: unknown; to?: unknown }
          return (
            (candidate.from === selectedName || candidate.to === selectedName) &&
            typeof candidate.from === 'string' &&
            typeof candidate.to === 'string'
          )
        },
      )
      const relatedNames = new Set(
        relations.map((relation) => (relation.from === selectedName ? relation.to : relation.from)),
      )
      const related = schema.collections.filter((collection) => relatedNames.has(collection.name))
      const focusedSchema = { ...schema, collections: [selected, ...related].slice(0, 12) }
      const systemPrompt = buildSchemaExplanationPrompt(
        focusedSchema,
        selectedName,
        relations as RelationEdge[],
      )
      const userPrompt = `Explain the selected entity ${selectedName}. Return only the requested JSON object.`
      const first = await completeWithTimeout(systemPrompt, userPrompt)
      let explanation = parseSchemaExplanation(first.text)

      if (!explanation) {
        const retry = await completeWithTimeout(
          systemPrompt,
          `${userPrompt}\n\nYour previous response was invalid JSON. Return the exact JSON shape from the instructions and no markdown.`,
        )
        explanation = parseSchemaExplanation(retry.text)
      }

      if (!explanation) throw new Error('The AI returned an invalid schema explanation twice.')
      res.json({ explanation, readOnly: true })
      return null
    })
    .catch((err: unknown) => {
      if (!res.headersSent) res.status(500).json({ error: toApiError(err) })
    })
})
app.post('/api/feature-plan', (req, res) => {
  const { request } = req.body as { request?: string }
  if (!request?.trim()) {
    res.status(400).json({ error: 'feature request is required' })
    return
  }

  void getSchema()
    .then(async (schema) => {
      let relations: unknown[] = []
      if (schema.dbType === 'postgresql') {
        const maybe = connector as unknown as { getForeignKeys?: () => Promise<unknown[]> }
        if (typeof maybe.getForeignKeys === 'function') relations = await maybe.getForeignKeys()
      } else {
        const mongo = (await import('@erp-copilot/connector-mongo')) as unknown as {
          inferRelations?: (s: typeof schema) => unknown[]
        }
        relations = typeof mongo.inferRelations === 'function' ? mongo.inferRelations(schema) : []
      }

      const systemPrompt = buildFeaturePlanPrompt(schema, relations as RelationEdge[])
      const userPrompt = `Feature request:\n${request.trim()}\n\nReturn only the requested JSON object.`
      const first = await provider.complete(systemPrompt, userPrompt)
      let plan = parseFeaturePlan(first.text)

      if (!plan) {
        const retry = await provider.complete(
          systemPrompt,
          `${userPrompt}\n\nYour previous response was not valid JSON. Return the exact JSON shape from the system instructions and no markdown.`,
        )
        plan = parseFeaturePlan(retry.text)
      }

      if (!plan) throw new Error('The AI returned an invalid feature plan twice.')
      return { plan, schema }
    })
    .then(({ plan, schema }) => {
      res.json({
        feature: plan,
        database: { type: schema.dbType, name: schema.dbName },
        analyzedAt: new Date().toISOString(),
        readOnly: true,
      })
    })
    .catch((err: unknown) => {
      res.status(500).json({ error: toApiError(err) })
    })
})
app.get('/api/suggestions', (_req, res) => {
  void getSchema()
    .then((schema) => {
      const suggestions = generateSuggestions(schema)
      res.json({ suggestions })
    })
    .catch((err: unknown) => {
      res.status(500).json({ error: toApiError(err) })
    })
})

app.post('/api/query', (req, res) => {
  const { question } = req.body as { question?: string }
  if (!question?.trim()) {
    res.status(400).json({ error: 'question is required' })
    return
  }

  void getSchema()
    .then((schema) => aiCore.ask(question, connector, schema))
    .then((result) => {
      res.json(result)
    })
    .catch((err: unknown) => {
      const error = toApiError(err)
      res.status(error.responseMode === 'query_blocked' ? 422 : 500).json({ error })
    })
})

// â”€â”€ Streaming endpoint (SSE) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
app.post('/api/chat', (req, res) => {
  const { message } = req.body as { message?: string }
  if (!message?.trim()) {
    res.status(400).json({ error: 'message is required' })
    return
  }

  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')

  void (async () => {
    try {
      const schema = await getSchema()
      const { buildSystemPrompt } = await import('@erp-copilot/ai-core')
      const systemPrompt = buildSystemPrompt(schema)

      for await (const chunk of provider.completeStream(systemPrompt, message)) {
        res.write(`data: ${JSON.stringify({ chunk })}

`)
      }
    } catch (err) {
      res.write(`data: ${JSON.stringify({ error: toApiError(err) })}

`)
    } finally {
      res.write('data: [DONE]\n\n')
      res.end()
    }
  })()
})

// â”€â”€ Dashboard Export & Share â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

function getDashboardDir(): string {
  return resolve(__dirname, '../../.dashboards')
}

interface DashboardExport {
  id: string
  title: string
  widgets: {
    id: string
    title: string
    question: string
    type: string
    createdAt: string
  }[]
  createdAt: string
  shared: boolean
}

app.post('/api/dashboard/export', (req, res) => {
  const { title, widgets } = req.body as { title?: string; widgets?: unknown[] }
  if (!widgets) {
    res.status(400).json({ error: 'widgets is required' })
    return
  }

  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
  const dashboard: DashboardExport = {
    id,
    title: title || 'Dashboard Export',
    widgets: (widgets as DashboardExport['widgets']).map(
      (w: DashboardExport['widgets'][0], i: number) => ({
        id: w.id || `widget-${String(i)}`,
        title: w.title || 'Widget',
        question: w.question || '',
        type: w.type || 'table',
        createdAt: new Date().toISOString(),
      }),
    ),
    createdAt: new Date().toISOString(),
    shared: false,
  }

  const dir = getDashboardDir()
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true })
  }

  const filePath = resolve(dir, `${id}.json`)
  writeFileSync(filePath, JSON.stringify(dashboard, null, 2))

  res.json({
    id,
    title: dashboard.title,
    message: 'Dashboard exported successfully',
    downloadUrl: `/api/dashboard/download/${id}`,
  })
})

app.get('/api/dashboard/download/:id', (req, res) => {
  const { id } = req.params
  const filePath = resolve(getDashboardDir(), `${id}.json`)

  if (!existsSync(filePath)) {
    res.status(404).json({ error: 'Dashboard not found' })
    return
  }

  const dashboard = JSON.parse(readFileSync(filePath, 'utf-8')) as DashboardExport
  res.setHeader('Content-Type', 'application/json')
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${dashboard.title.replace(/[^a-z0-9]/gi, '_')}.json"`,
  )
  res.send(JSON.stringify(dashboard, null, 2))
})

app.get('/api/dashboard/shared/:id', (req, res) => {
  const { id } = req.params
  const filePath = resolve(getDashboardDir(), `${id}.json`)

  if (!existsSync(filePath)) {
    res.status(404).json({ error: 'Shared dashboard not found' })
    return
  }

  const dashboard = JSON.parse(readFileSync(filePath, 'utf-8')) as DashboardExport
  res.json(dashboard)
})

// Pre-built dashboard templates
app.get('/api/dashboard/templates', (_req, res) => {
  const templates = [
    {
      id: 'sales-overview',
      name: 'Sales Overview',
      description: 'Key sales metrics and trends',
      widgets: [
        { title: 'Total Revenue', question: 'What is the total revenue?', type: 'metric' },
        { title: 'Revenue by Month', question: 'Show revenue by month', type: 'line' },
        { title: 'Top 10 Customers', question: 'Show top 10 customers by revenue', type: 'bar' },
        { title: 'Recent Orders', question: 'Show recent orders', type: 'table' },
      ],
    },
    {
      id: 'inventory-status',
      name: 'Inventory Status',
      description: 'Current inventory levels and stock',
      widgets: [
        { title: 'Total Products', question: 'How many products do we have?', type: 'metric' },
        { title: 'Low Stock Items', question: 'Which products have low stock?', type: 'table' },
        { title: 'Inventory by Category', question: 'Show inventory by category', type: 'pie' },
      ],
    },
    {
      id: 'customer-insights',
      name: 'Customer Insights',
      description: 'Customer metrics and demographics',
      widgets: [
        { title: 'Total Customers', question: 'How many customers do we have?', type: 'metric' },
        { title: 'Customers by Location', question: 'Show customers by city', type: 'pie' },
        { title: 'New Customers', question: 'Show new customers this month', type: 'table' },
      ],
    },
    {
      id: 'order-tracking',
      name: 'Order Tracking',
      description: 'Order status and fulfillment',
      widgets: [
        { title: 'Total Orders', question: 'How many orders?', type: 'metric' },
        { title: 'Orders by Status', question: 'Show orders grouped by status', type: 'bar' },
        { title: 'Recent Orders', question: 'Show recent orders', type: 'table' },
      ],
    },
  ]

  res.json({ templates })
})

const apiErrorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  const message = error instanceof Error ? error.message : 'Invalid request.'
  const status = message.includes('CORS')
    ? 403
    : message.includes('request entity too large')
      ? 413
      : 400
  res.status(status).json({
    error: {
      code: status === 413 ? 'REQUEST_TOO_LARGE' : 'INVALID_REQUEST',
      message,
      responseMode: 'query_failed',
    },
  })
}
app.use(apiErrorHandler)

// â”€â”€ Start â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const PORT = config.port ?? 3000

const server = app.listen(PORT, config.host, () => {
  log('info', 'server_started', {
    host: config.host,
    port: PORT,
    provider: provider.name,
    model: provider.model,
  })

  void connectDatabase()
    .then(() => {
      log('info', 'database_connected', { databaseType: config.database.type })
    })
    .catch((error: unknown) => {
      log('warn', 'database_unavailable', {
        databaseType: config.database.type,
        errorType: error instanceof Error ? error.name : 'UnknownError',
      })
    })
})

let shuttingDown = false
async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shuttingDown) return
  shuttingDown = true
  log('info', 'shutdown_started', { signal })

  const closeServer = new Promise<void>((resolveClose, rejectClose) => {
    server.close((error) => {
      if (error) rejectClose(error)
      else resolveClose()
    })
    server.closeIdleConnections()
  })
  const timeout = new Promise<never>((_resolve, rejectTimeout) => {
    const timer = setTimeout(() => {
      rejectTimeout(new Error('Graceful shutdown timed out.'))
    }, config.shutdownTimeoutMs)
    timer.unref()
  })

  try {
    await Promise.race([closeServer, timeout])
    await connector.disconnect()
    log('info', 'shutdown_completed')
    process.exitCode = 0
  } catch (error) {
    log('error', 'shutdown_failed', {
      error: error instanceof Error ? error.message : 'Unknown shutdown error',
    })
    process.exitCode = 1
  }
}

process.once('SIGTERM', () => {
  void shutdown('SIGTERM')
})
process.once('SIGINT', () => {
  void shutdown('SIGINT')
})
