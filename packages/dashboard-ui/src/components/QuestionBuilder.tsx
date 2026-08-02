import { useState, useEffect } from 'react'

interface Template {
  id: string
  name: string
  template: string
  placeholders: {
    key: string
    label: string
    options?: string[]
    type: 'text' | 'select' | 'date'
  }[]
  category: string
}

const templates: Template[] = [
  {
    id: 'metric-total',
    name: 'Total by Category',
    template: 'Show me total {metric} from {table}',
    category: 'Analytics',
    placeholders: [
      {
        key: 'metric',
        label: 'What to measure',
        type: 'select',
        options: ['revenue', 'sales', 'orders', 'quantity', 'count'],
      },
      {
        key: 'table',
        label: 'Data source',
        type: 'select',
        options: ['orders', 'invoices', 'products', 'customers'],
      },
    ],
  },
  {
    id: 'top-n',
    name: 'Top N Items',
    template: 'Show me top {number} {items} by {metric}',
    category: 'Ranking',
    placeholders: [
      { key: 'number', label: 'How many', type: 'select', options: ['5', '10', '20', '50'] },
      {
        key: 'items',
        label: 'Items',
        type: 'select',
        options: ['customers', 'products', 'orders', 'employees'],
      },
      {
        key: 'metric',
        label: 'Sort by',
        type: 'select',
        options: ['revenue', 'sales', 'quantity', 'amount'],
      },
    ],
  },
  {
    id: 'time-period',
    name: 'Time Period Analysis',
    template: 'Show me {metric} from the last {period}',
    category: 'Time',
    placeholders: [
      {
        key: 'metric',
        label: 'What to measure',
        type: 'select',
        options: ['revenue', 'orders', 'customers', 'sales'],
      },
      {
        key: 'period',
        label: 'Time period',
        type: 'select',
        options: ['week', 'month', 'quarter', 'year'],
      },
    ],
  },
  {
    id: 'comparison',
    name: 'Compare Groups',
    template: 'Compare {group1} vs {group2} by {metric}',
    category: 'Comparison',
    placeholders: [
      { key: 'group1', label: 'First group', type: 'text' },
      { key: 'group2', label: 'Second group', type: 'text' },
      { key: 'metric', label: 'Measure', type: 'select', options: ['revenue', 'sales', 'orders'] },
    ],
  },
  {
    id: 'status-count',
    name: 'Count by Status',
    template: 'How many {items} have status {status}?',
    category: 'Status',
    placeholders: [
      {
        key: 'items',
        label: 'Items',
        type: 'select',
        options: ['orders', 'invoices', 'customers', 'products'],
      },
      {
        key: 'status',
        label: 'Status',
        type: 'select',
        options: ['active', 'completed', 'pending', 'cancelled', 'paid', 'unpaid'],
      },
    ],
  },
  {
    id: 'location',
    name: 'Group by Location',
    template: 'Show {metric} by {location}',
    category: 'Location',
    placeholders: [
      {
        key: 'metric',
        label: 'What to measure',
        type: 'select',
        options: ['revenue', 'orders', 'customers', 'sales'],
      },
      {
        key: 'location',
        label: 'Group by',
        type: 'select',
        options: ['region', 'city', 'country', 'state', 'store'],
      },
    ],
  },
  {
    id: 'list-all',
    name: 'List All Records',
    template: 'List all {items}',
    category: 'General',
    placeholders: [
      {
        key: 'items',
        label: 'What to list',
        type: 'select',
        options: ['customers', 'products', 'orders', 'employees', 'invoices'],
      },
    ],
  },
  {
    id: 'recent',
    name: 'Recent Records',
    template: 'Show me recent {items}',
    category: 'General',
    placeholders: [
      {
        key: 'items',
        label: 'Items',
        type: 'select',
        options: ['orders', 'customers', 'invoices', 'products'],
      },
    ],
  },
]

interface QuestionBuilderProps {
  onSubmit: (question: string) => void
  onClose: () => void
}

export function QuestionBuilder({ onSubmit, onClose }: QuestionBuilderProps) {
  const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(null)
  const [values, setValues] = useState<Record<string, string>>({})
  const [preview, setPreview] = useState('')

  // Build preview when values change
  useEffect(() => {
    if (!selectedTemplate) {
      setPreview('')
      return
    }

    let q = selectedTemplate.template
    for (const ph of selectedTemplate.placeholders) {
      const val = values[ph.key] || `[${ph.label}]`
      q = q.replace(`{${ph.key}}`, val)
    }
    setPreview(q)
  }, [selectedTemplate, values])

  const handleSubmit = () => {
    if (preview && !preview.includes('[')) {
      onSubmit(preview)
    }
  }

  const groupedTemplates: Record<string, Template[]> = {}
  for (const t of templates) {
    const cat = t.category
    if (!cat) continue
    if (!groupedTemplates[cat]) groupedTemplates[cat] = []
    groupedTemplates[cat].push(t)
  }

  const categoryIcons: Record<string, string> = {
    Analytics: '📊',
    Ranking: '🏆',
    Time: '📅',
    Comparison: '⚖️',
    Status: '📋',
    Location: '🌍',
    General: '📋',
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg mx-4 overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Question Builder</h2>
            <p className="text-sm text-gray-500">Choose a template and fill in the blanks</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <svg
              width="20"
              height="20"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M5 5l10 10M15 5L5 15" />
            </svg>
          </button>
        </div>

        <div className="p-5 max-h-[60vh] overflow-y-auto">
          {!selectedTemplate ? (
            <>
              {/* Template Categories */}
              {Object.entries(groupedTemplates).map(([category, tpls]) => (
                <div key={category} className="mb-4">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-lg">{categoryIcons[category] || '📋'}</span>
                    <h3 className="text-sm font-medium text-gray-700">{category}</h3>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {tpls.map((t) => (
                      <button
                        key={t.id}
                        onClick={() => {
                          setSelectedTemplate(t)
                          setValues({})
                        }}
                        className="text-left px-3 py-2 rounded-lg border border-gray-200 hover:border-brand-300 hover:bg-brand-50 transition-colors"
                      >
                        <span className="text-sm font-medium text-gray-800">{t.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </>
          ) : (
            <>
              {/* Selected Template */}
              <button
                onClick={() => {
                  setSelectedTemplate(null)
                  setValues({})
                }}
                className="text-sm text-brand-600 hover:text-brand-800 mb-4 flex items-center gap-1"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M10 4L6 8l4 4" />
                </svg>
                Back to templates
              </button>

              <h3 className="text-lg font-medium text-gray-900 mb-4">{selectedTemplate.name}</h3>

              {/* Placeholder Inputs */}
              <div className="space-y-4 mb-6">
                {selectedTemplate.placeholders.map((ph) => (
                  <div key={ph.key}>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      {ph.label}
                    </label>
                    {ph.type === 'select' && ph.options ? (
                      <select
                        value={values[ph.key] || ''}
                        onChange={(e) => {
                          setValues((v) => ({ ...v, [ph.key]: e.target.value }))
                        }}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500"
                      >
                        <option value="">Select...</option>
                        {ph.options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={values[ph.key] || ''}
                        onChange={(e) => {
                          setValues((v) => ({ ...v, [ph.key]: e.target.value }))
                        }}
                        placeholder={`Enter ${ph.label.toLowerCase()}...`}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500"
                      />
                    )}
                  </div>
                ))}
              </div>

              {/* Preview */}
              <div className="bg-gray-50 rounded-lg p-4 mb-4">
                <p className="text-xs text-gray-500 mb-1">Your question:</p>
                <p className="text-sm font-medium text-gray-900">
                  {preview || 'Fill in the blanks above...'}
                </p>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        {selectedTemplate && (
          <div className="px-5 py-4 border-t border-gray-200 flex justify-end gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800"
            >
              Cancel
            </button>
            <button
              onClick={handleSubmit}
              disabled={!preview || preview.includes('[')}
              className="px-4 py-2 bg-brand-500 text-white text-sm font-medium rounded-lg
                hover:bg-brand-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              Ask Question
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

interface SuggestionChipProps {
  question: string
  onClick: () => void
}

export function SuggestionChip({ question, onClick }: SuggestionChipProps) {
  return (
    <button
      onClick={onClick}
      className="text-xs px-2 py-1 rounded-md bg-gray-100 text-gray-600
        hover:bg-brand-50 hover:text-brand-600 transition-colors border border-gray-200
        hover:border-brand-200 text-left truncate max-w-[200px]"
    >
      {question.length > 35 ? question.slice(0, 35) + '...' : question}
    </button>
  )
}
