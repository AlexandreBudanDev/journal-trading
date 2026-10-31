import { numeric, timestamp, uuid } from 'drizzle-orm/pg-core'

/** Colonnes communes. UUID v7 côté Postgres 18 serait idéal ; gen_random_uuid() reste portable sur 16+. */
export const id = () => uuid().primaryKey().defaultRandom()

export const timestamps = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
}

/**
 * Prix et quantités : numeric (exact) en base, number côté TypeScript.
 * La précision d'un double suffit pour l'affichage et les ratios ; le stockage reste exact.
 */
export const decimal = () => numeric({ precision: 20, scale: 8, mode: 'number' })
export const money = () => numeric({ precision: 14, scale: 2, mode: 'number' })
