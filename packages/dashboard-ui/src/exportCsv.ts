import type { Widget } from './types.js'

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function rowsToCsv(rows: Record<string, unknown>[]): string {
  const headers = Array.from(new Set(rows.flatMap((row) => Object.keys(row))))
  if (headers.length === 0) return ''
  const lines = [headers.map(csvCell).join(',')]
  for (const row of rows) {
    lines.push(headers.map((header) => csvCell(row[header])).join(','))
  }
  return `${lines.join('\r\n')}\r\n`
}

export function dashboardToCsv(widgets: Widget[]): string {
  const rows = widgets.flatMap((widget) =>
    (widget.result?.rows ?? []).map((row) => ({
      insight: widget.title,
      question: widget.question,
      ...row,
    })),
  )
  return rowsToCsv(rows)
}

export function downloadTextFile(contents: string, filename: string, type: string): void {
  const blob = new Blob([contents], { type })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export function safeFilename(value: string): string {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return normalized || 'erp-insight'
}
