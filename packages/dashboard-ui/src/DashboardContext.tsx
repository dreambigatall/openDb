import { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from 'react'
import type { Widget, WidgetType } from './types.js'
import type { ResponseMode } from './copilot/types.js'

export interface ConnectorInterface {
  connect(): Promise<void>
  disconnect(): Promise<void>
  ping(): Promise<boolean>
  getSchemaContext(): Promise<{
    dbType: 'mongodb' | 'postgresql'
    dbName: string
    collections: Array<{
      name: string
      fields: Array<{ name: string; type: string; nullable: boolean; sample?: unknown }>
      estimatedCount: number
    }>
    generatedAt: Date
  }>
  executeQuery(query: string): Promise<{
    rows: Record<string, unknown>[]
    rowCount: number
    executionTimeMs: number
    queryRan: string
  }>
}

export interface AiCore {
  ask(
    question: string,
    connector: ConnectorInterface,
  ): Promise<{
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
    visualizationType: 'bar' | 'line' | 'pie' | 'metric' | 'table' | 'none'
  }>
}

const STORAGE_KEY = 'opendb-dashboard-widgets'

interface DashboardContextValue {
  widgets: Widget[]
  addWidget: (
    question: string,
    type: WidgetType,
    title: string,
    refreshInterval?: number,
  ) => Promise<void>
  addResultWidget: (result: NonNullable<Widget['result']>, type: WidgetType, title: string) => void
  removeWidget: (id: string) => void
  refreshWidget: (id: string) => Promise<void>
  updateWidget: (id: string, updates: Partial<Widget>) => void
  connector: ConnectorInterface | null
  aiCore: AiCore | null
  clearDashboard: () => void
}

export const DashboardContext = createContext<DashboardContextValue | null>(null)

export function useDashboard(): DashboardContextValue {
  const ctx = useContext(DashboardContext)
  if (!ctx) throw new Error('useDashboard must be used inside DashboardProvider')
  return ctx
}

export function parseStoredWidgets(saved: string | null): Widget[] {
  try {
    if (saved) {
      const parsed = JSON.parse(saved) as unknown
      if (!Array.isArray(parsed)) return []
      return parsed.flatMap((candidate): Widget[] => {
        if (!candidate || typeof candidate !== 'object') return []
        const widget = candidate as Partial<Widget>
        if (
          typeof widget.id !== 'string' ||
          typeof widget.title !== 'string' ||
          typeof widget.question !== 'string' ||
          !['table', 'bar', 'line', 'metric', 'pie'].includes(widget.type ?? '')
        ) {
          return []
        }
        const createdAt = new Date(widget.createdAt ?? Date.now())
        return [
          {
            ...widget,
            id: widget.id,
            title: widget.title,
            question: widget.question,
            type: widget.type as WidgetType,
            loading: false,
            createdAt: Number.isNaN(createdAt.getTime()) ? new Date() : createdAt,
            ...(widget.result
              ? {
                  result: {
                    ...widget.result,
                    assumptions: Array.isArray(widget.result.assumptions)
                      ? widget.result.assumptions
                      : [],
                  },
                }
              : {}),
          },
        ]
      })
    }
  } catch {
    // Ignore
  }
  return []
}

function loadFromStorage(): Widget[] {
  return parseStoredWidgets(localStorage.getItem(STORAGE_KEY))
}

function saveToStorage(widgets: Widget[]): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(widgets.map((widget) => ({ ...widget, loading: false }))),
    )
  } catch {
    // Ignore
  }
}

interface DashboardProviderProps {
  children: ReactNode
  connector: ConnectorInterface
  aiCore: AiCore
  initialWidgets?: Widget[]
}

export function DashboardProvider({
  children,
  connector,
  aiCore,
  initialWidgets = [],
}: DashboardProviderProps) {
  const [widgets, setWidgets] = useState<Widget[]>(() => {
    const saved = loadFromStorage()
    return saved.length > 0 ? saved : initialWidgets
  })

  useEffect(() => {
    saveToStorage(widgets)
  }, [widgets])

  const fetchWidget = useCallback(
    async (widget: Widget): Promise<Widget> => {
      try {
        const result = await aiCore.ask(widget.question, connector)
        const { error: _prevError, ...rest } = widget
        void _prevError
        return { ...rest, result, loading: false }
      } catch (err) {
        return {
          ...widget,
          loading: false,
          error: err instanceof Error ? err.message : 'Unknown error',
        }
      }
    },
    [aiCore, connector],
  )

  const addWidget = useCallback(
    async (question: string, type: WidgetType, title: string, refreshInterval?: number) => {
      const newWidget: Widget = {
        id: crypto.randomUUID(),
        title,
        question,
        type,
        loading: true,
        createdAt: new Date(),
        ...(refreshInterval ? { refreshInterval } : {}),
      }
      setWidgets((prev) => [...prev, newWidget])
      const filled = await fetchWidget(newWidget)
      setWidgets((prev) => prev.map((w) => (w.id === filled.id ? filled : w)))
    },
    [fetchWidget],
  )

  const removeWidget = useCallback((id: string) => {
    setWidgets((prev) => prev.filter((w) => w.id !== id))
  }, [])

  const addResultWidget = useCallback(
    (result: NonNullable<Widget['result']>, type: WidgetType, title: string) => {
      setWidgets((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          title,
          question: result.question,
          type,
          result,
          loading: false,
          createdAt: new Date(),
        },
      ])
    },
    [],
  )

  const updateWidget = useCallback((id: string, updates: Partial<Widget>) => {
    setWidgets((prev) => prev.map((w) => (w.id === id ? { ...w, ...updates } : w)))
  }, [])

  const refreshWidget = useCallback(
    async (id: string) => {
      setWidgets((prev) => prev.map((w) => (w.id === id ? { ...w, loading: true } : w)))
      const widget = widgets.find((w) => w.id === id)
      if (!widget) return
      const filled = await fetchWidget({ ...widget, loading: true })
      setWidgets((prev) => prev.map((w) => (w.id === filled.id ? filled : w)))
    },
    [widgets, fetchWidget],
  )

  const clearDashboard = useCallback(() => {
    setWidgets([])
    localStorage.removeItem(STORAGE_KEY)
  }, [])

  useEffect(() => {
    const intervals = widgets
      .filter((w) => w.refreshInterval && w.refreshInterval > 0)
      .map((w) => {
        const refreshInterval = w.refreshInterval ?? 0
        return setInterval(() => {
          void fetchWidget({ ...w, loading: true }).then((updated) => {
            setWidgets((prev) => prev.map((widget) => (widget.id === w.id ? updated : widget)))
          })
        }, refreshInterval * 1000)
      })

    return () => {
      intervals.forEach(clearInterval)
    }
  }, [widgets, fetchWidget])

  return (
    <DashboardContext.Provider
      value={{
        widgets,
        addWidget,
        addResultWidget,
        removeWidget,
        refreshWidget,
        updateWidget,
        clearDashboard,
        connector,
        aiCore,
      }}
    >
      {children}
    </DashboardContext.Provider>
  )
}
