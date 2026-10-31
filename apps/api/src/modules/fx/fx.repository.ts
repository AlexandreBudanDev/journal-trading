import { and, desc, eq, lte } from 'drizzle-orm'
import type { Currency, FxRate } from '@tj/shared'
import type { Database } from '../../db/client.js'
import { fxRates } from '../../db/schema/index.js'
import type { FxObservation } from './ecb.js'

/** Cache des taux de change. */
export class FxRepository {
  constructor(private readonly db: Database) {}

  async find(currency: Currency, date: string): Promise<FxRate | undefined> {
    const [row] = await this.db
      .select({ rate: fxRates.rate, rateDate: fxRates.rateDate })
      .from(fxRates)
      .where(and(eq(fxRates.currency, currency), eq(fxRates.rateDate, date)))
      .limit(1)
    return row
  }

  /** Dernier taux publié à cette date ou avant : week-end, jour férié, BCE injoignable. */
  async latestUpTo(currency: Currency, date: string): Promise<FxRate | undefined> {
    const [row] = await this.db
      .select({ rate: fxRates.rate, rateDate: fxRates.rateDate })
      .from(fxRates)
      .where(and(eq(fxRates.currency, currency), lte(fxRates.rateDate, date)))
      .orderBy(desc(fxRates.rateDate))
      .limit(1)
    return row
  }

  async save(currency: Currency, observations: FxObservation[]): Promise<void> {
    if (observations.length === 0) return
    await this.db
      .insert(fxRates)
      .values(observations.map(({ date, rate }) => ({ currency, rateDate: date, rate })))
      .onConflictDoNothing()
  }
}
