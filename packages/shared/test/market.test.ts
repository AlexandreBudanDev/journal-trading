import { describe, expect, it } from 'vitest'
import { alignCandles, type Candle } from '../src/trading/market.js'

const candle = (time: string, low: number, high: number): Candle => ({
  time,
  open: low,
  high,
  low,
  close: high,
})

const candles = [
  candle('2026-10-30T14:50:00.000Z', 99, 100),
  candle('2026-10-30T14:55:00.000Z', 100, 102),
  candle('2026-10-30T15:00:00.000Z', 101, 103),
]

describe('alignCandles', () => {
  it('recale toutes les bougies sur le prix d’entrée', () => {
    const aligned = alignCandles(candles, 101.3, '2026-10-30T14:57:30.000Z')
    expect(aligned.offset).toBeCloseTo(0.3)
    expect(aligned.gapPercent).toBeCloseTo((0.3 / 101.3) * 100)
    expect(aligned.reliable).toBe(true)
    expect(aligned.candles[1]?.low).toBeCloseTo(100.3)
    expect(aligned.candles[2]?.close).toBeCloseTo(103.3)
  })

  it('prend la bougie qui contient l’entrée, bornes comprises au début', () => {
    expect(alignCandles(candles, 101, '2026-10-30T14:55:00.000Z').offset).toBeCloseTo(0)
    expect(alignCandles(candles, 101, '2026-10-30T14:59:59.000Z').offset).toBeCloseTo(0)
    expect(alignCandles(candles, 102, '2026-10-30T15:00:00.000Z').offset).toBeCloseTo(0)
  })

  it('accepte une heure d’entrée avec un fuseau', () => {
    expect(alignCandles(candles, 101, '2026-10-30T15:57:00+01:00').offset).toBeCloseTo(0)
  })

  it('signale un écart trop grand', () => {
    const aligned = alignCandles(candles, 110, '2026-10-30T14:57:00.000Z')
    expect(aligned.reliable).toBe(false)
    expect(aligned.offset).toBeCloseTo(9)
  })

  it('ne recale rien si aucune bougie ne couvre l’entrée', () => {
    const aligned = alignCandles(candles, 101, '2026-10-30T16:00:00.000Z')
    expect(aligned).toMatchObject({ offset: null, gapPercent: null, reliable: false })
    expect(aligned.candles).toEqual(candles)
  })
})
