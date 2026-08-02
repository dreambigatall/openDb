import type { DashboardAiQueryResult, WidgetType } from '../types.js'
import type { ChatMessage } from './types.js'

export function getSavedResult(message: ChatMessage): {
  result: DashboardAiQueryResult
  type: WidgetType
  title: string
} | null {
  const queryResult = message.queryResult
  if (!queryResult) return null

  const requestedType = queryResult.visualizationType ?? 'table'
  const type: WidgetType = requestedType === 'none' ? 'table' : requestedType

  return {
    result: {
      question: queryResult.question,
      explanation: queryResult.explanation,
      module: queryResult.module,
      queryRan: queryResult.queryRan,
      rows: queryResult.rows,
      rowCount: queryResult.rowCount,
      executionTimeMs: queryResult.executionTimeMs,
      provider: queryResult.provider,
      model: queryResult.model,
      responseMode: queryResult.responseMode,
      assumptions: queryResult.assumptions,
      visualizationType: requestedType,
    },
    type,
    title:
      queryResult.question.length > 80
        ? `${queryResult.question.slice(0, 77)}...`
        : queryResult.question,
  }
}
