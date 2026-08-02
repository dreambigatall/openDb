import type { ProviderConfig } from '@erp-copilot/ai-core'
import { config as loadEnv } from 'dotenv'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

loadEnv({ path: resolve(__dirname, '../../../.env') })

const resolvedApiKey =
  process.env['ANTHROPIC_API_KEY'] ??
  process.env['OPENAI_API_KEY'] ??
  process.env['GEMINI_API_KEY'] ??
  process.env['GROK_API_KEY']

export interface ERPCopilotConfig {
  appName: string
  environment: 'development' | 'test' | 'production'
  database:
    | { type: 'mongodb'; uri: string; dbName: string }
    | { type: 'postgresql'; connectionString: string }
  ai: ProviderConfig & {
    systemPromptPrefix?: string
    fallbackModel?: string
    promptVersion?: string
    maxSchemaCollections?: number
  }
  modules: Array<'finance' | 'inventory' | 'crm' | 'hr' | 'general'>
  port?: number
  host: string
  corsOrigins: string[]
  requestBodyLimit: string
  rateLimitWindowMs: number
  rateLimitMaxRequests: number
  shutdownTimeoutMs: number
  safety: {
    maxRows: number
    queryTimeoutMs: number
    lockTimeoutMs: number
    includeSampleValues: boolean
  }
}

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

const config: ERPCopilotConfig = {
  appName: 'Acme ERP Copilot',
  environment:
    process.env['NODE_ENV'] === 'production'
      ? 'production'
      : process.env['NODE_ENV'] === 'test'
        ? 'test'
        : 'development',
  database: {
    type: process.env['DB_TYPE'] === 'mongodb' ? 'mongodb' : 'postgresql',
    uri: process.env['MONGO_URI'] ?? 'mongodb://localhost:27017',
    dbName: process.env['MONGO_DB_NAME'] ?? 'erp_demo',
    connectionString:
      process.env['PG_CONNECTION_STRING'] ??
      'postgresql://postgres:password@localhost:5433/erp_demo',
  } as unknown as ERPCopilotConfig['database'],
  ai: {
    provider: (process.env['AI_PROVIDER'] as ProviderConfig['provider'] | undefined) ?? 'claude',
    ...(resolvedApiKey ? { apiKey: resolvedApiKey } : {}),
    ...(process.env['AI_MODEL'] ? { model: process.env['AI_MODEL'] } : {}),
    ...(process.env['AI_FALLBACK_MODEL']
      ? { fallbackModel: process.env['AI_FALLBACK_MODEL'] }
      : {}),
    promptVersion: process.env['AI_PROMPT_VERSION'] ?? 'v1',
    maxSchemaCollections: parseInt(process.env['AI_MAX_SCHEMA_COLLECTIONS'] ?? '8', 10),
    systemPromptPrefix: 'You are a helpful ERP assistant for Acme Corp.',
  },
  modules: ['finance', 'inventory', 'crm', 'hr'],
  port: positiveInt(process.env['PORT'], 3000),
  host: process.env['HOST'] ?? '127.0.0.1',
  corsOrigins: (process.env['CORS_ORIGINS'] ?? 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  requestBodyLimit: process.env['REQUEST_BODY_LIMIT'] ?? '32kb',
  rateLimitWindowMs: positiveInt(process.env['RATE_LIMIT_WINDOW_MS'], 60_000),
  rateLimitMaxRequests: positiveInt(process.env['RATE_LIMIT_MAX_REQUESTS'], 60),
  shutdownTimeoutMs: positiveInt(process.env['SHUTDOWN_TIMEOUT_MS'], 10_000),
  safety: {
    maxRows: positiveInt(process.env['QUERY_MAX_ROWS'], 200),
    queryTimeoutMs: positiveInt(process.env['QUERY_TIMEOUT_MS'], 10_000),
    lockTimeoutMs: positiveInt(process.env['QUERY_LOCK_TIMEOUT_MS'], 2_000),
    includeSampleValues: process.env['INCLUDE_SCHEMA_SAMPLES'] === 'true',
  },
}

export function validateConfig(
  value: ERPCopilotConfig,
  environment: NodeJS.ProcessEnv = process.env,
): string[] {
  const errors: string[] = []
  const supportedProviders = new Set(['claude', 'openai', 'gemini', 'grok'])

  if (!supportedProviders.has(value.ai.provider)) {
    errors.push(`AI_PROVIDER must be one of: ${Array.from(supportedProviders).join(', ')}.`)
  }
  if (environment['DB_TYPE'] && !['postgresql', 'mongodb'].includes(environment['DB_TYPE'])) {
    errors.push('DB_TYPE must be either postgresql or mongodb.')
  }

  if (value.environment === 'production') {
    if (!value.ai.apiKey) errors.push('An AI provider API key is required in production.')
    if (!environment['CORS_ORIGINS']) errors.push('CORS_ORIGINS must be explicit in production.')
    if (!environment['HOST']) errors.push('HOST must be explicit in production.')
    if (value.database.type === 'postgresql' && !environment['PG_CONNECTION_STRING']) {
      errors.push('PG_CONNECTION_STRING is required for PostgreSQL in production.')
    }
    if (
      value.database.type === 'mongodb' &&
      (!environment['MONGO_URI'] || !environment['MONGO_DB_NAME'])
    ) {
      errors.push('MONGO_URI and MONGO_DB_NAME are required for MongoDB in production.')
    }
  }

  return errors
}

const configErrors = validateConfig(config)
if (configErrors.length > 0) {
  throw new Error(`Invalid ERP Copilot configuration:\n- ${configErrors.join('\n- ')}`)
}

export default config
