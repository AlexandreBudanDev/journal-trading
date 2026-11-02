import { pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core'
import { decimal } from './_columns.js'

/**
 * Cache des bougies de 5 minutes, limité aux journées passées qui portent un trade.
 * Donnée de marché, pas donnée de l'utilisateur : pas de `user_id`, comme `fx_rates`. Elle reste privée :
 * les conditions de la source interdisent de la redistribuer (voir ADR-022).
 */
export const marketCandles = pgTable(
  'market_candles',
  {
    /** Identifiant de l'actif chez la source (`instruments.market_symbol`). */
    symbol: text().notNull(),
    /** Ouverture de la bougie. */
    time: timestamp({ withTimezone: true }).notNull(),
    open: decimal().notNull(),
    high: decimal().notNull(),
    low: decimal().notNull(),
    close: decimal().notNull(),
  },
  (t) => [primaryKey({ columns: [t.symbol, t.time] })],
)
