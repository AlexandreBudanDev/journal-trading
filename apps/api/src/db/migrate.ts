import { fileURLToPath } from 'node:url'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { loadEnv } from '../config/env.js'
import { isMainModule } from '../shared/is-main-module.js'
import { createDatabase } from './client.js'

/** Dossier des migrations SQL générées par drizzle-kit, résolu depuis src/ comme depuis dist/. */
export const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../drizzle', import.meta.url))

export async function runMigrations(databaseUrl: string): Promise<void> {
  const { db, close } = createDatabase(databaseUrl)
  try {
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER })
  } finally {
    await close()
  }
}

// Exécution directe : `pnpm db:migrate`.
if (isMainModule(import.meta.url)) {
  const env = loadEnv()
  runMigrations(env.DATABASE_URL)
    .then(() => console.log('Migrations appliquées.'))
    .catch((error: unknown) => {
      console.error('Échec des migrations :', error)
      process.exitCode = 1
    })
}
