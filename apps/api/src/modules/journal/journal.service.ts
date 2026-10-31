import {
  ACCOUNT_CURRENCY,
  computeTradeMetrics,
  summarizeDay,
  tradeConsistencyIssues,
  tradeInputSchema,
  tradeUpdateSchema,
  tradingDayInputSchema,
  type Currency,
  type DayListItem,
  type DayView,
  type Trade,
  type TradeInput,
  type TradeUpdate,
  type TradingDayInput,
} from '@tj/shared'
import { NotFoundError, ValidationError } from '../../shared/errors.js'
import { referenceDay } from '../fx/reference-day.js'
import type { FxService } from '../fx/fx.service.js'
import type { DayRow, JournalRepository, TradeRow, TradeValues } from './journal.repository.js'

const PLAN_FIELDS = [
  'marketContext',
  'keyLevels',
  'economicEvents',
  'scenarios',
  'maxDailyLoss',
  'maxTrades',
  'energyLevel',
  'mindset',
] as const
const REVIEW_FIELDS = ['reviewWentWell', 'reviewMainMistake', 'reviewRuleTomorrow'] as const
/** Une requête d'historique ne couvre jamais plus d'un an : réponse bornée en taille. */
const MAX_RANGE_DAYS = 366
const DAY_MS = 86_400_000

const RATE_UNAVAILABLE = 'Taux de change indisponible : saisis-le à la main.'

const hasAny = (day: DayRow, fields: readonly (keyof DayRow)[]): boolean =>
  fields.some((field) => day[field] !== null && day[field] !== '')

/** Trade tel que renvoyé par l'API : dates ISO et métriques calculées (jamais stockées). */
function toTradeView(row: TradeRow): Trade {
  return {
    ...row,
    openedAt: row.openedAt.toISOString(),
    closedAt: row.closedAt?.toISOString() ?? null,
    exitReason: row.exitReason ?? null,
    metrics: computeTradeMetrics(row),
  }
}

function toDayDto(day: DayRow): NonNullable<DayView['day']> {
  return {
    id: day.id,
    sessionDate: day.sessionDate,
    marketContext: day.marketContext,
    keyLevels: day.keyLevels,
    economicEvents: day.economicEvents,
    scenarios: day.scenarios,
    maxDailyLoss: day.maxDailyLoss,
    maxTrades: day.maxTrades,
    energyLevel: day.energyLevel,
    mindset: day.mindset,
    reviewWentWell: day.reviewWentWell,
    reviewMainMistake: day.reviewMainMistake,
    reviewRuleTomorrow: day.reviewRuleTomorrow,
  }
}

/** Règles du journal : journées, trades, cohérence et appartenance des références. */
export class JournalService {
  constructor(
    private readonly repository: JournalRepository,
    private readonly fx: FxService,
  ) {}

  // 1. Journées -----------------------------------------------------------------------------------

  async getDay(userId: string, sessionDate: string): Promise<DayView> {
    const [day, rows] = await Promise.all([
      this.repository.findDay(userId, sessionDate),
      this.repository.listTrades(userId, sessionDate, sessionDate),
    ])
    const trades = rows.map(toTradeView)
    return {
      sessionDate,
      day: day ? toDayDto(day) : null,
      trades,
      summary: summarizeDay(trades, day ?? {}),
    }
  }

  async saveDay(userId: string, sessionDate: string, input: TradingDayInput): Promise<DayView> {
    const values = tradingDayInputSchema.parse(input)
    await this.repository.upsertDay(userId, sessionDate, values)
    return this.getDay(userId, sessionDate)
  }

  async listDays(userId: string, from: string, to: string): Promise<DayListItem[]> {
    const span = (Date.parse(to) - Date.parse(from)) / DAY_MS
    if (span < 0) throw new ValidationError('La date de début doit précéder la date de fin.')
    if (span > MAX_RANGE_DAYS)
      throw new ValidationError(`Période limitée à ${MAX_RANGE_DAYS} jours.`)

    const [days, rows] = await Promise.all([
      this.repository.listDays(userId, from, to),
      this.repository.listTrades(userId, from, to),
    ])
    const tradesByDate = Map.groupBy(rows.map(toTradeView), (trade) => trade.sessionDate)

    // Plus récentes d'abord : c'est l'ordre de lecture d'un journal.
    return days
      .map((day) => ({
        sessionDate: day.sessionDate,
        hasPlan: hasAny(day, PLAN_FIELDS),
        hasReview: hasAny(day, REVIEW_FIELDS),
        summary: summarizeDay(tradesByDate.get(day.sessionDate) ?? [], day),
      }))
      .reverse()
  }

  // 2. Trades -------------------------------------------------------------------------------------

  async createTrade(userId: string, input: TradeInput): Promise<Trade> {
    const { sessionDate, ...values } = tradeInputSchema.parse(input)
    await this.assertReferences(userId, values, { requireActive: true })
    const rate = await this.resolveRate(
      await this.instrumentCurrency(userId, values.instrumentId),
      values.fxRate,
      referenceDay(values),
    )
    // Hors transaction volontairement : en cas d'échec, il ne reste qu'une journée vide, sans effet.
    const dayId = await this.repository.ensureDay(userId, sessionDate)
    const id = await this.repository.insertTrade(userId, dayId, {
      ...toDbValues(values),
      ...rate,
    })
    return this.getTrade(userId, id)
  }

  async updateTrade(userId: string, id: string, input: TradeUpdate): Promise<Trade> {
    const changes = tradeUpdateSchema.parse(input)
    const current = await this.getTrade(userId, id)

    // Cohérence vérifiée sur l'état final, pas sur le seul correctif reçu.
    const merged = { ...current, ...changes }
    const issues = tradeConsistencyIssues(merged)
    if (issues.length > 0) throw new ValidationError('Trade incohérent.', issues)

    await this.assertReferences(userId, changes, { requireActive: false })

    // Un taux saisi à la main reste tel quel tant qu'il n'est pas retiré ; il n'a plus de sens sur
    // un autre actif. Si la BCE est muette, un trade qui garde son actif conserve son taux.
    const instrumentChanged = merged.instrumentId !== current.instrumentId
    const keepsRate = changes.fxRate === undefined && current.fxRateDate === null
    const rate =
      keepsRate && !instrumentChanged
        ? {}
        : await this.resolveRate(
            instrumentChanged
              ? await this.instrumentCurrency(userId, merged.instrumentId)
              : current.instrumentCurrency,
            changes.fxRate,
            referenceDay(merged),
          ).catch((error: unknown) => {
            if (instrumentChanged || !(error instanceof ValidationError)) throw error
            return {}
          })

    await this.repository.updateTrade(userId, id, { ...toDbValues(changes), ...rate })
    return this.getTrade(userId, id)
  }

  async deleteTrade(userId: string, id: string): Promise<void> {
    if (!(await this.repository.deleteTrade(userId, id)))
      throw new NotFoundError('Trade introuvable.')
  }

  private async instrumentCurrency(userId: string, id: string): Promise<Currency> {
    const currency = await this.repository.instrumentCurrency(userId, id)
    if (!currency) throw new ValidationError('Actif inconnu.', [{ path: 'instrumentId' }])
    return currency
  }

  /** Taux à figer sur le trade : 1 en euros, sinon celui saisi à la main, sinon celui de la BCE. */
  private async resolveRate(
    currency: Currency,
    manual: number | null | undefined,
    day: string,
  ): Promise<{ fxRate: number; fxRateDate: string | null }> {
    if (currency === ACCOUNT_CURRENCY) return { fxRate: 1, fxRateDate: null }
    if (manual != null) return { fxRate: manual, fxRateDate: null }
    const found = await this.fx.rateFor(currency, day)
    if (!found) {
      throw new ValidationError(RATE_UNAVAILABLE, [{ path: 'fxRate', message: RATE_UNAVAILABLE }])
    }
    return { fxRate: found.rate, fxRateDate: found.rateDate }
  }

  private async getTrade(userId: string, id: string): Promise<Trade> {
    const row = await this.repository.findTrade(userId, id)
    if (!row) throw new NotFoundError('Trade introuvable.')
    return toTradeView(row)
  }

  /**
   * Un trade ne peut référencer que les actifs, setups et émotions de son propre utilisateur.
   * À la création, un élément désactivé est refusé ; un trade existant peut le conserver.
   */
  private async assertReferences(
    userId: string,
    refs: { instrumentId?: string; setupId?: string | null; emotionId?: string | null },
    { requireActive }: { requireActive: boolean },
  ): Promise<void> {
    const ids = {
      instrumentId: refs.instrumentId,
      setupId: refs.setupId ?? undefined,
      emotionId: refs.emotionId ?? undefined,
    }
    const owned = await this.repository.ownedReferences(userId, ids)
    const checks = [
      ['instrumentId', ids.instrumentId, owned.instrument, 'Actif'],
      ['setupId', ids.setupId, owned.setup, 'Setup'],
      ['emotionId', ids.emotionId, owned.emotion, 'Émotion'],
    ] as const
    for (const [path, id, active, label] of checks) {
      if (!id) continue
      if (active === undefined) throw new ValidationError(`${label} inconnu.`, [{ path }])
      if (requireActive && !active) throw new ValidationError(`${label} désactivé.`, [{ path }])
    }
  }
}

/** Conversion des chaînes ISO de l'API en Date pour la base ; les autres champs passent tels quels. */
function toDbValues<
  T extends { openedAt?: string; closedAt?: string | null; fxRate?: number | null },
>(values: T) {
  const { openedAt, closedAt, ...rest } = values
  // Le taux n'est jamais écrit tel quel : il passe par resolveRate.
  delete rest.fxRate
  return {
    ...rest,
    ...(openedAt !== undefined && { openedAt: new Date(openedAt) }),
    ...(closedAt !== undefined && { closedAt: closedAt === null ? null : new Date(closedAt) }),
  } as TradeValues &
    Required<Pick<TradeValues, 'openedAt'>> &
    Omit<T, 'openedAt' | 'closedAt' | 'fxRate'>
}
