import React from 'react'
import { DashboardShell } from './components/DashboardShell.js'
import { DashboardProvider } from './DashboardContext.js'
import type {
  AiCore as DashboardAiCore,
  ConnectorInterface as DashboardConnectorInterface,
} from './DashboardContext.js'
import { ThemeProvider } from './components/ThemeProvider.js'
import { getApiBaseUrl } from './apiBaseUrl.js'
import { SetupGate } from './components/SetupGate.js'

interface LLMResponse {
  text: string
  model: string
  provider: string
}

interface LLMProvider {
  name: string
  model: string
  complete: (systemPrompt: string, userMessage: string) => Promise<LLMResponse>
  completeStream: (
    systemPrompt: string,
    userMessage: string,
  ) => AsyncGenerator<string, void, unknown>
}

interface QueryResult {
  rows: Record<string, unknown>[]
  rowCount: number
  executionTimeMs: number
  queryRan: string
}

interface SchemaContext {
  dbType: 'mongodb' | 'postgresql'
  dbName: string
  collections: Array<{
    name: string
    fields: Array<{ name: string; type: string; nullable: boolean; sample?: unknown }>
    estimatedCount: number
  }>
  generatedAt: string
}

interface ConnectorInterface {
  connect: () => Promise<void>
  disconnect: () => Promise<void>
  ping: () => Promise<boolean>
  getSchemaContext: () => Promise<SchemaContext>
  executeQuery: (query: string) => Promise<QueryResult>
}

interface AiQueryResult {
  question: string
  explanation: string
  module: string
  queryRan: string
  rows: Record<string, unknown>[]
  rowCount: number
  executionTimeMs: number
  provider: string
  model: string
  responseMode:
    | 'database_answer'
    | 'general_help'
    | 'clarification_required'
    | 'query_blocked'
    | 'query_failed'
  assumptions: string[]
  visualizationType: 'bar' | 'line' | 'pie' | 'metric' | 'table' | 'none'
}

const API_BASE_URL = getApiBaseUrl()

type ApiErrorPayload = {
  code?: string
  message?: string
  hint?: string
  responseMode?: 'query_blocked' | 'query_failed'
}

class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly responseMode: 'query_blocked' | 'query_failed',
    readonly code?: string,
  ) {
    super(message)
    this.name = 'ApiRequestError'
  }
}

function parseApiError(status: number, bodyText: string): ApiRequestError {
  try {
    const parsed = JSON.parse(bodyText) as { error?: string | ApiErrorPayload }
    if (!parsed.error)
      return new ApiRequestError(`Request failed (${String(status)})`, 'query_failed')
    if (typeof parsed.error === 'string') {
      return new ApiRequestError(
        `Request failed (${String(status)}): ${parsed.error}`,
        'query_failed',
      )
    }
    const code = parsed.error.code ? `[${parsed.error.code}] ` : ''
    const message = parsed.error.message ?? 'Unknown API error'
    const hint = parsed.error.hint ? ` Hint: ${parsed.error.hint}` : ''
    return new ApiRequestError(
      `Request failed (${String(status)}): ${code}${message}${hint}`,
      parsed.error.responseMode ?? 'query_failed',
      parsed.error.code,
    )
  } catch {
    return new ApiRequestError(`Request failed (${String(status)}): ${bodyText}`, 'query_failed')
  }
}

async function parseJSON<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const errText = await res.text()
    throw parseApiError(res.status, errText)
  }
  return (await res.json()) as T
}

const httpConnector: ConnectorInterface = {
  connect: async () => {},
  disconnect: async () => {},
  ping: async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/health`)
      return res.ok
    } catch {
      return false
    }
  },
  getSchemaContext: async () => {
    const schema = await parseJSON<SchemaContext>(await fetch(`${API_BASE_URL}/api/schema`))
    return { ...schema, generatedAt: new Date(schema.generatedAt) as unknown as string }
  },
  executeQuery: (_query: string): Promise<QueryResult> => {
    return Promise.reject(
      new Error(
        'Raw query execution is not exposed by the demo API. Use /api/query via aiCore.ask.',
      ),
    )
  },
}

const httpAiCore: {
  ask: (question: string, connector: ConnectorInterface) => Promise<AiQueryResult>
} = {
  ask: async (question: string) =>
    parseJSON<AiQueryResult>(
      await fetch(`${API_BASE_URL}/api/query`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
      }),
    ),
}

async function readSSEChunks(response: Response): Promise<string> {
  if (!response.body) {
    throw new Error('Missing response stream')
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let output = ''

  for (;;) {
    const { done: readDone, value } = await reader.read()
    if (readDone) {
      break
    }
    buffer += decoder.decode(value, { stream: true })

    const events = buffer.split('\n\n')
    buffer = events.pop() ?? ''

    for (const event of events) {
      const line = event.split('\n').find((l) => l.startsWith('data: '))
      if (!line) continue
      const payload = line.slice(6)
      if (payload === '[DONE]') return output
      const parsed = JSON.parse(payload) as { chunk?: string; error?: string | ApiErrorPayload }
      if (parsed.error) {
        const msg =
          typeof parsed.error === 'string'
            ? parsed.error
            : `${parsed.error.code ? `[${parsed.error.code}] ` : ''}${parsed.error.message ?? 'Stream error'}${parsed.error.hint ? ` Hint: ${parsed.error.hint}` : ''}`
        throw new Error(msg)
      }
      if (parsed.chunk) output += parsed.chunk
    }
  }

  return output
}

const httpProvider: LLMProvider = {
  name: 'demo-api',
  model: 'server-managed',
  complete: async (_systemPrompt: string, userMessage: string): Promise<LLMResponse> => {
    const res = await fetch(`${API_BASE_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: userMessage }),
    })
    if (!res.ok) {
      const errText = await res.text()
      throw new Error(`Chat request failed (${String(res.status)}): ${errText}`)
    }
    const text = await readSSEChunks(res)
    return { text, model: 'server-managed', provider: 'demo-api' }
  },
  async *completeStream(_systemPrompt: string, userMessage: string) {
    const res = await fetch(`${API_BASE_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: userMessage }),
    })
    if (!res.ok) {
      const errText = await res.text()
      throw new Error(`Chat stream failed (${String(res.status)}): ${errText}`)
    }

    if (!res.body) {
      throw new Error('Missing chat stream body')
    }
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    for (;;) {
      const { done: readDone, value } = await reader.read()
      if (readDone) {
        break
      }
      buffer += decoder.decode(value, { stream: true })

      const events = buffer.split('\n\n')
      buffer = events.pop() ?? ''

      for (const event of events) {
        const line = event.split('\n').find((l) => l.startsWith('data: '))
        if (!line) continue
        const payload = line.slice(6)
        if (payload === '[DONE]') return
        const parsed = JSON.parse(payload) as { chunk?: string; error?: string | ApiErrorPayload }
        if (parsed.error) {
          const msg =
            typeof parsed.error === 'string'
              ? parsed.error
              : `${parsed.error.code ? `[${parsed.error.code}] ` : ''}${parsed.error.message ?? 'Stream error'}${parsed.error.hint ? ` Hint: ${parsed.error.hint}` : ''}`
          throw new Error(msg)
        }
        if (parsed.chunk) yield parsed.chunk
      }
    }
  },
}

export default function App() {
  return (
    <ThemeProvider>
      <SetupGate>
        <DashboardProvider
          connector={httpConnector as unknown as DashboardConnectorInterface}
          aiCore={httpAiCore as unknown as DashboardAiCore}
        >
          <DashboardShell
            title="ERP Copilot"
            provider={httpProvider as unknown as LLMProvider}
            metricsUrl={`${API_BASE_URL}/api/metrics`}
          />
        </DashboardProvider>
      </SetupGate>
    </ThemeProvider>
  )
}
