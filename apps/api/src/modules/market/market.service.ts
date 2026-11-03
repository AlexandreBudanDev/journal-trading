import {
  alignCandles,
  computeMarketFacts,
  summarizeMarketSignals,
  type Candle,
  type MarketReview,
  type ReviewedTrade,
  type Trade,
  type TradeCandles,
} from '@tj/shared'
import { NotFoundError } from '../../shared/errors.js'
import type { CandleProvider } from './capital.js'
import type { MarketRepository } from './market.repository.js'

const DAY_MS = 86_400_000
/** Un trade tenu plus longtemps n'affiche que ses premiers jours : réponse et appels à la source bornés. */
const MAX_DAYS = 7
/** Après la sortie, de quoi voir la suite même si le trade finit tard le soir. */
const AFTER_EXIT_MS = 4 * 60 * 60_000
/**
 * Journées demandées à la source par synthèse, au plus. La première synthèse d'un long historique devrait
 * sinon récupérer des centaines de journées d'un coup ; chaque appel suivant continue, le cache restant acquis.
 */
const REVIEW_FETCH_BUDGET = 40

const NO_CANDLES = { candles: [], offset: null, gapPercent: null, reliable: false, facts: null }

/** Budget épuisé : la journée sera récupérée par une prochaine synthèse. */
class PendingError extends Error {}

interface Budget {
  remaining: number
}

const utcDay = (time: number): string => new Date(time).toISOString().slice(0, 10)

/** Bougies autour d'un trade, recalées sur son prix d'entrée, et synthèse des signaux. */
export class MarketService {
  constructor(
    private readonly repository: MarketRepository,
    private readonly provider: CandleProvider | undefined,
    /** Une panne de la source est avalée pour la page : elle doit au moins laisser une trace. */
    private readonly onSourceError: (error: unknown) => void = () => {},
  ) {}

  tradeCandles(userId: string, tradeId: string): Promise<TradeCandles> {
    return this.analyse(userId, tradeId)
  }

  /** Erreurs récurrentes sur les trades clôturés retenus par les filtres (fournis par le journal). */
  async review(userId: string, trades: readonly Trade[]): Promise<MarketReview> {
    const closed = trades.filter((trade) => trade.metrics.rMultiple !== null)
    const budget: Budget = { remaining: REVIEW_FETCH_BUDGET }
    const counts = { analysed: 0, pending: 0, noSymbol: 0, unreliable: 0, unavailable: 0 }
    const reviewed: ReviewedTrade[] = []

    // Du plus récent au plus ancien : avec un budget limité, ce sont les trades qui comptent le plus.
    for (const trade of [...closed].sort((a, b) => b.openedAt.localeCompare(a.openedAt))) {
      const result = await this.analyse(userId, trade.id, budget)
      if (result === 'pending') counts.pending += 1
      else if (result.status === 'no_symbol') counts.noSymbol += 1
      else if (result.status === 'unavailable') counts.unavailable += 1
      else if (!result.facts) counts.unreliable += 1
      else {
        counts.analysed += 1
        reviewed.push({
          id: trade.id,
          sessionDate: trade.sessionDate,
          instrumentSymbol: trade.instrumentSymbol,
          rMultiple: trade.metrics.rMultiple as number,
          signals: result.facts.signals,
        })
      }
    }
    return { closedTrades: closed.length, ...counts, signals: summarizeMarketSignals(reviewed) }
  }

  private async analyse(userId: string, tradeId: string): Promise<TradeCandles>
  private async analyse(
    userId: string,
    tradeId: string,
    budget: Budget,
  ): Promise<TradeCandles | 'pending'>
  private async analyse(
    userId: string,
    tradeId: string,
    budget?: Budget,
  ): Promise<TradeCandles | 'pending'> {
    const trade = await this.repository.findTrade(userId, tradeId)
    if (!trade) throw new NotFoundError('Trade introuvable.')
    if (!trade.marketSymbol) return { status: 'no_symbol', ...NO_CANDLES }
    const symbol = trade.marketSymbol

    const now = Date.now()
    // La veille aussi : une entrée tôt le matin a besoin du contexte des heures précédentes.
    const firstDay = (Math.floor(trade.openedAt.getTime() / DAY_MS) - 1) * DAY_MS
    const end = Math.min(
      trade.closedAt ? trade.closedAt.getTime() + AFTER_EXIT_MS : now,
      now,
      firstDay + MAX_DAYS * DAY_MS - 1,
    )

    // La veille n'est que du contexte : sans elle (source en panne, budget épuisé), l'analyse reste possible.
    const candles: Candle[] = await this.dayCandles(symbol, firstDay, now, budget).catch(
      (error: unknown) => {
        if (!(error instanceof PendingError)) this.onSourceError(error)
        return []
      },
    )
    try {
      for (let day = firstDay + DAY_MS; day <= end; day += DAY_MS) {
        candles.push(...(await this.dayCandles(symbol, day, now, budget)))
      }
    } catch (error) {
      if (error instanceof PendingError) return 'pending'
      // Une panne de la source ne doit pas empêcher d'ouvrir la séance : le graphique sera juste absent.
      this.onSourceError(error)
      return { status: 'unavailable', ...NO_CANDLES }
    }

    const openedAt = trade.openedAt.toISOString()
    const aligned = alignCandles(candles, trade.entryPrice, openedAt)
    const facts = aligned.reliable
      ? computeMarketFacts(aligned.candles, {
          ...trade,
          openedAt,
          closedAt: trade.closedAt?.toISOString() ?? null,
        })
      : null
    return { status: 'ok', ...aligned, facts }
  }

  private async dayCandles(
    symbol: string,
    day: number,
    now: number,
    budget?: Budget,
  ): Promise<Candle[]> {
    const from = new Date(day)
    const to = new Date(day + DAY_MS)
    const finished = to.getTime() <= now
    if (finished && (await this.repository.isDayComplete(symbol, utcDay(day)))) {
      return this.repository.findCandles(symbol, from, to)
    }
    if (!this.provider) throw new Error('Source de bougies non configurée.')
    if (budget) {
      if (budget.remaining <= 0) throw new PendingError()
      budget.remaining -= 1
    }

    const candles = await this.provider(symbol, from, to)
    // Seule une journée terminée entre en cache : marquée complète, elle n'est plus jamais redemandée.
    if (finished) await this.repository.saveDay(symbol, utcDay(day), candles)
    return candles
  }
}
