import { MARKET_SIGNALS, type MarketSignal } from './market-facts.js'

/** Un trade clôturé dont les faits ont pu être établis. */
export interface ReviewedTrade {
  id: string
  sessionDate: string
  instrumentSymbol: string
  rMultiple: number
  signals: readonly MarketSignal[]
}

/** Trades les plus récents cités par signal : de quoi aller les revoir, sans alourdir la réponse. */
const EXAMPLES = 10

const average = (values: readonly number[]): number | null =>
  values.length === 0 ? null : values.reduce((total, value) => total + value, 0) / values.length

/**
 * Erreurs récurrentes : fréquence de chaque signal et ce qu'il coûte. Le coût compare le R moyen des trades
 * qui le portent à celui des autres trades analysés : négatif, le signal accompagne de moins bons trades.
 * C'est une corrélation sur ton historique, pas une preuve de cause.
 */
export function summarizeMarketSignals(trades: readonly ReviewedTrade[]) {
  const recentFirst = [...trades].sort((a, b) => b.sessionDate.localeCompare(a.sessionDate))
  return MARKET_SIGNALS.map((signal) => {
    const withSignal = recentFirst.filter((trade) => trade.signals.includes(signal))
    const others = recentFirst.filter((trade) => !trade.signals.includes(signal))
    const averageR = average(withSignal.map((trade) => trade.rMultiple))
    const averageROthers = average(others.map((trade) => trade.rMultiple))
    return {
      signal,
      count: withSignal.length,
      share: trades.length === 0 ? 0 : withSignal.length / trades.length,
      totalR: withSignal.reduce((total, trade) => total + trade.rMultiple, 0),
      averageR,
      averageROthers,
      costR: averageR !== null && averageROthers !== null ? averageR - averageROthers : null,
      trades: withSignal.slice(0, EXAMPLES).map(({ signals: _signals, ...trade }) => trade),
    }
  })
    .filter((group) => group.count > 0)
    .sort((a, b) => b.count - a.count || (a.costR ?? 0) - (b.costR ?? 0))
}

export type MarketSignalSummary = ReturnType<typeof summarizeMarketSignals>[number]
