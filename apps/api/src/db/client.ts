import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema/index.js'

export type Database = PostgresJsDatabase<typeof schema>

export interface DatabaseHandle {
  db: Database
  close: () => Promise<void>
}

/** Ouvre un pool de connexions. La fermeture est exposée pour un arrêt propre (SIGTERM, tests). */
export function createDatabase(url: string): DatabaseHandle {
  const client = postgres(url, { max: 10, onnotice: () => {} })
  const db = drizzle(client, { schema, casing: 'snake_case' })
  return { db, close: () => client.end({ timeout: 5 }) }
}
