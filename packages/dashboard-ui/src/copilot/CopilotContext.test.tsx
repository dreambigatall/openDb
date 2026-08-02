import React from 'react'
import { render, fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { CopilotProvider, useCopilot } from './CopilotContext.js'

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

interface QueryResult {
  rows: Record<string, unknown>[]
  rowCount: number
  executionTimeMs: number
  queryRan: string
}

interface ConnectorInterface {
  connect(): Promise<void>
  disconnect(): Promise<void>
  ping(): Promise<boolean>
  getSchemaContext(): Promise<SchemaContext>
  executeQuery(query: string): Promise<QueryResult>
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

const mockSchema: SchemaContext = {
  dbType: 'postgresql',
  dbName: 'test',
  collections: [],
  generatedAt: new Date(),
}

const mockQueryResult: QueryResult = {
  rows: [],
  rowCount: 0,
  executionTimeMs: 0,
  queryRan: '',
}

const mockConnector: ConnectorInterface = {
  connect: () => Promise.resolve(),
  disconnect: () => Promise.resolve(),
  ping: () => Promise.resolve(true),
  executeQuery: () => Promise.resolve(mockQueryResult),
  getSchemaContext: vi.fn().mockResolvedValue(mockSchema),
}

function mockAskResult(
  overrides: Partial<{
    explanation: string
    responseMode: 'database_answer' | 'general_help' | 'clarification_required'
  }> = {},
) {
  return {
    question: 'Hello',
    explanation: overrides.explanation ?? 'Hello back',
    module: 'general',
    queryRan: '',
    rows: [] as Record<string, unknown>[],
    rowCount: 0,
    executionTimeMs: 0,
    provider: 'test',
    model: 'test-model',
    responseMode: overrides.responseMode ?? ('database_answer' as const),
    assumptions: [],
    visualizationType: 'none' as const,
  }
}

function TestConsumer() {
  const { messages, sendMessage, isStreaming } = useCopilot()
  return (
    <div>
      <div data-testid="count">{messages.length}</div>
      <div data-testid="streaming">{String(isStreaming)}</div>
      {messages.map((m) => (
        <div key={m.id}>
          <div data-testid={`msg-${m.role}`}>{m.content}</div>
          <span data-testid={`mode-${m.role}`}>{m.responseMode ?? ''}</span>
        </div>
      ))}
      <button
        onClick={() => {
          void sendMessage('Hello')
        }}
      >
        Send
      </button>
    </div>
  )
}

describe('CopilotContext', () => {
  it('adds user message immediately on send', async () => {
    const mockProvider: LLMProvider = {
      name: 'test',
      model: 'test-model',
      complete: vi.fn().mockResolvedValue({
        text: 'Hello back',
        model: 'test-model',
        provider: 'test',
      }),
    }
    const aiCore = { ask: vi.fn().mockResolvedValue(mockAskResult()) }

    render(
      <CopilotProvider provider={mockProvider} connector={mockConnector} aiCore={aiCore}>
        <TestConsumer />
      </CopilotProvider>,
    )

    fireEvent.click(screen.getByText('Send'))

    expect(screen.getByTestId('msg-user').textContent).toBe('Hello')
    await waitFor(() => {
      expect(screen.getByTestId('streaming').textContent).toBe('false')
    })
  })

  it('adds assistant message after complete()', async () => {
    const mockProvider: LLMProvider = {
      name: 'test',
      model: 'test-model',
      complete: vi.fn().mockResolvedValue({
        text: 'Response text',
        model: 'test-model',
        provider: 'test',
      }),
    }

    render(
      <CopilotProvider provider={mockProvider} connector={mockConnector}>
        <TestConsumer />
      </CopilotProvider>,
    )

    fireEvent.click(screen.getByText('Send'))

    await waitFor(() => {
      expect(screen.getByTestId('msg-assistant').textContent).toBe('Response text')
    })
    expect(screen.getByTestId('mode-assistant').textContent).toBe('general_help')
  })

  it('uses completeStream when available', async () => {
    async function* fakeStream() {
      await Promise.resolve()
      yield 'Hello '
      yield 'world'
    }

    const completeMock = vi.fn().mockResolvedValue({
      text: '',
      model: 'test-model',
      provider: 'test',
    })
    const mockProvider: LLMProvider = {
      name: 'test',
      model: 'test-model',
      complete: completeMock,
      completeStream: vi.fn().mockReturnValue(fakeStream()),
    }

    render(
      <CopilotProvider provider={mockProvider} connector={mockConnector}>
        <TestConsumer />
      </CopilotProvider>,
    )

    fireEvent.click(screen.getByText('Send'))

    await waitFor(() => {
      expect(screen.getByTestId('msg-assistant').textContent).toBe('Hello world')
    })
    expect(completeMock).not.toHaveBeenCalled()
  })

  it('does not fall back to conversational AI when a database query fails', async () => {
    const completeMock = vi.fn().mockResolvedValue({
      text: 'This answer must not be shown',
      model: 'test-model',
      provider: 'test',
    })
    const mockProvider: LLMProvider = {
      name: 'test',
      model: 'test-model',
      complete: completeMock,
    }
    const aiCore = { ask: vi.fn().mockRejectedValue(new Error('Database connection failed.')) }

    render(
      <CopilotProvider provider={mockProvider} connector={mockConnector} aiCore={aiCore}>
        <TestConsumer />
      </CopilotProvider>,
    )

    fireEvent.click(screen.getByText('Send'))

    await waitFor(() => {
      expect(screen.getByTestId('mode-assistant').textContent).toBe('query_failed')
    })
    expect(screen.getByTestId('msg-assistant').textContent).toContain('Database connection failed.')
    expect(completeMock).not.toHaveBeenCalled()
  })

  it('does not fall back to conversational AI when a database query is blocked', async () => {
    const completeMock = vi.fn().mockResolvedValue({
      text: 'This answer must not be shown',
      model: 'test-model',
      provider: 'test',
    })
    const mockProvider: LLMProvider = {
      name: 'test',
      model: 'test-model',
      complete: completeMock,
    }
    const blockedError = Object.assign(new Error('Only read-only queries are allowed.'), {
      responseMode: 'query_blocked' as const,
    })
    const aiCore = { ask: vi.fn().mockRejectedValue(blockedError) }

    render(
      <CopilotProvider provider={mockProvider} connector={mockConnector} aiCore={aiCore}>
        <TestConsumer />
      </CopilotProvider>,
    )

    fireEvent.click(screen.getByText('Send'))

    await waitFor(() => {
      expect(screen.getByTestId('mode-assistant').textContent).toBe('query_blocked')
    })
    expect(screen.getByTestId('msg-assistant').textContent).toContain(
      'Only read-only queries are allowed.',
    )
    expect(completeMock).not.toHaveBeenCalled()
  })

  it('shows clarification mode without calling conversational AI', async () => {
    const completeMock = vi.fn().mockResolvedValue({
      text: 'This answer must not be shown',
      model: 'test-model',
      provider: 'test',
    })
    const mockProvider: LLMProvider = {
      name: 'test',
      model: 'test-model',
      complete: completeMock,
    }
    const aiCore = {
      ask: vi.fn().mockResolvedValue(
        mockAskResult({
          explanation: 'Which revenue definition should I use?',
          responseMode: 'clarification_required',
        }),
      ),
    }

    render(
      <CopilotProvider provider={mockProvider} connector={mockConnector} aiCore={aiCore}>
        <TestConsumer />
      </CopilotProvider>,
    )

    fireEvent.click(screen.getByText('Send'))

    await waitFor(() => {
      expect(screen.getByTestId('mode-assistant').textContent).toBe('clarification_required')
    })
    expect(screen.getByTestId('msg-assistant').textContent).toContain(
      'Which revenue definition should I use?',
    )
    expect(completeMock).not.toHaveBeenCalled()
  })
})
