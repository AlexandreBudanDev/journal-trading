import type { Candle } from '@tj/shared'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AuthRepository } from '../src/modules/auth/auth.repository.js'
import { AuthService } from '../src/modules/auth/auth.service.js'
import { McpRepository } from '../src/modules/mcp/mcp.repository.js'
import { ApiTokenService } from '../src/modules/mcp/mcp.service.js'
import {
  createTestContext,
  fakeMarket,
  resetDatabase,
  sessionCookieFrom,
  type TestContext,
} from './helpers.js'

const PASSWORD = 'un-mot-de-passe-solide'
const SYMBOL = 'GOLD'
const DATE = '2026-10-30'
const OPENED_AT = '2026-10-30T13:50:00.000Z'

let ctx: TestContext
let tokens: ApiTokenService
let aliceCookie: string
let bobCookie: string
let aliceToken: string
let bobToken: string
let tradeId: string
let nextIp = 0

async function logIn(email: string): Promise<string> {
  nextIp += 1
  const response = await ctx.app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email, password: PASSWORD },
    remoteAddress: `10.4.0.${nextIp}`,
  })
  return sessionCookieFrom(response.headers['set-cookie'])
}

const api = (cookie: string, method: 'GET' | 'POST' | 'DELETE', url: string, payload?: object) =>
  ctx.app.inject({
    method,
    url: `/api${url}`,
    headers: { cookie },
    ...(payload && { payload }),
  })

let rpcId = 0
const rpc = (method: string, params: object = {}, headers: Record<string, string> = {}) =>
  ctx.app.inject({
    method: 'POST',
    url: '/api/mcp',
    headers: {
      authorization: `Bearer ${aliceToken}`,
      accept: 'application/json, text/event-stream',
      'content-type': 'application/json',
      ...headers,
    },
    payload: { jsonrpc: '2.0', id: (rpcId += 1), method, params },
  })

/** Résultat d'un outil : texte JSON en cas de succès, message en cas d'erreur. */
async function tool(name: string, args: object = {}, token = aliceToken) {
  const response = await rpc(
    'tools/call',
    { name, arguments: args },
    { authorization: `Bearer ${token}` },
  )
  expect(response.statusCode).toBe(200)
  const { result } = response.json()
  const text = result.content[0].text as string
  return { isError: Boolean(result.isError), text, data: result.isError ? null : JSON.parse(text) }
}

beforeAll(async () => {
  ctx = await createTestContext()
  tokens = new ApiTokenService(new McpRepository(ctx.database.db))
})
afterAll(async () => {
  await ctx.app.close()
  await ctx.database.close()
})
beforeEach(async () => {
  await resetDatabase(ctx.database)
  const auth = new AuthService(new AuthRepository(ctx.database.db), { sessionTtlDays: 30 })
  await auth.createUser('alice@example.com', PASSWORD)
  await auth.createUser('bob@example.com', PASSWORD)
  aliceCookie = await logIn('alice@example.com')
  bobCookie = await logIn('bob@example.com')
  aliceToken = (await tokens.create('alice@example.com', 'Claude Code')).token
  bobToken = (await tokens.create('bob@example.com', 'Claude Code')).token

  // Hausse régulière : un achat à 13 h 50 va dans le sens du marché.
  const start = Date.parse(`${DATE}T08:00:00.000Z`)
  fakeMarket.candles[SYMBOL] = Array.from({ length: 90 }, (_, index): Candle => {
    const price = 100 + index * 0.5
    return {
      time: new Date(start + index * 300_000).toISOString(),
      open: price - 0.5,
      high: price + 1,
      low: price - 1,
      close: price,
    }
  })
  const instrument = (
    await api(aliceCookie, 'POST', '/instruments', { symbol: 'GOLD', marketSymbol: SYMBOL })
  ).json()
  const trade = await api(aliceCookie, 'POST', '/trades', {
    sessionDate: DATE,
    instrumentId: instrument.id,
    direction: 'long',
    openedAt: OPENED_AT,
    entryPrice: 135,
    stopPrice: 130,
    targetPrice: 145,
    quantity: 1,
    closedAt: '2026-10-30T14:20:00.000Z',
    exitPrice: 140,
    entryReason: 'Cassure du range',
  })
  tradeId = trade.json().id
})

describe('accès au serveur MCP', () => {
  it('refuse sans jeton, avec un jeton faux, avec le seul cookie, ou révoqué', async () => {
    expect((await rpc('tools/list', {}, { authorization: '' })).statusCode).toBe(401)
    const fake = `Bearer tj_${'a'.repeat(43)}`
    expect((await rpc('tools/list', {}, { authorization: fake })).statusCode).toBe(401)
    expect(
      (await rpc('tools/list', {}, { authorization: '', cookie: aliceCookie })).statusCode,
    ).toBe(401)

    const [row] = await tokens.list('alice@example.com')
    await tokens.revoke('alice@example.com', row?.id as string)
    expect((await rpc('tools/list')).statusCode).toBe(401)
  })

  it('initialise, liste ses outils, et ne garde aucune session', async () => {
    const init = await rpc('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'test', version: '1' },
    })
    expect(init.statusCode).toBe(200)
    expect(init.json().result.serverInfo.name).toBe('journal-trading')
    // Le bilan s'enregistre sans confirmation : Claude le lit dans les instructions du serveur.
    expect(init.json().result.instructions).toContain('sans demander de confirmation')
    expect(init.headers['mcp-session-id']).toBeUndefined()

    const names = (await rpc('tools/list')).json().result.tools.map((t: { name: string }) => t.name)
    expect(names.sort()).toEqual([
      'get_market_review',
      'get_session',
      'get_statistics',
      'get_trade_analysis',
      'list_referentials',
      'list_sessions',
      'save_trade_review',
    ])
    expect((await ctx.app.inject({ method: 'GET', url: '/api/mcp' })).statusCode).toBe(405)
  })
})

describe('outils de lecture', () => {
  it('lit la séance et ses trades, avec les noms de setup et d’émotion', async () => {
    const { data } = await tool('get_session', { date: DATE })
    expect(data.trades).toHaveLength(1)
    expect(data.trades[0]).toMatchObject({
      id: tradeId,
      entryReason: 'Cassure du range',
      hasClaudeReview: false,
    })
    // Le compte de Bob ne voit pas la séance d'Alice.
    expect((await tool('get_session', { date: DATE }, bobToken)).data.trades).toEqual([])
  })

  it('donne les faits de marché sans aucun prix de la source', async () => {
    const { data, text } = await tool('get_trade_analysis', { trade_id: tradeId })
    expect(data).toMatchObject({ status: 'ok', reliable: true })
    expect(data.before.trendLong).toBe('up')
    expect(data.after.realizedR).toBeCloseTo(1)
    expect(text).not.toContain('"candles"')
    expect(text).not.toContain('"atr"')
    expect(text).not.toContain('"offset"')
  })

  it('refuse le trade d’un autre compte, sans rien en dire', async () => {
    const result = await tool('get_trade_analysis', { trade_id: tradeId }, bobToken)
    expect(result).toMatchObject({ isError: true, text: 'Trade introuvable.' })
  })

  it('renvoie les statistiques et la synthèse, sans les séries jour par jour', async () => {
    const stats = await tool('get_statistics', {})
    expect(stats.data.overview.closedTrades).toBe(1)
    expect(stats.data).not.toHaveProperty('equity')
    const review = await tool('get_market_review', {})
    expect(review.data).toMatchObject({ closedTrades: 1, analysed: 1 })
  })
})

describe('retour de Claude', () => {
  const review = {
    trade_id: '',
    summary: 'Entrée dans le sens de la tendance, sortie avant l’objectif.',
    verdicts: [
      { aspect: 'context', rating: 'good' },
      { aspect: 'exit', rating: 'improve', comment: 'Objectif atteint 20 minutes plus tard.' },
    ],
    annotations: [
      { kind: 'level', r: 2, label: 'Objectif réaliste' },
      { kind: 'marker', time: '2026-10-30T14:40:00Z', label: 'Objectif atteint' },
      {
        kind: 'zone',
        from: '2026-10-30T13:00:00Z',
        to: '2026-10-30T13:45:00Z',
        low: 128,
        high: 133,
        label: 'Base',
      },
    ],
  }

  it('s’affiche dans l’app, se remplace, et se supprime depuis l’app', async () => {
    const saved = await tool('save_trade_review', { ...review, trade_id: tradeId })
    expect(saved.isError).toBe(false)
    const shown = (await api(aliceCookie, 'GET', `/trades/${tradeId}/review`)).json()
    expect(shown).toMatchObject({ tradeId, summary: review.summary })
    expect(shown.annotations).toHaveLength(3)
    expect((await tool('get_session', { date: DATE })).data.trades[0].hasClaudeReview).toBe(true)

    await tool('save_trade_review', {
      ...review,
      trade_id: tradeId,
      summary: 'Deuxième avis.',
      annotations: [],
    })
    expect((await api(aliceCookie, 'GET', `/trades/${tradeId}/review`)).json().summary).toBe(
      'Deuxième avis.',
    )

    // Bob ne voit ni ne supprime le retour d'Alice.
    expect((await api(bobCookie, 'GET', `/trades/${tradeId}/review`)).json()).toBeNull()
    expect((await api(bobCookie, 'DELETE', `/trades/${tradeId}/review`)).statusCode).toBe(404)
    expect((await api(aliceCookie, 'DELETE', `/trades/${tradeId}/review`)).statusCode).toBe(204)
    expect((await api(aliceCookie, 'GET', `/trades/${tradeId}/review`)).json()).toBeNull()
  })

  it('refuse un repère hors du graphique et un niveau mal formé, sans rien enregistrer', async () => {
    const outside = await tool('save_trade_review', {
      ...review,
      trade_id: tradeId,
      annotations: [{ kind: 'marker', time: '2026-11-15T10:00:00Z', label: 'Trop tard' }],
    })
    expect(outside.isError).toBe(true)
    expect(outside.text).toContain('hors du graphique')

    const both = await tool('save_trade_review', {
      ...review,
      trade_id: tradeId,
      annotations: [{ kind: 'level', price: 135, r: 1, label: 'Ambigu' }],
    })
    expect(both.isError).toBe(true)
    expect((await api(aliceCookie, 'GET', `/trades/${tradeId}/review`)).json()).toBeNull()
  })

  it('ne peut pas écrire sur le trade d’un autre compte', async () => {
    const result = await tool('save_trade_review', { ...review, trade_id: tradeId }, bobToken)
    expect(result).toMatchObject({ isError: true, text: 'Trade introuvable.' })
  })
})
