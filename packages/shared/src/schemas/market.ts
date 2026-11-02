import { z } from 'zod'
import { MARKET_SIGNALS, MARKET_TRENDS } from '../trading/market-facts.js'

export const candleSchema = z.object({
  time: z.string(),
  open: z.number(),
  high: z.number(),
  low: z.number(),
  close: z.number(),
})

/** `no_symbol` : actif non relié à la source ; `unavailable` : source injoignable ou non configurée. */
export const CANDLE_STATUSES = ['ok', 'no_symbol', 'unavailable'] as const

export const marketFactsSchema = z.object({
  before: z
    .object({
      trendShort: z.enum(MARKET_TRENDS),
      trendLong: z.enum(MARKET_TRENDS),
      atr: z.number(),
      stopAtr: z.number(),
      rangePosition: z.number(),
      extensionAtr: z.number(),
    })
    .nullable(),
  after: z
    .object({
      maxGainR: z.number(),
      maxLossR: z.number(),
      realizedR: z.number().nullable(),
      afterExitMaxR: z.number().nullable(),
      targetReachedAfterExit: z.boolean().nullable(),
    })
    .nullable(),
  signals: z.array(z.enum(MARKET_SIGNALS)),
})

export const tradeCandlesSchema = z.object({
  status: z.enum(CANDLE_STATUSES),
  candles: z.array(candleSchema),
  offset: z.number().nullable(),
  gapPercent: z.number().nullable(),
  reliable: z.boolean(),
  /** Absents si les bougies sont peu fiables : mieux vaut aucun fait qu'un fait faux. */
  facts: marketFactsSchema.nullable(),
})
export type TradeCandles = z.infer<typeof tradeCandlesSchema>
