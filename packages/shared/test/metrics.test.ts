import { describe, expect, it } from 'vitest'
import { computeTradeMetrics, summarizePerformance } from '../src/trading/metrics.js'

describe('computeTradeMetrics', () => {
  it('calcule risque, R:R, résultat et R pour un long gagnant avec frais', () => {
    // Même exemple que la ligne témoin du journal Excel.
    const metrics = computeTradeMetrics({
      direction: 'long',
      entryPrice: 7520,
      stopPrice: 7505,
      targetPrice: 7565,
      quantity: 1,
      exitPrice: 7556,
      fees: 2,
    })
    expect(metrics.riskAmount).toBe(15)
    expect(metrics.plannedRewardRisk).toBe(3)
    expect(metrics.netPnl).toBe(34)
    expect(metrics.rMultiple).toBeCloseTo(2.266667, 6)
  })

  it('inverse le signe pour un short', () => {
    const metrics = computeTradeMetrics({
      direction: 'short',
      entryPrice: 100,
      stopPrice: 102,
      quantity: 10,
      exitPrice: 97,
    })
    expect(metrics.netPnl).toBe(30)
    expect(metrics.rMultiple).toBe(1.5)
  })

  it('applique la valeur du point', () => {
    const metrics = computeTradeMetrics({
      direction: 'long',
      entryPrice: 1.1,
      stopPrice: 1.099,
      quantity: 1,
      pointValue: 100_000,
      exitPrice: 1.098,
    })
    expect(metrics.riskAmount).toBe(100)
    expect(metrics.netPnl).toBe(-200)
    expect(metrics.rMultiple).toBe(-2)
  })

  it('convertit le risque et le résultat, sans changer le R hors frais', () => {
    const gold = {
      direction: 'long',
      entryPrice: 2000,
      stopPrice: 1990,
      quantity: 0.05,
      pointValue: 100,
      exitPrice: 2020,
    } as const
    const inDollars = computeTradeMetrics(gold)
    const inEuros = computeTradeMetrics({ ...gold, fxRate: 0.8 })
    expect(inDollars.riskAmount).toBe(50)
    expect(inEuros.riskAmount).toBe(40)
    expect(inEuros.netPnl).toBe(80)
    expect(inEuros.rMultiple).toBe(inDollars.rMultiple)
  })

  it('déduit les frais en euros, après conversion', () => {
    const metrics = computeTradeMetrics({
      direction: 'long',
      entryPrice: 2000,
      stopPrice: 1990,
      quantity: 0.05,
      pointValue: 100,
      fxRate: 0.8,
      exitPrice: 2020,
      fees: 5,
    })
    expect(metrics.netPnl).toBe(75)
    expect(metrics.rMultiple).toBe(1.875)
  })

  it('laisse le résultat vide tant que le trade est ouvert', () => {
    const metrics = computeTradeMetrics({
      direction: 'long',
      entryPrice: 10,
      stopPrice: 9,
      quantity: 1,
    })
    expect(metrics).toEqual({
      riskAmount: 1,
      plannedRewardRisk: null,
      netPnl: null,
      rMultiple: null,
    })
  })

  it('refuse un stop égal à l’entrée', () => {
    expect(() =>
      computeTradeMetrics({ direction: 'long', entryPrice: 10, stopPrice: 10, quantity: 1 }),
    ).toThrow(RangeError)
  })
})

describe('summarizePerformance', () => {
  it('renvoie des statistiques nulles sans trade', () => {
    expect(summarizePerformance([]).expectancyR).toBeNull()
  })

  it('calcule taux de réussite, moyennes et espérance', () => {
    const summary = summarizePerformance([
      { rMultiple: 2, netPnl: 200 },
      { rMultiple: -1, netPnl: -100 },
      { rMultiple: 3, netPnl: 300 },
      { rMultiple: -1, netPnl: -100 },
    ])
    expect(summary.winRate).toBe(0.5)
    expect(summary.averageWinR).toBe(2.5)
    expect(summary.averageLossR).toBe(-1)
    expect(summary.expectancyR).toBe(0.75)
    expect(summary.totalPnl).toBe(300)
  })
})
