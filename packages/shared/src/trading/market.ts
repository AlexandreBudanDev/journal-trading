/** Bougie de 5 minutes. Prix milieu (entre achat et vente), `time` étant l'ouverture en UTC. */
export interface Candle {
  time: string
  open: number
  high: number
  low: number
  close: number
}

export const CANDLE_MINUTES = 5
const CANDLE_MS = CANDLE_MINUTES * 60_000

/**
 * Au-delà, la source et le CFD du courtier ne suivent plus assez le même prix pour en tirer une lecture.
 * Mesuré sur de vrais trades : 0,07 % au plus sur l'or, 0,34 % sur le Brent (contrat à terme contre comptant).
 */
export const MAX_RELIABLE_GAP_PERCENT = 0.5

export interface CandleAlignment {
  candles: Candle[]
  /** Décalage ajouté à chaque prix ; null si aucune bougie ne couvre l'entrée. */
  offset: number | null
  /** Écart entre le prix d'entrée et la source, en pourcentage du prix d'entrée. */
  gapPercent: number | null
  reliable: boolean
}

/**
 * Recale les bougies sur le prix d'entrée du trade : c'est le seul prix réel du courtier dont on dispose,
 * et le décalage varie d'un trade à l'autre (échéance d'un contrat à terme, par exemple).
 * Le milieu de la bougie d'entrée sert de référence : on ignore où l'entrée se situe dans ces 5 minutes.
 */
export function alignCandles(
  candles: readonly Candle[],
  entryPrice: number,
  openedAt: string,
): CandleAlignment {
  const opened = Date.parse(openedAt)
  const entry = candles.find(({ time }) => {
    const start = Date.parse(time)
    return opened >= start && opened < start + CANDLE_MS
  })
  if (!entry) return { candles: [...candles], offset: null, gapPercent: null, reliable: false }

  const offset = entryPrice - (entry.high + entry.low) / 2
  const gapPercent = (offset / entryPrice) * 100
  return {
    candles: candles.map(({ time, open, high, low, close }) => ({
      time,
      open: open + offset,
      high: high + offset,
      low: low + offset,
      close: close + offset,
    })),
    offset,
    gapPercent,
    reliable: Math.abs(gapPercent) <= MAX_RELIABLE_GAP_PERCENT,
  }
}
