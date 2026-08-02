import { useState } from 'react'
import { getApiBaseUrl } from '../apiBaseUrl.js'

interface ExplainedColumn {
  name: string
  type: string
  nullable: boolean
  role: string
  meaning: string
  confidence: 'high' | 'medium' | 'low'
}

interface ExplainedRelationship {
  direction: 'incoming' | 'outgoing' | 'inferred'
  relatedEntity: string
  via: string
  kind: 'foreign_key' | 'inferred' | 'unknown'
  confidence: 'high' | 'medium' | 'low'
  explanation: string
}

interface SchemaExplanation {
  entityName: string
  summary: string
  columns: ExplainedColumn[]
  relationships: ExplainedRelationship[]
  relatedEntities: string[]
  usageHints: string[]
  risks: string[]
  confidence: 'high' | 'medium' | 'low'
  evidence: string[]
}

export function SchemaAiExplanation({ entityName }: { entityName: string }) {
  const [explanation, setExplanation] = useState<SchemaExplanation | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [showColumns, setShowColumns] = useState(false)

  const explain = async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`${getApiBaseUrl()}/api/schema/explain`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entityName }),
      })
      const payload = (await response.json()) as {
        explanation?: SchemaExplanation
        error?: { message?: string } | string
      }
      if (!response.ok || !payload.explanation) {
        const apiError = payload.error
        throw new Error(
          typeof apiError === 'string'
            ? apiError
            : (apiError?.message ?? 'Could not explain this entity.'),
        )
      }
      setExplanation(payload.explanation)
    } catch (explainError) {
      setError(
        explainError instanceof Error ? explainError.message : 'Could not explain this entity.',
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="border-t border-gray-100 px-4 py-4 dark:border-gray-900">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-brand-700 dark:text-brand-300">
            <span className="text-sm">*</span>
            AI explanation
          </div>
          <p className="mt-1 text-xs leading-5 text-gray-500 dark:text-gray-400">
            Understand what this entity means and how developers should use its relationships.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void explain()}
          disabled={loading}
          className="shrink-0 rounded-lg bg-brand-500 px-3 py-2 text-xs font-medium text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? 'Explaining...' : explanation ? 'Refresh' : 'Explain with AI'}
        </button>
      </div>

      {error && (
        <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs leading-5 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {explanation && (
        <ExplanationResult
          explanation={explanation}
          showColumns={showColumns}
          onToggleColumns={() => {
            setShowColumns((current) => !current)
          }}
        />
      )}
    </div>
  )
}

function ExplanationResult({
  explanation,
  showColumns,
  onToggleColumns,
}: {
  explanation: SchemaExplanation
  showColumns: boolean
  onToggleColumns: () => void
}) {
  return (
    <div className="mt-4 space-y-4">
      <div className="rounded-xl border border-brand-100 bg-brand-50/70 p-3 dark:border-brand-900/50 dark:bg-brand-950/30">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-brand-700 dark:text-brand-300">
            What it represents
          </span>
          <ConfidenceBadge value={explanation.confidence} />
        </div>
        <p className="mt-2 text-xs leading-5 text-gray-700 dark:text-gray-200">
          {explanation.summary}
        </p>
      </div>

      {explanation.relationships.length > 0 && (
        <div>
          <SectionLabel>Relationships</SectionLabel>
          <div className="mt-2 space-y-2">
            {explanation.relationships.map((relationship, index) => (
              <div
                key={`${relationship.relatedEntity}-${String(index)}`}
                className="rounded-lg border border-gray-100 p-2.5 dark:border-gray-900"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5 text-xs font-medium">
                    <span className="truncate font-mono">{relationship.relatedEntity}</span>
                    <span className="text-gray-400">
                      {relationship.direction === 'incoming' ? 'from' : 'to'}
                    </span>
                  </div>
                  <ConfidenceBadge value={relationship.confidence} />
                </div>
                <p className="mt-1 text-[11px] leading-4 text-gray-500 dark:text-gray-400">
                  {relationship.via}
                </p>
                <p className="mt-1 text-xs leading-5 text-gray-700 dark:text-gray-200">
                  {relationship.explanation}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      <div>
        <button
          type="button"
          onClick={onToggleColumns}
          className="flex w-full items-center justify-between text-left"
        >
          <SectionLabel>AI field interpretation ({explanation.columns.length})</SectionLabel>
          <span className="text-xs text-gray-400">{showColumns ? 'Hide' : 'Show'}</span>
        </button>
        {showColumns && (
          <div className="mt-2 space-y-2">
            {explanation.columns.map((column) => (
              <div
                key={column.name}
                className="rounded-lg border border-gray-100 p-2.5 dark:border-gray-900"
              >
                <div className="flex items-center justify-between gap-2">
                  <code className="truncate text-[11px] font-semibold">{column.name}</code>
                  <ConfidenceBadge value={column.confidence} />
                </div>
                <div className="mt-1 text-[10px] uppercase tracking-wide text-gray-400">
                  {column.role} - {column.type}
                  {column.nullable ? ' - nullable' : ''}
                </div>
                <p className="mt-1 text-xs leading-5 text-gray-600 dark:text-gray-300">
                  {column.meaning}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      <TextList title="Developer guidance" items={explanation.usageHints} />
      <TextList title="Risks and unknowns" items={explanation.risks} warning />

      {explanation.evidence.length > 0 && (
        <div className="text-[10px] leading-4 text-gray-400">
          Based on: {explanation.evidence.join(' - ')}
        </div>
      )}
    </div>
  )
}

function TextList({
  title,
  items,
  warning = false,
}: {
  title: string
  items: string[]
  warning?: boolean
}) {
  if (items.length === 0) return null
  return (
    <div>
      <SectionLabel>{title}</SectionLabel>
      <ul className="mt-2 space-y-1.5">
        {items.map((item, index) => (
          <li
            key={`${item}-${String(index)}`}
            className="flex gap-2 text-xs leading-5 text-gray-600 dark:text-gray-300"
          >
            <span
              className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${warning ? 'bg-amber-500' : 'bg-brand-400'}`}
            />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
      {children}
    </div>
  )
}

function ConfidenceBadge({ value }: { value: 'high' | 'medium' | 'low' }) {
  const classes =
    value === 'high'
      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
      : value === 'medium'
        ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
        : 'bg-gray-100 text-gray-600 dark:bg-gray-900 dark:text-gray-300'
  return (
    <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${classes}`}>
      {value}
    </span>
  )
}
