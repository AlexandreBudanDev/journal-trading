import { describe, expect, it } from 'vitest'
import { summarizeMarketSignals, type ReviewedTrade } from '../src/trading/market-review.js'

const trade = (
  id: string,
  rMultiple: number,
  signals: ReviewedTrade['signals'],
  day = 1,
): ReviewedTrade => ({
  id,
  sessionDate: `2026-10-${String(day).padStart(2, '0')}`,
  instrumentSymbol: 'GOLD',
  rMultiple,
  signals,
})

describe('summarizeMarketSignals', () => {
  it('compte chaque signal et compare son R moyen à celui des autres trades', () => {
    const summary = summarizeMarketSignals([
      trade('a', -1, ['counter_trend']),
      trade('b', -0.5, ['counter_trend', 'tight_stop']),
      trade('c', 2, []),
      trade('d', 1, ['tight_stop']),
    ])
    const counter = summary.find((group) => group.signal === 'counter_trend')
    expect(counter).toMatchObject({
      count: 2,
      share: 0.5,
      totalR: -1.5,
      averageR: -0.75,
      averageROthers: 1.5,
    })
    expect(counter?.costR).toBeCloseTo(-2.25)
    expect(summary.map((group) => group.signal)).toEqual(['counter_trend', 'tight_stop'])
  })

  it('classe par fréquence, puis par coût, et cite les trades les plus récents', () => {
    const trades = Array.from({ length: 12 }, (_, index) =>
      trade(String(index), -1, ['late_entry'], index + 1),
    )
    const [late] = summarizeMarketSignals([...trades, trade('x', 1, ['early_exit'])])
    expect(late?.signal).toBe('late_entry')
    expect(late?.trades).toHaveLength(10)
    expect(late?.trades[0]?.id).toBe('11')
    expect(late?.trades[0]).not.toHaveProperty('signals')
  })

  it('reste vide sans trade, et sans coût quand tous les trades portent le signal', () => {
    expect(summarizeMarketSignals([])).toEqual([])
    const [only] = summarizeMarketSignals([trade('a', -1, ['tight_stop'])])
    expect(only).toMatchObject({ count: 1, share: 1, averageROthers: null, costR: null })
  })
})
