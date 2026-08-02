import type { ChatMessage } from './types.js'
import { ChartRenderer } from '../components/ChartRenderer.js'

interface MessageBubbleProps {
  message: ChatMessage
  onPinToDashboard?: (msg: ChatMessage) => void
}

const RESPONSE_LABELS = {
  database_answer: 'Database answer',
  general_help: 'General help',
  clarification_required: 'Needs clarification',
  query_blocked: 'Query blocked',
  query_failed: 'Query failed',
} as const

const RESPONSE_STYLES = {
  database_answer: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  general_help: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
  clarification_required: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
  query_blocked: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300',
  query_failed: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300',
} as const

export function MessageBubble({ message, onPinToDashboard }: MessageBubbleProps) {
  const isUser = message.role === 'user'
  const qr = message.queryResult
  const hasQuery = Boolean(qr?.queryRan)
  const hasRows = Boolean(qr && qr.rows.length > 0)
  const visType = qr?.visualizationType
  const showChart = hasRows && visType && ['bar', 'line', 'pie', 'metric'].includes(visType)
  const bodyText = isUser ? message.content : message.content || qr?.explanation || ''

  return (
    <div className={`mb-3 flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      {!isUser && (
        <div className="mr-2 mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-500">
          <svg width="12" height="12" viewBox="0 0 16 16" fill="white">
            <path d="M8 1a5 5 0 0 1 5 5c0 2-1 3.5-2.5 4.5V13H5.5v-2.5C4 9.5 3 8 3 6a5 5 0 0 1 5-5z" />
          </svg>
        </div>
      )}

      <div
        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${isUser ? 'rounded-tr-sm bg-brand-500 text-white' : 'rounded-tl-sm bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-100'}`}
      >
        {isUser && message.content}

        {!isUser && message.responseMode && (
          <div className="mb-2">
            <span
              className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${RESPONSE_STYLES[message.responseMode]}`}
            >
              {RESPONSE_LABELS[message.responseMode]}
            </span>
          </div>
        )}

        {!isUser && (bodyText || message.streaming) && (
          <div className="mb-2 text-gray-700 dark:text-gray-200">
            {bodyText}
            {message.streaming && (
              <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse rounded-sm bg-current align-middle" />
            )}
          </div>
        )}

        {showChart && (
          <div className="my-3 min-w-0 overflow-hidden rounded-lg border border-gray-200 bg-white p-2 dark:border-gray-700 dark:bg-gray-900">
            <div className="min-w-0 overflow-x-auto">
              <ChartRenderer
                type={visType as 'bar' | 'line' | 'pie' | 'metric'}
                data={qr.rows}
                width={350}
                height={180}
              />
            </div>
            <div className="mt-1 text-center text-xs text-gray-400">
              {qr.rowCount} rows - {qr.executionTimeMs} ms
            </div>
          </div>
        )}

        {hasRows && !showChart && qr && (
          <div className="my-2 overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-600">
                  {Object.keys(qr.rows[0] ?? {}).map((key) => (
                    <th
                      key={key}
                      className="px-2 py-1 text-left font-semibold text-gray-600 dark:text-gray-300"
                    >
                      {key}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {qr.rows.slice(0, 10).map((row, index) => (
                  <tr key={index} className="border-b border-gray-100 dark:border-gray-700">
                    {Object.values(row).map((value, valueIndex) => (
                      <td key={valueIndex} className="px-2 py-1 text-gray-700 dark:text-gray-200">
                        {String(value ?? '')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {qr.rowCount > 10 && (
              <div className="mt-1 text-xs text-gray-400">... and {qr.rowCount - 10} more rows</div>
            )}
          </div>
        )}

        {!isUser && !message.streaming && qr && hasQuery && (
          <details className="mt-3 rounded-lg border border-gray-200 bg-white/70 dark:border-gray-700 dark:bg-gray-900/70">
            <summary className="cursor-pointer select-none px-3 py-2 text-xs font-medium text-gray-600 dark:text-gray-300">
              View query evidence
            </summary>
            <div className="space-y-3 border-t border-gray-200 px-3 py-3 text-xs dark:border-gray-700">
              <div className="grid grid-cols-2 gap-2 text-gray-500 dark:text-gray-400">
                <span>Rows: {qr.rowCount}</span>
                <span>Time: {qr.executionTimeMs} ms</span>
                <span>Module: {qr.module}</span>
                <span>
                  Model: {qr.provider} / {qr.model}
                </span>
              </div>
              <div>
                <p className="mb-1 font-medium text-gray-600 dark:text-gray-300">Executed query</p>
                <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md bg-gray-950 p-2 font-mono text-[11px] leading-relaxed text-gray-100">
                  {qr.queryRan}
                </pre>
              </div>
              <div>
                <p className="mb-1 font-medium text-gray-600 dark:text-gray-300">Assumptions</p>
                {qr.assumptions.length > 0 ? (
                  <ul className="list-disc space-y-1 pl-4 text-gray-500 dark:text-gray-400">
                    {qr.assumptions.map((assumption) => (
                      <li key={assumption}>{assumption}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-gray-500 dark:text-gray-400">
                    No additional assumptions declared.
                  </p>
                )}
              </div>
            </div>
          </details>
        )}

        {!isUser && !message.streaming && onPinToDashboard && hasQuery && (
          <div className="mt-2 border-t border-gray-200 pt-2 dark:border-gray-600">
            <button
              type="button"
              onClick={() => {
                onPinToDashboard(message)
              }}
              className="flex items-center gap-1 text-xs font-medium text-brand-700 transition-colors hover:text-brand-900 dark:text-brand-400"
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              >
                <rect x="2" y="2" width="5" height="5" rx="1" />
                <rect x="9" y="2" width="5" height="5" rx="1" />
                <rect x="2" y="9" width="5" height="5" rx="1" />
                <rect x="9" y="9" width="5" height="5" rx="1" />
              </svg>
              Save to dashboard
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
