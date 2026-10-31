import { describe, expect, it } from 'vitest'
import {
  instrumentInputSchema,
  instrumentUpdateSchema,
  tradeInputSchema,
  tradingDayInputSchema,
} from '../src/schemas/index.js'
import { summarizeDay } from '../src/trading/day-summary.js'

const validLong = {
  sessionDate: '2026-10-29',
  instrumentId: '0b6f6a8e-3c1d-4b8e-9f8a-2a1c3d4e5f60',
  direction: 'long',
  openedAt: '2026-10-29T08:42:00.000Z',
  entryPrice: 7520,
  stopPrice: 7505,
  targetPrice: 7565,
  quantity: 1,
} as const

const issuePaths = (input: unknown): string[] => {
  const result = tradeInputSchema.safeParse(input)
  return result.success ? [] : result.error.issues.map((i) => i.path.join('.'))
}

describe('tradeInputSchema', () => {
  it('accepte un trade ouvert cohérent et applique les frais par défaut', () => {
    const parsed = tradeInputSchema.parse(validLong)
    expect(parsed.fees).toBe(0)
  })

  it('accepte un trade clôturé cohérent', () => {
    expect(
      issuePaths({
        ...validLong,
        exitPrice: 7556,
        closedAt: '2026-10-29T09:31:00Z',
        exitReason: 'manual_plan',
      }),
    ).toEqual([])
  })

  it('refuse un stop du mauvais côté selon le sens', () => {
    expect(issuePaths({ ...validLong, stopPrice: 7530 })).toContain('stopPrice')
    expect(
      issuePaths({ ...validLong, direction: 'short', stopPrice: 7505, targetPrice: 7480 }),
    ).toContain('stopPrice')
  })

  it('refuse un objectif du mauvais côté', () => {
    expect(issuePaths({ ...validLong, targetPrice: 7500 })).toContain('targetPrice')
  })

  it('exige prix et heure de sortie ensemble', () => {
    expect(issuePaths({ ...validLong, exitPrice: 7556 })).toContain('closedAt')
    expect(issuePaths({ ...validLong, closedAt: '2026-10-29T09:31:00Z' })).toContain('exitPrice')
  })

  it('refuse une sortie avant l’entrée et une raison sans sortie', () => {
    expect(
      issuePaths({ ...validLong, exitPrice: 7556, closedAt: '2026-10-29T08:00:00Z' }),
    ).toContain('closedAt')
    expect(issuePaths({ ...validLong, exitReason: 'stop_hit' })).toContain('exitReason')
  })

  it('refuse une date mal formée et un lien non https', () => {
    expect(issuePaths({ ...validLong, sessionDate: '29/10/2026' })).toContain('sessionDate')
    expect(issuePaths({ ...validLong, screenshotUrl: 'http://example.com/x.png' })).toContain(
      'screenshotUrl',
    )
  })
})

describe('autres schémas', () => {
  it('normalise le symbole en majuscules et la valeur du point par défaut', () => {
    expect(instrumentInputSchema.parse({ symbol: ' fra40 ' })).toEqual({
      symbol: 'FRA40',
      pointValue: 1,
      currency: 'EUR',
    })
  })

  it('ne réinjecte aucune valeur par défaut dans une mise à jour partielle', () => {
    expect(instrumentUpdateSchema.parse({ isActive: false })).toEqual({ isActive: false })
  })

  it('borne le niveau d’énergie entre 1 et 5', () => {
    expect(tradingDayInputSchema.safeParse({ energyLevel: 6 }).success).toBe(false)
    expect(tradingDayInputSchema.safeParse({ energyLevel: 3 }).success).toBe(true)
  })
})

describe('summarizeDay', () => {
  const closed = (r: number, pnl: number, followedPlan: boolean | null = true) => ({
    followedPlan,
    metrics: { rMultiple: r, netPnl: pnl },
  })
  const open = { followedPlan: null, metrics: { rMultiple: null, netPnl: null } }

  it('résume une journée sans limites', () => {
    const summary = summarizeDay([closed(2, 200), closed(-1, -100, false), open])
    expect(summary).toMatchObject({
      tradeCount: 3,
      openCount: 1,
      closedCount: 2,
      totalR: 1,
      totalPnl: 100,
      winRate: 0.5,
      followedPlanRate: 0.5,
      dailyLossLimitRespected: null,
      maxTradesRespected: null,
    })
  })

  it('évalue les limites du plan', () => {
    const day = [closed(-1, -60), closed(-1, -60), open]
    expect(summarizeDay(day, { maxDailyLoss: 100, maxTrades: 2 })).toMatchObject({
      dailyLossLimitRespected: false,
      maxTradesRespected: false,
    })
    expect(summarizeDay(day, { maxDailyLoss: 120, maxTrades: 3 })).toMatchObject({
      dailyLossLimitRespected: true,
      maxTradesRespected: true,
    })
  })

  it('renvoie des valeurs nulles sans trade', () => {
    expect(summarizeDay([])).toMatchObject({ tradeCount: 0, winRate: null, followedPlanRate: null })
  })
})
