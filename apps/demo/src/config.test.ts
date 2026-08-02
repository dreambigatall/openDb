import { describe, expect, it } from 'vitest'
import config, { validateConfig } from './config.js'

describe('production configuration validation', () => {
  it('requires explicit secrets, database, host, and CORS configuration', () => {
    const { apiKey: _apiKey, ...aiWithoutKey } = config.ai
    void _apiKey
    const errors = validateConfig(
      {
        ...config,
        environment: 'production',
        database: { type: 'postgresql', connectionString: 'postgresql://configured-at-runtime' },
        ai: aiWithoutKey,
      },
      {},
    )

    expect(errors).toContain('An AI provider API key is required in production.')
    expect(errors).toContain('CORS_ORIGINS must be explicit in production.')
    expect(errors).toContain('HOST must be explicit in production.')
    expect(errors).toContain('PG_CONNECTION_STRING is required for PostgreSQL in production.')
  })

  it('rejects unsupported database type values in every environment', () => {
    expect(validateConfig(config, { DB_TYPE: 'mysql' })).toContain(
      'DB_TYPE must be either postgresql or mongodb.',
    )
  })
})
