import { useState, type ReactNode } from 'react'
import type { Widget, WidgetType } from '../types.js'
import { useDashboard } from '../DashboardContext.js'
import { downloadTextFile, rowsToCsv, safeFilename } from '../exportCsv.js'

interface WidgetCardProps {
  widget: Widget
  children: ReactNode
}

const TYPES: WidgetType[] = ['table', 'bar', 'line', 'pie', 'metric']

export function WidgetCard({ widget, children }: WidgetCardProps) {
  const { removeWidget, refreshWidget, updateWidget } = useDashboard()
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(widget.title)
  const [type, setType] = useState<WidgetType>(widget.type)
  const [refreshInterval, setRefreshInterval] = useState(widget.refreshInterval ?? 0)

  const saveSettings = () => {
    const nextTitle = title.trim()
    if (!nextTitle) return
    updateWidget(widget.id, {
      title: nextTitle,
      type,
      refreshInterval,
    })
    setEditing(false)
  }

  const exportCsv = () => {
    const csv = rowsToCsv(widget.result?.rows ?? [])
    if (csv) downloadTextFile(csv, `${safeFilename(widget.title)}.csv`, 'text/csv;charset=utf-8')
  }

  return (
    <div className="flex min-h-[220px] min-w-0 flex-col overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
      <div className="border-b border-gray-100 px-4 py-3 dark:border-gray-800">
        {editing ? (
          <div className="space-y-3">
            <label className="block text-xs font-medium text-gray-500 dark:text-gray-400">
              Insight name
              <input
                value={title}
                onChange={(event) => {
                  setTitle(event.target.value)
                }}
                className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-sm text-gray-900 focus:border-brand-500 focus:outline-none dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs font-medium text-gray-500 dark:text-gray-400">
                Display
                <select
                  value={type}
                  onChange={(event) => {
                    setType(event.target.value as WidgetType)
                  }}
                  className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs dark:border-gray-700 dark:bg-gray-950"
                >
                  {TYPES.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-medium text-gray-500 dark:text-gray-400">
                Auto-refresh
                <select
                  value={refreshInterval}
                  onChange={(event) => {
                    setRefreshInterval(Number(event.target.value))
                  }}
                  className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs dark:border-gray-700 dark:bg-gray-950"
                >
                  <option value={0}>Off</option>
                  <option value={60}>1 minute</option>
                  <option value={300}>5 minutes</option>
                  <option value={900}>15 minutes</option>
                  <option value={3600}>1 hour</option>
                </select>
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setTitle(widget.title)
                  setType(widget.type)
                  setRefreshInterval(widget.refreshInterval ?? 0)
                  setEditing(false)
                }}
                className="rounded-lg px-2.5 py-1.5 text-xs text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!title.trim()}
                onClick={saveSettings}
                className="rounded-lg bg-brand-500 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-brand-700 disabled:opacity-50"
              >
                Save
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-gray-900 dark:text-gray-100">
                {widget.title}
              </p>
              <p className="mt-0.5 max-w-[260px] truncate font-mono text-xs text-gray-400">
                {widget.question}
              </p>
            </div>
            <div className="flex shrink-0 gap-1">
              {widget.result && widget.result.rows.length > 0 && (
                <IconButton label="Export CSV" onClick={exportCsv}>
                  <path d="M8 2v8M4 6l4 4 4-4M3 13h10" />
                </IconButton>
              )}
              <IconButton
                label="Edit insight"
                onClick={() => {
                  setEditing(true)
                }}
              >
                <path d="M11.5 2.5l2 2L6 12H4v-2z" />
              </IconButton>
              <IconButton
                label="Refresh"
                onClick={() => {
                  void refreshWidget(widget.id)
                }}
              >
                <path d="M13.65 2.35A8 8 0 1 0 15 8h-2a6 6 0 1 1-1.05-3.4L10 6h5V1z" />
              </IconButton>
              <IconButton
                label="Remove"
                danger
                onClick={() => {
                  removeWidget(widget.id)
                }}
              >
                <path d="M12 4L4 12M4 4l8 8" />
              </IconButton>
            </div>
          </div>
        )}
      </div>

      <div className="min-h-[180px] min-w-0 flex-1 overflow-hidden p-4">
        {widget.loading && (
          <div className="flex h-full items-center justify-center gap-2 text-sm text-gray-400">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
            Refreshing...
          </div>
        )}
        {widget.error && !widget.loading && (
          <div className="rounded-lg bg-red-50 p-3 text-sm text-red-500 dark:bg-red-950/40">
            {widget.error}
          </div>
        )}
        {!widget.loading && !widget.error && children}
      </div>

      {widget.result && (
        <div className="flex items-center justify-between border-t border-gray-100 px-4 py-2 text-xs text-gray-400 dark:border-gray-800">
          <span>
            {widget.result.rowCount} rows - {widget.result.executionTimeMs} ms
          </span>
          <span className="font-mono">
            {widget.result.provider}/{widget.result.model}
          </span>
        </div>
      )}
    </div>
  )
}

function IconButton({
  label,
  onClick,
  danger = false,
  children,
}: {
  label: string
  onClick: () => void
  danger?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 dark:hover:bg-gray-800 ${danger ? 'hover:text-red-500' : 'hover:text-gray-600 dark:hover:text-gray-200'}`}
      title={label}
      aria-label={label}
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {children}
      </svg>
    </button>
  )
}
