import { alignCandles, computeMarketFacts, type Candle, type TradeCandles } from '@tj/shared'
import { NotFoundError } from '../../shared/errors.js'
import type { CandleProvider } from './capital.js'
import type { MarketRepository } from './market.repository.js'

const DAY_MS = 86_400_000
/** Un trade tenu plus longtemps n'affiche que ses premiers jours : réponse et appels à la source bornés. */
const MAX_DAYS = 7

/** Après la sortie, de quoi voir la suite même si le trade finit tard le soir. */
const AFTER_EXIT_MS = 4 * 60 * 60_000

const NO_CANDLES = { candles: [], offset: null, gapPercent: null, reliable: false, facts: null }

/** Bougies autour d'un trade, recalées sur son prix d'entrée. */
export class MarketService {
  constructor(
    private readonly repository: MarketRepository,
    private readonly provider: CandleProvider | undefined,
    /** Une panne de la source est avalée pour la page : elle doit au moins laisser une trace. */
    private readonly onSourceError: (error: unknown) => void = () => {},
  ) {}

  async tradeCandles(userId: string, tradeId: string): Promise<TradeCandles> {
    const trade = await this.repository.findTrade(userId, tradeId)
    if (!trade) throw new NotFoundError('Trade introuvable.')
    if (!trade.marketSymbol) return { status: 'no_symbol', ...NO_CANDLES }

    const now = Date.now()
    // La veille aussi : une entrée tôt le matin a besoin du contexte des heures précédentes.
    const firstDay = (Math.floor(trade.openedAt.getTime() / DAY_MS) - 1) * DAY_MS
    const end = Math.min(
      trade.closedAt ? trade.closedAt.getTime() + AFTER_EXIT_MS : now,
      now,
      firstDay + MAX_DAYS * DAY_MS - 1,
    )
    // La veille n'est que du contexte : sans elle (source en panne, dimanche sans cache), l'analyse reste possible.
    const candles: Candle[] = await this.dayCandles(trade.marketSymbol, firstDay, now).catch(
      (error: unknown) => {
        this.onSourceError(error)
        return []
      },
    )
    try {
      for (let day = firstDay + DAY_MS; day <= end; day += DAY_MS) {
        candles.push(...(await this.dayCandles(trade.marketSymbol, day, now)))
      }
    } catch (error) {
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

  private async dayCandles(symbol: string, day: number, now: number): Promise<Candle[]> {
    const from = new Date(day)
    const to = new Date(day + DAY_MS)
    const finished = to.getTime() <= now
    if (finished) {
      // shortcut: un jour sans marché n'a rien en cache et sera redemandé ; rare et borné par MAX_DAYS.
      const cached = await this.repository.findCandles(symbol, from, to)
      if (cached.length > 0) return cached
    }
    if (!this.provider) throw new Error('Source de bougies non configurée.')

    const candles = await this.provider(symbol, from, to)
    // Seule une journée terminée entre en cache : présente, elle y est donc forcément complète.
    if (finished) await this.repository.saveCandles(symbol, candles)
    return candles
  }
}
