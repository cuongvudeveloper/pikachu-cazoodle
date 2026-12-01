import type { D1Migration } from 'cloudflare:test'

declare global {
  namespace Cloudflare {
    interface Env {
      DB: D1Database
      ASSETS: Fetcher
      TEST_MIGRATIONS: D1Migration[]
      SESSION_SECRET: string
      GIPHY_API_KEY?: string
    }
  }
}

export {}
