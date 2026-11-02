import { and, asc, eq, gte, lt } from 'drizzle-orm'
import type { Candle } from '@tj/shared'
import type { Database } from '../../db/client.js'
import { instruments, marketCandles, trades } from '../../db/schema/index.js'

/** Accès aux bougies, et au peu qu'il faut savoir d'un trade pour les retrouver. */
export class MarketRepository {
  constructor(private readonly db: Database) {}

  async findTrade(userId: string, tradeId: string) {
    const [row] = await this.db
      .select({
        direction: trades.direction,
        openedAt: trades.openedAt,
        closedAt: trades.closedAt,
        entryPrice: trades.entryPrice,
        stopPrice: trades.stopPrice,
        targetPrice: trades.targetPrice,
        exitPrice: trades.exitPrice,
        marketSymbol: instruments.marketSymbol,
      })
      .from(trades)
      .innerJoin(instruments, eq(trades.instrumentId, instruments.id))
      .where(and(eq(trades.id, tradeId), eq(trades.userId, userId)))
      .limit(1)
    return row
  }

  async findCandles(symbol: string, from: Date, to: Date): Promise<Candle[]> {
    const rows = await this.db
      .select({
        time: marketCandles.time,
        open: marketCandles.open,
        high: marketCandles.high,
        low: marketCandles.low,
        close: marketCandles.close,
      })
      .from(marketCandles)
      .where(
        and(
          eq(marketCandles.symbol, symbol),
          gte(marketCandles.time, from),
          lt(marketCandles.time, to),
        ),
      )
      .orderBy(asc(marketCandles.time))
    return rows.map((row) => ({ ...row, time: row.time.toISOString() }))
  }

  async saveCandles(symbol: string, candles: readonly Candle[]): Promise<void> {
    if (candles.length === 0) return
    await this.db
      .insert(marketCandles)
      .values(candles.map((candle) => ({ ...candle, symbol, time: new Date(candle.time) })))
      .onConflictDoNothing()
  }
}
