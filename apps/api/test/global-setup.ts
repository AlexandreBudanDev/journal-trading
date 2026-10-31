import { runMigrations } from '../src/db/migrate.js'

/** Applique les migrations une fois avant la suite ; chaque test nettoie ensuite ses données. */
export default async function setup(): Promise<void> {
  const url =
    process.env.TEST_DATABASE_URL ?? 'postgres://journal:journal@localhost:5432/journal_test'
  await runMigrations(url)
}
