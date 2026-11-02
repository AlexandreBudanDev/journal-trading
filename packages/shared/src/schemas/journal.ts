import { z } from 'zod'
import {
  CURRENCIES,
  EXIT_REASONS,
  TRADE_DIRECTIONS,
  type TradeDirection,
} from '../trading/enums.js'

/** Date de séance au format AAAA-MM-JJ (journée telle que vécue par le trader, sans fuseau). */
export const sessionDateSchema = z.iso.date({ error: 'Date attendue au format AAAA-MM-JJ.' })

const text = (max: number) => z.string().trim().max(max, `${max} caractères maximum.`).nullish()
const price = z.number().positive('Doit être positif.').max(1e12)

// 1. Journée : plan et bilan ---------------------------------------------------------------------

export const tradingDayInputSchema = z.object({
  marketContext: text(2000),
  keyLevels: text(2000),
  economicEvents: text(2000),
  scenarios: text(4000),
  maxDailyLoss: z.number().positive('Doit être positive.').max(1e9).nullish(),
  maxTrades: z.number().int().positive('Au moins 1.').max(1000).nullish(),
  energyLevel: z.number().int().min(1).max(5).nullish(),
  mindset: text(500),
  reviewWentWell: text(2000),
  reviewMainMistake: text(2000),
  reviewRuleTomorrow: text(2000),
})
export type TradingDayInput = z.input<typeof tradingDayInputSchema>

// 2. Trade ---------------------------------------------------------------------------------------

const tradeFields = {
  instrumentId: z.uuid('Actif obligatoire.'),
  setupId: z.uuid().nullish(),
  emotionId: z.uuid().nullish(),
  direction: z.enum(TRADE_DIRECTIONS),
  openedAt: z.iso.datetime({ offset: true, error: 'Heure d’entrée invalide.' }),
  entryPrice: price,
  stopPrice: price,
  targetPrice: price.nullish(),
  quantity: z.number().positive('Doit être positive.').max(1e12),
  entryReason: text(1000),
  closedAt: z.iso.datetime({ offset: true, error: 'Heure de sortie invalide.' }).nullish(),
  exitPrice: price.nullish(),
  exitReason: z.enum(EXIT_REASONS).nullish(),
  fees: z.number().min(0, 'Ne peut pas être négatif.').max(1e9).default(0),
  /** Taux saisi à la main (1 unité de devise en euros). Vide : taux de la BCE. */
  fxRate: z.number().positive('Doit être positif.').max(1e6).nullish(),
  followedPlan: z.boolean().nullish(),
  lesson: text(2000),
  screenshotUrl: z
    .url({ protocol: /^https$/, error: 'Lien https attendu.' })
    .max(2000)
    .nullish(),
}

/** Champs utiles aux règles de cohérence, quel que soit le contexte (création ou mise à jour). */
export interface TradeConsistencyInput {
  direction: TradeDirection
  entryPrice: number
  stopPrice: number
  targetPrice?: number | null
  openedAt: string
  closedAt?: string | null
  exitPrice?: number | null
  exitReason?: string | null
}

/**
 * Règles croisées d'un trade. Partagées pour être appliquées à l'identique dans le formulaire
 * et dans l'API (sur l'état fusionné lors d'une mise à jour partielle).
 */
export function tradeConsistencyIssues(
  trade: TradeConsistencyInput,
): { path: string; message: string }[] {
  const issues: { path: string; message: string }[] = []
  const isLong = trade.direction === 'long'

  // Le stop définit le risque initial (1R) : il est forcément du côté perdant.
  if (isLong ? trade.stopPrice >= trade.entryPrice : trade.stopPrice <= trade.entryPrice) {
    issues.push({
      path: 'stopPrice',
      message: isLong
        ? 'Pour un achat, le stop doit être sous l’entrée.'
        : 'Pour une vente, le stop doit être au-dessus de l’entrée.',
    })
  }
  if (
    trade.targetPrice != null &&
    (isLong ? trade.targetPrice <= trade.entryPrice : trade.targetPrice >= trade.entryPrice)
  ) {
    issues.push({
      path: 'targetPrice',
      message: isLong
        ? 'Pour un achat, l’objectif doit être au-dessus de l’entrée.'
        : 'Pour une vente, l’objectif doit être sous l’entrée.',
    })
  }

  // Une sortie est complète (prix + heure) ou absente.
  const hasExitPrice = trade.exitPrice != null
  const hasClosedAt = trade.closedAt != null
  if (hasExitPrice !== hasClosedAt) {
    issues.push({
      path: hasExitPrice ? 'closedAt' : 'exitPrice',
      message: 'Prix et heure de sortie vont ensemble.',
    })
  }
  if (trade.exitReason != null && !hasExitPrice) {
    issues.push({ path: 'exitReason', message: 'Une raison de sortie suppose une sortie.' })
  }
  if (hasClosedAt && new Date(trade.closedAt as string) < new Date(trade.openedAt)) {
    issues.push({ path: 'closedAt', message: 'La sortie ne peut pas précéder l’entrée.' })
  }
  return issues
}

export const tradeInputSchema = z
  .object({ sessionDate: sessionDateSchema, ...tradeFields })
  .superRefine((trade, ctx) => {
    for (const issue of tradeConsistencyIssues(trade)) {
      ctx.addIssue({ code: 'custom', path: [issue.path], message: issue.message })
    }
  })
export type TradeInput = z.input<typeof tradeInputSchema>

/** Mise à jour partielle : la cohérence est vérifiée par l'API sur l'état fusionné. */
export const tradeUpdateSchema = z.object(tradeFields).partial()
export type TradeUpdate = z.input<typeof tradeUpdateSchema>

const metricsSchema = z.object({
  riskAmount: z.number(),
  plannedRewardRisk: z.number().nullable(),
  netPnl: z.number().nullable(),
  rMultiple: z.number().nullable(),
})

export const tradeSchema = z.object({
  id: z.uuid(),
  sessionDate: z.string(),
  instrumentId: z.uuid(),
  instrumentSymbol: z.string(),
  pointValue: z.number(),
  instrumentCurrency: z.enum(CURRENCIES),
  /** Taux figé sur le trade : l'historique ne bouge pas avec le cours du jour. */
  fxRate: z.number(),
  /** Date de publication du taux ; null s'il est saisi à la main ou si l'actif est en euros. */
  fxRateDate: z.string().nullable(),
  setupId: z.uuid().nullable(),
  emotionId: z.uuid().nullable(),
  direction: z.enum(TRADE_DIRECTIONS),
  openedAt: z.string(),
  entryPrice: z.number(),
  stopPrice: z.number(),
  targetPrice: z.number().nullable(),
  quantity: z.number(),
  entryReason: z.string().nullable(),
  closedAt: z.string().nullable(),
  exitPrice: z.number().nullable(),
  exitReason: z.enum(EXIT_REASONS).nullable(),
  fees: z.number(),
  followedPlan: z.boolean().nullable(),
  lesson: z.string().nullable(),
  screenshotUrl: z.string().nullable(),
  metrics: metricsSchema,
})
export type Trade = z.infer<typeof tradeSchema>

// 3. Taux de change ------------------------------------------------------------------------------

export const fxRateQuerySchema = z.object({ currency: z.enum(CURRENCIES), date: sessionDateSchema })

export const fxRateSchema = z.object({ rate: z.number(), rateDate: z.string() })
export type FxRate = z.infer<typeof fxRateSchema>

// 4. Résumé de journée ---------------------------------------------------------------------------

export const daySummarySchema = z.object({
  tradeCount: z.number(),
  openCount: z.number(),
  closedCount: z.number(),
  totalR: z.number(),
  totalPnl: z.number(),
  winRate: z.number().nullable(),
  expectancyR: z.number().nullable(),
  /** Part des trades clôturés renseignés « plan respecté » (null si aucun n'est renseigné). */
  followedPlanRate: z.number().nullable(),
  /** null quand la limite n'a pas été fixée dans le plan. */
  dailyLossLimitRespected: z.boolean().nullable(),
  maxTradesRespected: z.boolean().nullable(),
})
export type DaySummary = z.infer<typeof daySummarySchema>

export const dayViewSchema = z.object({
  sessionDate: z.string(),
  day: z
    .object({ id: z.uuid(), sessionDate: z.string() })
    .extend(tradingDayInputSchema.shape)
    .nullable(),
  trades: z.array(tradeSchema),
  summary: daySummarySchema,
})
export type DayView = z.infer<typeof dayViewSchema>
export type TradingDay = NonNullable<DayView['day']>

export const dayListItemSchema = z.object({
  sessionDate: z.string(),
  hasPlan: z.boolean(),
  hasReview: z.boolean(),
  summary: daySummarySchema,
})
export type DayListItem = z.infer<typeof dayListItemSchema>

// 5. Page Journal : filtres et pagination ---------------------------------------------------------

export const JOURNAL_OUTCOMES = ['win', 'loss', 'flat', 'untraded'] as const
export const JOURNAL_PLAN_STATES = ['followed', 'broken'] as const
export const JOURNAL_LIMIT_STATES = ['breached', 'respected'] as const
export const JOURNAL_NOTES = ['plan', 'review', 'no_review'] as const
export const JOURNAL_PAGE_SIZES = [25, 50, 100] as const

export const journalFiltersSchema = z.object({
  from: sessionDateSchema.optional(),
  to: sessionDateSchema.optional(),
  // Portent sur les trades : une séance reste si au moins un trade correspond.
  instrumentId: z.uuid().optional(),
  setupId: z.uuid().optional(),
  emotionId: z.uuid().optional(),
  direction: z.enum(TRADE_DIRECTIONS).optional(),
  plan: z.enum(JOURNAL_PLAN_STATES).optional(),
  // Portent sur la séance.
  outcome: z.enum(JOURNAL_OUTCOMES).optional(),
  limits: z.enum(JOURNAL_LIMIT_STATES).optional(),
  notes: z.enum(JOURNAL_NOTES).optional(),
})
export type JournalFilters = z.infer<typeof journalFiltersSchema>

export const journalQuerySchema = journalFiltersSchema.extend({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().pipe(z.literal(JOURNAL_PAGE_SIZES)).default(25),
})
export type JournalQuery = z.infer<typeof journalQuerySchema>

export const journalPageSchema = z.object({
  items: z.array(dayListItemSchema),
  /** Page réellement renvoyée : ramenée à la dernière si les filtres ont réduit la liste. */
  page: z.number(),
  pageSize: z.number(),
  pageCount: z.number(),
  /** Calculés sur toutes les séances filtrées, pas seulement sur la page affichée. */
  totals: z.object({
    sessions: z.number(),
    trades: z.number(),
    closedTrades: z.number(),
    totalR: z.number(),
    totalPnl: z.number(),
    winRate: z.number().nullable(),
    expectancyR: z.number().nullable(),
  }),
})
export type JournalPage = z.infer<typeof journalPageSchema>

// 6. Statistiques ---------------------------------------------------------------------------------

const isTimeZone = (value: string): boolean => {
  try {
    new Intl.DateTimeFormat('fr-FR', { timeZone: value })
    return true
  } catch {
    return false
  }
}

export const statisticsQuerySchema = journalFiltersSchema.extend({
  /** Fuseau du navigateur : « à quelle heure je gagne » n'a de sens qu'à l'heure du trader. */
  timeZone: z.string().max(64).refine(isTimeZone, 'Fuseau inconnu.').default('Europe/Paris'),
})
export type StatisticsQuery = z.infer<typeof statisticsQuerySchema>

const performanceSchema = z.object({
  closedTrades: z.number(),
  winRate: z.number().nullable(),
  averageWinR: z.number().nullable(),
  averageLossR: z.number().nullable(),
  expectancyR: z.number().nullable(),
  totalR: z.number(),
  totalPnl: z.number(),
})
const statisticsGroupSchema = performanceSchema.extend({ key: z.string().nullable() })

export const statisticsSchema = z.object({
  overview: performanceSchema.extend({
    openTrades: z.number(),
    profitFactor: z.number().nullable(),
    maxDrawdownR: z.number(),
    bestTradeR: z.number().nullable(),
    worstTradeR: z.number().nullable(),
    longestWinStreak: z.number(),
    longestLossStreak: z.number(),
    tradedDays: z.number(),
    winningDays: z.number(),
    losingDays: z.number(),
  }),
  equity: z.array(
    z.object({
      trade: z.number(),
      sessionDate: z.string(),
      r: z.number(),
      cumulativeR: z.number(),
      cumulativePnl: z.number(),
    }),
  ),
  distribution: z.array(
    z.object({ center: z.number(), from: z.number(), to: z.number(), count: z.number() }),
  ),
  byDay: z.array(
    z.object({
      sessionDate: z.string(),
      closedTrades: z.number(),
      totalR: z.number(),
      totalPnl: z.number(),
    }),
  ),
  groups: z.object({
    setup: z.array(statisticsGroupSchema),
    instrument: z.array(statisticsGroupSchema),
    emotion: z.array(statisticsGroupSchema),
    direction: z.array(statisticsGroupSchema),
    plan: z.array(statisticsGroupSchema),
    exitReason: z.array(statisticsGroupSchema),
    weekday: z.array(statisticsGroupSchema),
    hour: z.array(statisticsGroupSchema),
  }),
})
