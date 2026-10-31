import {
  instrumentInputSchema,
  instrumentUpdateSchema,
  labelInputSchema,
  labelUpdateSchema,
  type Instrument,
  type InstrumentInput,
  type InstrumentUpdate,
  type LabelInput,
  type LabelItem,
  type LabelUpdate,
  type Referentials,
} from '@tj/shared'
import { isUniqueViolation } from '../../shared/db-errors.js'
import { ConflictError, NotFoundError } from '../../shared/errors.js'
import type { LabelKind, ReferentialsRepository } from './referentials.repository.js'

const LABEL_NOUNS: Record<LabelKind, string> = { setups: 'Ce setup', emotions: 'Cette émotion' }

/** Règles des référentiels : unicité par utilisateur, désactivation plutôt que suppression. */
export class ReferentialsService {
  constructor(private readonly repository: ReferentialsRepository) {}

  async list(userId: string): Promise<Referentials> {
    const [instruments, setups, emotions] = await Promise.all([
      this.repository.listInstruments(userId),
      this.repository.listLabels(userId, 'setups'),
      this.repository.listLabels(userId, 'emotions'),
    ])
    return { instruments, setups, emotions }
  }

  async createInstrument(userId: string, input: InstrumentInput): Promise<Instrument> {
    const values = instrumentInputSchema.parse(input)
    return this.uniquely(`L’actif ${values.symbol} existe déjà.`, () =>
      this.repository.createInstrument(userId, values),
    )
  }

  async updateInstrument(userId: string, id: string, input: InstrumentUpdate): Promise<Instrument> {
    const values = instrumentUpdateSchema.parse(input)
    const row = await this.uniquely('Un autre actif porte déjà ce symbole.', () =>
      this.repository.updateInstrument(userId, id, values),
    )
    if (!row) throw new NotFoundError('Actif introuvable.')
    return row
  }

  createLabel(userId: string, kind: LabelKind, input: LabelInput): Promise<LabelItem> {
    const { name } = labelInputSchema.parse(input)
    return this.uniquely(`${LABEL_NOUNS[kind]} existe déjà.`, () =>
      this.repository.createLabel(userId, kind, name),
    )
  }

  async updateLabel(
    userId: string,
    kind: LabelKind,
    id: string,
    input: LabelUpdate,
  ): Promise<LabelItem> {
    const values = labelUpdateSchema.parse(input)
    const row = await this.uniquely(`${LABEL_NOUNS[kind]} existe déjà.`, () =>
      this.repository.updateLabel(userId, kind, id, values),
    )
    if (!row) throw new NotFoundError('Élément introuvable.')
    return row
  }

  /** Traduit une violation d'unicité en conflit métier lisible. */
  private async uniquely<T>(message: string, operation: () => Promise<T>): Promise<T> {
    try {
      return await operation()
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictError(message)
      throw error
    }
  }
}
