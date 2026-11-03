import { and, asc, eq } from 'drizzle-orm'
import type { Currency, Instrument, LabelItem } from '@tj/shared'
import type { Database } from '../../db/client.js'
import { emotions, instruments, setups, trades } from '../../db/schema/index.js'

export type LabelKind = 'setups' | 'emotions'

export interface InstrumentValues {
  symbol?: string
  name?: string | null
  pointValue?: number
  currency?: Currency
  marketSymbol?: string | null
  isActive?: boolean
}

export interface TradeRate {
  id: string
  fxRate: number
  fxRateDate: string | null
}

export interface LabelValues {
  name?: string
  isActive?: boolean
}

const instrumentColumns = {
  id: instruments.id,
  symbol: instruments.symbol,
  name: instruments.name,
  pointValue: instruments.pointValue,
  currency: instruments.currency,
  marketSymbol: instruments.marketSymbol,
  isActive: instruments.isActive,
}

/** Accès aux référentiels. Chaque requête est filtrée par utilisateur. */
export class ReferentialsRepository {
  constructor(private readonly db: Database) {}

  listInstruments(userId: string): Promise<Instrument[]> {
    return this.db
      .select(instrumentColumns)
      .from(instruments)
      .where(eq(instruments.userId, userId))
      .orderBy(asc(instruments.symbol))
  }

  async createInstrument(
    userId: string,
    values: Required<Pick<InstrumentValues, 'symbol' | 'pointValue'>> & InstrumentValues,
  ): Promise<Instrument> {
    const [row] = await this.db
      .insert(instruments)
      .values({
        userId,
        symbol: values.symbol,
        name: values.name ?? null,
        pointValue: values.pointValue,
        currency: values.currency,
        marketSymbol: values.marketSymbol ?? null,
      })
      .returning(instrumentColumns)
    if (!row) throw new Error('Insertion d’actif sans retour.')
    return row
  }

  async findInstrument(userId: string, id: string): Promise<Instrument | undefined> {
    const [row] = await this.db
      .select(instrumentColumns)
      .from(instruments)
      .where(and(eq(instruments.id, id), eq(instruments.userId, userId)))
      .limit(1)
    return row
  }

  listInstrumentTrades(
    userId: string,
    instrumentId: string,
  ): Promise<{ id: string; openedAt: Date; closedAt: Date | null }[]> {
    return this.db
      .select({ id: trades.id, openedAt: trades.openedAt, closedAt: trades.closedAt })
      .from(trades)
      .where(and(eq(trades.userId, userId), eq(trades.instrumentId, instrumentId)))
  }

  /** Actif et taux de ses trades changent ensemble : jamais de trades convertis dans l'ancienne devise. */
  updateInstrument(
    userId: string,
    id: string,
    values: InstrumentValues,
    tradeRates: TradeRate[] = [],
  ): Promise<Instrument | undefined> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .update(instruments)
        .set(values)
        .where(and(eq(instruments.id, id), eq(instruments.userId, userId)))
        .returning(instrumentColumns)
      for (const { id: tradeId, ...rate } of tradeRates) {
        await tx
          .update(trades)
          .set(rate)
          .where(and(eq(trades.id, tradeId), eq(trades.userId, userId)))
      }
      return row
    })
  }

  // Setups et émotions : même forme côté API, colonne « name » ou « label » en base.
  async listLabels(userId: string, kind: LabelKind): Promise<LabelItem[]> {
    if (kind === 'setups') {
      return this.db
        .select({ id: setups.id, name: setups.name, isActive: setups.isActive })
        .from(setups)
        .where(eq(setups.userId, userId))
        .orderBy(asc(setups.name))
    }
    return this.db
      .select({ id: emotions.id, name: emotions.label, isActive: emotions.isActive })
      .from(emotions)
      .where(eq(emotions.userId, userId))
      .orderBy(asc(emotions.label))
  }

  async createLabel(userId: string, kind: LabelKind, name: string): Promise<LabelItem> {
    const [row] =
      kind === 'setups'
        ? await this.db
            .insert(setups)
            .values({ userId, name })
            .returning({ id: setups.id, name: setups.name, isActive: setups.isActive })
        : await this.db
            .insert(emotions)
            .values({ userId, label: name })
            .returning({ id: emotions.id, name: emotions.label, isActive: emotions.isActive })
    if (!row) throw new Error('Insertion de référentiel sans retour.')
    return row
  }

  async updateLabel(
    userId: string,
    kind: LabelKind,
    id: string,
    values: LabelValues,
  ): Promise<LabelItem | undefined> {
    if (kind === 'setups') {
      const [row] = await this.db
        .update(setups)
        .set(values)
        .where(and(eq(setups.id, id), eq(setups.userId, userId)))
        .returning({ id: setups.id, name: setups.name, isActive: setups.isActive })
      return row
    }
    const [row] = await this.db
      .update(emotions)
      .set({ label: values.name, isActive: values.isActive })
      .where(and(eq(emotions.id, id), eq(emotions.userId, userId)))
      .returning({ id: emotions.id, name: emotions.label, isActive: emotions.isActive })
    return row
  }
}
