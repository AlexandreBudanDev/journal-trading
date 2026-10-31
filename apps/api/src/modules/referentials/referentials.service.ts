import {
  ACCOUNT_CURRENCY,
  instrumentInputSchema,
  instrumentUpdateSchema,
  labelInputSchema,
  labelUpdateSchema,
  type Currency,
  type Instrument,
  type InstrumentInput,
  type InstrumentUpdate,
  type LabelInput,
  type LabelItem,
  type LabelUpdate,
  type Referentials,
} from '@tj/shared'
import { isUniqueViolation } from '../../shared/db-errors.js'
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors.js'
import type { FxService } from '../fx/fx.service.js'
import { referenceDay } from '../fx/reference-day.js'
import type { LabelKind, ReferentialsRepository, TradeRate } from './referentials.repository.js'

const LABEL_NOUNS: Record<LabelKind, string> = { setups: 'Ce setup', emotions: 'Cette émotion' }

/** Règles des référentiels : unicité par utilisateur, désactivation plutôt que suppression. */
export class ReferentialsService {
  constructor(
    private readonly repository: ReferentialsRepository,
    private readonly fx: FxService,
  ) {}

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
    const tradeRates = values.currency ? await this.ratesAfter(userId, id, values.currency) : []
    const row = await this.uniquely('Un autre actif porte déjà ce symbole.', () =>
      this.repository.updateInstrument(userId, id, values, tradeRates),
    )
    if (!row) throw new NotFoundError('Actif introuvable.')
    return row
  }

  /**
   * Taux de ses trades si l'actif change de devise : les anciens ne veulent plus rien dire.
   * Un taux introuvable annule tout le changement plutôt que de laisser des montants faux.
   */
  private async ratesAfter(userId: string, id: string, currency: Currency): Promise<TradeRate[]> {
    const instrument = await this.repository.findInstrument(userId, id)
    if (!instrument) throw new NotFoundError('Actif introuvable.')
    if (instrument.currency === currency) return []

    const trades = await this.repository.listInstrumentTrades(userId, id)
    const rates: TradeRate[] = []
    for (const trade of trades) {
      if (currency === ACCOUNT_CURRENCY) {
        rates.push({ id: trade.id, fxRate: 1, fxRateDate: null })
        continue
      }
      const found = await this.fx.rateFor(
        currency,
        referenceDay({
          openedAt: trade.openedAt.toISOString(),
          closedAt: trade.closedAt?.toISOString(),
        }),
      )
      if (!found) {
        const message = 'Taux de change indisponible : réessaie plus tard.'
        throw new ValidationError(message, [{ path: 'currency', message }])
      }
      rates.push({ id: trade.id, fxRate: found.rate, fxRateDate: found.rateDate })
    }
    return rates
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
