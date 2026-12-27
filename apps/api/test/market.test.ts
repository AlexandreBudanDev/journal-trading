import type { Candle } from '@tj/shared'
import { sql } from 'drizzle-orm'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCapitalProvider } from '../src/modules/market/capital.js'
import { AuthRepository } from '../src/modules/auth/auth.repository.js'
import { AuthService } from '../src/modules/auth/auth.service.js'
import {
  createTestContext,
  fakeMarket,
  resetDatabase,
  sessionCookieFrom,
  type TestContext,
} from './helpers.js'

const PASSWORD = 'un-mot-de-passe-solide'
const SYMBOL = 'OIL_BRENT'
const OPENED_AT = '2026-10-30T13:12:00.000Z'

let ctx: TestContext
let alice: string
let bob: string
let nextIp = 0

const candle = (time: string, price: number): Candle => ({
  time,
  open: price,
  high: price + 1,
  low: price - 1,
  close: price,
})

async function logIn(email: string): Promise<string> {
  nextIp += 1
  const response = await ctx.app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email, password: PASSWORD },
    remoteAddress: `10.3.0.${nextIp}`,
  })
  return sessionCookieFrom(response.headers['set-cookie'])
}

const post = async (url: string, payload: Record<string, unknown>): Promise<{ id: string }> => {
  const response = await ctx.app.inject({
    method: 'POST',
    url: `/api${url}`,
    headers: { cookie: alice },
    payload,
  })
  expect(response.statusCode).toBe(201)
  return response.json()
}

const candlesOf = (id: string, cookie = alice) =>
  ctx.app.inject({ method: 'GET', url: `/api/trades/${id}/candles`, headers: { cookie } })

async function createTrade(
  marketSymbol: string | null,
  openedAt = OPENED_AT,
  exit: Record<string, unknown> = {},
): Promise<string> {
  const instrument = await post('/instruments', { symbol: 'OIL', marketSymbol })
  const trade = await post('/trades', {
    sessionDate: openedAt.slice(0, 10),
    instrumentId: instrument.id,
    direction: 'long',
    openedAt,
    entryPrice: 100.3,
    stopPrice: 99,
    quantity: 1,
    ...exit,
  })
  return trade.id
}

beforeAll(async () => {
  ctx = await createTestContext()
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
  alice = await logIn('alice@example.com')
  bob = await logIn('bob@example.com')
  fakeMarket.candles[SYMBOL] = [
    candle('2026-10-29T20:00:00.000Z', 98),
    candle('2026-10-30T13:05:00.000Z', 99),
    candle('2026-10-30T13:10:00.000Z', 100),
  ]
})

describe('bougies d’un trade', () => {
  it('exige une session et refuse le trade d’un autre compte', async () => {
    const id = await createTrade(SYMBOL)
    const anonymous = await ctx.app.inject({ method: 'GET', url: `/api/trades/${id}/candles` })
    expect(anonymous.statusCode).toBe(401)
    expect((await candlesOf(id, bob)).statusCode).toBe(404)
    expect(fakeMarket.calls).toBe(0)
  })

  it('recale les bougies et ne les demande qu’une fois pour une journée passée', async () => {
    const id = await createTrade(SYMBOL, OPENED_AT, {
      closedAt: '2026-10-30T13:40:00.000Z',
      exitPrice: 101,
    })
    const first = (await candlesOf(id)).json()
    expect(first).toMatchObject({ status: 'ok', reliable: true })
    expect(first.offset).toBeCloseTo(0.3)
    expect(first.candles).toHaveLength(3)
    expect(first.candles[2].close).toBeCloseTo(100.3)

    expect((await candlesOf(id)).json().offset).toBeCloseTo(0.3)
    // La veille et le jour du trade, une seule fois chacun.
    expect(fakeMarket.calls).toBe(2)
  })

  it('ne met jamais en cache une journée en cours, forcément incomplète', async () => {
    const now = new Date().toISOString()
    const time = new Date(Math.floor(Date.parse(now) / 300_000) * 300_000).toISOString()
    const yesterday = new Date(Date.parse(time) - 86_400_000).toISOString()
    fakeMarket.candles[SYMBOL] = [candle(yesterday, 99), candle(time, 100)]
    const id = await createTrade(SYMBOL, now)

    await candlesOf(id)
    await candlesOf(id)
    // La veille vient du cache à la seconde lecture, pas le jour en cours.
    expect(fakeMarket.calls).toBe(3)
    const rows = await ctx.database.db.execute(sql`SELECT 1 FROM market_candles`)
    expect(rows).toHaveLength(1)
  })

  it('couvre chaque jour d’un trade tenu la nuit', async () => {
    fakeMarket.candles[SYMBOL]?.push(candle('2026-10-31T01:00:00.000Z', 101))
    const instrument = await post('/instruments', { symbol: 'OIL', marketSymbol: SYMBOL })
    const { id } = await post('/trades', {
      sessionDate: '2026-10-30',
      instrumentId: instrument.id,
      direction: 'long',
      openedAt: OPENED_AT,
      entryPrice: 100.3,
      stopPrice: 99,
      quantity: 1,
      closedAt: '2026-10-31T01:02:00.000Z',
      exitPrice: 101,
    })
    expect((await candlesOf(id)).json().candles).toHaveLength(4)
    expect(fakeMarket.calls).toBe(3)
  })

  it('reste utilisable sans symbole marché et quand la source est en panne', async () => {
    const withoutSymbol = await createTrade(null)
    expect((await candlesOf(withoutSymbol)).json()).toMatchObject({
      status: 'no_symbol',
      candles: [],
    })
    expect(fakeMarket.calls).toBe(0)

    fakeMarket.down = true
    const instrument = await post('/instruments', { symbol: 'XAU', marketSymbol: 'GOLD' })
    const { id } = await post('/trades', {
      sessionDate: '2026-10-30',
      instrumentId: instrument.id,
      direction: 'long',
      openedAt: OPENED_AT,
      entryPrice: 100,
      stopPrice: 99,
      quantity: 1,
    })
    const response = await candlesOf(id)
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ status: 'unavailable', candles: [] })
  })

  it('calcule les faits sur les bougies recalées, pas sur des bougies peu fiables', async () => {
    const start = Date.parse('2026-10-30T08:00:00.000Z')
    const prices = Array.from({ length: 80 }, (_, index) => 100 + index * 0.5)
    fakeMarket.candles[SYMBOL] = prices.map((price, index) =>
      candle(new Date(start + index * 300_000).toISOString(), price),
    )
    const opened = new Date(start + 70 * 300_000).toISOString()
    const instrument = await post('/instruments', { symbol: 'OIL', marketSymbol: SYMBOL })
    const trade = (entryPrice: number) =>
      post('/trades', {
        sessionDate: '2026-10-30',
        instrumentId: instrument.id,
        direction: 'short',
        openedAt: opened,
        entryPrice,
        stopPrice: entryPrice + 5,
        quantity: 1,
      })

    const facts = (await candlesOf((await trade(135.5)).id)).json().facts
    expect(facts.before.trendLong).toBe('up')
    expect(facts.signals).toContain('counter_trend')

    const unreliable = (await candlesOf((await trade(150)).id)).json()
    expect(unreliable).toMatchObject({ status: 'ok', reliable: false, facts: null })
  })

  it('se passe de la veille si la source ne peut pas la fournir', async () => {
    const id = await createTrade(SYMBOL, OPENED_AT, {
      closedAt: '2026-10-30T13:40:00.000Z',
      exitPrice: 101,
    })
    await candlesOf(id)
    // Le jour du trade est en cache, la veille ne l'est pas : seule la veille dépend de la source.
    await ctx.database.db.execute(sql`DELETE FROM market_candles WHERE time < '2026-10-30'`)
    await ctx.database.db.execute(sql`DELETE FROM market_candle_days WHERE day < '2026-10-30'`)
    fakeMarket.down = true
    const body = (await candlesOf(id)).json()
    expect(body).toMatchObject({ status: 'ok', reliable: true })
    expect(body.candles).toHaveLength(2)
  })

  it('ne redemande jamais une journée passée sans marché', async () => {
    fakeMarket.candles[SYMBOL] = [candle('2026-10-30T13:10:00.000Z', 100)]
    const id = await createTrade(SYMBOL, OPENED_AT, {
      closedAt: '2026-10-30T13:40:00.000Z',
      exitPrice: 101,
    })
    await candlesOf(id)
    await candlesOf(id)
    // La veille, vide, comptée une seule fois comme le jour du trade.
    expect(fakeMarket.calls).toBe(2)
  })

  it('refuse un symbole marché qui pourrait détourner l’adresse appelée', async () => {
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/api/instruments',
      headers: { cookie: alice },
      payload: { symbol: 'OIL', marketSymbol: '../session' },
    })
    expect(response.statusCode).toBe(400)
  })
})

describe('synthèse des erreurs récurrentes', () => {
  const review = (query = '') =>
    ctx.app.inject({ method: 'GET', url: `/api/stats/market${query}`, headers: { cookie: alice } })

  /** Hausse régulière toute la journée du 30 : une vente y est à contre-tendance. */
  function risingDay(day = '2026-10-30'): void {
    const start = Date.parse(`${day}T08:00:00.000Z`)
    fakeMarket.candles[SYMBOL] = [
      ...(fakeMarket.candles[SYMBOL] ?? []),
      ...Array.from({ length: 80 }, (_, index) =>
        candle(new Date(start + index * 300_000).toISOString(), 100 + index * 0.5),
      ),
    ]
  }

  async function closedTrade(
    instrumentId: string,
    direction: 'long' | 'short',
    day = '2026-10-30',
  ): Promise<string> {
    const opened = new Date(Date.parse(`${day}T08:00:00.000Z`) + 70 * 300_000)
    const entryPrice = 135.5
    const sign = direction === 'long' ? 1 : -1
    const { id } = await post('/trades', {
      sessionDate: day,
      instrumentId,
      direction,
      openedAt: opened.toISOString(),
      entryPrice,
      stopPrice: entryPrice - sign * 5,
      quantity: 1,
      closedAt: new Date(opened.getTime() + 600_000).toISOString(),
      exitPrice: entryPrice + sign * 2,
    })
    return id
  }

  it('compte les signaux des trades analysés et met à part les autres', async () => {
    fakeMarket.candles[SYMBOL] = []
    risingDay()
    const linked = await post('/instruments', { symbol: 'OIL', marketSymbol: SYMBOL })
    const unlinked = await post('/instruments', { symbol: 'XAU' })
    const counter = await closedTrade(linked.id, 'short')
    await closedTrade(linked.id, 'long')
    await closedTrade(unlinked.id, 'long')
    await post('/trades', {
      sessionDate: '2026-10-30',
      instrumentId: linked.id,
      direction: 'long',
      openedAt: '2026-10-30T13:00:00.000Z',
      entryPrice: 135,
      stopPrice: 130,
      quantity: 1,
    })

    const body = (await review()).json()
    expect(body).toMatchObject({ closedTrades: 3, analysed: 2, noSymbol: 1, pending: 0 })
    const group = body.signals.find((s: { signal: string }) => s.signal === 'counter_trend')
    // Les deux trades gagnent 0,4 R : le signal ne coûte rien ici, c'est le comptage qui est vérifié.
    expect(group).toMatchObject({ count: 1, averageR: 0.4, averageROthers: 0.4, costR: 0 })
    expect(group.trades[0]).toMatchObject({ id: counter, instrumentSymbol: 'OIL' })

    // Mêmes filtres que les statistiques : seuls les achats.
    const longs = (await review('?direction=long')).json()
    expect(longs).toMatchObject({ closedTrades: 2, analysed: 1 })
  })

  it('reprend une longue analyse là où son budget l’a arrêtée', async () => {
    const linked = await post('/instruments', { symbol: 'OIL', marketSymbol: SYMBOL })
    const days = Array.from({ length: 25 }, (_, index) =>
      new Date(Date.parse('2026-09-01T00:00:00.000Z') + index * 2 * 86_400_000)
        .toISOString()
        .slice(0, 10),
    )
    fakeMarket.candles[SYMBOL] = []
    for (const day of days) {
      risingDay(day)
      await closedTrade(linked.id, 'long', day)
    }

    const first = (await review()).json()
    expect(first.pending).toBeGreaterThan(0)
    expect(first.analysed + first.pending).toBe(25)
    const second = (await review()).json()
    expect(second).toMatchObject({ analysed: 25, pending: 0 })
    // Rien n'est redemandé à la troisième lecture.
    const calls = fakeMarket.calls
    await review()
    expect(fakeMarket.calls).toBe(calls)
  }, 30_000)

  it('exige une session', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/api/stats/market' })
    expect(response.statusCode).toBe(401)
  })
})

describe('fournisseur Capital.com', () => {
  const credentials = {
    CAPITAL_API_KEY: 'cle',
    CAPITAL_IDENTIFIER: 'moi@example.com',
    CAPITAL_API_PASSWORD: 'secret',
  }
  const from = new Date('2026-10-30T00:00:00.000Z')
  const to = new Date('2026-10-31T00:00:00.000Z')
  const quote = (bid: number) => ({ bid, ask: bid + 2 })
  const session = () => new Response('{}', { headers: { CST: 'cst', 'X-SECURITY-TOKEN': 'jeton' } })
  const price = (time: string) => ({
    snapshotTimeUTC: time,
    openPrice: quote(10),
    highPrice: quote(12),
    lowPrice: quote(9),
    closePrice: quote(11),
  })

  afterEach(() => vi.unstubAllGlobals())

  it('reste inactif sans identifiants complets', () => {
    expect(createCapitalProvider({})).toBeUndefined()
    expect(createCapitalProvider({ ...credentials, CAPITAL_API_PASSWORD: undefined })).toBe(
      undefined,
    )
  })

  it('n’appelle que le démo, et réutilise sa session', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request, _init?: RequestInit) =>
      String(url).endsWith('/session')
        ? session()
        : Response.json({
            prices: [price('2026-10-30T13:10:00'), price('2026-10-31T00:00:00')],
          }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const provider = createCapitalProvider(credentials)

    const candles = await provider?.('OIL_BRENT', from, to)
    await provider?.('GOLD', from, to)

    // Prix milieu, et la bougie à l'heure de fin, exclue.
    expect(candles).toEqual([
      { time: '2026-10-30T13:10:00.000Z', open: 11, high: 13, low: 10, close: 12 },
    ])
    const calls = fetchMock.mock.calls.map(([url, init]) => ({
      url: String(url),
      method: init?.method ?? 'GET',
    }))
    expect(calls.filter(({ url }) => url.endsWith('/session'))).toHaveLength(1)
    for (const { url, method } of calls) {
      expect(url.startsWith('https://demo-api-capital.backend-capital.com/api/v1/')).toBe(true)
      expect(method === 'GET' ? url.includes('/prices/') : url.endsWith('/session')).toBe(true)
    }
    expect(calls[1]?.url).toContain('resolution=MINUTE_5')
    expect(calls[1]?.url).toContain('from=2026-10-30T00%3A00%3A00')
  })

  it('n’ouvre qu’une session pour des requêtes simultanées, et retente après un échec', async () => {
    let sessionStatus = 429
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      if (!String(url).endsWith('/session')) return Response.json({ prices: [] })
      return sessionStatus === 200 ? session() : new Response('{}', { status: sessionStatus })
    })
    vi.stubGlobal('fetch', fetchMock)
    const provider = createCapitalProvider(credentials)
    const sessions = () => fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/session'))

    await expect(provider?.('GOLD', from, to)).rejects.toThrow('session 429')
    sessionStatus = 200
    await Promise.all([provider?.('GOLD', from, to), provider?.('SILVER', from, to)])
    expect(sessions()).toHaveLength(2)
  })

  it('traite l’absence de prix comme un jour sans marché, et le reste comme une panne', async () => {
    let status = 404
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL | Request) =>
        String(url).endsWith('/session') ? session() : new Response('{}', { status }),
      ),
    )
    const provider = createCapitalProvider(credentials)
    await expect(provider?.('GOLD', from, to)).resolves.toEqual([])
    status = 500
    await expect(provider?.('GOLD', from, to)).rejects.toThrow('Capital.com')
  })

  it('n’expose aucun secret dans ses erreurs', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 401 })),
    )
    const error = await createCapitalProvider(credentials)?.('GOLD', from, to).catch(
      (reason: unknown) => String(reason),
    )
    expect(error).toContain('401')
    for (const secret of Object.values(credentials)) expect(error).not.toContain(secret)
  })
})
