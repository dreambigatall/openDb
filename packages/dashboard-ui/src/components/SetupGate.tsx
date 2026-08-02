import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { getApiBaseUrl } from '../apiBaseUrl.js'

interface SetupStatus {
  database: {
    type: 'mongodb' | 'postgresql'
    database: string
    host: string
    connected: boolean
  }
  provider: {
    name: string
    model: string
    configured: boolean
  }
  ready: boolean
  databaseError?: string
}

interface SchemaSummary {
  collections: number
  fields: number
  estimatedRecords: number
}

interface SetupGateProps {
  children: ReactNode
}

const API_BASE_URL = getApiBaseUrl()

async function readError(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as {
      error?: { message?: string; hint?: string } | string
    }
    if (typeof payload.error === 'string') return payload.error
    if (payload.error?.message) {
      return `${payload.error.message}${payload.error.hint ? ` ${payload.error.hint}` : ''}`
    }
  } catch {
    // Fall through to the safe generic message.
  }
  return `Setup request failed (${String(response.status)}).`
}

export function SetupGate({ children }: SetupGateProps) {
  const [status, setStatus] = useState<SetupStatus | null>(null)
  const [schema, setSchema] = useState<SchemaSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [testing, setTesting] = useState(false)
  const [error, setError] = useState('')

  const loadStatus = useCallback(async () => {
    const response = await fetch(`${API_BASE_URL}/api/setup/status`)
    if (!response.ok) throw new Error(await readError(response))
    setStatus((await response.json()) as SetupStatus)
  }, [])

  useEffect(() => {
    void loadStatus()
      .catch(() => {
        setError('Cannot reach the ERP Copilot API. Start the demo server, then retry.')
      })
      .finally(() => {
        setLoading(false)
      })
  }, [loadStatus])

  const testConnection = async () => {
    setTesting(true)
    setError('')
    try {
      const response = await fetch(`${API_BASE_URL}/api/setup/test-connection`, { method: 'POST' })
      if (!response.ok) throw new Error(await readError(response))
      const payload = (await response.json()) as { schema: SchemaSummary }
      setSchema(payload.schema)
      await loadStatus()
    } catch (testError) {
      setError(testError instanceof Error ? testError.message : 'Connection test failed.')
    } finally {
      setTesting(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 dark:bg-gray-950">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
      </div>
    )
  }

  if (status?.ready) return children

  const databaseVariable =
    status?.database.type === 'mongodb' ? 'MONGO_URI' : 'PG_CONNECTION_STRING'
  const providerVariable = `${status?.provider.name.toUpperCase() ?? 'AI'}_API_KEY`

  return (
    <main className="min-h-screen bg-gray-50 px-4 py-10 text-gray-900 dark:bg-gray-950 dark:text-gray-100">
      <div className="mx-auto max-w-2xl">
        <div className="mb-8">
          <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-brand-500 text-lg font-semibold text-white">
            E
          </div>
          <h1 className="text-2xl font-semibold">Connect ERP Copilot</h1>
          <p className="mt-2 text-sm leading-relaxed text-gray-500 dark:text-gray-400">
            Credentials remain on the server. Configure them in the root <code>.env</code> file,
            then test the connection here.
          </p>
        </div>

        <div className="space-y-4">
          <section className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-semibold">1. Database</p>
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  {status
                    ? `${status.database.type} • ${status.database.database} at ${status.database.host}`
                    : 'Server configuration unavailable'}
                </p>
              </div>
              <StatusBadge ready={Boolean(status?.database.connected)} />
            </div>
            <div className="mt-4 rounded-lg bg-gray-950 px-3 py-2 font-mono text-xs text-gray-200">
              {databaseVariable}=your-server-side-connection
              {status?.database.type === 'mongodb' && (
                <>
                  <br />
                  MONGO_DB_NAME=your_database
                </>
              )}
            </div>
            {schema && (
              <div className="mt-4 grid grid-cols-3 gap-3 rounded-lg bg-emerald-50 p-3 text-center dark:bg-emerald-950/30">
                <SchemaMetric label="Tables" value={schema.collections} />
                <SchemaMetric label="Fields" value={schema.fields} />
                <SchemaMetric label="Est. records" value={schema.estimatedRecords} />
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-semibold">2. AI provider</p>
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  {status
                    ? `${status.provider.name} • ${status.provider.model}`
                    : 'Provider configuration unavailable'}
                </p>
              </div>
              <StatusBadge ready={Boolean(status?.provider.configured)} />
            </div>
            <div className="mt-4 rounded-lg bg-gray-950 px-3 py-2 font-mono text-xs text-gray-200">
              AI_PROVIDER={status?.provider.name ?? 'claude'}
              <br />
              {providerVariable}=your-server-side-key
            </div>
          </section>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
          >
            {error}
          </div>
        )}
        {status?.databaseError && !error && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
            {status.databaseError}
          </div>
        )}

        <div className="mt-6 flex items-center justify-between gap-4">
          <p className="text-xs text-gray-500 dark:text-gray-400">
            After editing <code>.env</code>, restart the API before testing.
          </p>
          <button
            type="button"
            disabled={testing}
            onClick={() => {
              void testConnection()
            }}
            className="rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-medium text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {testing ? 'Discovering schema…' : 'Test and continue'}
          </button>
        </div>
      </div>
    </main>
  )
}

function StatusBadge({ ready }: { ready: boolean }) {
  return (
    <span
      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${ready ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'}`}
    >
      {ready ? 'Ready' : 'Needs setup'}
    </span>
  )
}

function SchemaMetric({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <p className="text-base font-semibold text-emerald-800 dark:text-emerald-200">
        {value.toLocaleString()}
      </p>
      <p className="text-[10px] text-emerald-700 dark:text-emerald-400">{label}</p>
    </div>
  )
}
