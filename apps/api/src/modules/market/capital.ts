import { CANDLE_MINUTES, type Candle } from '@tj/shared'
import { z } from 'zod'

/** Source de bougies, injectée pour que les tests n'appellent jamais le réseau. `to` est exclu. */
export type CandleProvider = (symbol: string, from: Date, to: Date) => Promise<Candle[]>

export interface CapitalCredentials {
  CAPITAL_API_KEY?: string | undefined
  CAPITAL_IDENTIFIER?: string | undefined
  CAPITAL_API_PASSWORD?: string | undefined
}

/**
 * Adresse démo en dur, et non configurable : Capital.com n'a pas de clé en lecture seule, toute clé peut passer
 * des ordres. Une clé de démo ne touche pas d'argent réel, et ce module n'appelle que la session et les prix.
 */
const DEMO_API_URL = 'https://demo-api-capital.backend-capital.com/api/v1'
const TIMEOUT_MS = 8_000
const MAX_CANDLES = 1000
/** La session expire après 10 minutes d'inactivité : marge pour ne pas s'en servir à la dernière seconde. */
const SESSION_TTL_MS = 9 * 60_000

const quoteSchema = z.object({ bid: z.number(), ask: z.number() })
const pricesSchema = z.object({
  prices: z.array(
    z.object({
      snapshotTimeUTC: z.string(),
      openPrice: quoteSchema,
      highPrice: quoteSchema,
      lowPrice: quoteSchema,
      closePrice: quoteSchema,
    }),
  ),
})

const mid = ({ bid, ask }: z.infer<typeof quoteSchema>): number => (bid + ask) / 2
/** Format attendu par l'API : à la seconde, sans fuseau, lu comme de l'UTC. */
const apiDate = (date: Date): string => date.toISOString().slice(0, 19)

/** Fournisseur Capital.com, ou undefined sans identifiants : l'app fonctionne alors sans bougies. */
export function createCapitalProvider({
  CAPITAL_API_KEY: apiKey,
  CAPITAL_IDENTIFIER: identifier,
  CAPITAL_API_PASSWORD: password,
}: CapitalCredentials): CandleProvider | undefined {
  if (!apiKey || !identifier || !password) return undefined

  // Promesse partagée : deux requêtes simultanées n'ouvrent qu'une session, l'API en refusant plus d'une par seconde.
  let session: { headers: Promise<Record<string, string>>; expiresAt: number } | undefined

  function sessionHeaders(): Promise<Record<string, string>> {
    if (session && session.expiresAt > Date.now()) return session.headers
    const headers = openSession()
    session = { headers, expiresAt: Date.now() + SESSION_TTL_MS }
    // Un échec ne doit pas rester en mémoire : la requête suivante retentera.
    headers.catch(() => {
      if (session?.headers === headers) session = undefined
    })
    return headers
  }

  async function openSession(): Promise<Record<string, string>> {
    const response = await fetch(`${DEMO_API_URL}/session`, {
      method: 'POST',
      headers: { 'X-CAP-API-KEY': apiKey as string, 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const cst = response.headers.get('CST')
    const token = response.headers.get('X-SECURITY-TOKEN')
    if (!response.ok || !cst || !token) throw new Error(`Capital.com : session ${response.status}.`)
    return { CST: cst, 'X-SECURITY-TOKEN': token }
  }

  return async (symbol, from, to) => {
    const query = new URLSearchParams({
      resolution: `MINUTE_${CANDLE_MINUTES}`,
      max: String(MAX_CANDLES),
      from: apiDate(from),
      to: apiDate(to),
    })
    const response = await fetch(
      `${DEMO_API_URL}/prices/${encodeURIComponent(symbol)}?${query.toString()}`,
      { headers: await sessionHeaders(), signal: AbortSignal.timeout(TIMEOUT_MS) },
    )
    // 404 sans bougie : week-end ou jour férié, pas une panne.
    if (response.status === 404) return []
    if (!response.ok) throw new Error(`Capital.com : prix ${response.status}.`)

    const { prices } = pricesSchema.parse(await response.json())
    return prices
      .map((price) => ({
        time: new Date(`${price.snapshotTimeUTC}Z`).toISOString(),
        open: mid(price.openPrice),
        high: mid(price.highPrice),
        low: mid(price.lowPrice),
        close: mid(price.closePrice),
      }))
      .filter(({ time }) => Date.parse(time) < to.getTime())
  }
}
