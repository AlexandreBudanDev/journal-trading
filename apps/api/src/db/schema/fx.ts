import { date, pgTable, primaryKey } from 'drizzle-orm/pg-core'
import { decimal } from './_columns.js'
import { currency } from './referentials.js'

/**
 * Cache des taux BCE. Donnée publique, commune à tous : pas de `user_id`, contrairement aux tables métier.
 * Il évite un appel réseau par trade et fournit le dernier taux connu si la BCE ne répond pas.
 */
export const fxRates = pgTable(
  'fx_rates',
  {
    currency: currency().notNull(),
    rateDate: date({ mode: 'string' }).notNull(),
    /** Valeur en euros d'une unité de la devise. */
    rate: decimal().notNull(),
  },
  (t) => [primaryKey({ columns: [t.currency, t.rateDate] })],
)
