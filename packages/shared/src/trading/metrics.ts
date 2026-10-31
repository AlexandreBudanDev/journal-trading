import type { TradeDirection } from './enums.js'

/**
 * Calculs de performance d'un trade.
 *
 * Choix d'implémentation : ces valeurs sont DÉRIVÉES et jamais stockées en base.
 * Une seule fonction pure = une seule vérité, testable, et pas de dénormalisation à resynchroniser
 * si l'utilisateur corrige un prix après coup.
 */

/** Données minimales d'un trade nécessaires aux calculs. */
export interface TradeFigures {
  direction: TradeDirection
  entryPrice: number
  stopPrice: number
  targetPrice?: number | null
  quantity: number
  /** Valeur d'un point de mouvement pour 1 unité, en devise de l'actif. 1 par défaut (actions, CFD 1 €/pt). */
  pointValue?: number | null
  /** Valeur d'une unité de la devise de l'actif en devise du compte. 1 par défaut (actif en euros). */
  fxRate?: number | null
  exitPrice?: number | null
  /** En devise du compte : c'est ainsi que le courtier les débite. */
  fees?: number | null
}

export interface TradeMetrics {
  /** Montant risqué entre l'entrée et le stop : c'est « 1R ». */
  riskAmount: number
  /** Ratio gain/risque prévu, null sans objectif. */
  plannedRewardRisk: number | null
  /** Résultat net de frais, null tant que le trade est ouvert. */
  netPnl: number | null
  /** Résultat exprimé en multiples du risque initial, null tant que le trade est ouvert. */
  rMultiple: number | null
}

const directionSign = (direction: TradeDirection): 1 | -1 => (direction === 'long' ? 1 : -1)

/** Arrondi pour neutraliser le bruit des flottants (ex. 0.1 + 0.2) sans perdre de précision utile. */
const round = (value: number, decimals = 6): number => {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

export function computeTradeMetrics(trade: TradeFigures): TradeMetrics {
  // Un seul taux par trade : le risque et le résultat sont convertis pareil, le R n'en dépend pas.
  const pointValue = (trade.pointValue ?? 1) * (trade.fxRate ?? 1)
  const stopDistance = Math.abs(trade.entryPrice - trade.stopPrice)

  if (stopDistance === 0) {
    // Un stop égal à l'entrée rend le R indéfini : la validation doit l'empêcher en amont.
    throw new RangeError('Le stop ne peut pas être égal au prix d’entrée.')
  }

  const riskAmount = round(stopDistance * trade.quantity * pointValue)

  const plannedRewardRisk =
    trade.targetPrice == null
      ? null
      : round(Math.abs(trade.targetPrice - trade.entryPrice) / stopDistance)

  if (trade.exitPrice == null) {
    return { riskAmount, plannedRewardRisk, netPnl: null, rMultiple: null }
  }

  const grossPnl =
    (trade.exitPrice - trade.entryPrice) *
    trade.quantity *
    pointValue *
    directionSign(trade.direction)
  const netPnl = round(grossPnl - (trade.fees ?? 0))

  return { riskAmount, plannedRewardRisk, netPnl, rMultiple: round(netPnl / riskAmount) }
}

export interface PerformanceSummary {
  closedTrades: number
  winRate: number | null
  averageWinR: number | null
  averageLossR: number | null
  /** Gain moyen attendu par trade, en R. */
  expectancyR: number | null
  totalR: number
  totalPnl: number
}

/** Agrège des trades clôturés. Un trade à 0R est compté comme non gagnant (convention prudente). */
export function summarizePerformance(
  results: ReadonlyArray<{ rMultiple: number; netPnl: number }>,
): PerformanceSummary {
  const closedTrades = results.length
  const totalR = round(results.reduce((sum, r) => sum + r.rMultiple, 0))
  const totalPnl = round(results.reduce((sum, r) => sum + r.netPnl, 0))

  if (closedTrades === 0) {
    return {
      closedTrades,
      winRate: null,
      averageWinR: null,
      averageLossR: null,
      expectancyR: null,
      totalR,
      totalPnl,
    }
  }

  const wins = results.filter((r) => r.rMultiple > 0)
  const losses = results.filter((r) => r.rMultiple <= 0)
  const average = (items: typeof results): number | null =>
    items.length === 0 ? null : round(items.reduce((s, r) => s + r.rMultiple, 0) / items.length)

  return {
    closedTrades,
    winRate: round(wins.length / closedTrades),
    averageWinR: average(wins),
    averageLossR: average(losses),
    // Équivalent à (taux de réussite × gain moyen) + (taux d'échec × perte moyenne).
    expectancyR: round(totalR / closedTrades),
    totalR,
    totalPnl,
  }
}
