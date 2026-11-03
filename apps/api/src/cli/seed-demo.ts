import { randomBytes } from 'node:crypto'
import { appendFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { eq, like } from 'drizzle-orm'
import { ZodError } from 'zod'
import { loadEnv, type Env } from '../config/env.js'
import { createDatabase, type Database } from '../db/client.js'
import { marketCandleDays, marketCandles, trades, users } from '../db/schema/index.js'
import { AuthRepository } from '../modules/auth/auth.repository.js'
import { AuthService } from '../modules/auth/auth.service.js'
import { fetchEcbRates } from '../modules/fx/ecb.js'
import { FxRepository } from '../modules/fx/fx.repository.js'
import { FxService } from '../modules/fx/fx.service.js'
import { JournalRepository } from '../modules/journal/journal.repository.js'
import { JournalService } from '../modules/journal/journal.service.js'
import { MarketRepository } from '../modules/market/market.repository.js'
import { ReferentialsRepository } from '../modules/referentials/referentials.repository.js'
import { ReferentialsService } from '../modules/referentials/referentials.service.js'
import { isMainModule } from '../shared/is-main-module.js'
import { buildDemoSessions, DEMO_INSTRUMENTS, DEMO_MARKET_PREFIX } from './demo-data.js'

/**
 * Compte de test et fausses données, pour le développement local uniquement.
 * Réexécutable à volonté : le compte de démonstration, et lui seul, est recréé à chaque fois, avec des
 * dates recalées sur aujourd'hui. Usage : pnpm db:seed
 */
export const DEMO_EMAIL = 'demo@journal.test'
const ENV_FILE = fileURLToPath(new URL('../../../../.env', import.meta.url))

/** Le mot de passe vit dans .env (ignoré par Git), jamais dans le code : généré une fois, puis relu. */
function demoPassword(): string {
  const existing = process.env.SEED_USER_PASSWORD
  if (existing) return existing
  const generated = randomBytes(18).toString('base64url')
  appendFileSync(
    ENV_FILE,
    `\n# Compte de test local (${DEMO_EMAIL}), généré par pnpm db:seed.\nSEED_USER_PASSWORD=${generated}\n`,
  )
  return generated
}

export async function seedDemo(
  db: Database,
  env: Env,
  password: string,
): Promise<{ sessions: number; trades: number }> {
  const authRepository = new AuthRepository(db)
  const auth = new AuthService(authRepository, { sessionTtlDays: env.SESSION_TTL_DAYS })
  // Taux manuels dans les fausses données : ce service n'interroge jamais la BCE.
  const fx = new FxService(new FxRepository(db), fetchEcbRates)
  const referentials = new ReferentialsService(new ReferentialsRepository(db), fx)
  const journal = new JournalService(new JournalRepository(db), fx)
  const market = new MarketRepository(db)

  const existing = await authRepository.findUserByEmail(DEMO_EMAIL)
  if (existing) {
    await db.transaction(async (tx) => {
      // Les trades d'abord : un actif utilisé est protégé (restrict), même quand le compte est supprimé.
      await tx.delete(trades).where(eq(trades.userId, existing.id))
      await tx.delete(users).where(eq(users.id, existing.id))
    })
  }

  // Les dates glissent à chaque génération : les anciennes bougies ne serviraient plus.
  await db.delete(marketCandles).where(like(marketCandles.symbol, `${DEMO_MARKET_PREFIX}%`))
  await db.delete(marketCandleDays).where(like(marketCandleDays.symbol, `${DEMO_MARKET_PREFIX}%`))

  const user = await auth.createUser(DEMO_EMAIL, password)
  const instruments = []
  for (const { symbol, name, pointValue, currency } of DEMO_INSTRUMENTS) {
    instruments.push(
      await referentials.createInstrument(user.id, {
        symbol,
        name,
        pointValue,
        currency,
        marketSymbol: `${DEMO_MARKET_PREFIX}${symbol}`,
      }),
    )
  }
  const { setups, emotions } = await referentials.list(user.id)

  const sessions = buildDemoSessions(new Date().toLocaleDateString('en-CA'), {
    instruments,
    setupIds: setups.map(({ id }) => id),
    emotionIds: emotions.map(({ id }) => id),
  })
  // Par les services de l'app : les fausses données passent les mêmes règles qu'une saisie réelle.
  for (const session of sessions) {
    await journal.saveDay(user.id, session.sessionDate, session.day)
    for (const trade of session.trades) await journal.createTrade(user.id, trade)
    for (const [symbol, candles] of Object.entries(session.candles)) {
      await market.saveDay(symbol, session.sessionDate, candles)
    }
  }
  return {
    sessions: sessions.length,
    trades: sessions.reduce((total, session) => total + session.trades.length, 0),
  }
}

async function main(): Promise<void> {
  const env = loadEnv()
  // Avant toute écriture, dans .env comme en base.
  if (env.NODE_ENV === 'production') {
    throw new Error('Données de test refusées en production.')
  }
  const database = createDatabase(env.DATABASE_URL)
  try {
    const seeded = await seedDemo(database.db, env, demoPassword())
    console.log(
      `Compte de test prêt : ${DEMO_EMAIL} (mot de passe : SEED_USER_PASSWORD dans .env), ` +
        `${seeded.sessions} séances, ${seeded.trades} trades.`,
    )
  } finally {
    await database.close()
  }
}

if (isMainModule(import.meta.url)) {
  main().catch((error: unknown) => {
    const message =
      error instanceof ZodError
        ? error.issues.map((issue) => issue.message).join(' ')
        : error instanceof Error
          ? error.message
          : String(error)
    console.error(`Échec : ${message}`)
    process.exitCode = 1
  })
}
