import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// Three projects: pure engines (node), UI components (jsdom) and the Worker + D1 integration suite
// (tests/worker, configured in vitest.worker.config.ts with @cloudflare/vitest-pool-workers).
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          environment: 'node',
          include: ['tests/unit/**/*.test.ts'],
        },
      },
      {
        plugins: [react()],
        test: {
          name: 'web',
          environment: 'jsdom',
          include: ['tests/web/**/*.test.{ts,tsx}'],
        },
      },
      './vitest.worker.config.ts',
    ],
  },
})
