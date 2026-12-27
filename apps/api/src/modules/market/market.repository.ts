import { and, asc, eq, gte, lt } from 'drizzle-orm'
import type { Candle } from '@tj/shared'
import type { Database } from '../../db/client.js'
import { instruments, marketCandleDays, marketCandles, trades } from '../../db/schema/index.js'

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

  async isDayComplete(symbol: string, day: string): Promise<boolean> {
    const [row] = await this.db
      .select({ day: marketCandleDays.day })
      .from(marketCandleDays)
      .where(and(eq(marketCandleDays.symbol, symbol), eq(marketCandleDays.day, day)))
      .limit(1)
    return row !== undefined
  }

  /** Bougies d'une journée terminée et sa marque de complétude, ensemble ou pas du tout. */
  async saveDay(symbol: string, day: string, candles: readonly Candle[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      if (candles.length > 0) {
        await tx
          .insert(marketCandles)
          .values(candles.map((candle) => ({ ...candle, symbol, time: new Date(candle.time) })))
          .onConflictDoNothing()
      }
      await tx.insert(marketCandleDays).values({ symbol, day }).onConflictDoNothing()
    })
  }
}
