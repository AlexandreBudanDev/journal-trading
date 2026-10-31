import { and, asc, eq } from 'drizzle-orm'
import type { Instrument, LabelItem } from '@tj/shared'
import type { Database } from '../../db/client.js'
import { emotions, instruments, setups } from '../../db/schema/index.js'

export type LabelKind = 'setups' | 'emotions'

export interface InstrumentValues {
  symbol?: string
  name?: string | null
  pointValue?: number
  isActive?: boolean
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
      })
      .returning(instrumentColumns)
    if (!row) throw new Error('Insertion d’actif sans retour.')
    return row
  }

  async updateInstrument(
    userId: string,
    id: string,
    values: InstrumentValues,
  ): Promise<Instrument | undefined> {
    const [row] = await this.db
      .update(instruments)
      .set(values)
      .where(and(eq(instruments.id, id), eq(instruments.userId, userId)))
      .returning(instrumentColumns)
    return row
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
