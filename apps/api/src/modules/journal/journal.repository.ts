import { and, asc, between, eq, inArray } from 'drizzle-orm'
import type { Currency } from '@tj/shared'
import type { Database } from '../../db/client.js'
import { emotions, instruments, setups, trades, tradingDays } from '../../db/schema/index.js'

export type DayRow = typeof tradingDays.$inferSelect
export type DayValues = Partial<
  Omit<typeof tradingDays.$inferInsert, 'id' | 'userId' | 'sessionDate' | 'createdAt' | 'updatedAt'>
>
type TradeInsert = typeof trades.$inferInsert
export type TradeValues = Partial<
  Omit<TradeInsert, 'id' | 'userId' | 'tradingDayId' | 'createdAt' | 'updatedAt'>
>

/** Trade tel que lu en base, enrichi de sa date de séance et de son actif. */
export interface TradeRow {
  id: string
  sessionDate: string
  instrumentId: string
  instrumentSymbol: string
  pointValue: number
  instrumentCurrency: Currency
  fxRate: number
  fxRateDate: string | null
  setupId: string | null
  emotionId: string | null
  direction: 'long' | 'short'
  openedAt: Date
  entryPrice: number
  stopPrice: number
  targetPrice: number | null
  quantity: number
  entryReason: string | null
  closedAt: Date | null
  exitPrice: number | null
  exitReason: TradeInsert['exitReason'] | null
  fees: number
  followedPlan: boolean | null
  lesson: string | null
  screenshotUrl: string | null
}

const tradeColumns = {
  id: trades.id,
  sessionDate: tradingDays.sessionDate,
  instrumentId: trades.instrumentId,
  instrumentSymbol: instruments.symbol,
  pointValue: instruments.pointValue,
  instrumentCurrency: instruments.currency,
  fxRate: trades.fxRate,
  fxRateDate: trades.fxRateDate,
  setupId: trades.setupId,
  emotionId: trades.emotionId,
  direction: trades.direction,
  openedAt: trades.openedAt,
  entryPrice: trades.entryPrice,
  stopPrice: trades.stopPrice,
  targetPrice: trades.targetPrice,
  quantity: trades.quantity,
  entryReason: trades.entryReason,
  closedAt: trades.closedAt,
  exitPrice: trades.exitPrice,
  exitReason: trades.exitReason,
  fees: trades.fees,
  followedPlan: trades.followedPlan,
  lesson: trades.lesson,
  screenshotUrl: trades.screenshotUrl,
}

/** Accès aux journées et aux trades. Chaque requête est filtrée par utilisateur. */
export class JournalRepository {
  constructor(private readonly db: Database) {}

  // 1. Journées ---------------------------------------------------------------------------------

  async findDay(userId: string, sessionDate: string): Promise<DayRow | undefined> {
    const [row] = await this.db
      .select()
      .from(tradingDays)
      .where(and(eq(tradingDays.userId, userId), eq(tradingDays.sessionDate, sessionDate)))
      .limit(1)
    return row
  }

  listDays(userId: string, from: string, to: string): Promise<DayRow[]> {
    return this.db
      .select()
      .from(tradingDays)
      .where(and(eq(tradingDays.userId, userId), between(tradingDays.sessionDate, from, to)))
      .orderBy(asc(tradingDays.sessionDate))
  }

  /** Crée ou met à jour la journée (une seule par date et par utilisateur). */
  async upsertDay(userId: string, sessionDate: string, values: DayValues): Promise<DayRow> {
    const [row] = await this.db
      .insert(tradingDays)
      .values({ userId, sessionDate, ...values })
      .onConflictDoUpdate({
        target: [tradingDays.userId, tradingDays.sessionDate],
        set: { ...values, updatedAt: new Date() },
      })
      .returning()
    if (!row) throw new Error('Enregistrement de journée sans retour.')
    return row
  }

  /** Renvoie l'id de la journée, en la créant vide si besoin (premier trade saisi avant le plan). */
  async ensureDay(userId: string, sessionDate: string): Promise<string> {
    await this.db.insert(tradingDays).values({ userId, sessionDate }).onConflictDoNothing()
    const day = await this.findDay(userId, sessionDate)
    if (!day) throw new Error('Journée introuvable après création.')
    return day.id
  }

  // 2. Trades -----------------------------------------------------------------------------------

  listTrades(userId: string, from: string, to: string): Promise<TradeRow[]> {
    return this.selectTrades()
      .where(and(eq(trades.userId, userId), between(tradingDays.sessionDate, from, to)))
      .orderBy(asc(trades.openedAt))
  }

  async findTrade(userId: string, id: string): Promise<TradeRow | undefined> {
    const [row] = await this.selectTrades()
      .where(and(eq(trades.userId, userId), eq(trades.id, id)))
      .limit(1)
    return row
  }

  async insertTrade(
    userId: string,
    tradingDayId: string,
    values: TradeValues &
      Pick<
        TradeInsert,
        'instrumentId' | 'direction' | 'openedAt' | 'entryPrice' | 'stopPrice' | 'quantity'
      >,
  ): Promise<string> {
    const [row] = await this.db
      .insert(trades)
      .values({ ...values, userId, tradingDayId })
      .returning({ id: trades.id })
    if (!row) throw new Error('Insertion de trade sans retour.')
    return row.id
  }

  async updateTrade(userId: string, id: string, values: TradeValues): Promise<void> {
    await this.db
      .update(trades)
      .set(values)
      .where(and(eq(trades.userId, userId), eq(trades.id, id)))
  }

  async deleteTrade(userId: string, id: string): Promise<boolean> {
    const deleted = await this.db
      .delete(trades)
      .where(and(eq(trades.userId, userId), eq(trades.id, id)))
      .returning({ id: trades.id })
    return deleted.length > 0
  }

  // 3. Référentiels utilisés par un trade ----------------------------------------------------------

  /** Ids (parmi ceux donnés) qui appartiennent à l'utilisateur, avec leur statut actif. */
  async ownedReferences(
    userId: string,
    ids: { instrumentId?: string; setupId?: string; emotionId?: string },
  ): Promise<{ instrument?: boolean; setup?: boolean; emotion?: boolean }> {
    const lookup = async (
      table: typeof instruments | typeof setups | typeof emotions,
      id: string | undefined,
    ): Promise<boolean | undefined> => {
      if (!id) return undefined
      const [row] = await this.db
        .select({ isActive: table.isActive })
        .from(table)
        .where(and(eq(table.userId, userId), inArray(table.id, [id])))
        .limit(1)
      return row?.isActive
    }
    const [instrument, setup, emotion] = await Promise.all([
      lookup(instruments, ids.instrumentId),
      lookup(setups, ids.setupId),
      lookup(emotions, ids.emotionId),
    ])
    return { instrument, setup, emotion }
  }

  async instrumentCurrency(userId: string, id: string): Promise<Currency | undefined> {
    const [row] = await this.db
      .select({ currency: instruments.currency })
      .from(instruments)
      .where(and(eq(instruments.userId, userId), eq(instruments.id, id)))
      .limit(1)
    return row?.currency
  }

  private selectTrades() {
    return this.db
      .select(tradeColumns)
      .from(trades)
      .innerJoin(tradingDays, eq(trades.tradingDayId, tradingDays.id))
      .innerJoin(instruments, eq(trades.instrumentId, instruments.id))
      .$dynamic()
  }
}
