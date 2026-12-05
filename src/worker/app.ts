import { Hono } from 'hono'
import type { ApiError } from '../shared/api'
import { loadAuth } from './auth/session'
import type { AppEnv } from './env'
import { ApiException } from './http/errors'
import { bodyLimit, csrfGuard, securityHeaders } from './http/middleware'
import { accountRoutes } from './routes/account'
import { announcementRoutes } from './routes/announcements'
import { authRoutes } from './routes/auth'
import { catalogueRoutes } from './routes/catalogue'
import { chatRoutes } from './routes/chat'
import { dmRoutes } from './routes/dm'
import { giphyRoutes } from './routes/giphy'
import { roomRoutes } from './routes/rooms'
import { soloRoutes } from './routes/solo'
import { voiceRoutes } from './routes/voice'

const app = new Hono<AppEnv>()

app.use('*', securityHeaders)

const api = new Hono<AppEnv>()
api.use('*', async (c, next) => {
  c.set('ip', c.req.header('cf-connecting-ip') ?? 'unknown')
  await next()
})
api.use('*', csrfGuard, bodyLimit, loadAuth)
api.route('/auth', authRoutes)
api.route('/account', accountRoutes)
api.route('/', catalogueRoutes)
api.route('/', roomRoutes)
api.route('/', chatRoutes)
api.route('/', voiceRoutes)
api.route('/', dmRoutes)
api.route('/', giphyRoutes)
api.route('/', soloRoutes)
api.route('/', announcementRoutes)
api.all('*', (c) => c.json<ApiError>({ error: 'not_found' }, 404))

app.route('/api', api)

app.onError((err, c) => {
  if (err instanceof ApiException) return c.json<ApiError>({ error: err.code }, err.status)
  console.error('unhandled error', err)
  return c.json<ApiError>({ error: 'internal' }, 500)
})

// Static assets are served by the platform (run_worker_first is only /api/*); anything else that
// reaches the Worker falls through to the assets binding.
app.notFound((c) => (new URL(c.req.url).pathname.startsWith('/api/') ? c.json<ApiError>({ error: 'not_found' }, 404) : c.env.ASSETS.fetch(c.req.raw)))

export default app
