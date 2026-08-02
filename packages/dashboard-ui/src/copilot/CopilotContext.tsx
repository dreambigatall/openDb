import { createContext, useContext, useState, useCallback, useRef, type ReactNode } from 'react'
import type { ChatMessage, ResponseMode, VisualizationType } from './types.js'

interface SchemaContext {
  dbType: 'mongodb' | 'postgresql'
  dbName: string
  collections: Array<{
    name: string
    fields: Array<{ name: string; type: string; nullable: boolean; sample?: unknown }>
    estimatedCount: number
  }>
  generatedAt: Date
}

interface ConnectorInterface {
  connect(): Promise<void>
  disconnect(): Promise<void>
  ping(): Promise<boolean>
  getSchemaContext(): Promise<SchemaContext>
  executeQuery(query: string): Promise<{
    rows: Record<string, unknown>[]
    rowCount: number
    executionTimeMs: number
    queryRan: string
  }>
}

interface LLMProvider {
  name: string
  model: string
  complete: (
    systemPrompt: string,
    userMessage: string,
  ) => Promise<{
    text: string
    model: string
    provider: string
  }>
  completeStream?: (
    systemPrompt: string,
    userMessage: string,
  ) => AsyncGenerator<string, void, unknown>
}

/** Same contract as DashboardContext AiCore — runs NL → query + data (like widgets). */
export interface CopilotAiCore {
  ask: (
    question: string,
    connector: ConnectorInterface,
  ) => Promise<{
    question: string
    explanation: string
    module: string
    queryRan: string
    rows: Record<string, unknown>[]
    rowCount: number
    executionTimeMs: number
    provider: string
    model: string
    responseMode: ResponseMode
    assumptions: string[]
    visualizationType: VisualizationType
  }>
}

function groundedFailure(error: unknown): {
  content: string
  responseMode: Extract<ResponseMode, 'query_blocked' | 'query_failed'>
} {
  if (typeof error === 'object' && error !== null) {
    const candidate = error as { message?: unknown; responseMode?: unknown }
    const content =
      typeof candidate.message === 'string'
        ? candidate.message
        : 'The database question could not be completed.'
    return {
      content,
      responseMode: candidate.responseMode === 'query_blocked' ? 'query_blocked' : 'query_failed',
    }
  }

  return {
    content: 'The database question could not be completed.',
    responseMode: 'query_failed',
  }
}

function buildSystemPrompt(_schema: SchemaContext): string {
  return `You are an ERP database assistant.`
}

interface CopilotContextValue {
  messages: ChatMessage[]
  isStreaming: boolean
  sendMessage: (text: string) => Promise<void>
  clearChat: () => void
}

const CopilotContext = createContext<CopilotContextValue | null>(null)

export function useCopilot(): CopilotContextValue {
  const ctx = useContext(CopilotContext)
  if (!ctx) throw new Error('useCopilot must be used inside CopilotProvider')
  return ctx
}

interface CopilotProviderProps {
  children: ReactNode
  provider: LLMProvider
  connector: ConnectorInterface
  /** When set (demo app), chat answers use the same /api/query path as widgets. */
  aiCore?: CopilotAiCore
  pageContext?: string
}

export function CopilotProvider({
  children,
  provider,
  connector,
  aiCore,
  pageContext = 'ERP dashboard',
}: CopilotProviderProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [isStreaming, setIsStreaming] = useState(false)
  const schemaRef = useRef<SchemaContext | null>(null)

  const getSchema = useCallback(async (): Promise<SchemaContext> => {
    if (!schemaRef.current) {
      schemaRef.current = await connector.getSchemaContext()
    }
    return schemaRef.current
  }, [connector])

  const sendMessage = useCallback(
    async (text: string) => {
      if (isStreaming) return

      const userMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'user',
        content: text,
        streaming: false,
        createdAt: new Date(),
      }
      setMessages((prev) => [...prev, userMsg])
      setIsStreaming(true)

      const assistantId = crypto.randomUUID()
      const assistantMsg: ChatMessage = {
        id: assistantId,
        role: 'assistant',
        content: '',
        streaming: true,
        createdAt: new Date(),
      }
      setMessages((prev) => [...prev, assistantMsg])

      try {
        if (aiCore) {
          try {
            const result = await aiCore.ask(text, connector)
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== assistantId) return m
                return {
                  ...m,
                  content: result.explanation || '',
                  responseMode: result.responseMode,
                  streaming: false,
                  ...(result.rows.length > 0
                    ? {
                        queryResult: {
                          question: result.question,
                          explanation: result.explanation,
                          rows: result.rows,
                          rowCount: result.rowCount,
                          executionTimeMs: result.executionTimeMs,
                          queryRan: result.queryRan,
                          provider: result.provider,
                          model: result.model,
                          module: result.module,
                          responseMode: result.responseMode,
                          assumptions: result.assumptions,
                          visualizationType: result.visualizationType,
                        },
                      }
                    : {}),
                }
              }),
            )
            return
          } catch (error) {
            const failure = groundedFailure(error)
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      content: failure.content,
                      responseMode: failure.responseMode,
                      streaming: false,
                    }
                  : m,
              ),
            )
            return
          }
        }

        const schema = await getSchema()
        const systemPrompt =
          buildSystemPrompt(schema) +
          `
  
  You are also an ERP assistant chat copilot.
  Current page context: ${pageContext}
  When you generate a query, explain the results in plain English too.
  Keep answers concise — 2-3 sentences max unless asked for detail.`

        if (provider.completeStream) {
          const stream = provider.completeStream(systemPrompt, text)
          for await (const chunk of stream) {
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + chunk } : m)),
            )
          }
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, responseMode: 'general_help' } : m)),
          )
        } else {
          const response = await provider.complete(systemPrompt, text)
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, content: response.text, responseMode: 'general_help' }
                : m,
            ),
          )
        }
      } catch (error) {
        const failure = groundedFailure(error)
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, content: failure.content, responseMode: failure.responseMode }
              : m,
          ),
        )
      } finally {
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, streaming: false } : m)),
        )
        setIsStreaming(false)
      }
    },
    [isStreaming, provider, connector, aiCore, getSchema, pageContext],
  )

  const clearChat = useCallback(() => {
    setMessages([])
  }, [])

  return (
    <CopilotContext.Provider value={{ messages, isStreaming, sendMessage, clearChat }}>
      {children}
    </CopilotContext.Provider>
  )
}
