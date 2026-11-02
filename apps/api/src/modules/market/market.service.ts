import { alignCandles, type Candle, type TradeCandles } from '@tj/shared'
import { NotFoundError } from '../../shared/errors.js'
import type { CandleProvider } from './capital.js'
import type { MarketRepository } from './market.repository.js'

const DAY_MS = 86_400_000
/** Un trade tenu plus longtemps n'affiche que ses premiers jours : réponse et appels à la source bornés. */
const MAX_DAYS = 7

const NO_CANDLES = { candles: [], offset: null, gapPercent: null, reliable: false }

/** Bougies autour d'un trade, recalées sur son prix d'entrée. */
export class MarketService {
  constructor(
    private readonly repository: MarketRepository,
    private readonly provider: CandleProvider | undefined,
  ) {}

  async tradeCandles(userId: string, tradeId: string): Promise<TradeCandles> {
    const trade = await this.repository.findTrade(userId, tradeId)
    if (!trade) throw new NotFoundError('Trade introuvable.')
    if (!trade.marketSymbol) return { status: 'no_symbol', ...NO_CANDLES }

    const now = Date.now()
    const firstDay = Math.floor(trade.openedAt.getTime() / DAY_MS) * DAY_MS
    const end = Math.min(trade.closedAt?.getTime() ?? now, firstDay + MAX_DAYS * DAY_MS - 1)
    const candles: Candle[] = []
    try {
      for (let day = firstDay; day <= end; day += DAY_MS) {
        candles.push(...(await this.dayCandles(trade.marketSymbol, day, now)))
      }
    } catch {
      // Une panne de la source ne doit pas empêcher d'ouvrir la séance : le graphique sera juste absent.
      return { status: 'unavailable', ...NO_CANDLES }
    }
    return {
      status: 'ok',
      ...alignCandles(candles, trade.entryPrice, trade.openedAt.toISOString()),
    }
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
