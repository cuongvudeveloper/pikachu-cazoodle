import { Hono } from 'hono'
import { z } from 'zod'
import type {
  GamesResponse, LeaderboardResponse, MatchDetailResponse, MatchListResponse, OverviewResponse, ProfileResponse,
} from '../../shared/api'
import { GAMES, isGameId, listGames } from '../../shared/games'
import { usernameKey } from '../auth/rules'
import { now } from '../clock'
import {
  HISTORY_PAGE_SIZE, decodeCursor, emptyStats, encodeCursor, leaderboardAllTime, leaderboardSince, listUserMatchIds,
  loadMatchSummaries, loadUserStats, overviewStats,
} from '../db/matches'
import { findUserByKey, loadAvatar, toUserPublic } from '../db/users'
import type { AppEnv } from '../env'
import { fail } from '../http/errors'
import { requireId } from '../http/validation'
import { sweepRooms } from '../services/sweep'

const WEEK_MS = 7 * 24 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

export const catalogueRoutes = new Hono<AppEnv>()

catalogueRoutes.get('/games', (c) => c.json<GamesResponse>({ games: listGames() }))

/**
 * Profile picture bytes. The URL carries a version (`?v=<upload time>`) that changes on every upload,
 * so the response is cacheable forever.
 */
catalogueRoutes.get('/avatars/:id', async (c) => {
  const avatar = (await loadAvatar(c.env.DB, requireId(c.req.param('id')))) ?? fail('not_found')
  return c.body(avatar.data, 200, {
    'Content-Type': avatar.mime,
    'Cache-Control': 'public, max-age=31536000, immutable',
  })
})

catalogueRoutes.get('/users/:username', async (c) => {
  const db = c.env.DB
  const user = (await findUserByKey(db, usernameKey(c.req.param('username')))) ?? fail('not_found')
  const stored = await loadUserStats(db, user.id)
  const stats = listGames().map((g) => stored.find((s) => s.gameId === g.id) ?? emptyStats(g.id))
  const { ids } = await listUserMatchIds(db, user.id, { limit: 10 })
  return c.json<ProfileResponse>({
    user: { ...toUserPublic(user), bio: user.bio, lastSeenAt: user.last_seen_at },
    stats,
    recent: await loadMatchSummaries(db, ids),
  })
})

catalogueRoutes.get('/users/:username/matches', async (c) => {
  const db = c.env.DB
  const user = (await findUserByKey(db, usernameKey(c.req.param('username')))) ?? fail('not_found')
  const game = c.req.query('game')
  if (game !== undefined && !isGameId(game)) fail('bad_request')
  const page = await listUserMatchIds(db, user.id, {
    gameId: game as never,
    cursor: decodeCursor(c.req.query('cursor')),
    limit: HISTORY_PAGE_SIZE,
  })
  return c.json<MatchListResponse>({
    matches: await loadMatchSummaries(db, page.ids),
    nextCursor: page.next ? encodeCursor(page.next) : null,
  })
})

catalogueRoutes.get('/matches/:id', async (c) => {
  const [match] = await loadMatchSummaries(c.env.DB, [requireId(c.req.param('id'))])
  return match ? c.json<MatchDetailResponse>({ match }) : fail('not_found')
})

const periodSchema = z.enum(['all', 'week'])

catalogueRoutes.get('/leaderboard/:gameId', async (c) => {
  const gameId = c.req.param('gameId')
  if (!isGameId(gameId)) return fail('not_found')
  const period = periodSchema.safeParse(c.req.query('period') ?? 'all')
  if (!period.success) return fail('bad_request')
  await sweepRooms(c.env.DB)
  const metric = GAMES[gameId].rankingMetric
  const entries =
    period.data === 'week'
      ? await leaderboardSince(c.env.DB, gameId, metric, now() - WEEK_MS)
      : await leaderboardAllTime(c.env.DB, gameId, metric)
  return c.json<LeaderboardResponse>({ gameId, period: period.data, metric, entries })
})

catalogueRoutes.get('/stats/overview', async (c) => {
  const db = c.env.DB
  await sweepRooms(db)
  const { players, matchesToday, perGame, live } = await overviewStats(db, now() - DAY_MS)
  return c.json<OverviewResponse>({
    players,
    matchesToday,
    liveRooms: live.reduce((n, r) => n + r.live, 0),
    perGame: listGames().map((g) => ({
      gameId: g.id,
      liveRooms: live.find((r) => r.game_id === g.id)?.live ?? 0,
      matches: perGame.find((r) => r.game_id === g.id)?.matches ?? 0,
    })),
  })
})
