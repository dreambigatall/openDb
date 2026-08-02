import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const packageDir = dirname(fileURLToPath(import.meta.url))
const rootDir = dirname(resolve(packageDir, '../..'))

export default defineConfig({
  root: packageDir,
  plugins: [react()],
  resolve: {
    alias: {
      '@erp-copilot/ai-core': resolve(rootDir, 'packages/ai-core/src/index.ts'),
      '@erp-copilot/ai-core/prompts': resolve(rootDir, 'packages/ai-core/src/prompts.ts'),
      '@erp-copilot/types': resolve(rootDir, 'packages/types/src/index.ts'),
    },
  },
  optimizeDeps: {
    exclude: ['@anthropic-ai/sdk', 'openai', '@google/generative-ai'],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'schema-layout': ['elkjs/lib/elk.bundled.js'],
          'schema-flow': ['reactflow'],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
    pool: 'threads',
  },
})
