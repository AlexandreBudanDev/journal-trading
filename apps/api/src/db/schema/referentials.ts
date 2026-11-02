import { boolean, index, pgEnum, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core'
import { ACCOUNT_CURRENCY, CURRENCIES } from '@tj/shared'
import { decimal, id, timestamps } from './_columns.js'
import { users } from './users.js'

/**
 * Référentiels propres à chaque utilisateur (listes déroulantes du journal).
 * `isActive` permet de retirer une valeur des formulaires sans casser l'historique des trades.
 */

export const currency = pgEnum('currency', CURRENCIES)

export const setups = pgTable(
  'setups',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    description: text(),
    isActive: boolean().notNull().default(true),
    ...timestamps,
  },
  (t) => [unique().on(t.userId, t.name)],
)

export const emotions = pgTable(
  'emotions',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    label: text().notNull(),
    isActive: boolean().notNull().default(true),
    ...timestamps,
  },
  (t) => [unique().on(t.userId, t.label)],
)

export const instruments = pgTable(
  'instruments',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Symbole tel qu'affiché chez le courtier (ex. FRA40, EURUSD) : sert aussi au futur import xStation. */
    symbol: text().notNull(),
    name: text(),
    /** Valeur d'un point pour 1 unité, dans la devise de l'actif. */
    pointValue: decimal().notNull().default(1),
    currency: currency().notNull().default(ACCOUNT_CURRENCY),
    /** Identifiant chez la source de bougies (ex. OIL_BRENT) ; sans lui, pas de graphique de marché. */
    marketSymbol: text(),
    isActive: boolean().notNull().default(true),
    ...timestamps,
  },
  (t) => [unique().on(t.userId, t.symbol), index().on(t.userId)],
)
