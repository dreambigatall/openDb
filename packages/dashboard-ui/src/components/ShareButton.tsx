import { useState, useEffect } from 'react'
import { getApiBaseUrl } from '../apiBaseUrl.js'
import type { Widget } from '../types.js'
import { dashboardToCsv, downloadTextFile } from '../exportCsv.js'

interface ShareButtonProps {
  /** Current dashboard widgets included in JSON and CSV exports. */
  widgets: Widget[]
  onExport?: (widgets: Widget[]) => Promise<void>
}

export function ShareButton({ widgets, onExport }: ShareButtonProps) {
  const [showMenu, setShowMenu] = useState(false)
  const [exporting, setExporting] = useState(false)

  const handleExport = async (format: 'json' | 'csv') => {
    setExporting(true)
    try {
      if (format === 'json') {
        if (onExport) {
          await onExport(widgets)
        } else {
          downloadTextFile(
            JSON.stringify(widgets, null, 2),
            'erp-dashboard.json',
            'application/json',
          )
        }
      } else {
        const csv = dashboardToCsv(widgets)
        if (csv) downloadTextFile(csv, 'erp-dashboard.csv', 'text/csv;charset=utf-8')
      }
    } catch (err) {
      console.error('Export failed:', err)
    } finally {
      setExporting(false)
      setShowMenu(false)
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setShowMenu(!showMenu)
        }}
        className="flex items-center gap-2 px-3 py-2 text-sm text-gray-600 dark:text-gray-300
          hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        >
          <circle cx="8" cy="8" r="6" />
          <path d="M8 4v8M4 8h8" />
        </svg>
        Export
      </button>

      {showMenu && (
        <div
          className="absolute right-0 top-full mt-1 bg-white dark:bg-gray-900 border border-gray-200
            dark:border-gray-700 rounded-lg shadow-lg py-1 min-w-[160px] z-50"
        >
          <button
            onClick={() => {
              void handleExport('json')
            }}
            disabled={exporting}
            className="w-full text-left px-4 py-2 text-sm text-gray-700 dark:text-gray-200
              hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center gap-2"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <path d="M2 2h12v12H2zM8 6v4M6 8h4" />
            </svg>
            Export JSON
          </button>
          <button
            onClick={() => {
              void handleExport('csv')
            }}
            className="w-full text-left px-4 py-2 text-sm text-gray-700 dark:text-gray-200
              hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center gap-2"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <path d="M12 4l-4 4M8 6L4 10M12 12l-4-4M8 10l4 4" />
            </svg>
            Export CSV
          </button>
        </div>
      )}
    </div>
  )
}

interface TemplateSelectorProps {
  onSelect: (template: {
    id: string
    widgets: { title: string; question: string; type: string }[]
  }) => void
  onClose: () => void
}

export function TemplateSelector({ onSelect, onClose }: TemplateSelectorProps) {
  const [templates, setTemplates] = useState<
    {
      id: string
      name: string
      description: string
      widgets: { title: string; question: string; type: string }[]
    }[]
  >([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const base = getApiBaseUrl()
    fetch(`${base}/api/dashboard/templates`)
      .then((res) => res.json())
      .then((data: { templates?: typeof templates }) => {
        setTemplates(data.templates || [])
      })
      .catch(() => {
        setTemplates([])
      })
      .finally(() => {
        setLoading(false)
      })
  }, [])

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg mx-4 overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Dashboard Templates</h2>
            <p className="text-sm text-gray-500">Start with a pre-built dashboard</p>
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
          {loading ? (
            <div className="text-center py-8 text-gray-500">Loading templates...</div>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              {templates.map((t) => (
                <button
                  key={t.id}
                  onClick={() => {
                    onSelect(t)
                    onClose()
                  }}
                  className="text-left p-4 rounded-lg border border-gray-200 hover:border-brand-300
                    hover:bg-brand-50 transition-colors"
                >
                  <h3 className="text-sm font-medium text-gray-900 mb-1">{t.name}</h3>
                  <p className="text-xs text-gray-500">{t.description}</p>
                  <div className="mt-2 flex gap-1">
                    {t.widgets.slice(0, 3).map((w, i) => (
                      <span
                        key={i}
                        className="text-[10px] px-1.5 py-0.5 bg-gray-100 rounded text-gray-600"
                      >
                        {w.type}
                      </span>
                    ))}
                    {t.widgets.length > 3 && (
                      <span className="text-[10px] text-gray-400">+{t.widgets.length - 3}</span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
