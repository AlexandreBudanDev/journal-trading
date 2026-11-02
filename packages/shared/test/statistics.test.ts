import { describe, expect, it } from 'vitest'
import { computeStatistics, type StatisticsTrade } from '../src/trading/statistics.js'

const trade = (r: number | null, extra: Partial<StatisticsTrade> = {}): StatisticsTrade => ({
  sessionDate: '2026-10-05',
  openedAt: '2026-10-05T08:00:00.000Z',
  closedAt: r === null ? null : '2026-10-05T09:00:00.000Z',
  direction: 'long',
  instrumentSymbol: 'FRA40',
  setupId: null,
  emotionId: null,
  exitReason: null,
  followedPlan: null,
  metrics: { rMultiple: r, netPnl: r === null ? null : r * 100 },
  ...extra,
})
const at = (minutes: number) => ({
  closedAt: new Date(Date.UTC(2026, 9, 5, 9, minutes)).toISOString(),
})
const stats = (trades: StatisticsTrade[]) => computeStatistics(trades, { timeZone: 'Europe/Paris' })

describe('computeStatistics', () => {
  it('reste défini sans aucun trade', () => {
    const { overview, equity, distribution } = stats([])
    expect(overview).toMatchObject({
      closedTrades: 0,
      winRate: null,
      profitFactor: null,
      maxDrawdownR: 0,
      bestTradeR: null,
      longestWinStreak: 0,
    })
    expect(equity).toEqual([])
    expect(distribution.every((bin) => bin.count === 0)).toBe(true)
  })

  it('ignore les trades ouverts mais les compte à part', () => {
    const { overview, equity } = stats([trade(1), trade(null)])
    expect(overview).toMatchObject({ closedTrades: 1, openTrades: 1, totalR: 1 })
    expect(equity).toHaveLength(1)
  })

  it('cumule dans l’ordre des sorties, pas des entrées', () => {
    const { equity } = stats([trade(2, at(30)), trade(-1, at(10)), trade(0.5, at(20))])
    expect(equity.map((point) => point.cumulativeR)).toEqual([-1, -0.5, 1.5])
    expect(equity.at(-1)).toMatchObject({ trade: 3, cumulativePnl: 150 })
  })

  it('mesure la baisse depuis le sommet, le départ comptant comme sommet', () => {
    const fromStart = stats([trade(-1, at(1)), trade(-2, at(2)), trade(1, at(3))])
    expect(fromStart.overview.maxDrawdownR).toBe(3)

    const fromPeak = stats([trade(3, at(1)), trade(-1, at(2)), trade(-1.5, at(3)), trade(4, at(4))])
    expect(fromPeak.overview.maxDrawdownR).toBe(2.5)
  })

  it('calcule le profit factor, null sans perte', () => {
    expect(stats([trade(3, at(1)), trade(-2, at(2))]).overview.profitFactor).toBe(1.5)
    expect(stats([trade(3)]).overview.profitFactor).toBeNull()
  })

  it('compte les séries, un trade à 0R interrompant une série de gains', () => {
    const r = [1, 1, 0, 1, -1, -1, -1, 2]
    const { overview } = stats(r.map((value, index) => trade(value, at(index))))
    expect(overview).toMatchObject({ longestWinStreak: 2, longestLossStreak: 3 })
  })

  it('range les extrêmes dans les classes de bord de l’histogramme', () => {
    const { distribution } = stats([trade(-9), trade(9), trade(0), trade(-0.1)])
    expect(distribution[0]).toMatchObject({ center: -2.5, count: 1 })
    expect(distribution.at(-1)).toMatchObject({ center: 4, count: 1 })
    // -0,1R reste dans la classe de zéro : les classes sont centrées.
    expect(distribution.find((bin) => bin.center === 0)?.count).toBe(2)
    expect(distribution.reduce((sum, bin) => sum + bin.count, 0)).toBe(4)
  })

  it('classe un stop touché, frais compris, dans la classe de -1R', () => {
    const { distribution } = stats([trade(-1.02), trade(-1)])
    expect(distribution.find((bin) => bin.center === -1)?.count).toBe(2)
  })

  it('résume les jours et compte gagnants et perdants', () => {
    const { byDay, overview } = stats([
      trade(2, { sessionDate: '2026-10-06' }),
      trade(-1, { sessionDate: '2026-10-06' }),
      trade(-1, { sessionDate: '2026-10-05' }),
    ])
    expect(byDay.map((day) => [day.sessionDate, day.totalR])).toEqual([
      ['2026-10-05', -1],
      ['2026-10-06', 1],
    ])
    expect(overview).toMatchObject({ tradedDays: 2, winningDays: 1, losingDays: 1 })
  })

  it('regroupe, du meilleur au moins bon, et garde les trades non renseignés', () => {
    const { groups } = stats([
      trade(1, { setupId: 'a' }),
      trade(3, { setupId: 'b' }),
      trade(-1, { followedPlan: false }),
      trade(1, { followedPlan: true }),
    ])
    expect(groups.setup.map((group) => group.key)).toEqual(['b', 'a', null])
    expect(groups.plan.map((group) => group.key)).toEqual([null, 'followed', 'broken'])
  })

  it('situe le jour de la séance et l’heure locale du trader', () => {
    // 22:30 UTC le lundi 5 : déjà 00:30 le mardi à Paris, mais la séance reste celle du lundi.
    const late = trade(1, { sessionDate: '2026-10-05', openedAt: '2026-10-05T22:30:00.000Z' })
    expect(stats([late]).groups.weekday[0]?.key).toBe('0')
    expect(stats([late]).groups.hour[0]?.key).toBe('0')
    expect(computeStatistics([late], { timeZone: 'UTC' }).groups.hour[0]?.key).toBe('22')
  })
})
