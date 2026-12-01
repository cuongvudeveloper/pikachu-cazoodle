import { applyD1Migrations } from 'cloudflare:test'
import { env } from 'cloudflare:workers'

// Migrations are applied once per test file; the `d1_migrations` table makes this idempotent.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS)
