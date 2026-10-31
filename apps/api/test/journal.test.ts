import type { LightMyRequestResponse } from 'fastify'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AuthRepository } from '../src/modules/auth/auth.repository.js'
import { AuthService } from '../src/modules/auth/auth.service.js'
import { createTestContext, resetDatabase, sessionCookieFrom, type TestContext } from './helpers.js'

const PASSWORD = 'un-mot-de-passe-solide'
const DATE = '2026-10-29'

let ctx: TestContext
let alice: string
let bob: string

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
const call = (
  cookie: string,
  method: Method,
  url: string,
  payload?: Record<string, unknown>,
): Promise<LightMyRequestResponse> =>
  ctx.app.inject({
    method,
    url: `/api${url}`,
    headers: { cookie },
    ...(payload !== undefined && { payload }),
  })

// La connexion est limitée à 5 tentatives par minute et par IP : une IP distincte par connexion de test.
let loginCounter = 0
async function loginAs(email: string): Promise<string> {
  loginCounter += 1
  const ip = `10.2.${Math.floor(loginCounter / 250)}.${loginCounter % 250}`
  const response = await ctx.app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email, password: PASSWORD },
    remoteAddress: ip,
  })
  return sessionCookieFrom(response.headers['set-cookie'])
}

async function createInstrument(cookie: string, symbol = 'FRA40', pointValue = 1): Promise<string> {
  const response = await call(cookie, 'POST', '/instruments', { symbol, pointValue })
  expect(response.statusCode).toBe(201)
  return response.json().id
}

const longTrade = (instrumentId: string, extra: Record<string, unknown> = {}) => ({
  sessionDate: DATE,
  instrumentId,
  direction: 'long',
  openedAt: '2026-10-29T08:42:00.000Z',
  entryPrice: 7520,
  stopPrice: 7505,
  targetPrice: 7565,
  quantity: 1,
  ...extra,
})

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
  alice = await loginAs('alice@example.com')
  bob = await loginAs('bob@example.com')
})

describe('accès', () => {
  it('refuse toutes les routes du journal sans session', async () => {
    for (const [method, url] of [
      ['GET', '/referentials'],
      ['GET', `/days/${DATE}`],
      ['GET', '/days'],
      ['POST', '/trades'],
    ] as const) {
      const response = await ctx.app.inject({ method, url: `/api${url}` })
      expect(response.statusCode, `${method} ${url}`).toBe(401)
    }
  })
})

describe('référentiels', () => {
  it('fournit les setups et émotions par défaut', async () => {
    const body = (await call(alice, 'GET', '/referentials')).json()
    expect(body.instruments).toEqual([])
    expect(body.setups.map((s: { name: string }) => s.name)).toContain('Cassure')
    expect(body.emotions.length).toBeGreaterThan(0)
  })

  it('normalise le symbole et refuse les doublons', async () => {
    const created = (
      await call(alice, 'POST', '/instruments', { symbol: ' fra40 ', pointValue: 1 })
    ).json()
    expect(created).toMatchObject({ symbol: 'FRA40', pointValue: 1, isActive: true, name: null })
    const duplicate = await call(alice, 'POST', '/instruments', { symbol: 'FRA40' })
    expect(duplicate.statusCode).toBe(409)
    // Le même symbole reste libre pour un autre utilisateur.
    expect((await call(bob, 'POST', '/instruments', { symbol: 'FRA40' })).statusCode).toBe(201)
  })

  it('modifie, désactive, et refuse les éléments d’un autre utilisateur', async () => {
    const id = await createInstrument(alice)
    const updated = await call(alice, 'PATCH', `/instruments/${id}`, {
      pointValue: 10,
      isActive: false,
    })
    expect(updated.json()).toMatchObject({ pointValue: 10, isActive: false })
    expect((await call(bob, 'PATCH', `/instruments/${id}`, { pointValue: 1 })).statusCode).toBe(404)

    const setup = (await call(alice, 'POST', '/setups', { name: 'Gap fill' })).json()
    expect((await call(alice, 'PATCH', `/setups/${setup.id}`, { name: 'Gap' })).json().name).toBe(
      'Gap',
    )
    expect((await call(bob, 'PATCH', `/setups/${setup.id}`, { isActive: false })).statusCode).toBe(
      404,
    )
    expect((await call(alice, 'POST', '/emotions', { name: 'Calme' })).statusCode).toBe(409)
  })
})

describe('journées', () => {
  it('renvoie une journée vide sans la créer', async () => {
    const view = (await call(alice, 'GET', `/days/${DATE}`)).json()
    expect(view).toMatchObject({
      sessionDate: DATE,
      day: null,
      trades: [],
      summary: { tradeCount: 0 },
    })
    expect((await call(alice, 'GET', `/days?from=2026-10-01&to=2026-10-31`)).json()).toEqual([])
  })

  it('enregistre le plan puis le bilan sans écraser les autres champs', async () => {
    await call(alice, 'PUT', `/days/${DATE}`, {
      marketContext: 'Tendance haussière',
      maxDailyLoss: 100,
      energyLevel: 4,
    })
    const view = (
      await call(alice, 'PUT', `/days/${DATE}`, { reviewMainMistake: 'Entrée trop tôt' })
    ).json()
    expect(view.day).toMatchObject({
      marketContext: 'Tendance haussière',
      maxDailyLoss: 100,
      energyLevel: 4,
      reviewMainMistake: 'Entrée trop tôt',
    })
  })

  it('valide la date et le contenu', async () => {
    expect((await call(alice, 'GET', '/days/2026-13-45')).statusCode).toBe(400)
    expect((await call(alice, 'PUT', `/days/${DATE}`, { energyLevel: 9 })).statusCode).toBe(400)
    expect((await call(alice, 'GET', '/days?from=2025-01-01&to=2026-10-31')).statusCode).toBe(400)
  })
})

describe('trades', () => {
  it('crée un trade, sa journée, et calcule les métriques à la clôture', async () => {
    const instrumentId = await createInstrument(alice)
    const created = await call(alice, 'POST', '/trades', longTrade(instrumentId))
    expect(created.statusCode).toBe(201)
    expect(created.json()).toMatchObject({
      instrumentSymbol: 'FRA40',
      fees: 0,
      metrics: { riskAmount: 15, plannedRewardRisk: 3, netPnl: null, rMultiple: null },
    })

    const closed = await call(alice, 'PATCH', `/trades/${created.json().id}`, {
      exitPrice: 7556,
      closedAt: '2026-10-29T09:31:00.000Z',
      exitReason: 'manual_plan',
      fees: 2,
      followedPlan: true,
    })
    expect(closed.statusCode).toBe(200)
    expect(closed.json().metrics.netPnl).toBe(34)
    expect(closed.json().metrics.rMultiple).toBeCloseTo(2.266667, 6)

    const view = (await call(alice, 'GET', `/days/${DATE}`)).json()
    expect(view.day).not.toBeNull()
    expect(view.summary).toMatchObject({
      tradeCount: 1,
      closedCount: 1,
      totalPnl: 34,
      followedPlanRate: 1,
    })
  })

  it('applique la valeur du point de l’actif', async () => {
    const instrumentId = await createInstrument(alice, 'EURUSD', 100_000)
    const trade = (
      await call(alice, 'POST', '/trades', {
        ...longTrade(instrumentId),
        entryPrice: 1.1,
        stopPrice: 1.099,
        targetPrice: null,
        quantity: 1,
      })
    ).json()
    expect(trade.metrics.riskAmount).toBe(100)
  })

  it('vérifie la cohérence sur l’état fusionné lors d’une mise à jour', async () => {
    const instrumentId = await createInstrument(alice)
    const { id } = (await call(alice, 'POST', '/trades', longTrade(instrumentId))).json()

    const wrongStop = await call(alice, 'PATCH', `/trades/${id}`, { stopPrice: 7530 })
    expect(wrongStop.statusCode).toBe(400)
    expect(wrongStop.json().error.details).toContainEqual(
      expect.objectContaining({ path: 'stopPrice' }),
    )

    const halfExit = await call(alice, 'PATCH', `/trades/${id}`, { exitPrice: 7550 })
    expect(halfExit.statusCode).toBe(400)

    // Inverser le sens sans déplacer le stop rend le trade incohérent.
    expect((await call(alice, 'PATCH', `/trades/${id}`, { direction: 'short' })).statusCode).toBe(
      400,
    )
  })

  it('refuse un actif d’un autre utilisateur ou désactivé', async () => {
    const bobInstrument = await createInstrument(bob)
    const foreign = await call(alice, 'POST', '/trades', longTrade(bobInstrument))
    expect(foreign.statusCode).toBe(400)
    expect(foreign.json().error.message).toBe('Actif inconnu.')

    const instrumentId = await createInstrument(alice)
    await call(alice, 'PATCH', `/instruments/${instrumentId}`, { isActive: false })
    const inactive = await call(alice, 'POST', '/trades', longTrade(instrumentId))
    expect(inactive.json().error.message).toBe('Actif désactivé.')
  })

  it('isole complètement les trades entre utilisateurs', async () => {
    const instrumentId = await createInstrument(alice)
    const { id } = (await call(alice, 'POST', '/trades', longTrade(instrumentId))).json()

    expect((await call(bob, 'GET', `/days/${DATE}`)).json().trades).toEqual([])
    expect((await call(bob, 'PATCH', `/trades/${id}`, { lesson: 'piraté' })).statusCode).toBe(404)
    expect((await call(bob, 'DELETE', `/trades/${id}`)).statusCode).toBe(404)
    expect((await call(alice, 'GET', `/days/${DATE}`)).json().trades).toHaveLength(1)
  })

  it('supprime un trade', async () => {
    const instrumentId = await createInstrument(alice)
    const { id } = (await call(alice, 'POST', '/trades', longTrade(instrumentId))).json()
    expect((await call(alice, 'DELETE', `/trades/${id}`)).statusCode).toBe(204)
    expect((await call(alice, 'DELETE', `/trades/${id}`)).statusCode).toBe(404)
  })

  it('évalue les limites du plan et alimente l’historique', async () => {
    const instrumentId = await createInstrument(alice)
    await call(alice, 'PUT', `/days/${DATE}`, {
      maxDailyLoss: 10,
      maxTrades: 1,
      reviewWentWell: 'Patience',
    })
    for (const exitPrice of [7505, 7505]) {
      const { id } = (await call(alice, 'POST', '/trades', longTrade(instrumentId))).json()
      await call(alice, 'PATCH', `/trades/${id}`, {
        exitPrice,
        closedAt: '2026-10-29T10:00:00.000Z',
        exitReason: 'stop_hit',
      })
    }
    const view = (await call(alice, 'GET', `/days/${DATE}`)).json()
    expect(view.summary).toMatchObject({
      totalR: -2,
      totalPnl: -30,
      dailyLossLimitRespected: false,
      maxTradesRespected: false,
    })

    await call(alice, 'PUT', '/days/2026-10-30', { marketContext: 'Range' })
    const list = (await call(alice, 'GET', '/days?from=2026-10-01&to=2026-10-31')).json()
    expect(list.map((d: { sessionDate: string }) => d.sessionDate)).toEqual(['2026-10-30', DATE])
    expect(list[1]).toMatchObject({ hasPlan: true, hasReview: true, summary: { tradeCount: 2 } })
    expect(list[0]).toMatchObject({ hasPlan: true, hasReview: false })
  })
})
