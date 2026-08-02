import { useState } from 'react'
import { getApiBaseUrl } from '../apiBaseUrl.js'

interface FeaturePlanEntity {
  name: string
  role: string
  why: string
  fields: string[]
}

interface FeaturePlanRelationship {
  from: string
  to: string
  via: string
  kind: 'foreign_key' | 'inferred' | 'unknown'
}

interface FeaturePlan {
  title: string
  summary: string
  recommendedApproach: string
  entities: FeaturePlanEntity[]
  relationships: FeaturePlanRelationship[]
  implementationSteps: string[]
  risks: string[]
  openQuestions: string[]
  confidence: 'high' | 'medium' | 'low'
  evidence: string[]
}

interface FeaturePlanResponse {
  feature: FeaturePlan
  database: { type: string; name: string }
  analyzedAt: string
}

const EXAMPLES = [
  'Add an approval workflow for purchase orders with multiple approval levels.',
  'Add a customer activity timeline that combines orders, payments, and support notes.',
  'Add inventory reservations so stock cannot be promised to two orders at once.',
]

export function FeaturePlanner() {
  const [request, setRequest] = useState('')
  const [result, setResult] = useState<FeaturePlanResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const analyze = async () => {
    if (!request.trim()) return
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`${getApiBaseUrl()}/api/feature-plan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ request: request.trim() }),
      })
      const payload = (await response.json()) as
        | FeaturePlanResponse
        | { error?: { message?: string } | string }
      if (!response.ok) {
        const apiError = 'error' in payload ? payload.error : undefined
        throw new Error(
          typeof apiError === 'string'
            ? apiError
            : (apiError?.message ?? 'Feature analysis failed.'),
        )
      }
      setResult(payload as FeaturePlanResponse)
    } catch (analysisError) {
      setError(analysisError instanceof Error ? analysisError.message : 'Feature analysis failed.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="h-full overflow-auto p-4 md:p-6">
      <div className="mx-auto max-w-7xl space-y-5">
        <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-950 md:p-6">
          <div className="max-w-3xl">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-brand-600 dark:text-brand-300">
              <span className="h-2 w-2 rounded-full bg-brand-500" />
              Read-only architecture workspace
            </div>
            <h2 className="mt-3 text-xl font-semibold text-gray-900 dark:text-gray-100 md:text-2xl">
              Plan a complex feature with your existing data model
            </h2>
            <p className="mt-2 text-sm leading-6 text-gray-500 dark:text-gray-400">
              Describe what you want to build. ERP Copilot will map the relevant tables or
              collections, explain their relationships, and suggest a safe implementation sequence.
              Nothing is written to your database.
            </p>
          </div>

          <div className="mt-5 flex flex-col gap-3">
            <textarea
              value={request}
              onChange={(event) => {
                setRequest(event.target.value)
              }}
              onKeyDown={(event) => {
                if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                  void analyze()
                }
              }}
              rows={4}
              placeholder="Example: Add an approval workflow for purchase orders with multiple approval levels."
              className="w-full resize-y rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm leading-6 outline-none transition focus:border-brand-400 focus:ring-2 focus:ring-brand-100 dark:border-gray-800 dark:bg-gray-900 dark:focus:ring-brand-900"
            />
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div className="flex flex-wrap gap-2">
                {EXAMPLES.map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => {
                      setRequest(example)
                    }}
                    className="rounded-full border border-gray-200 px-3 py-1.5 text-xs text-gray-600 hover:border-brand-300 hover:text-brand-700 dark:border-gray-800 dark:text-gray-300 dark:hover:border-brand-700 dark:hover:text-brand-300"
                  >
                    Try an example
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={loading || !request.trim()}
                onClick={() => {
                  void analyze()
                }}
                className="rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading ? 'Analyzing schema...' : 'Build feature plan'}
              </button>
            </div>
            <p className="text-xs text-gray-400">Tip: press Ctrl/Cmd + Enter to analyze.</p>
          </div>
        </section>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        {result && <PlanResult result={result} />}
      </div>
    </div>
  )
}

function PlanResult({ result }: { result: FeaturePlanResponse }) {
  const plan = result.feature
  return (
    <section className="space-y-5 pb-8">
      <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-950 md:p-6">
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-start">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
              Feature plan
            </p>
            <h3 className="mt-1 text-xl font-semibold text-gray-900 dark:text-gray-100">
              {plan.title}
            </h3>
            <p className="mt-2 max-w-4xl text-sm leading-6 text-gray-600 dark:text-gray-300">
              {plan.summary}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${confidenceClass(plan.confidence)}`}
            >
              {plan.confidence} confidence
            </span>
            <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs text-gray-600 dark:bg-gray-900 dark:text-gray-300">
              {result.database.type}
            </span>
          </div>
        </div>
        <div className="mt-5 rounded-xl border border-brand-100 bg-brand-50/70 p-4 dark:border-brand-900/50 dark:bg-brand-950/30">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-700 dark:text-brand-300">
            Recommended approach
          </p>
          <p className="mt-2 text-sm leading-6 text-gray-700 dark:text-gray-200">
            {plan.recommendedApproach}
          </p>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.15fr_0.85fr]">
        <Panel title={`Relevant entities (${plan.entities.length})`}>
          <div className="space-y-3">
            {plan.entities.map((entity) => (
              <div
                key={`${entity.name}-${entity.role}`}
                className="rounded-xl border border-gray-100 p-3 dark:border-gray-900"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <code className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                    {entity.name}
                  </code>
                  <span className="text-xs text-gray-500 dark:text-gray-400">{entity.role}</span>
                </div>
                <p className="mt-1 text-sm leading-5 text-gray-600 dark:text-gray-300">
                  {entity.why}
                </p>
                {entity.fields.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {entity.fields.map((field) => (
                      <code
                        key={field}
                        className="rounded-md bg-gray-100 px-2 py-1 text-[11px] text-gray-600 dark:bg-gray-900 dark:text-gray-300"
                      >
                        {field}
                      </code>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="Relationships to consider">
          {plan.relationships.length === 0 ? (
            <p className="text-sm text-gray-500 dark:text-gray-400">
              No relationships were discovered for this feature.
            </p>
          ) : (
            <div className="space-y-3">
              {plan.relationships.map((relationship, index) => (
                <div
                  key={`${relationship.from}-${relationship.to}-${String(index)}`}
                  className="rounded-xl border border-gray-100 p-3 dark:border-gray-900"
                >
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <code>{relationship.from}</code>
                    <span className="text-gray-400">to</span>
                    <code>{relationship.to}</code>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-gray-500 dark:text-gray-400">
                    {relationship.via}
                  </p>
                  <span className="mt-2 inline-flex rounded-full bg-gray-100 px-2 py-1 text-[11px] text-gray-600 dark:bg-gray-900 dark:text-gray-300">
                    {relationship.kind.replace('_', ' ')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <ListPanel
          title="Suggested implementation sequence"
          items={plan.implementationSteps}
          numbered
        />
        <ListPanel title="Risks and unknowns" items={plan.risks} tone="warning" />
        <ListPanel title="Questions before coding" items={plan.openQuestions} />
        <ListPanel title="Schema evidence" items={plan.evidence} tone="muted" />
      </div>
    </section>
  )
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-950">
      <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100">{title}</h4>
      <div className="mt-4">{children}</div>
    </div>
  )
}

function ListPanel({
  title,
  items,
  tone = 'default',
  numbered = false,
}: {
  title: string
  items: string[]
  tone?: 'default' | 'warning' | 'muted'
  numbered?: boolean
}) {
  return (
    <Panel title={title}>
      {items.length === 0 ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">Nothing flagged.</p>
      ) : (
        <ol className="space-y-2">
          {items.map((item, index) => (
            <li
              key={`${item}-${String(index)}`}
              className="flex gap-3 text-sm leading-6 text-gray-700 dark:text-gray-300"
            >
              {numbered ? (
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-100 text-[11px] font-semibold text-brand-700 dark:bg-brand-900 dark:text-brand-300">
                  {index + 1}
                </span>
              ) : (
                <span
                  className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${tone === 'warning' ? 'bg-amber-500' : 'bg-gray-400'}`}
                />
              )}
              <span>{item}</span>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  )
}

function confidenceClass(confidence: FeaturePlan['confidence']): string {
  if (confidence === 'high')
    return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
  if (confidence === 'medium')
    return 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
  return 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
}
