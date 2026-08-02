import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SetupGate } from './SetupGate.js'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const readyStatus = {
  database: {
    type: 'postgresql',
    database: 'erp_demo',
    host: 'localhost:5433',
    connected: true,
  },
  provider: { name: 'claude', model: 'test-model', configured: true },
  ready: true,
}

describe('SetupGate', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('opens the product when database and provider are ready', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(readyStatus)))

    render(
      <SetupGate>
        <div>Ask workspace</div>
      </SetupGate>,
    )

    expect(await screen.findByText('Ask workspace')).toBeInTheDocument()
    expect(screen.queryByText('Connect ERP Copilot')).not.toBeInTheDocument()
  })

  it('shows server-side setup guidance and schema discovery results', async () => {
    const setupStatus = {
      ...readyStatus,
      provider: { ...readyStatus.provider, configured: false },
      ready: false,
    }
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(setupStatus))
      .mockResolvedValueOnce(
        jsonResponse({
          connected: true,
          schema: { collections: 8, fields: 42, estimatedRecords: 1200 },
        }),
      )
      .mockResolvedValueOnce(jsonResponse(setupStatus))
    vi.stubGlobal('fetch', fetchMock)

    render(
      <SetupGate>
        <div>Ask workspace</div>
      </SetupGate>,
    )

    expect(await screen.findByText('Connect ERP Copilot')).toBeInTheDocument()
    expect(screen.getByText(/PG_CONNECTION_STRING=/)).toBeInTheDocument()
    expect(screen.getByText(/CLAUDE_API_KEY=/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Test and continue' }))

    await waitFor(() => {
      expect(screen.getByText('42')).toBeInTheDocument()
      expect(screen.getByText('1,200')).toBeInTheDocument()
    })
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/api/setup/test-connection'), {
      method: 'POST',
    })
  })
})
