import type { TradeDirection } from './enums.js'
import { CANDLE_MINUTES, type Candle } from './market.js'

/**
 * Faits de marché autour d'un trade : ce que l'app peut établir seule, sans interprétation.
 * Deux temps strictement séparés : « avant » n'utilise que des bougies clôturées à l'entrée, sinon l'analyse
 * jugerait une décision avec une information que la personne n'avait pas.
 * Les prix doivent être recalés (`alignCandles`) : ils se comparent alors à ceux du trade.
 */

const CANDLE_MS = CANDLE_MINUTES * 60_000
const ATR_CANDLES = 14
/** 1 heure et 6 heures de bougies. */
const SHORT_CANDLES = 12
const LONG_CANDLES = 72
/** Déplacement net, en ATR, à partir duquel on parle de tendance. Plus exigeant sur la longue fenêtre. */
const SHORT_TREND_ATR = 1
const LONG_TREND_ATR = 2
/** Distance à la moyenne de la dernière heure, en ATR, à partir de laquelle l'entrée court après le prix. */
const LATE_ENTRY_ATR = 2
/** Un stop plus proche que l'agitation normale d'une bougie sera touché sans que le scénario soit faux. */
const TIGHT_STOP_ATR = 1
/** Fenêtre observée après la sortie : 4 heures. */
const AFTER_EXIT_CANDLES = 48
/** Sortie à 1R de perte, ou presque : le stop a joué, même avec un peu de glissement. */
const STOPPED_OUT_R = -0.9
/** Sans objectif, gain supplémentaire à partir duquel la sortie était prématurée. */
const EARLY_EXIT_EXTRA_R = 1

export const MARKET_TRENDS = ['up', 'down', 'range'] as const
export type MarketTrend = (typeof MARKET_TRENDS)[number]

export const MARKET_SIGNALS = [
  'counter_trend',
  'late_entry',
  'tight_stop',
  'early_exit',
  'stop_then_target',
] as const
export type MarketSignal = (typeof MARKET_SIGNALS)[number]

/** Libellés FR, gardés ici pour que l'écran et le bilan IA parlent la même langue. */
export const MARKET_SIGNAL_LABELS: Record<MarketSignal, string> = {
  counter_trend: 'Contre-tendance',
  late_entry: 'Entrée tardive',
  tight_stop: 'Stop trop serré',
  early_exit: 'Sortie trop tôt',
  stop_then_target: 'Stop, puis objectif atteint',
}

export interface FactsInput {
  direction: TradeDirection
  entryPrice: number
  stopPrice: number
  targetPrice?: number | null
  openedAt: string
  closedAt?: string | null
  exitPrice?: number | null
}

export interface BeforeEntryFacts {
  /** Dernière heure et six dernières heures. */
  trendShort: MarketTrend
  trendLong: MarketTrend
  /** Agitation moyenne d'une bougie de 5 minutes, dans l'unité du prix. */
  atr: number
  /** Distance du stop, en ATR. */
  stopAtr: number
  /** Position de l'entrée dans le range des six dernières heures : 0 au plus bas, 1 au plus haut. */
  rangePosition: number
  /** Distance à la moyenne de la dernière heure, en ATR, positive si l'entrée va dans le sens du mouvement. */
  extensionAtr: number
}

export interface AfterEntryFacts {
  /** Meilleur et pire point pendant le trade, en R. La bougie d'entrée compte : son ordre interne est inconnu. */
  maxGainR: number
  maxLossR: number
  /** Résultat réel, null si le trade est ouvert. */
  realizedR: number | null
  /** Meilleur point dans les 4 heures après la sortie, en R depuis l'entrée. */
  afterExitMaxR: number | null
  /** L'objectif a-t-il été atteint après la sortie ? null sans objectif, trade ouvert ou objectif déjà atteint. */
  targetReachedAfterExit: boolean | null
}

export interface MarketFacts {
  before: BeforeEntryFacts | null
  after: AfterEntryFacts | null
  signals: MarketSignal[]
}

function averageTrueRange(candles: readonly Candle[]): number {
  const recent = candles.slice(-ATR_CANDLES)
  const ranges = recent.map(({ high, low }, index) => {
    const previous = candles[candles.length - recent.length + index - 1]
    return previous
      ? Math.max(high - low, Math.abs(high - previous.close), Math.abs(low - previous.close))
      : high - low
  })
  return ranges.reduce((total, range) => total + range, 0) / ranges.length
}

function trendOf(candles: readonly Candle[], atr: number, thresholdAtr: number): MarketTrend {
  const move = (candles.at(-1)?.close ?? 0) - (candles[0]?.open ?? 0)
  if (Math.abs(move) < thresholdAtr * atr) return 'range'
  return move > 0 ? 'up' : 'down'
}

function beforeEntry(candles: readonly Candle[], trade: FactsInput): BeforeEntryFacts | null {
  const opened = Date.parse(trade.openedAt)
  const closed = candles.filter(({ time }) => Date.parse(time) + CANDLE_MS <= opened)
  if (closed.length < ATR_CANDLES) return null

  const atr = averageTrueRange(closed)
  if (atr <= 0) return null
  const short = closed.slice(-SHORT_CANDLES)
  const long = closed.slice(-LONG_CANDLES)
  const low = Math.min(...long.map((candle) => candle.low))
  const high = Math.max(...long.map((candle) => candle.high))
  const mean = short.reduce((total, { close }) => total + close, 0) / short.length
  const sign = trade.direction === 'long' ? 1 : -1
  return {
    trendShort: trendOf(short, atr, SHORT_TREND_ATR),
    trendLong: trendOf(long, atr, LONG_TREND_ATR),
    atr,
    stopAtr: Math.abs(trade.entryPrice - trade.stopPrice) / atr,
    rangePosition:
      high > low ? Math.min(1, Math.max(0, (trade.entryPrice - low) / (high - low))) : 0.5,
    extensionAtr: (sign * (trade.entryPrice - mean)) / atr,
  }
}

function afterEntry(candles: readonly Candle[], trade: FactsInput): AfterEntryFacts | null {
  const risk = Math.abs(trade.entryPrice - trade.stopPrice)
  if (risk === 0) return null
  const sign = trade.direction === 'long' ? 1 : -1
  const toR = (price: number): number => (sign * (price - trade.entryPrice)) / risk
  const bestPrice = ({ high, low }: Candle): number => (sign > 0 ? high : low)
  const worstPrice = ({ high, low }: Candle): number => (sign > 0 ? low : high)

  const opened = Date.parse(trade.openedAt)
  const closed = trade.closedAt ? Date.parse(trade.closedAt) : null
  const during = candles.filter(({ time }) => {
    const start = Date.parse(time)
    return start + CANDLE_MS > opened && (closed === null || start <= closed)
  })
  if (during.length === 0) return null

  const hasExit = closed !== null && trade.exitPrice != null
  const realizedR = hasExit ? toR(trade.exitPrice as number) : null
  const after = hasExit
    ? candles.filter(({ time }) => Date.parse(time) > closed).slice(0, AFTER_EXIT_CANDLES)
    : []
  const targetR = trade.targetPrice != null ? toR(trade.targetPrice) : null
  const targetStillAhead = hasExit && targetR !== null && (realizedR as number) < targetR

  return {
    maxGainR: Math.max(0, ...during.map((candle) => toR(bestPrice(candle)))),
    maxLossR: Math.min(0, ...during.map((candle) => toR(worstPrice(candle)))),
    realizedR,
    afterExitMaxR: after.length > 0 ? Math.max(...after.map((c) => toR(bestPrice(c)))) : null,
    targetReachedAfterExit: targetStillAhead
      ? targetAfterExit(after, targetR, (realizedR as number) <= STOPPED_OUT_R, toR, {
          bestPrice,
          worstPrice,
        })
      : null,
  }
}

/**
 * L'objectif compte s'il est atteint avant que le stop ne le soit, sauf si le stop a déjà joué.
 * Dans une même bougie, l'ordre est inconnu : par prudence, le stop passe d'abord.
 */
function targetAfterExit(
  after: readonly Candle[],
  targetR: number,
  stoppedOut: boolean,
  toR: (price: number) => number,
  prices: { bestPrice: (c: Candle) => number; worstPrice: (c: Candle) => number },
): boolean {
  for (const candle of after) {
    if (!stoppedOut && toR(prices.worstPrice(candle)) <= -1) return false
    if (toR(prices.bestPrice(candle)) >= targetR) return true
  }
  return false
}

function signalsOf(
  trade: FactsInput,
  before: BeforeEntryFacts | null,
  after: AfterEntryFacts | null,
): MarketSignal[] {
  const signals: MarketSignal[] = []
  if (before) {
    const against = trade.direction === 'long' ? 'down' : 'up'
    if (before.trendLong === against) signals.push('counter_trend')
    if (before.extensionAtr >= LATE_ENTRY_ATR) signals.push('late_entry')
    if (before.stopAtr < TIGHT_STOP_ATR) signals.push('tight_stop')
  }
  if (after?.realizedR != null) {
    const stoppedOut = after.realizedR <= STOPPED_OUT_R
    if (stoppedOut && after.targetReachedAfterExit) signals.push('stop_then_target')
    if (!stoppedOut) {
      const reachedLater =
        after.targetReachedAfterExit ??
        (trade.targetPrice == null &&
          after.afterExitMaxR !== null &&
          after.afterExitMaxR >= after.realizedR + EARLY_EXIT_EXTRA_R)
      if (reachedLater) signals.push('early_exit')
    }
  }
  return signals
}

export function computeMarketFacts(candles: readonly Candle[], trade: FactsInput): MarketFacts {
  const before = beforeEntry(candles, trade)
  const after = afterEntry(candles, trade)
  return { before, after, signals: signalsOf(trade, before, after) }
}
