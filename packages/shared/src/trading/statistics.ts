import type { ExitReason, TradeDirection } from './enums.js'
import { summarizePerformance, type PerformanceSummary } from './metrics.js'

/**
 * Statistiques du tableau de bord, en fonctions pures : valeurs dérivées, jamais stockées.
 * Seuls les trades clôturés comptent : un trade ouvert n'a pas encore de résultat.
 */

export interface StatisticsTrade {
  sessionDate: string
  openedAt: string
  closedAt: string | null
  direction: TradeDirection
  instrumentSymbol: string
  setupId: string | null
  emotionId: string | null
  exitReason: ExitReason | null
  followedPlan: boolean | null
  metrics: { netPnl: number | null; rMultiple: number | null }
}

type ClosedTrade = StatisticsTrade & {
  closedAt: string
  metrics: { netPnl: number; rMultiple: number }
}

/**
 * Classes de l'histogramme, centrées sur les demi-R : un stop touché à -1R, frais compris à -1,02R,
 * doit tomber dans la classe « -1 ». Au-delà des bornes, les trades rejoignent la classe du bord.
 */
const DISTRIBUTION_MIN = -2.75
const DISTRIBUTION_MAX = 4.25
const DISTRIBUTION_STEP = 0.5

const round = (value: number): number => Math.round(value * 1e6) / 1e6

export interface StatisticsGroup extends PerformanceSummary {
  /** null pour les trades sans valeur (setup ou émotion non renseignés). */
  key: string | null
}

function groupBy(
  trades: readonly ClosedTrade[],
  keyOf: (trade: ClosedTrade) => string | null,
): StatisticsGroup[] {
  return [...Map.groupBy(trades, keyOf)]
    .map(([key, group]) => ({ key, ...summarizePerformance(group.map((t) => t.metrics)) }))
    .sort((a, b) => b.totalR - a.totalR)
}

/** Heure locale d'entrée, 0 à 23 : le fuseau du trader, pas celui du serveur. */
function hourFormatter(timeZone: string): (instant: string) => number {
  const format = new Intl.DateTimeFormat('en-GB', { timeZone, hour: 'numeric', hourCycle: 'h23' })
  return (instant) => Number(format.format(new Date(instant)))
}

/** 0 = lundi. La date de séance est sans fuseau : midi UTC évite tout changement de jour. */
const weekdayOf = (sessionDate: string): number =>
  (new Date(`${sessionDate}T12:00:00Z`).getUTCDay() + 6) % 7

function streaks(trades: readonly ClosedTrade[]): { wins: number; losses: number } {
  let wins = 0
  let losses = 0
  let run = 0
  for (const { metrics } of trades) {
    // Un trade à 0R compte comme non gagnant, comme dans summarizePerformance.
    const won = metrics.rMultiple > 0
    run = won ? Math.max(run, 0) + 1 : Math.min(run, 0) - 1
    wins = Math.max(wins, run)
    losses = Math.max(losses, -run)
  }
  return { wins, losses }
}

/** Plus forte baisse depuis un sommet, le point de départ (0) comptant comme premier sommet. */
function maxDrawdown(trades: readonly ClosedTrade[]): number {
  let peak = 0
  let total = 0
  let worst = 0
  for (const { metrics } of trades) {
    total += metrics.rMultiple
    peak = Math.max(peak, total)
    worst = Math.max(worst, peak - total)
  }
  return round(worst)
}

function distribution(
  trades: readonly ClosedTrade[],
): { center: number; from: number; to: number; count: number }[] {
  const size = Math.round((DISTRIBUTION_MAX - DISTRIBUTION_MIN) / DISTRIBUTION_STEP)
  const bins = Array.from({ length: size }, (_, index) => ({
    center: DISTRIBUTION_MIN + (index + 0.5) * DISTRIBUTION_STEP,
    from: DISTRIBUTION_MIN + index * DISTRIBUTION_STEP,
    to: DISTRIBUTION_MIN + (index + 1) * DISTRIBUTION_STEP,
    count: 0,
  }))
  for (const { metrics } of trades) {
    const index = Math.floor((metrics.rMultiple - DISTRIBUTION_MIN) / DISTRIBUTION_STEP)
    const bin = bins[Math.min(Math.max(index, 0), size - 1)]
    if (bin) bin.count += 1
  }
  return bins
}

export function computeStatistics(
  trades: readonly StatisticsTrade[],
  { timeZone }: { timeZone: string },
) {
  // La courbe suit l'ordre où les résultats tombent, donc la sortie, pas l'entrée.
  const closed = trades
    .filter(
      (t): t is ClosedTrade =>
        t.closedAt !== null && t.metrics.netPnl !== null && t.metrics.rMultiple !== null,
    )
    .toSorted((a, b) => Date.parse(a.closedAt) - Date.parse(b.closedAt))

  const performance = summarizePerformance(closed.map((t) => t.metrics))
  const grossWin = closed.reduce((sum, t) => sum + Math.max(t.metrics.netPnl, 0), 0)
  const grossLoss = closed.reduce((sum, t) => sum - Math.min(t.metrics.netPnl, 0), 0)
  const rValues = closed.map((t) => t.metrics.rMultiple)

  let cumulativeR = 0
  let cumulativePnl = 0
  const equity = closed.map((trade, index) => {
    cumulativeR += trade.metrics.rMultiple
    cumulativePnl += trade.metrics.netPnl
    return {
      trade: index + 1,
      sessionDate: trade.sessionDate,
      r: round(trade.metrics.rMultiple),
      cumulativeR: round(cumulativeR),
      cumulativePnl: round(cumulativePnl),
    }
  })

  const byDay = [...Map.groupBy(closed, (t) => t.sessionDate)]
    .map(([sessionDate, group]) => ({
      sessionDate,
      closedTrades: group.length,
      totalR: round(group.reduce((sum, t) => sum + t.metrics.rMultiple, 0)),
      totalPnl: round(group.reduce((sum, t) => sum + t.metrics.netPnl, 0)),
    }))
    .sort((a, b) => a.sessionDate.localeCompare(b.sessionDate))

  const openedHour = hourFormatter(timeZone)
  const plan = (trade: ClosedTrade): string | null =>
    trade.followedPlan === null ? null : trade.followedPlan ? 'followed' : 'broken'

  return {
    overview: {
      ...performance,
      openTrades: trades.length - closed.length,
      // null sans perte : un ratio infini n'apprend rien, surtout sur quelques trades.
      profitFactor: grossLoss === 0 ? null : round(grossWin / grossLoss),
      maxDrawdownR: maxDrawdown(closed),
      bestTradeR: rValues.length ? Math.max(...rValues) : null,
      worstTradeR: rValues.length ? Math.min(...rValues) : null,
      longestWinStreak: streaks(closed).wins,
      longestLossStreak: streaks(closed).losses,
      tradedDays: byDay.length,
      winningDays: byDay.filter((day) => day.totalR > 0).length,
      losingDays: byDay.filter((day) => day.totalR < 0).length,
    },
    equity,
    distribution: distribution(closed),
    byDay,
    groups: {
      setup: groupBy(closed, (t) => t.setupId),
      instrument: groupBy(closed, (t) => t.instrumentSymbol),
      emotion: groupBy(closed, (t) => t.emotionId),
      direction: groupBy(closed, (t) => t.direction),
      plan: groupBy(closed, plan),
      exitReason: groupBy(closed, (t) => t.exitReason),
      weekday: groupBy(closed, (t) => String(weekdayOf(t.sessionDate))),
      hour: groupBy(closed, (t) => String(openedHour(t.openedAt))),
    },
  }
}
export type Statistics = ReturnType<typeof computeStatistics>
