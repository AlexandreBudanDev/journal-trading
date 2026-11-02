import { z } from 'zod'

export const candleSchema = z.object({
  time: z.string(),
  open: z.number(),
  high: z.number(),
  low: z.number(),
  close: z.number(),
})

/** `no_symbol` : actif non relié à la source ; `unavailable` : source injoignable ou non configurée. */
export const CANDLE_STATUSES = ['ok', 'no_symbol', 'unavailable'] as const

export const tradeCandlesSchema = z.object({
  status: z.enum(CANDLE_STATUSES),
  candles: z.array(candleSchema),
  offset: z.number().nullable(),
  gapPercent: z.number().nullable(),
  reliable: z.boolean(),
})
export type TradeCandles = z.infer<typeof tradeCandlesSchema>
