import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { id, timestamps } from './_columns.js'

export const users = pgTable('users', {
  id: id(),
  /** Toujours stocké en minuscules (normalisé à l'entrée) : l'unicité est donc insensible à la casse. */
  email: text().notNull().unique(),
  passwordHash: text().notNull(),
  ...timestamps,
})

export const sessions = pgTable(
  'sessions',
  {
    /** SHA-256 du jeton : une fuite de la table ne permet pas de se connecter. */
    tokenHash: text().primaryKey(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.userId), index().on(t.expiresAt)],
)
