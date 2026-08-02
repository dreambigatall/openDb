import type { AiQueryResult } from '@erp-copilot/ai-core'

export type DashboardAiQueryResult = AiQueryResult & { assumptions: string[] }

export type WidgetType = 'table' | 'bar' | 'line' | 'metric' | 'pie'

export interface Widget {
  id: string
  title: string
  question: string // the natural language question
  type: WidgetType
  result?: DashboardAiQueryResult // last fetched result
  loading: boolean
  error?: string
  createdAt: Date
  refreshInterval?: number // in seconds, 0 = no auto-refresh
}

export interface DashboardConfig {
  title: string
  widgets: Widget[]
}
