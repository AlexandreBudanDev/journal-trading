import { loadEnv } from './config/env.js'
import { createDatabase } from './db/client.js'
import { buildApp } from './app.js'

const SESSION_PURGE_INTERVAL_MS = 6 * 60 * 60 * 1000

async function main(): Promise<void> {
  const env = loadEnv()
  const database = createDatabase(env.DATABASE_URL)
  const app = await buildApp({ env, db: database.db })

  // Ménage périodique des sessions expirées (elles sont déjà refusées, ceci évite juste l'accumulation).
  const purgeTimer = setInterval(() => {
    app.authService
      .purgeExpiredSessions()
      .then((count) => count > 0 && app.log.info({ count }, 'Sessions expirées supprimées'))
      .catch((err: unknown) => app.log.error({ err }, 'Échec de la purge des sessions'))
  }, SESSION_PURGE_INTERVAL_MS)
  purgeTimer.unref()

  // Arrêt propre : Docker envoie SIGTERM avant de tuer le conteneur.
  const shutdown = async (signal: string): Promise<void> => {
    app.log.info({ signal }, 'Arrêt en cours')
    clearInterval(purgeTimer)
    await app.close()
    await database.close()
    process.exit(0)
  }
  process.once('SIGTERM', () => void shutdown('SIGTERM'))
  process.once('SIGINT', () => void shutdown('SIGINT'))

  await app.listen({ host: env.API_HOST, port: env.API_PORT })
}

main().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})
