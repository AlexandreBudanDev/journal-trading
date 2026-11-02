import type { LightMyRequestResponse } from 'fastify'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AuthRepository } from '../src/modules/auth/auth.repository.js'
import { AuthService } from '../src/modules/auth/auth.service.js'
import {
  createTestContext,
  fakeEcb,
  resetDatabase,
  sessionCookieFrom,
  type TestContext,
} from './helpers.js'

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
      ['GET', `/fx-rates?currency=USD&date=${DATE}`],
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

describe('devises', () => {
  const closedTrade = (instrumentId: string, extra: Record<string, unknown> = {}) =>
    longTrade(instrumentId, {
      entryPrice: 2000,
      stopPrice: 1990,
      targetPrice: 2030,
      quantity: 0.05,
      exitPrice: 2020,
      closedAt: '2026-10-29T10:00:00.000Z',
      ...extra,
    })

  async function createGold(cookie = alice): Promise<string> {
    const response = await call(cookie, 'POST', '/instruments', {
      symbol: 'GOLD',
      pointValue: 100,
      currency: 'USD',
    })
    expect(response.statusCode).toBe(201)
    return response.json().id
  }

  it('désactiver un actif ne touche ni sa valeur du point ni sa devise', async () => {
    const id = await createGold()
    const updated = await call(alice, 'PATCH', `/instruments/${id}`, { isActive: false })
    expect(updated.json()).toMatchObject({ pointValue: 100, currency: 'USD', isActive: false })
  })

  it('un actif en euros garde un taux de 1, sans appeler la BCE', async () => {
    const id = await createInstrument(alice)
    const created = await call(alice, 'POST', '/trades', longTrade(id, { fxRate: 2 }))
    expect(created.json()).toMatchObject({
      instrumentCurrency: 'EUR',
      fxRate: 1,
      fxRateDate: null,
      metrics: { riskAmount: 15 },
    })
    expect(fakeEcb.calls).toBe(0)
  })

  it('convertit en euros au taux BCE de la clôture et le fige sur le trade', async () => {
    fakeEcb.rates.USD = [
      { date: '2026-10-28', rate: 0.5 },
      { date: DATE, rate: 0.8 },
    ]
    const created = await call(alice, 'POST', '/trades', closedTrade(await createGold()))
    expect(created.statusCode).toBe(201)
    expect(created.json()).toMatchObject({
      fxRate: 0.8,
      fxRateDate: DATE,
      metrics: { riskAmount: 40, netPnl: 80, rMultiple: 2 },
    })

    // La séance résume des euros, et le cache évite un second appel pour la même date.
    fakeEcb.rates.USD = [{ date: DATE, rate: 0.1 }]
    const day = (await call(alice, 'GET', `/days/${DATE}`)).json()
    expect(day.summary.totalPnl).toBe(80)
    const calls = fakeEcb.calls
    await call(alice, 'GET', `/fx-rates?currency=USD&date=${DATE}`)
    expect(fakeEcb.calls).toBe(calls)
  })

  it('prend le dernier taux publié pour un jour sans cotation', async () => {
    fakeEcb.rates.USD = [{ date: '2026-10-30', rate: 0.8 }]
    const weekend = await call(alice, 'GET', '/fx-rates?currency=USD&date=2026-11-01')
    expect(weekend.json()).toEqual({ rate: 0.8, rateDate: '2026-10-30' })
  })

  it('un trade ouvert prend le taux de l’entrée, puis celui de la clôture', async () => {
    fakeEcb.rates.USD = [
      { date: DATE, rate: 0.8 },
      { date: '2026-10-30', rate: 0.5 },
    ]
    const created = await call(alice, 'POST', '/trades', longTrade(await createGold()))
    expect(created.json()).toMatchObject({ fxRate: 0.8, fxRateDate: DATE })

    const closed = await call(alice, 'PATCH', `/trades/${created.json().id}`, {
      exitPrice: 7530,
      closedAt: '2026-10-30T10:00:00.000Z',
    })
    expect(closed.json()).toMatchObject({ fxRate: 0.5, fxRateDate: '2026-10-30' })
  })

  it('conserve un taux manuel jusqu’à ce qu’il soit retiré', async () => {
    fakeEcb.rates.USD = [{ date: DATE, rate: 0.8 }]
    const created = await call(
      alice,
      'POST',
      '/trades',
      closedTrade(await createGold(), { fxRate: 0.9 }),
    )
    expect(created.json()).toMatchObject({ fxRate: 0.9, fxRateDate: null })

    const url = `/trades/${created.json().id}`
    const edited = await call(alice, 'PATCH', url, { lesson: 'Sorti trop tôt.' })
    expect(edited.json()).toMatchObject({ fxRate: 0.9, fxRateDate: null })

    const removed = await call(alice, 'PATCH', url, { fxRate: null })
    expect(removed.json()).toMatchObject({ fxRate: 0.8, fxRateDate: DATE })
  })

  it('BCE en panne : dernier taux connu, sinon saisie manuelle obligatoire', async () => {
    const gold = await createGold()
    fakeEcb.down = true
    const refused = await call(alice, 'POST', '/trades', closedTrade(gold))
    expect(refused.statusCode).toBe(400)
    expect(refused.json().error.details[0].path).toBe('fxRate')
    expect(
      (await call(alice, 'POST', '/trades', closedTrade(gold, { fxRate: 0.9 }))).statusCode,
    ).toBe(201)

    fakeEcb.down = false
    fakeEcb.rates.USD = [{ date: '2026-10-20', rate: 0.7 }]
    await call(alice, 'GET', '/fx-rates?currency=USD&date=2026-10-20')
    fakeEcb.down = true
    const created = await call(alice, 'POST', '/trades', closedTrade(gold))
    expect(created.json()).toMatchObject({ fxRate: 0.7, fxRateDate: '2026-10-20' })

    // Une panne ne bloque pas non plus la modification d'un trade qui a déjà un taux.
    const orphan = await call(alice, 'PATCH', `/trades/${created.json().id}`, { fxRate: null })
    expect(orphan.json()).toMatchObject({ fxRate: 0.7 })
  })

  it('changer la devise d’un actif reconvertit ses trades, ou n’applique rien', async () => {
    const id = await createInstrument(alice, 'GOLD', 100)
    const trade = await call(alice, 'POST', '/trades', closedTrade(id))
    expect(trade.json()).toMatchObject({ fxRate: 1, metrics: { netPnl: 100 } })

    fakeEcb.down = true
    const refused = await call(alice, 'PATCH', `/instruments/${id}`, { currency: 'USD' })
    expect(refused.statusCode).toBe(400)
    const unchanged = (await call(alice, 'GET', '/referentials')).json().instruments[0]
    expect(unchanged.currency).toBe('EUR')

    fakeEcb.down = false
    fakeEcb.rates.USD = [{ date: DATE, rate: 0.8 }]
    const updated = await call(alice, 'PATCH', `/instruments/${id}`, { currency: 'USD' })
    expect(updated.json().currency).toBe('USD')
    const usdDay = (await call(alice, 'GET', `/days/${DATE}`)).json()
    expect(usdDay.trades[0]).toMatchObject({ fxRate: 0.8, metrics: { netPnl: 80 } })

    await call(alice, 'PATCH', `/instruments/${id}`, { currency: 'EUR' })
    const eurDay = (await call(alice, 'GET', `/days/${DATE}`)).json()
    expect(eurDay.trades[0]).toMatchObject({
      fxRate: 1,
      fxRateDate: null,
      metrics: { netPnl: 100 },
    })
  })

  it('un actif étranger reste inaccessible, devise comprise', async () => {
    const id = await createGold()
    expect((await call(bob, 'PATCH', `/instruments/${id}`, { currency: 'EUR' })).statusCode).toBe(
      404,
    )
    expect((await call(alice, 'GET', '/fx-rates?currency=XXX&date=2026-10-29')).statusCode).toBe(
      400,
    )
  })
})

describe('page Journal', () => {
  const DAY_1 = '2026-10-27'
  const DAY_2 = '2026-10-28'
  const DAY_3 = '2026-10-29'

  /** Long à 7520, stop 7505 : sortie à 7535 pour +1 R, à 7505 pour -1 R. */
  const closed = (instrumentId: string, sessionDate: string, exitPrice: number, extra = {}) =>
    longTrade(instrumentId, {
      sessionDate,
      openedAt: `${sessionDate}T08:00:00.000Z`,
      closedAt: `${sessionDate}T09:00:00.000Z`,
      exitPrice,
      ...extra,
    })

  async function seed(cookie: string) {
    const fra = await createInstrument(cookie)
    const dax = await createInstrument(cookie, 'GER40')
    const { setups, emotions } = (await call(cookie, 'GET', '/referentials')).json()
    await call(cookie, 'PUT', `/days/${DAY_1}`, { maxDailyLoss: 5, scenarios: 'Plan' })
    await call(cookie, 'PUT', `/days/${DAY_2}`, { reviewWentWell: 'Discipline' })
    await call(cookie, 'POST', '/trades', closed(fra, DAY_1, 7505, { followedPlan: false }))
    await call(
      cookie,
      'POST',
      '/trades',
      closed(fra, DAY_2, 7535, { setupId: setups[0].id, emotionId: emotions[0].id }),
    )
    await call(cookie, 'POST', '/trades', closed(dax, DAY_2, 7505, { direction: 'long' }))
    await call(cookie, 'POST', '/trades', closed(dax, DAY_3, 7535, { followedPlan: true }))
    return { fra, dax, setupId: setups[0].id as string, emotionId: emotions[0].id as string }
  }

  const journal = async (cookie: string, query = '') => {
    const response = await call(cookie, 'GET', `/journal${query}`)
    expect(response.statusCode).toBe(200)
    return response.json()
  }
  const dates = (page: { items: { sessionDate: string }[] }) =>
    page.items.map((item) => item.sessionDate)

  it('couvre tout l’historique, au-delà d’un an, du plus récent au plus ancien', async () => {
    const id = await createInstrument(alice)
    await call(alice, 'POST', '/trades', closed(id, '2024-01-15', 7535))
    await call(alice, 'POST', '/trades', closed(id, DAY_3, 7535))

    const page = await journal(alice)
    expect(dates(page)).toEqual([DAY_3, '2024-01-15'])
    expect(page.totals).toMatchObject({ sessions: 2, trades: 2, totalR: 2, winRate: 1 })
  })

  it('pagine, avec des totaux sur tout le filtre, et ramène à la dernière page', async () => {
    const id = await createInstrument(alice)
    for (let day = 1; day <= 27; day += 1) {
      await call(
        alice,
        'POST',
        '/trades',
        closed(id, `2026-09-${String(day).padStart(2, '0')}`, 7535),
      )
    }

    const first = await journal(alice)
    expect(first).toMatchObject({ page: 1, pageSize: 25, pageCount: 2 })
    expect(first.items).toHaveLength(25)
    expect(first.totals).toMatchObject({ sessions: 27, totalR: 27 })

    const beyond = await journal(alice, '?page=9')
    expect(beyond.page).toBe(2)
    expect(dates(beyond)).toEqual(['2026-09-02', '2026-09-01'])
  })

  it('filtre par période et par résultat de séance', async () => {
    await seed(alice)

    expect(dates(await journal(alice, `?from=${DAY_2}&to=${DAY_2}`))).toEqual([DAY_2])
    expect(dates(await journal(alice, '?outcome=win'))).toEqual([DAY_3])
    expect(dates(await journal(alice, '?outcome=loss'))).toEqual([DAY_1])
    expect(dates(await journal(alice, '?outcome=flat'))).toEqual([DAY_2])
  })

  it('ne compte que les trades retenus, mais juge les limites sur la séance entière', async () => {
    const { fra, dax, setupId, emotionId } = await seed(alice)

    const page = await journal(alice, `?instrumentId=${dax}`)
    expect(dates(page)).toEqual([DAY_3, DAY_2])
    expect(page.items[1].summary).toMatchObject({ tradeCount: 1, totalR: -1 })
    expect(page.totals).toMatchObject({ trades: 2, totalR: 0, winRate: 0.5 })

    const limited = await journal(alice, `?instrumentId=${fra}&outcome=loss&limits=breached`)
    expect(dates(limited)).toEqual([DAY_1])
    expect(limited.items[0].summary.dailyLossLimitRespected).toBe(false)

    expect(dates(await journal(alice, `?setupId=${setupId}`))).toEqual([DAY_2])
    expect(dates(await journal(alice, `?emotionId=${emotionId}`))).toEqual([DAY_2])
    expect(dates(await journal(alice, '?direction=short'))).toEqual([])
    expect(dates(await journal(alice, '?plan=broken'))).toEqual([DAY_1])
    expect(dates(await journal(alice, '?plan=followed'))).toEqual([DAY_3])
  })

  it('filtre les notes et les séances sans trade clôturé', async () => {
    await seed(alice)
    await call(alice, 'PUT', '/days/2026-10-30', { scenarios: 'Rien à faire' })

    expect(dates(await journal(alice, '?notes=review'))).toEqual([DAY_2])
    expect(dates(await journal(alice, '?notes=plan'))).toEqual(['2026-10-30', DAY_1])
    expect(dates(await journal(alice, '?notes=no_review'))).toEqual(['2026-10-30', DAY_3, DAY_1])
    expect(dates(await journal(alice, '?outcome=untraded'))).toEqual(['2026-10-30'])
  })

  it('refuse un filtre invalide et n’expose jamais un autre compte', async () => {
    const { fra } = await seed(alice)

    for (const query of [
      '?pageSize=7',
      '?page=0',
      '?outcome=autre',
      '?from=2026-10-30&to=2026-10-01',
    ]) {
      expect((await call(alice, 'GET', `/journal${query}`)).statusCode).toBe(400)
    }
    expect((await journal(bob)).items).toEqual([])
    expect((await journal(bob, `?instrumentId=${fra}`)).totals.sessions).toBe(0)
  })

  it('refuse un anonyme', async () => {
    const response = await ctx.app.inject({ url: '/api/journal' })
    expect(response.statusCode).toBe(401)
  })

  describe('statistiques', () => {
    it('appliquent les filtres du Journal et ignorent les autres comptes', async () => {
      const { dax } = await seed(alice)

      const all = (await call(alice, 'GET', '/stats')).json()
      expect(all.overview).toMatchObject({ closedTrades: 4, totalR: 0, tradedDays: 3 })
      expect(all.equity).toHaveLength(4)
      expect(all.groups.instrument.map((group: { key: string }) => group.key).sort()).toEqual([
        'FRA40',
        'GER40',
      ])

      const filtered = (await call(alice, 'GET', `/stats?instrumentId=${dax}`)).json()
      expect(filtered.overview).toMatchObject({ closedTrades: 2, totalR: 0, winRate: 0.5 })

      expect((await call(bob, 'GET', '/stats')).json().overview.closedTrades).toBe(0)
    })

    it('utilise le fuseau demandé et refuse un fuseau inconnu', async () => {
      await seed(alice)
      const utc = (await call(alice, 'GET', '/stats?timeZone=UTC')).json()
      expect(utc.groups.hour[0].key).toBe('8')
      const tokyo = (await call(alice, 'GET', '/stats?timeZone=Asia/Tokyo')).json()
      expect(tokyo.groups.hour[0].key).toBe('17')
      expect((await call(alice, 'GET', '/stats?timeZone=Mars/Olympus')).statusCode).toBe(400)
    })

    it('refusent un anonyme', async () => {
      expect((await ctx.app.inject({ url: '/api/stats' })).statusCode).toBe(401)
    })
  })
})
