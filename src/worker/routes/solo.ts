import { Hono } from 'hono'
import { z } from 'zod'
import type { MatchDetailResponse } from '../../shared/api'
import { getGameMeta } from '../../shared/games'
import { requireUser } from '../auth/session'
import { now } from '../clock'
import { loadMatchSummaries, recordSoloMatch } from '../db/matches'
import type { AppEnv } from '../env'
import { fail } from '../http/errors'
import { parseJson } from '../http/validation'
import { getServerGame } from '../games'

const MAX_SOLO_SECONDS = 3 * 60 * 60
const schema = z.object({
  score: z.number().int(),
  level: z.number().int(),
  durationSeconds: z.number().int(),
  outcome: z.string().max(32),
})

export const soloRoutes = new Hono<AppEnv>()

/** Solo results are history only (unranked); the server bounds them with the game's own ceilings. */
soloRoutes.post('/solo/:gameId/results', async (c) => {
  const user = requireUser(c)
  const meta = getGameMeta(c.req.param('gameId'))
  if (!meta) return fail('not_found')
  const game = getServerGame(meta.id)
  if (!meta.hasSolo || !game.validateSolo) return fail('not_supported')
  const body = await parseJson(c, schema)
  if (body.durationSeconds < 1 || body.durationSeconds > MAX_SOLO_SECONDS || body.level < 1) fail('invalid_body')
  if (!game.validateSolo(body)) fail('invalid_body')
  const t = now()
  const matchId = await recordSoloMatch(c.env.DB, {
    roomId: null,
    gameId: meta.id,
    roomName: null,
    mode: 'solo',
    ranked: false,
    settingsJson: '{}',
    startedAt: t - body.durationSeconds * 1000,
    endedAt: t,
    durationSeconds: body.durationSeconds,
    participants: [{
      userId: user.id, placement: 1, score: body.score, eliminated: false, ratingBefore: 1000, ratingAfter: 1000,
      details: { level: body.level }, win: false,
    }],
  })
  const [match] = await loadMatchSummaries(c.env.DB, [matchId])
  return c.json<MatchDetailResponse>({ match: match! })
})
