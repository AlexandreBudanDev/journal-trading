import type { Candle } from '@tj/shared'
import { sql } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app.js'
import { loadEnv } from '../src/config/env.js'
import { createDatabase, type DatabaseHandle } from '../src/db/client.js'
import type { FxObservation, FxProvider } from '../src/modules/fx/ecb.js'
import type { CandleProvider } from '../src/modules/market/capital.js'

export interface TestContext {
  app: FastifyInstance
  database: DatabaseHandle
}

/** BCE simulée : les tests restent déterministes et hors ligne. */
export const fakeEcb = {
  down: false,
  calls: 0,
  rates: {} as Record<string, FxObservation[]>,
}

const fakeProvider: FxProvider = async (currency, from, to) => {
  fakeEcb.calls += 1
  if (fakeEcb.down) throw new Error('BCE injoignable.')
  return (fakeEcb.rates[currency] ?? []).filter(({ date }) => date >= from && date <= to)
}

/** Capital.com simulé : `candles` par symbole, `calls` pour vérifier le cache. */
export const fakeMarket = {
  down: false,
  calls: 0,
  candles: {} as Record<string, Candle[]>,
}

const fakeCandleProvider: CandleProvider = async (symbol, from, to) => {
  fakeMarket.calls += 1
  if (fakeMarket.down) throw new Error('Capital.com injoignable.')
  return (fakeMarket.candles[symbol] ?? []).filter(({ time }) => {
    const start = Date.parse(time)
    return start >= from.getTime() && start < to.getTime()
  })
}

export async function createTestContext(): Promise<TestContext> {
  const env = loadEnv()
  const database = createDatabase(env.DATABASE_URL)
  const app = await buildApp({
    env,
    db: database.db,
    fxProvider: fakeProvider,
    candleProvider: fakeCandleProvider,
  })
  return { app, database }
}

export async function resetDatabase({ db }: DatabaseHandle): Promise<void> {
  Object.assign(fakeEcb, { down: false, calls: 0, rates: {} })
  Object.assign(fakeMarket, { down: false, calls: 0, candles: {} })
  await db.execute(
    sql`TRUNCATE users, sessions, setups, emotions, instruments, trading_days, trades, fx_rates, market_candles, market_candle_days, api_tokens, trade_reviews CASCADE`,
  )
}

/** Extrait la paire nom=valeur du cookie de session d'une réponse. */
export function sessionCookieFrom(setCookie: string | string[] | undefined): string {
  const header = Array.isArray(setCookie) ? setCookie[0] : setCookie
  if (!header) throw new Error('Aucun cookie de session dans la réponse.')
  return header.split(';')[0]!
}
