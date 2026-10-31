import { summarizePerformance } from './metrics.js'

/** Données minimales d'un trade pour résumer une journée (métriques déjà calculées). */
export interface SummarizableTrade {
  followedPlan: boolean | null
  metrics: { netPnl: number | null; rMultiple: number | null }
}

export interface DayLimits {
  maxDailyLoss?: number | null
  maxTrades?: number | null
}

const round = (value: number): number => Math.round(value * 1e6) / 1e6

/**
 * Résumé d'une séance : résultat, discipline et respect des limites du plan.
 * Seuls les trades clôturés comptent dans le résultat ; tous comptent dans la limite de nombre.
 */
export function summarizeDay(trades: readonly SummarizableTrade[], limits: DayLimits = {}) {
  const closed = trades.filter(
    (t): t is SummarizableTrade & { metrics: { netPnl: number; rMultiple: number } } =>
      t.metrics.netPnl !== null && t.metrics.rMultiple !== null,
  )
  const performance = summarizePerformance(closed.map((t) => t.metrics))

  const withPlanInfo = closed.filter((t) => t.followedPlan !== null)
  const followedPlanRate =
    withPlanInfo.length === 0
      ? null
      : round(withPlanInfo.filter((t) => t.followedPlan).length / withPlanInfo.length)

  return {
    tradeCount: trades.length,
    openCount: trades.length - closed.length,
    closedCount: closed.length,
    totalR: performance.totalR,
    totalPnl: performance.totalPnl,
    winRate: performance.winRate,
    expectancyR: performance.expectancyR,
    followedPlanRate,
    // La perte max est une limite de perte : dépasser -maxDailyLoss la viole, un gain ne la viole jamais.
    dailyLossLimitRespected:
      limits.maxDailyLoss == null ? null : performance.totalPnl >= -limits.maxDailyLoss,
    maxTradesRespected: limits.maxTrades == null ? null : trades.length <= limits.maxTrades,
  }
}
