import { sql } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app.js'
import { loadEnv } from '../src/config/env.js'
import { createDatabase, type DatabaseHandle } from '../src/db/client.js'
import type { FxObservation, FxProvider } from '../src/modules/fx/ecb.js'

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

export async function createTestContext(): Promise<TestContext> {
  const env = loadEnv()
  const database = createDatabase(env.DATABASE_URL)
  const app = await buildApp({ env, db: database.db, fxProvider: fakeProvider })
  return { app, database }
}

export async function resetDatabase({ db }: DatabaseHandle): Promise<void> {
  Object.assign(fakeEcb, { down: false, calls: 0, rates: {} })
  await db.execute(
    sql`TRUNCATE users, sessions, setups, emotions, instruments, trading_days, trades, fx_rates CASCADE`,
  )
}

/** Extrait la paire nom=valeur du cookie de session d'une réponse. */
export function sessionCookieFrom(setCookie: string | string[] | undefined): string {
  const header = Array.isArray(setCookie) ? setCookie[0] : setCookie
  if (!header) throw new Error('Aucun cookie de session dans la réponse.')
  return header.split(';')[0]!
}
