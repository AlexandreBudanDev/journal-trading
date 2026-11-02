import { describe, expect, it } from 'vitest'
import { computeMarketFacts, type FactsInput } from '../src/trading/market-facts.js'
import type { Candle } from '../src/trading/market.js'

const START = Date.parse('2026-10-30T08:00:00.000Z')
const iso = (index: number): string => new Date(START + index * 300_000).toISOString()

/** Bougies d'amplitude 2 autour de `prices`, une toutes les 5 minutes depuis 8 h. */
const series = (prices: readonly number[]): Candle[] =>
  prices.map((price, index) => ({
    time: iso(index),
    open: prices[index - 1] ?? price,
    high: price + 1,
    low: price - 1,
    close: price,
  }))

const flat = (length: number, price = 100): number[] => Array.from({ length }, () => price)
const rising = (length: number, from = 100, step = 1): number[] =>
  Array.from({ length }, (_, index) => from + index * step)

const trade = (extra: Partial<FactsInput> = {}): FactsInput => ({
  direction: 'long',
  entryPrice: 100,
  stopPrice: 90,
  targetPrice: 120,
  openedAt: iso(80),
  ...extra,
})

describe('avant l’entrée', () => {
  it('ne regarde jamais une bougie non clôturée à l’entrée', () => {
    const past = flat(80)
    const quiet = computeMarketFacts(series([...past, 100, ...flat(20)]), trade())
    const wild = computeMarketFacts(series([...past, 500, ...rising(20, 500, 50)]), trade())
    expect(wild.before).toEqual(quiet.before)
  })

  it('compte une bougie clôturée pile à l’heure d’entrée, pas celle d’entrée', () => {
    const prices = [...flat(79), 130, 500]
    const facts = computeMarketFacts(series(prices), trade())
    // La bougie à 130 est vue, celle à 500 (ouverte à l'entrée) ne l'est pas.
    expect(facts.before?.rangePosition).toBeLessThan(1)
    expect(facts.before?.trendShort).toBe('up')
  })

  it('reconnaît les tendances et la contre-tendance', () => {
    const up = computeMarketFacts(
      series(rising(100)),
      trade({ direction: 'short', entryPrice: 180, stopPrice: 190, targetPrice: 160 }),
    )
    expect(up.before).toMatchObject({ trendShort: 'up', trendLong: 'up' })
    expect(up.signals).toContain('counter_trend')
    const same = computeMarketFacts(
      series(rising(100)),
      trade({ entryPrice: 180, stopPrice: 170, targetPrice: 200 }),
    )
    expect(same.signals).not.toContain('counter_trend')
    expect(computeMarketFacts(series(flat(100)), trade()).before?.trendLong).toBe('range')
  })

  it('signale une entrée loin de sa moyenne et un stop dans l’agitation', () => {
    const late = computeMarketFacts(
      series(flat(100)),
      trade({ entryPrice: 110, stopPrice: 100, targetPrice: 130 }),
    )
    expect(late.signals).toContain('late_entry')
    expect(late.signals).not.toContain('tight_stop')
    const tight = computeMarketFacts(series(flat(100)), trade({ stopPrice: 99.5 }))
    expect(tight.before?.stopAtr).toBeCloseTo(0.25)
    expect(tight.signals).toContain('tight_stop')
  })

  it('place l’entrée dans le range récent, inversé pour rien par le sens', () => {
    const prices = [...flat(40, 90), ...flat(40, 110)]
    const long = computeMarketFacts(series(prices), trade({ entryPrice: 100 }))
    const short = computeMarketFacts(
      series(prices),
      trade({ direction: 'short', stopPrice: 110, targetPrice: 80 }),
    )
    expect(long.before?.rangePosition).toBeCloseTo(0.5)
    expect(short.before?.rangePosition).toBeCloseTo(0.5)
  })

  it('renonce sans assez d’historique', () => {
    const facts = computeMarketFacts(series(flat(10)), trade({ openedAt: iso(9) }))
    expect(facts.before).toBeNull()
  })
})

describe('après l’entrée', () => {
  const during = [...flat(80), ...flat(4, 104), 94, 100]

  it('mesure le meilleur et le pire point du trade, en R, selon le sens', () => {
    const long = computeMarketFacts(series(during), trade({ closedAt: iso(86), exitPrice: 102 }))
    expect(long.after).toMatchObject({ realizedR: 0.2 })
    expect(long.after?.maxGainR).toBeCloseTo(0.5)
    expect(long.after?.maxLossR).toBeCloseTo(-0.7)
    const short = computeMarketFacts(
      series(during),
      trade({
        direction: 'short',
        stopPrice: 110,
        targetPrice: 80,
        closedAt: iso(86),
        exitPrice: 98,
      }),
    )
    expect(short.after?.maxGainR).toBeCloseTo(0.7)
    expect(short.after?.maxLossR).toBeCloseTo(-0.5)
    expect(short.after?.realizedR).toBeCloseTo(0.2)
  })

  it('ne connaît pas de résultat pour un trade ouvert', () => {
    const facts = computeMarketFacts(series(during), trade())
    expect(facts.after).toMatchObject({
      realizedR: null,
      afterExitMaxR: null,
      targetReachedAfterExit: null,
    })
    expect(facts.signals).not.toContain('early_exit')
  })

  it('signale une sortie trop tôt si l’objectif arrive avant le stop', () => {
    const prices = [...flat(82), 105, 110, 125]
    const facts = computeMarketFacts(series(prices), trade({ closedAt: iso(83), exitPrice: 105 }))
    expect(facts.after?.targetReachedAfterExit).toBe(true)
    expect(facts.signals).toContain('early_exit')
  })

  it('n’accuse pas la sortie si le stop aurait été touché avant l’objectif', () => {
    const prices = [...flat(82), 105, 85, 125]
    const facts = computeMarketFacts(series(prices), trade({ closedAt: iso(82), exitPrice: 105 }))
    expect(facts.after?.targetReachedAfterExit).toBe(false)
    expect(facts.signals).not.toContain('early_exit')
  })

  it('prend le stop d’abord quand une bougie touche les deux', () => {
    const candles = series([...flat(83), 105])
    candles.push({ time: iso(84), open: 105, high: 130, low: 80, close: 110 })
    const facts = computeMarketFacts(candles, trade({ closedAt: iso(83), exitPrice: 105 }))
    expect(facts.after?.targetReachedAfterExit).toBe(false)
  })

  it('signale un stop suivi de l’objectif, sans parler de sortie trop tôt', () => {
    const prices = [...flat(82), 90, 80, 125]
    const facts = computeMarketFacts(series(prices), trade({ closedAt: iso(82), exitPrice: 90 }))
    expect(facts.signals).toContain('stop_then_target')
    expect(facts.signals).not.toContain('early_exit')
  })

  it('sans objectif, juge sur le gain laissé', () => {
    const prices = [...flat(82), 102, 115]
    const facts = computeMarketFacts(
      series(prices),
      trade({ targetPrice: null, closedAt: iso(82), exitPrice: 102 }),
    )
    expect(facts.after?.targetReachedAfterExit).toBeNull()
    expect(facts.signals).toContain('early_exit')
  })

  it('ne dit rien de plus sur un objectif déjà atteint', () => {
    const prices = [...flat(82), 120, 150]
    const facts = computeMarketFacts(series(prices), trade({ closedAt: iso(82), exitPrice: 120 }))
    expect(facts.after?.targetReachedAfterExit).toBeNull()
    expect(facts.signals).toEqual([])
  })

  it('renonce sans bougie sur la durée du trade, et ignore un risque nul', () => {
    expect(computeMarketFacts(series(flat(10)), trade()).after).toBeNull()
    expect(computeMarketFacts(series(flat(100)), trade({ stopPrice: 100 })).after).toBeNull()
  })
})
