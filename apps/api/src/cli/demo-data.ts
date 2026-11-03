import type {
  Candle,
  Currency,
  ExitReason,
  TradeDirection,
  TradeInput,
  TradingDayInput,
} from '@tj/shared'

/** Six mois de séances : assez pour la pagination du Journal et les statistiques. */
const DAYS_BACK = 180
const DAY_MS = 86_400_000
/** Préfixe des fausses bougies : elles ne se mêlent jamais à celles de la vraie source. */
export const DEMO_MARKET_PREFIX = 'DEMO_'
const CANDLES_PER_DAY = 288
const CANDLE_MS = 300_000
/** Graine fixe : deux générations donnent les mêmes chiffres, donc des captures comparables. */
const SEED = 20261102

export interface DemoInstrument {
  symbol: string
  name: string
  pointValue: number
  currency: Currency
  price: number
  /** Distance du stop en points et taille de position : un risque du même ordre sur chaque actif. */
  stopDistance: number
  quantity: number
  decimals: number
}

export const DEMO_INSTRUMENTS: DemoInstrument[] = [
  {
    symbol: 'FRA40',
    name: 'CAC 40 (CFD)',
    pointValue: 1,
    currency: 'EUR',
    price: 7500,
    stopDistance: 15,
    quantity: 2,
    decimals: 1,
  },
  {
    symbol: 'DE40',
    name: 'DAX (CFD)',
    pointValue: 1,
    currency: 'EUR',
    price: 19000,
    stopDistance: 30,
    quantity: 1,
    decimals: 1,
  },
  {
    symbol: 'US100',
    name: 'Nasdaq 100 (CFD)',
    pointValue: 1,
    currency: 'USD',
    price: 20000,
    stopDistance: 40,
    quantity: 1,
    decimals: 1,
  },
  {
    symbol: 'EURUSD',
    name: 'Euro / Dollar',
    pointValue: 100000,
    currency: 'USD',
    price: 1.08,
    stopDistance: 0.002,
    quantity: 0.15,
    decimals: 5,
  },
]

const MARKET_CONTEXTS = [
  'Tendance haussière de fond, ouverture en léger gap.',
  'Marché en range depuis trois jours, volumes faibles.',
  'Sentiment prudent avant les chiffres américains.',
  'Forte volatilité après la clôture de Wall Street.',
]
const ECONOMIC_EVENTS = ['14:30 PIB US', '14:30 Inflation US', '10:00 PMI zone euro', null]
const MINDSETS = ['Reposé, concentré', 'Un peu fatigué', 'Motivé, patient', 'Distrait']
const WENT_WELL = [
  'Attendu la confirmation avant d’entrer.',
  'Stops respectés sans les déplacer.',
  'Arrêté la séance une fois l’objectif atteint.',
]
const MISTAKES = [
  'Entrée trop tôt, sans clôture de bougie.',
  'Coupé un gagnant par peur.',
  'Un trade de trop en fin de séance.',
]
const RULES = [
  'Attendre la clôture de la bougie de 5 minutes.',
  'Pas de nouveau trade après deux pertes.',
  'Laisser courir jusqu’à l’objectif.',
]

export interface DemoReferences {
  instruments: { id: string; symbol: string }[]
  setupIds: string[]
  emotionIds: string[]
}

export interface DemoSession {
  sessionDate: string
  day: TradingDayInput
  trades: TradeInput[]
  /** Bougies par symbole marché, pour les actifs tradés une journée passée. */
  candles: Record<string, Candle[]>
}

/** Générateur mulberry32 : quelques lignes valent mieux qu'une dépendance pour de fausses données. */
function seededRandom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

const isoDay = (time: number): string => new Date(time).toISOString().slice(0, 10)
const isWeekend = (time: number): boolean => [0, 6].includes(new Date(time).getUTCDay())

/** Étire les bougies d'entrée et de sortie jusqu'aux prix des trades : un graphique de démo doit rester cohérent. */
function touchTrades(candles: Candle[], trades: readonly TradeInput[]): Candle[] {
  const touch = (instant: string | null | undefined, price: number | null | undefined): void => {
    if (!instant || price == null) return
    const time = Date.parse(instant)
    const candle = candles.find(
      (c) => time >= Date.parse(c.time) && time < Date.parse(c.time) + CANDLE_MS,
    )
    if (!candle) return
    candle.high = Math.max(candle.high, price)
    candle.low = Math.min(candle.low, price)
  }
  for (const trade of trades) {
    touch(trade.openedAt, trade.entryPrice)
    touch(trade.closedAt, trade.exitPrice)
  }
  return candles
}

/** Séances de la plus ancienne à aujourd'hui : gains, pertes, séance sans trade, limites dépassées. */
export function buildDemoSessions(today: string, references: DemoReferences): DemoSession[] {
  const random = seededRandom(SEED)
  const chance = (probability: number): boolean => random() < probability
  const between = (min: number, max: number): number => min + random() * (max - min)
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)] as T

  /** Prix de référence par actif, pour la séance en cours : trades et bougies d'un jour restent cohérents. */
  let dayPrices = new Map<string, number>()
  function dayPrice(instrument: DemoInstrument): number {
    const price = dayPrices.get(instrument.symbol) ?? instrument.price * between(0.97, 1.03)
    dayPrices.set(instrument.symbol, price)
    return price
  }

  /** Marche qui revient vers le prix du jour ; `touchTrades` y fait ensuite passer les prix des trades. */
  function buildCandles(sessionDate: string, price: number): Candle[] {
    const start = Date.parse(`${sessionDate}T00:00:00.000Z`)
    let close = price
    return Array.from({ length: CANDLES_PER_DAY }, (_, index) => {
      const open = close
      close = open + (price - open) * 0.05 + price * between(-0.0004, 0.0004)
      return {
        time: new Date(start + index * CANDLE_MS).toISOString(),
        open,
        high: Math.max(open, close) * (1 + between(0, 0.0002)),
        low: Math.min(open, close) * (1 - between(0, 0.0002)),
        close,
      }
    })
  }

  function buildPlan(): TradingDayInput {
    return {
      marketContext: pick(MARKET_CONTEXTS),
      keyLevels: '7505 support · 7565 résistance',
      economicEvents: pick(ECONOMIC_EVENTS),
      scenarios: 'Si cassure de 7515 avec volume → achat, stop sous 7505.',
      maxDailyLoss: 150,
      maxTrades: 3,
      energyLevel: 1 + Math.floor(random() * 5),
      mindset: pick(MINDSETS),
    }
  }

  function buildTrade(sessionDate: string, closed: boolean): TradeInput {
    const instrument = pick(DEMO_INSTRUMENTS)
    const direction: TradeDirection = chance(0.55) ? 'long' : 'short'
    const sign = direction === 'long' ? 1 : -1
    const round = (value: number): number => Number(value.toFixed(instrument.decimals))
    const entry = round(dayPrice(instrument) * between(0.999, 1.001))
    const followedPlan = chance(0.75)

    // Une sortie hors plan vient de l'émotion, et ne va jamais jusqu'à l'objectif.
    const [resultR, exitReason]: [number, ExitReason] = !followedPlan
      ? [between(-1.2, 0.5), 'manual_emotion']
      : chance(0.45)
        ? [2, 'target_hit']
        : chance(0.7)
          ? [-1, 'stop_hit']
          : [between(0.3, 1.2), 'trailing_stop']

    // Heures UTC de l'ouverture européenne à la clôture américaine : le tableau par heure se remplit.
    const opened = Date.parse(`${sessionDate}T07:00:00.000Z`) + between(0, 12) * 3_600_000
    const closedAt = new Date(opened + between(5, 120) * 60_000).toISOString()
    return {
      sessionDate,
      // Un identifiant absent est refusé par le schéma du trade : la génération s'arrêterait net.
      instrumentId:
        references.instruments.find(({ symbol }) => symbol === instrument.symbol)?.id ?? '',
      setupId: pick(references.setupIds),
      emotionId: pick(references.emotionIds),
      direction,
      openedAt: new Date(opened).toISOString(),
      entryPrice: entry,
      stopPrice: round(entry - sign * instrument.stopDistance),
      targetPrice: round(entry + sign * 2 * instrument.stopDistance),
      quantity: instrument.quantity,
      entryReason: 'Signal conforme au scénario du plan.',
      fees: 1.5,
      // Taux manuel sur les actifs en dollars : la génération n'appelle jamais la BCE.
      fxRate: instrument.currency === 'USD' ? Number(between(0.9, 0.94).toFixed(4)) : null,
      ...(closed && {
        closedAt,
        exitPrice: round(entry + sign * resultR * instrument.stopDistance),
        exitReason,
        followedPlan,
        lesson: followedPlan ? null : 'Respecter le plan même après une perte.',
      }),
    }
  }

  const sessions: DemoSession[] = []
  const end = Date.parse(today)
  for (let daysAgo = DAYS_BACK; daysAgo >= 1; daysAgo -= 1) {
    const time = end - daysAgo * DAY_MS
    if (isWeekend(time) || chance(0.15)) continue

    const sessionDate = isoDay(time)
    dayPrices = new Map()
    const day: TradingDayInput = chance(0.9) ? buildPlan() : {}
    if (chance(0.8)) {
      day.reviewWentWell = pick(WENT_WELL)
      day.reviewMainMistake = pick(MISTAKES)
      day.reviewRuleTomorrow = pick(RULES)
    }
    // Une séance sur dix sans trade ; jusqu'à quatre trades, au-delà de la limite de trois du plan.
    const tradeCount = chance(0.1) ? 0 : 1 + Math.floor(random() * 4)
    const trades = Array.from({ length: tradeCount }, () => buildTrade(sessionDate, true))
    const candles = Object.fromEntries(
      [...dayPrices].map(([symbol, price]) => {
        const instrumentId = references.instruments.find((i) => i.symbol === symbol)?.id
        const own = trades.filter((trade) => trade.instrumentId === instrumentId)
        return [
          `${DEMO_MARKET_PREFIX}${symbol}`,
          touchTrades(buildCandles(sessionDate, price), own),
        ]
      }),
    )
    sessions.push({ sessionDate, day, trades, candles })
  }

  // Séance du jour en cours : plan rempli, un trade clôturé, un trade ouvert, pas encore de bilan.
  // Sans bougies : une journée en cours vient toujours de la vraie source, jamais du cache.
  dayPrices = new Map()
  sessions.push({
    sessionDate: today,
    day: buildPlan(),
    trades: [buildTrade(today, true), buildTrade(today, false)],
    candles: {},
  })
  return sessions
}
