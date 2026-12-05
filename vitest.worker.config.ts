import path from 'node:path'
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-pool-workers'
import { defineConfig } from 'vitest/config'

// Worker + D1 integration suite: runs inside workerd with an isolated in-memory D1 database.
export default defineConfig(async () => {
  const migrations = await readD1Migrations(path.join(import.meta.dirname, 'migrations'))
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.jsonc' },
        // The bundled workerd may be older than wrangler.jsonc's compatibility_date.
        // TURN and analytics keys are blanked so a local .dev.vars never makes tests call the real Cloudflare APIs.
        miniflare: {
          compatibilityDate: '2026-08-01',
          bindings: { TEST_MIGRATIONS: migrations, SESSION_SECRET: 'test-session-secret-0123456789', TURN_KEY_ID: '', TURN_KEY_API_TOKEN: '', CF_ACCOUNT_ID: '', CF_ANALYTICS_TOKEN: '', TURN_QUOTA_GB: '' },
        },
      }),
    ],
    test: {
      name: 'worker',
      include: ['tests/worker/**/*.test.ts'],
      setupFiles: ['./tests/worker/setup.ts'],
    },
  }
})
