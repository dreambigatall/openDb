export type MessageRole = 'user' | 'assistant' | 'system'

export type VisualizationType = 'table' | 'bar' | 'line' | 'pie' | 'metric' | 'none'

export type ResponseMode =
  | 'database_answer'
  | 'general_help'
  | 'clarification_required'
  | 'query_blocked'
  | 'query_failed'

export interface ChatMessage {
  id: string
  role: MessageRole
  content: string
  streaming: boolean // true while tokens are still arriving
  createdAt: Date
  responseMode?: ResponseMode
  /** If the message contains query results, store them for "pin to dashboard" */
  queryResult?: {
    question: string
    explanation: string
    rows: Record<string, unknown>[]
    rowCount: number
    executionTimeMs: number
    queryRan: string
    provider: string
    model: string
    module: string
    responseMode: ResponseMode
    assumptions: string[]
    visualizationType?: VisualizationType
  }
}
